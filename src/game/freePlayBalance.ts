/**
 * The free play rules (Libre tab of the balance spreadsheet, group freePlay of data/balance.json), checked when the
 * game loads: a missing rule names its key instead of breaking a shift later.
 */
import data from '../../data/balance.json'

/** Free play (Libre tab): a run of days on a city that grows neighborhood by neighborhood. */
export interface FreePlayBalance {
  /** Neighborhood the run starts in (Barrios id). */
  readonly startNeighborhood: string
  readonly startingKr: number
  /** One rider per vehicle, comma-separated (Vehículos ids). */
  readonly startingFleet: string
  readonly startRestaurants: number
  /** Real seconds of a day (one shift). */
  readonly dayDurationSec: number
  readonly dayStartHour: number
  /** The kitchen closes this many seconds before the end of the day. */
  readonly lastOrderBeforeEndSec: number
  /** Seconds between orders on day 1. */
  readonly startSpawnIntervalSec: number
  /** Change of that interval each day, as a share (−0.06 = 6 % closer together). */
  readonly spawnIntervalStepPct: number
  /** The interval never gets shorter than this. */
  readonly minSpawnIntervalSec: number
  readonly deadlineSec: number
  /** New restaurants each day, among the open neighborhoods. */
  readonly restaurantsPerDay: number
  readonly maxRestaurantsPerNeighborhood: number
  /** Restaurants a neighborhood opens with when it is bought. */
  readonly newNeighborhoodRestaurants: number
  /** Price of the first neighborhood bought… */
  readonly neighborhoodBaseKr: number
  /** …plus this for each one already bought. */
  readonly neighborhoodStepKr: number
  readonly maxRiders: number
  /** First day with events. */
  readonly eventsFromDay: number
  /** Every this many days, one more event a day. */
  readonly daysPerExtraEvent: number
  readonly maxEventsPerDay: number
  /** A day is bad when its average stars stay below this. */
  readonly badDayBelow: number
  /** Bad days in a row that close the dispatch center. */
  readonly badDaysToClose: number
}

const FREE_PLAY_KEYS: readonly (keyof FreePlayBalance)[] = [
  'startNeighborhood', 'startingKr', 'startingFleet', 'startRestaurants', 'dayDurationSec', 'dayStartHour',
  'lastOrderBeforeEndSec', 'startSpawnIntervalSec', 'spawnIntervalStepPct', 'minSpawnIntervalSec', 'deadlineSec',
  'restaurantsPerDay', 'maxRestaurantsPerNeighborhood', 'newNeighborhoodRestaurants', 'neighborhoodBaseKr',
  'neighborhoodStepKr', 'maxRiders', 'eventsFromDay', 'daysPerExtraEvent', 'maxEventsPerDay', 'badDayBelow',
  'badDaysToClose',
]

/** The Libre tab's rules; throws naming every key the tab is missing. */
export function freePlayFrom(raw: Partial<Record<string, unknown>> | undefined): FreePlayBalance {
  const missing = FREE_PLAY_KEYS.filter((key) => raw?.[key] === undefined)
  if (missing.length > 0) {
    throw new Error(`Faltan reglas en la pestaña Libre de la planilla: ${missing.map((key) => `freePlay.${key}`).join(', ')}.`)
  }
  return raw as unknown as FreePlayBalance
}

export const freePlay: FreePlayBalance = freePlayFrom((data as { freePlay?: Record<string, unknown> }).freePlay)
