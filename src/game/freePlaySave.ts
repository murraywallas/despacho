/**
 * The saved free play run, kept apart from the levels' save. Anything odd in it (a missing field, a wrong type, a
 * neighborhood or vehicle the game doesn't have) drops the run instead of breaking the game. Pure: the browser
 * storage lives in src/store.
 */
import { neighborhoods, vehicles } from './balance'
import type { DayRecord, FreePlayState } from './freePlay'
import { isConnectedArea, STREETS } from './neighborhoods'

/** Version of the free play save. Raise it when the shape changes. */
export const FREE_PLAY_SAVE_VERSION = 1

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const isCount = (value: unknown): value is number => isNumber(value) && value >= 0 && Number.isInteger(value)

function cleanHistory(value: unknown): DayRecord[] {
  if (!Array.isArray(value)) return []
  return value.filter(
    (day): day is DayRecord =>
      isRecord(day) &&
      isCount(day.day) &&
      isNumber(day.average) &&
      isNumber(day.profitKr) &&
      isCount(day.delivered) &&
      isCount(day.cancelled),
  )
}

function cleanRestaurants(value: unknown, open: readonly string[]): Record<string, number> | undefined {
  if (!isRecord(value)) return undefined
  const restaurants: Record<string, number> = {}
  for (const id of open) {
    const count = value[id]
    if (!isCount(count)) return undefined
    restaurants[id] = count
  }
  return restaurants
}

/** A run as the game can use it, or undefined when the save isn't one. */
export function cleanRun(raw: unknown): FreePlayState | undefined {
  if (!isRecord(raw)) return undefined
  const { day, seed, moneyKr, neighborhoods: open, fleet, xp, badDays, closed } = raw
  if (!isCount(day) || day < 1 || !isNumber(seed) || !isNumber(moneyKr) || !isCount(badDays)) return undefined
  if (typeof closed !== 'boolean') return undefined
  if (!Array.isArray(open) || open.length === 0 || new Set(open).size !== open.length) return undefined
  // Open neighborhoods have streets and touch each other: the day is played on all of them joined.
  if (!open.every((id) => typeof id === 'string' && neighborhoods[id] && STREETS[id]) || !isConnectedArea(open as string[])) return undefined
  if (!Array.isArray(fleet) || fleet.length === 0 || !fleet.every((vehicle) => typeof vehicle === 'string' && vehicles[vehicle])) {
    return undefined
  }
  const restaurants = cleanRestaurants(raw.restaurants, open as string[])
  if (!restaurants) return undefined
  const points = Array.isArray(xp) ? xp : []
  return {
    day,
    seed,
    moneyKr,
    neighborhoods: open as string[],
    restaurants,
    fleet: fleet as string[],
    xp: (fleet as string[]).map((_, place) => (isNumber(points[place]) && points[place] > 0 ? points[place] : 0)),
    badDays,
    closed,
    history: cleanHistory(raw.history),
  }
}
