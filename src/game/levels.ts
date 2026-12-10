/**
 * The levels of a neighborhood and the player's progress through them: which ones are open, the best stars of
 * each, and what the briefing tells before a shift. Pure.
 */
import { experience, fleetOf, levelBalance, levelIds, levels, prototype, type PrototypeBalance } from './balance'
import { levelOf, speedBonusOf, type ExperienceRules } from './experience'
import type { RestaurantCluster, RestaurantGroup } from './cityMap'
import { areaOf, bikeNetworkOfArea, DEFAULT_NEIGHBORHOOD, networkOfArea, nodesOfNeighborhood, ZONES } from './neighborhoods'
import { spawnIntervalAt, type OrderSettings } from './orders'
import { createShift } from './shift'

/** Best average stars reached in each level, by level id. A level never finished is missing. */
export type Progress = Readonly<Record<string, number>>

/** The rules of a level; null is the prototype shift of the Reglas tab (the one the rule tests play). */
export function balanceFor(levelId: string | null, base: PrototypeBalance = prototype): PrototypeBalance {
  const level = levelId === null ? undefined : levels[levelId]
  return level ? levelBalance(base, level) : base
}

/** The level after this one, if any. */
export function nextLevel(levelIds: readonly string[], levelId: string): string | undefined {
  const index = levelIds.indexOf(levelId)
  return index < 0 ? undefined : levelIds[index + 1]
}

/**
 * Average of the best stars in a neighborhood's levels. A level never played counts as zero, so the average only
 * gets there by playing them all (and playing more never lowers it: progress keeps the best of each).
 */
export function neighborhoodAverage(progress: Progress, neighborhood: string, ids: readonly string[] = levelIds): number {
  const own = levelsOf(neighborhood, ids)
  if (own.length === 0) return 0
  return own.reduce((sum, id) => sum + (progress[id] ?? 0), 0) / own.length
}

/** The first neighborhood is always open; each next one opens with enough average stars in the one before. */
export function isNeighborhoodOpen(
  ids: readonly string[],
  progress: Progress,
  neighborhood: string,
  unlockAvgRating: number,
): boolean {
  const order = levelNeighborhoods(ids)
  const index = order.indexOf(neighborhood)
  if (index < 0) return false
  if (index === 0) return true
  return neighborhoodAverage(progress, order[index - 1], ids) >= unlockAvgRating
}

/**
 * The first level of a neighborhood opens with the neighborhood; each next one opens with enough stars in the one
 * before it.
 */
export function isUnlocked(
  ids: readonly string[],
  progress: Progress,
  levelId: string,
  unlockAvgRating: number,
): boolean {
  if (!ids.includes(levelId)) return false
  const neighborhood = neighborhoodOf(levelId)
  if (!isNeighborhoodOpen(ids, progress, neighborhood, unlockAvgRating)) return false
  const own = levelsOf(neighborhood, ids)
  const index = own.indexOf(levelId)
  return index === 0 || (progress[own[index - 1]] ?? 0) >= unlockAvgRating
}

/** What winning a level would open next: a level, or a neighborhood. */
export type NextToOpen = { readonly kind: 'level' | 'neighborhood'; readonly id: string }

/**
 * What is still closed right after this level: the next level of its neighborhood or, after the last one, the next
 * neighborhood. Undefined when that is already open, or there is nothing after it.
 */
export function nextToOpen(
  ids: readonly string[],
  progress: Progress,
  levelId: string,
  unlockAvgRating: number,
): NextToOpen | undefined {
  const neighborhood = neighborhoodOf(levelId)
  const own = levelsOf(neighborhood, ids)
  const following = own[own.indexOf(levelId) + 1]
  if (following) return isUnlocked(ids, progress, following, unlockAvgRating) ? undefined : { kind: 'level', id: following }
  const order = levelNeighborhoods(ids)
  const nextArea = order[order.indexOf(neighborhood) + 1]
  if (!nextArea || isNeighborhoodOpen(ids, progress, nextArea, unlockAvgRating)) return undefined
  return { kind: 'neighborhood', id: nextArea }
}

/** Keeps the best result of each level. Returns the same progress when the new result is not better. */
export function recordResult(progress: Progress, levelId: string, average: number): Progress {
  const best = progress[levelId]
  if (best !== undefined && best >= average) return progress
  return { ...progress, [levelId]: average }
}

/** How many orders the shift will bring (the kitchen closes at lastSpawnBeforeSec). */
export function expectedOrders(settings: OrderSettings): number {
  let count = 0
  for (let atSec = spawnIntervalAt(settings, 0); atSec < settings.lastSpawnBeforeSec; atSec += spawnIntervalAt(settings, atSec)) {
    count++
  }
  return count
}

export interface Briefing {
  /** One vehicle id per rider. */
  readonly fleet: readonly string[]
  readonly orders: number
  readonly deadlineSec: number
  /** Seconds of the shift when the rush starts and ends, if there is one. */
  readonly peak?: { readonly fromSec: number; readonly toSec: number }
}

/** What the player is told before the shift starts. */
export function briefingOf(balance: PrototypeBalance, settings: OrderSettings): Briefing {
  const peak = settings.peak
  return {
    fleet: fleetOf(balance),
    orders: expectedOrders(settings),
    deadlineSec: settings.deadlineSec,
    ...(peak ? { peak: { fromSec: peak.fromSec, toSec: peak.toSec } } : {}),
  }
}

/** Neighborhood a level plays in; the prototype plays in the first one. */
export function neighborhoodOf(levelId: string | null): string {
  const level = levelId === null ? undefined : levels[levelId]
  return level?.neighborhood ?? DEFAULT_NEIGHBORHOOD
}

/** Where a level packs restaurants together, if it does. */
export function clusterOf(balance: PrototypeBalance): RestaurantCluster | undefined {
  const { zone, zoneRestaurants, zoneRadiusM } = balance.restaurants
  if (!zone || !zoneRestaurants || !zoneRadiusM) return undefined
  const center = ZONES[zone]
  if (!center) throw new Error(`La zona ${zone} de la hoja Niveles no está en neighborhoods.ts.`)
  return { center, radiusM: zoneRadiusM, count: zoneRestaurants }
}

/**
 * Where a shift is played: the neighborhoods with restaurants of free play (restaurants.byNeighborhood), or else
 * the one neighborhood given.
 */
export function playAreaOf(balance: PrototypeBalance, neighborhood: string): string[] {
  const open = Object.keys(balance.restaurants.byNeighborhood ?? {})
  return areaOf(open.length > 0 ? open : neighborhood)
}

/** Free play: each open neighborhood's restaurants, on its own crossings of the area. */
function groupsOf(balance: PrototypeBalance, area: string | readonly string[]): RestaurantGroup[] | undefined {
  const counts = balance.restaurants.byNeighborhood
  if (!counts) return undefined
  return areaOf(area)
    .filter((id) => (counts[id] ?? 0) > 0)
    .map((id) => ({ neighborhood: id, count: counts[id], nodes: nodesOfNeighborhood(area, id) }))
}

/**
 * A fresh shift with these rules and seed, on the streets of a neighborhood (or of several neighbors joined). With
 * restaurants.byNeighborhood (free play), each neighborhood's restaurants stand inside it.
 */
export function createAreaShift(
  balance: PrototypeBalance,
  seed: number,
  area: string | readonly string[],
  xp: readonly number[] = [],
): ReturnType<typeof createShift> {
  return createShift(
    balance,
    seed,
    bikeNetworkOfArea(area),
    (vehicle) => networkOfArea(area, vehicle),
    clusterOf(balance),
    skillsFrom(xp),
    groupsOf(balance, area),
  )
}

/** Each rider's level and speed bonus, from the experience of each place (rider 1 is place 0). */
export function skillsFrom(xp: readonly number[], rules: ExperienceRules = experience) {
  return (place: number) => {
    const level = levelOf(xp[place] ?? 0, rules)
    return { level, speedBonus: speedBonusOf(level, rules) }
  }
}

/** The rules of a level with the fleet chosen in the garage instead of the suggested one. */
export function withFleet(balance: PrototypeBalance, fleet: readonly string[] | undefined): PrototypeBalance {
  return fleet ? { ...balance, riders: { ...balance.riders, fleet: fleet.join(', ') } } : balance
}

/** A fresh shift of a level, on its neighborhood's streets, with the garage's fleet or the suggested one. */
export function createLevelShift(
  levelId: string | null,
  fleet?: readonly string[],
  xp: readonly number[] = [],
): ReturnType<typeof createShift> {
  const balance = withFleet(balanceFor(levelId), fleet)
  return createAreaShift(balance, balance.seed, neighborhoodOf(levelId), xp)
}

/** Neighborhoods with levels, in the order they are played. */
export function levelNeighborhoods(ids: readonly string[] = levelIds): string[] {
  return [...new Set(ids.map((id) => neighborhoodOf(id)))]
}

/** The levels of a neighborhood, in order. */
export function levelsOf(neighborhood: string, ids: readonly string[] = levelIds): string[] {
  return ids.filter((id) => neighborhoodOf(id) === neighborhood)
}
