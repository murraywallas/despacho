/**
 * The garage of free play, between two days: the vehicle of each rider of the run and hiring one more. What a day
 * costs follows closeDay: the starting fleet goes out free, a dearer vehicle pays the difference, a rider hired
 * later pays their whole vehicle, and everyone gets their salary. Pure.
 */
import { economy, experience, neighborhoods, vehicles, type EconomyBalance } from './balance'
import { salariesKr, type ExperienceRules } from './experience'
import { startingFleetOf, type FreePlayState } from './freePlay'
import { freePlay, type FreePlayBalance } from './freePlayBalance'
import { extraCostKr } from './money'

const costOf = (vehicle: string) => vehicles[vehicle]?.costPerShiftKr ?? 0

/** Vehicles the riders can take: those of every open neighborhood (Barrios tab), each once. */
export function runVehicles(state: Pick<FreePlayState, 'neighborhoods'>): string[] {
  return [...new Set(state.neighborhoods.flatMap((id) => neighborhoods[id]?.vehicles ?? []))]
}

/** The run with one rider (by place, 0 = rider 1) on another vehicle; the same run if it can't be taken. */
export function setRiderVehicle(state: FreePlayState, place: number, vehicle: string): FreePlayState {
  if (place < 0 || place >= state.fleet.length || !runVehicles(state).includes(vehicle)) return state
  return { ...state, fleet: state.fleet.map((each, at) => (at === place ? vehicle : each)) }
}

/** Whether one more rider can be hired: room in the fleet and the money for it. */
export function canHire(
  state: FreePlayState,
  rules: FreePlayBalance = freePlay,
  money: Pick<EconomyBalance, 'hireRiderKr'> = economy,
): boolean {
  return !state.closed && state.fleet.length < rules.maxRiders && state.moneyKr >= money.hireRiderKr
}

/**
 * Hires one more rider for the rest of the run: pays hireRiderKr once, and the rider starts on the cheapest
 * vehicle of the open neighborhoods, with no experience. The same run if it can't be done.
 */
export function hireFreeRider(
  state: FreePlayState,
  rules: FreePlayBalance = freePlay,
  money: Pick<EconomyBalance, 'hireRiderKr'> = economy,
): FreePlayState {
  const [cheapest] = runVehicles(state).sort((a, b) => costOf(a) - costOf(b))
  if (!cheapest || !canHire(state, rules, money)) return state
  return {
    ...state,
    moneyKr: state.moneyKr - money.hireRiderKr,
    fleet: [...state.fleet, cheapest],
    xp: [...state.xp, 0],
  }
}

/** What going out today costs: vehicles beyond the starting fleet, and the salaries. */
export function dayCostKr(
  state: Pick<FreePlayState, 'fleet' | 'xp'>,
  rules: FreePlayBalance = freePlay,
  xpRules: ExperienceRules = experience,
): number {
  return extraCostKr(state.fleet, startingFleetOf(rules), costOf) + salariesKr(state.xp, state.fleet.length, xpRules)
}

/** What a vehicle costs a rider of this place per day: the difference for one of the starting fleet, all of it otherwise. */
export function vehicleCostForKr(place: number, vehicle: string, rules: FreePlayBalance = freePlay): number {
  const included = startingFleetOf(rules)[place]
  return included === undefined ? costOf(vehicle) : Math.max(0, costOf(vehicle) - costOf(included))
}
