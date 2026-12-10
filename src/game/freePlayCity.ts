/**
 * Free play's city: which neighborhoods are open, which can be bought between days and what one costs (#160).
 * A neighborhood can be bought when it has streets in the game and shares a border with an open one. Pure.
 */
import { neighborhoods } from './balance'
import { neighborhoodPriceKr, type FreePlayState } from './freePlay'
import { freePlay, type FreePlayBalance } from './freePlayBalance'
import { areNeighbors, STREETS } from './neighborhoods'

/**
 * How a neighborhood of the Barrios tab stands in a run: open; for sale (a neighbor of an open one); with streets
 * but not next to an open one yet; or without streets in the game ("coming soon").
 */
export type NeighborhoodStatus = 'open' | 'forSale' | 'notNeighbor' | 'soon'

export function neighborhoodStatusOf(run: Pick<FreePlayState, 'neighborhoods'>, id: string): NeighborhoodStatus {
  if (run.neighborhoods.includes(id)) return 'open'
  if (!STREETS[id]) return 'soon'
  return run.neighborhoods.some((open) => STREETS[open] && areNeighbors(open, id)) ? 'forSale' : 'notNeighbor'
}

/** The neighborhoods of the city map: those with streets, and those with a middle to show them as coming soon. */
export function cityNeighborhoods(rows = neighborhoods): string[] {
  return Object.keys(rows)
    .filter((id) => STREETS[id] || (rows[id].centerLat !== undefined && rows[id].centerLon !== undefined))
    .sort((a, b) => rows[a].order - rows[b].order)
}

/** Neighborhoods that can be bought now (money aside), in the order of the Barrios tab. */
export function neighborhoodsForSale(run: Pick<FreePlayState, 'neighborhoods'>): string[] {
  return cityNeighborhoods().filter((id) => neighborhoodStatusOf(run, id) === 'forSale')
}

/** Money missing to buy the next neighborhood (0 when there is enough). */
export function missingKrForNeighborhood(run: Pick<FreePlayState, 'neighborhoods' | 'moneyKr'>, rules: FreePlayBalance = freePlay): number {
  return Math.max(0, neighborhoodPriceKr(run, rules) - run.moneyKr)
}

/** Whether this neighborhood can be bought now: for sale, with enough money, in a run still open. */
export function canBuyNeighborhood(run: FreePlayState, id: string, rules: FreePlayBalance = freePlay): boolean {
  return !run.closed && neighborhoodStatusOf(run, id) === 'forSale' && missingKrForNeighborhood(run, rules) === 0
}

/**
 * Buys a neighborhood: pays its price and opens it with its first restaurants, so tomorrow's orders also come from
 * there. Unchanged when it can't be bought.
 */
export function buyNeighborhood(run: FreePlayState, id: string, rules: FreePlayBalance = freePlay): FreePlayState {
  if (!canBuyNeighborhood(run, id, rules)) return run
  return {
    ...run,
    moneyKr: run.moneyKr - neighborhoodPriceKr(run, rules),
    neighborhoods: [...run.neighborhoods, id],
    restaurants: { ...run.restaurants, [id]: rules.newNeighborhoodRestaurants },
  }
}
