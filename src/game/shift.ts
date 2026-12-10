/**
 * One step of a shift: the clock, the riders, the cancellations and the new orders, in that order.
 * The store and the balance bots (autoplay.ts) both play through these functions, so they follow the same rules. Pure.
 */
import { clock as clockBalance, eventKinds, fleetOf, prototype, vehicles, type PrototypeBalance } from './balance'
import { activeEvents, demandWindows, speedsWith, type ShiftEvent } from './shiftEvents'
import { windOf } from './wind'
import { calmMapOf, mapWith, type StreetConditions } from './streetConditions'
import { closedStretches, rerouteAround } from './closures'
import { CLOSURES } from './neighborhoods'
import type { StreetGraphFile } from './streetGraph'
import { cancelExpired, closeShift, hasFoodOnTheWay } from './cancellation'
import { createCityMap, type CityMap, type RestaurantCluster, type RestaurantGroup } from './cityMap'
import { createClock, finishClosing, startClosing, tick, type ShiftClock } from './clock'
import { assignOrders, capacityOf } from './dispatch'

export { capacityOf }
import { advanceFleet, startTrip, type MovementSettings } from './movement'
import { canShareTrip } from './pickups'
import { spawnBulkOrders } from './bulkOrders'
import { createOrderQueue, spawnOrders, type OrderPeak, type OrderQueue, type OrderSettings } from './orders'
import { createRandom, type Random } from './random'
import { norrebroBikeNetwork, norrebroNetworkFor } from './norrebro'
import { createRiders, type Rider } from './riders'
import { fullBatteryM, hasBatteryFor, sendToCharge, tripMeters } from './battery'
import type { StreetNetwork } from './routing'
import { reassignOrder } from './tools'

export interface ShiftSettings {
  readonly orders: OrderSettings
  readonly movement: MovementSettings
  /** Events of the shift (rain…), with the second each one starts and ends. */
  readonly events: readonly ShiftEvent[]
  /** Below this share of its charge a battery counts as low (0.2 = 20 %). */
  readonly lowBatteryShare?: number
  /** How long after its deadline an undelivered order is cancelled. */
  readonly cancelAfterSec: number
  /** Clock speed after the closing hour, while the food on its way is delivered. */
  readonly closingSpeed?: number
}

export interface ShiftSnapshot {
  readonly map: CityMap
  readonly clock: ShiftClock
  readonly riders: readonly Rider[]
  readonly orderQueue: OrderQueue
}

const SECONDS_PER_HOUR = 3600
const METERS_PER_KM = 1000

/** Meters a vehicle covers per second of play: its real speed, sped up like the game clock. */
export function metersPerSecOf(vehicle: string, gameSecondsPerRealSecond = clockBalance.gameSecondsPerRealSecond): number {
  const row = vehicles[vehicle]
  if (!row) throw new Error(`El vehículo ${vehicle} no está en la hoja Vehículos.`)
  return ((row.speedKmh * METERS_PER_KM) / SECONDS_PER_HOUR) * gameSecondsPerRealSecond
}

/** The rush of a shift, when the balance has all three numbers. */
function peakOf(orders: PrototypeBalance['orders']): OrderPeak | undefined {
  const { peakFromSec, peakToSec, peakIntervalSec } = orders
  if (peakFromSec === undefined || peakToSec === undefined || peakIntervalSec === undefined) return undefined
  return { fromSec: peakFromSec, toSec: peakToSec, intervalSec: peakIntervalSec }
}

/** Recharge time of the Reglas tab (the same in every level). */
const RECHARGE_SEC = prototype.riders.rechargeSec ?? 0

/** Full battery in meters of each vehicle of the Vehículos tab that has one (rangeKm). */
function batteriesM(): Record<string, number> {
  return Object.fromEntries(
    Object.entries(vehicles).flatMap(([vehicle, row]) => {
      const full = fullBatteryM(row.rangeKm)
      return full === undefined ? [] : [[vehicle, full]]
    }),
  )
}

/** The rules of a shift, from balance.json (the prototype, or a level through levelBalance). */
export function shiftSettingsFrom(balance: PrototypeBalance): ShiftSettings {
  const peak = peakOf(balance.orders)
  return {
    orders: {
      spawnIntervalSec: balance.orders.spawnIntervalSec,
      ...(peak ? { peak } : {}),
      deadlineSec: balance.orders.deadlineSec,
      cookSec: balance.kitchen.cookSec,
      // The kitchen closes before the shift ends, so the last orders can still be delivered.
      lastSpawnBeforeSec: balance.shift.durationSec - balance.orders.lastOrderBeforeEndSec,
      minCustomerDistanceM: balance.orders.minCustomerDistanceM,
      demand: demandWindows(balance.events ?? [], eventKinds),
    },
    events: balance.events ?? [],
    // Every vehicle of the Vehículos tab, so the speeds don't depend on the level's fleet.
    movement: {
      metersPerSec: Object.fromEntries(Object.keys(vehicles).map((vehicle) => [vehicle, metersPerSecOf(vehicle)])),
      batteryM: batteriesM(),
      rechargeSec: balance.riders.rechargeSec ?? 0,
      capacity: Object.fromEntries(Object.keys(vehicles).map((vehicle) => [vehicle, capacityOf(vehicle)])),
    },
    cancelAfterSec: balance.orders.cancelAfterSec,
    closingSpeed: clockBalance.closingSpeed,
    lowBatteryShare: balance.riders.lowBatteryPct ?? 0,
  }
}

/** How riders move at this second of the shift: their speeds with the events going on (rain slows them down). */
export function movementAt(settings: ShiftSettings, nowSec: number): MovementSettings {
  const metersPerSec = speedsWith(settings.movement.metersPerSec, activeEvents(settings.events, nowSec), eventKinds, vehicles)
  return metersPerSec === settings.movement.metersPerSec ? settings.movement : { ...settings.movement, metersPerSec }
}

/** How much each vehicle feels the wind (Vehículos tab). */
const windPctOf = (vehicle: string): number => vehicles[vehicle]?.windSpeedPct ?? 0

const closedByKey = new Map<string, ReadonlySet<string>>()

/**
 * How the events going on leave the streets at this second: the wind blowing, the routes closed (marathon).
 * Undefined when nothing changes them.
 */
export function streetConditionsAt(settings: ShiftSettings, nowSec: number, streets: StreetGraphFile): StreetConditions | undefined {
  const active = activeEvents(settings.events, nowSec)
  const wind = windOf(active, eventKinds)
  const closureIds = active.flatMap((event) => (eventKinds[event.event]?.effectType === 'roads' && event.closure ? [event.closure] : []))
  if (!wind && closureIds.length === 0) return undefined
  const key = `${wind?.directionDeg ?? ''}|${closureIds.join(',')}`
  let closed = closedByKey.get(key)
  if (!closed) {
    const union = new Set<string>()
    for (const id of closureIds) {
      const closure = CLOSURES[id]
      if (!closure) throw new Error(`El corte ${id} no está en data/closures.json.`)
      for (const stretch of closedStretches(streets, closure)) union.add(stretch)
    }
    closed = union
    closedByKey.set(key, closed)
  }
  return { windFromDeg: wind?.directionDeg, closed, key }
}

/** The city map at this second of the shift: windy streets while the wind blows, closed ones during a marathon. */
export function mapAt(map: CityMap, settings: ShiftSettings, nowSec: number): CityMap {
  return mapWith(map, streetConditionsAt(settings, nowSec, calmMapOf(map).network.streets), windPctOf)
}

/** The shift's rules at this second: the same, with the speeds of the events going on. */
export function settingsAt(settings: ShiftSettings, nowSec: number): ShiftSettings {
  const movement = movementAt(settings, nowSec)
  return movement === settings.movement ? settings : { ...settings, movement }
}

/**
 * A fresh shift and its random stream. One stream per shift: first the map, then the riders, then the orders.
 * Same seed, same shift.
 */
export function createShift(
  balance: PrototypeBalance,
  seed: number,
  network: StreetNetwork = norrebroBikeNetwork(),
  networkOf: (vehicle: string) => StreetNetwork = norrebroNetworkFor,
  cluster?: RestaurantCluster,
  skillOf?: (place: number) => { readonly level: number; readonly speedBonus: number } | undefined,
  groups?: readonly RestaurantGroup[],
): { shift: ShiftSnapshot; random: Random } {
  const random = createRandom(seed)
  const fleet = fleetOf(balance)
  const networks = Object.fromEntries(fleet.map((vehicle) => [vehicle, networkOf(vehicle)]))
  const map = createCityMap(network, balance.restaurants.count, random, networks, cluster, balance.restaurants.minSpacingM, groups)
  return {
    random,
    shift: {
      map,
      riders: createRiders(map, fleet, random, (vehicle) => fullBatteryM(vehicles[vehicle]?.rangeKm), skillOf),
      clock: createClock(balance.shift.durationSec),
      orderQueue: createOrderQueue(shiftSettingsFrom(balance).orders),
    },
  }
}

/**
 * Advances the shift by dtSec real seconds. Returns the same snapshot when the clock did not move
 * (paused, finished or no time). At the closing hour, if riders still carry food, the shift goes on (faster, with
 * no new orders) until they deliver it.
 */
export function advanceShift(
  shift: ShiftSnapshot,
  dtSec: number,
  random: Random,
  settings: ShiftSettings,
): ShiftSnapshot {
  const clock = tick(shift.clock, dtSec)
  if (clock === shift.clock) return shift
  // While the wind blows, each vehicle rides its windy streets (legs already started keep their timing). When a
  // street closes, whoever was going through it finds another way.
  const conditions = streetConditionsAt(settings, shift.clock.elapsedSec, calmMapOf(shift.map).network.streets)
  const map = mapWith(shift.map, conditions, windPctOf)
  const closed = conditions?.closed
  const riders = map !== shift.map && closed && closed.size > 0 ? shift.riders.map((rider) => rerouteAround(map, rider, closed)) : shift.riders
  // Seconds of play that really passed: 0 in pause, double at 2x, cut at the end of the shift.
  const gameDtSec = clock.elapsedSec - shift.clock.elapsedSec
  const fleet = advanceFleet(
    map,
    riders,
    shift.orderQueue.orders,
    gameDtSec,
    shift.clock.elapsedSec,
    movementAt(settings, shift.clock.elapsedSec),
  )
  // Deliveries in this step happen before cancellations, so a rider arriving just in time still counts.
  const expired = cancelExpired(fleet.orders, fleet.riders, clock.elapsedSec, settings.cancelAfterSec)
  // The closing hour: what nobody picked up yet is cancelled; food already on its way is still delivered.
  const after = clock.finished ? closeShift(expired.orders, expired.riders, clock.elapsedSec) : expired
  const kept =
    after.orders === shift.orderQueue.orders ? shift.orderQueue : { ...shift.orderQueue, orders: [...after.orders] }
  // While closing no orders come in; the shift is finished once the last food on its way arrives.
  const orderQueue = clock.closing
    ? kept
    : spawnBulkOrders(spawnOrders(kept, clock.elapsedSec, map, random, settings.orders), clock.elapsedSec, map, random, settings.orders, settings.events, eventKinds)
  const onTheWay = hasFoodOnTheWay(after.orders)
  const nextClock =
    clock.finished && onTheWay
      ? startClosing(clock, settings.closingSpeed ?? clock.speed)
      : clock.closing && !onTheWay
        ? finishClosing(clock)
        : clock
  return { ...shift, map, clock: nextClock, riders: after.riders, orderQueue }
}

/**
 * Gives one or more orders (of one restaurant, or of a few close together) to a rider and starts the trip,
 * delivering them in the order given. Undefined when the orders or the rider can't go together (busy, over
 * capacity, restaurants too far apart…).
 */
export function dispatchOrders(
  map: CityMap,
  orderQueue: OrderQueue,
  riders: readonly Rider[],
  orderIds: readonly string[],
  riderId: string,
  rechargeSec = RECHARGE_SEC,
): { orderQueue: OrderQueue; riders: readonly Rider[] } | undefined {
  const rider = riders.find((candidate) => candidate.id === riderId)
  const refused = refuseForBattery(map, orderQueue, riders, orderIds, riderId, rechargeSec)
  if (refused) return refused
  const result = assignOrders(orderQueue.orders, riders, orderIds, riderId, rider ? capacityOf(rider.vehicle) : 1, (trip) => canShareTrip(map, trip))
  if (!result.ok) return undefined
  return {
    orderQueue: { ...orderQueue, orders: result.orders },
    riders: result.riders.map((candidate) => (candidate.id === riderId ? startTrip(map, candidate, result.orders) : candidate)),
  }
}

/**
 * A free rider without battery enough for the whole trip can't take it: the orders stay where they were and the
 * rider goes back to base to recharge. Undefined when the battery is enough (or the rider has none).
 */
function refuseForBattery(
  map: CityMap,
  orderQueue: OrderQueue,
  riders: readonly Rider[],
  orderIds: readonly string[],
  riderId: string,
  rechargeSec: number,
): { orderQueue: OrderQueue; riders: readonly Rider[] } | undefined {
  const rider = riders.find((candidate) => candidate.id === riderId)
  if (!rider || rider.status !== 'idle' || rider.batteryM === undefined) return undefined
  const trip = orderIds.flatMap((id) => orderQueue.orders.find((order) => order.id === id) ?? [])
  if (trip.length !== orderIds.length || hasBatteryFor(rider, tripMeters(map, rider, trip))) return undefined
  return {
    orderQueue,
    riders: riders.map((candidate) => (candidate.id === riderId ? sendToCharge(map, candidate, rechargeSec) : candidate)),
  }
}

/** Gives an order to a rider and starts the trip. Undefined when the order or the rider can't take it. */
export function dispatchOrder(
  map: CityMap,
  orderQueue: OrderQueue,
  riders: readonly Rider[],
  orderId: string,
  riderId: string,
): { orderQueue: OrderQueue; riders: readonly Rider[] } | undefined {
  return dispatchOrders(map, orderQueue, riders, [orderId], riderId)
}

/**
 * Takes an order from the rider who was going to pick it up and gives it to another free rider, who starts the
 * trip. The order loses `penaltySec` of its deadline. Undefined when it can't be done.
 */
export function reassignAndStart(
  map: CityMap,
  orderQueue: OrderQueue,
  riders: readonly Rider[],
  orderId: string,
  toRiderId: string,
  penaltySec: number,
  nowSec: number,
  rechargeSec = RECHARGE_SEC,
): { orderQueue: OrderQueue; riders: readonly Rider[] } | undefined {
  const to = riders.find((candidate) => candidate.id === toRiderId)
  const refused = refuseForBattery(map, orderQueue, riders, [orderId], toRiderId, rechargeSec)
  if (refused) return refused
  const result = reassignOrder(orderQueue.orders, riders, orderId, toRiderId, penaltySec, nowSec, to ? capacityOf(to.vehicle) : 1)
  if (!result.ok) return undefined
  return {
    orderQueue: { ...orderQueue, orders: result.orders },
    riders: result.riders.map((candidate) => (candidate.id === toRiderId ? startTrip(map, candidate, result.orders) : candidate)),
  }
}
