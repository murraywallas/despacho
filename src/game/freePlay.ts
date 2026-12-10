/**
 * Free play: a run of days on a city that grows. Each day is one shift; between days the player is in the garage.
 * Orders come closer together every day, restaurants open, events show up, and the dispatch center closes after
 * too many bad days in a row. The numbers come from the Libre tab (freePlay). Pure.
 */
import {
  economy,
  eventKinds,
  experience,
  neighborhoods,
  prototype,
  shift as shiftBalance,
  shiftEvents,
  vehicles,
  type EconomyBalance,
  type PrototypeBalance,
  type ShiftEventBalance,
} from './balance'
import { CLOSURES } from './neighborhoods'
import { addShiftXp, salariesKr, xpOfRiders, type ExperienceRules } from './experience'
import { freePlay, type FreePlayBalance } from './freePlayBalance'
import { shiftMoney } from './money'
import type { Order } from './orders'
import { createRandom, randomInt } from './random'
import { summarizeShift } from './results'
import { struckVehicles, withoutStruck, type ShiftEvent } from './shiftEvents'

/** How one day went. */
export interface DayRecord {
  readonly day: number
  /** Average stars of the day (0 with no finished orders). */
  readonly average: number
  readonly profitKr: number
  readonly delivered: number
  readonly cancelled: number
}

export interface FreePlayState {
  /** The day about to be played: 1, 2, 3… */
  readonly day: number
  /** Seed of the run: every day's map, orders and events come from it. */
  readonly seed: number
  readonly moneyKr: number
  /** Open neighborhoods (Barrios ids), in the order they were opened. */
  readonly neighborhoods: readonly string[]
  /** Restaurants open in each neighborhood. */
  readonly restaurants: Readonly<Record<string, number>>
  /** One vehicle per rider, rider 1 first. */
  readonly fleet: readonly string[]
  /** Experience of each rider, by place (0 = rider 1). */
  readonly xp: readonly number[]
  /** Bad days in a row, up to the last one played. */
  readonly badDays: number
  /** The dispatch center closed: the run is over. */
  readonly closed: boolean
  /** Every day played, oldest first. */
  readonly history: readonly DayRecord[]
}

const list = (text: string) =>
  text
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item !== '')

/** The riders the run starts with (one per vehicle). */
export function startingFleetOf(rules: FreePlayBalance = freePlay): string[] {
  return list(rules.startingFleet)
}

/** A new run: day 1 in the starting neighborhood, with its money, riders and first restaurants. */
export function startFreePlay(seed: number, rules: FreePlayBalance = freePlay): FreePlayState {
  if (!neighborhoods[rules.startNeighborhood]) {
    throw new Error(`El barrio ${rules.startNeighborhood} de freePlay.startNeighborhood no está en la hoja Barrios.`)
  }
  const fleet = startingFleetOf(rules)
  const unknown = fleet.filter((vehicle) => !vehicles[vehicle])
  if (fleet.length === 0 || unknown.length > 0) {
    throw new Error(`freePlay.startingFleet tiene que nombrar vehículos de la hoja Vehículos (no existe: ${unknown.join(', ')}).`)
  }
  return {
    day: 1,
    seed,
    moneyKr: rules.startingKr,
    neighborhoods: [rules.startNeighborhood],
    restaurants: { [rules.startNeighborhood]: rules.startRestaurants },
    fleet,
    xp: fleet.map(() => 0),
    badDays: 0,
    closed: false,
    history: [],
  }
}

/** Restaurants open in the whole city. */
export function restaurantCount(state: Pick<FreePlayState, 'restaurants'>): number {
  return Object.values(state.restaurants).reduce((sum, count) => sum + count, 0)
}

/** Seconds between orders on a day: a bit shorter each day, never below the minimum. */
export function spawnIntervalOf(day: number, rules: FreePlayBalance = freePlay): number {
  const interval = rules.startSpawnIntervalSec * (1 + rules.spawnIntervalStepPct) ** (day - 1)
  return Math.max(rules.minSpawnIntervalSec, interval)
}

/** How many events a day brings: none at first, then one more every few days, up to the maximum. */
export function eventCountOf(day: number, rules: FreePlayBalance = freePlay): number {
  if (day < rules.eventsFromDay) return 0
  return Math.min(rules.maxEventsPerDay, 1 + Math.floor((day - rules.eventsFromDay) / rules.daysPerExtraEvent))
}

/** Days a run can last before two runs could share a day's seed. */
const DAYS_PER_SEED = 10_007

/** The seed of one day of the run: different for every day of every run. */
export const daySeedOf = (state: Pick<FreePlayState, 'seed' | 'day'>): number => state.seed * DAYS_PER_SEED + state.day

/** Vehicles that can stand in for one on strike: those of the starting neighborhood (Barrios tab). */
const standInsOf = (state: Pick<FreePlayState, 'neighborhoods'>) => neighborhoods[state.neighborhoods[0]]?.vehicles ?? []

/**
 * Whether an event of the Eventos de turno tab can happen in this run today: streets it closes must be in an open
 * neighborhood, and a strike must leave some vehicle to stand in.
 */
function canHappen(row: ShiftEventBalance, state: FreePlayState): boolean {
  if (row.closure) {
    const closure = CLOSURES[row.closure]
    if (!closure || !state.neighborhoods.includes(closure.neighborhood)) return false
  }
  if (row.vehicle && eventKinds[row.event]?.effectType === 'fleet') {
    return standInsOf(state).some((vehicle) => vehicle !== row.vehicle)
  }
  return true
}

/**
 * The events of a day: rows of the Eventos de turno tab drawn at random (each at most once a day), each at a random
 * moment of the day and as long as in its row (never longer than the day).
 */
export function eventsOfDay(
  state: FreePlayState,
  rules: FreePlayBalance = freePlay,
  rows: Readonly<Record<string, ShiftEventBalance>> = shiftEvents,
): ShiftEvent[] {
  const random = createRandom(daySeedOf(state) * 7919)
  const pool = Object.keys(rows)
    .sort()
    .filter((id) => canHappen(rows[id], state))
  const events: ShiftEvent[] = []
  for (let i = 0; i < eventCountOf(state.day, rules) && pool.length > 0; i++) {
    const [id] = pool.splice(randomInt(random, pool.length), 1)
    const row = rows[id]
    const lengthSec = Math.min(row.toSec - row.fromSec, rules.dayDurationSec)
    const fromSec = randomInt(random, rules.dayDurationSec - lengthSec + 1)
    events.push({ ...row, id: `${id}_day${state.day}`, fromSec, toSec: fromSec + lengthSec })
  }
  return events.sort((a, b) => a.fromSec - b.fromSec)
}

/** The riders that go out today: the run's fleet, with the vehicles on strike swapped as in the levels. */
export function dayFleetOf(state: FreePlayState, events: readonly ShiftEvent[]): string[] {
  return withoutStruck(state.fleet, struckVehicles(events, eventKinds), standInsOf(state))
}

/** The rules of today's shift, ready for createShift and shiftSettingsFrom. */
export function dayBalance(
  state: FreePlayState,
  rules: FreePlayBalance = freePlay,
  base: PrototypeBalance = prototype,
): PrototypeBalance {
  const events = eventsOfDay(state, rules)
  return {
    ...base,
    seed: daySeedOf(state),
    shift: { startHour: rules.dayStartHour, durationSec: rules.dayDurationSec },
    restaurants: {
      ...base.restaurants,
      count: restaurantCount(state),
      byNeighborhood: Object.fromEntries(state.neighborhoods.map((id) => [id, state.restaurants[id] ?? 0])),
    },
    riders: { ...base.riders, fleet: dayFleetOf(state, events).join(', ') },
    orders: {
      ...base.orders,
      spawnIntervalSec: spawnIntervalOf(state.day, rules),
      deadlineSec: rules.deadlineSec,
      lastOrderBeforeEndSec: rules.lastOrderBeforeEndSec,
      peakFromSec: undefined,
      peakToSec: undefined,
      peakIntervalSec: undefined,
    },
    events,
  }
}

/**
 * New restaurants for tomorrow: one at a time to the open neighborhood with the fewest (the first opened wins a
 * tie), never above the maximum of a neighborhood.
 */
export function growRestaurants(state: FreePlayState, rules: FreePlayBalance = freePlay): Record<string, number> {
  const restaurants = { ...state.restaurants }
  for (let i = 0; i < rules.restaurantsPerDay; i++) {
    const room = state.neighborhoods.filter((id) => (restaurants[id] ?? 0) < rules.maxRestaurantsPerNeighborhood)
    if (room.length === 0) break
    const target = room.reduce((best, id) => ((restaurants[id] ?? 0) < (restaurants[best] ?? 0) ? id : best))
    restaurants[target] = (restaurants[target] ?? 0) + 1
  }
  return restaurants
}

/** What a finished day leaves: its orders and the riders that went out. */
export interface DayEnd {
  readonly orders: readonly Order[]
  readonly riders: readonly { readonly id: string; readonly number: number; readonly vehicle?: string }[]
}

export interface DayRules {
  readonly rules?: FreePlayBalance
  readonly economy?: EconomyBalance
  readonly experience?: ExperienceRules
}

const costOf = (vehicle: string) => vehicles[vehicle]?.costPerShiftKr ?? 0

/**
 * Closes the day: pays deliveries and tips, charges salaries and the vehicles of the riders hired beyond the
 * starting fleet (that one is free, like a level's own fleet), adds experience, opens tomorrow's restaurants and
 * counts the bad days in a row. After too many, the dispatch center closes.
 */
export function closeDay(state: FreePlayState, end: DayEnd, options: DayRules = {}): FreePlayState {
  if (state.closed) throw new Error('La central ya cerró: esta partida terminó.')
  const rules = options.rules ?? freePlay
  const balance = dayBalance(state, rules)
  const xpRules = options.experience ?? experience
  const salaries = salariesKr(state.xp, state.fleet.length, xpRules)
  // The vehicles that really went out: a strike swaps some for the day.
  const fleetOut = state.fleet.map((vehicle, place) => end.riders.find((rider) => rider.number === place + 1)?.vehicle ?? vehicle)
  const money = shiftMoney(
    end.orders,
    fleetOut,
    costOf,
    balance.heat,
    balance.rating,
    options.economy ?? economy,
    salaries,
    startingFleetOf(rules),
  )
  const summary = summarizeShift(end.orders, balance.heat, balance.rating, shiftBalance)
  const average = summary.average ?? 0
  const badDays = average < rules.badDayBelow ? state.badDays + 1 : 0
  return {
    ...state,
    day: state.day + 1,
    moneyKr: state.moneyKr + money.profitKr,
    restaurants: growRestaurants(state, rules),
    xp: addShiftXp(xpOfRiders(state.xp, state.fleet.length), end.riders, end.orders, xpRules),
    badDays,
    closed: badDays >= rules.badDaysToClose,
    history: [
      ...state.history,
      { day: state.day, average, profitKr: money.profitKr, delivered: summary.delivered, cancelled: summary.cancelled },
    ],
  }
}

/** Bad days the center can still take before it closes. */
export function badDaysLeft(state: Pick<FreePlayState, 'badDays'>, rules: FreePlayBalance = freePlay): number {
  return Math.max(0, rules.badDaysToClose - state.badDays)
}

/** What the next neighborhood costs: the base price plus a step for each one already bought. */
export function neighborhoodPriceKr(state: Pick<FreePlayState, 'neighborhoods'>, rules: FreePlayBalance = freePlay): number {
  return rules.neighborhoodBaseKr + rules.neighborhoodStepKr * (state.neighborhoods.length - 1)
}
