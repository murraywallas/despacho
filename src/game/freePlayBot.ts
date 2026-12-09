/**
 * Free play played by a bot, day after day, to measure its balance (#158): stars and money of each day, and when the
 * dispatch center closes. It doesn't hire riders or buy neighborhoods yet (that comes with the garage of free play).
 * It doesn't appear in the game. Pure.
 */
import { autoplay, type AutoplayOptions, type Bot } from './autoplay'
import { closeDay, dayBalance, restaurantCount, startFreePlay, type DayRules, type FreePlayState } from './freePlay'
import { freePlay } from './freePlayBalance'
import { shiftSettingsFrom } from './shift'

export interface DayReport {
  readonly day: number
  readonly stars: number
  /** Money after closing the day. */
  readonly moneyKr: number
  readonly orders: number
  readonly delivered: number
  readonly restaurants: number
  readonly spawnIntervalSec: number
  /** Kinds of the day's events (rain, wind…). */
  readonly events: readonly string[]
}

export interface FreePlayReport {
  readonly state: FreePlayState
  readonly days: readonly DayReport[]
}

const PLAYER: Omit<AutoplayOptions, 'xp'> = { reactionSec: 3, picksPerLook: 1, stepSec: 0.25 }

/** Plays up to `days` days of a run with this bot, or until the dispatch center closes. */
export function playFreePlay(seed: number, days: number, bot: Bot, options: DayRules = {}): FreePlayReport {
  const rules = options.rules ?? freePlay
  let state = startFreePlay(seed, rules)
  const reports: DayReport[] = []
  while (reports.length < days && !state.closed) {
    const balance = dayBalance(state, rules)
    // One neighborhood for now: the joined streets of several come with the city of free play (#157).
    const end = autoplay(balance, shiftSettingsFrom(balance), balance.seed, bot, { ...PLAYER, xp: state.xp }, state.neighborhoods[0])
    const before = state
    state = closeDay(state, { orders: end.orderQueue.orders, riders: end.riders }, options)
    const record = state.history[state.history.length - 1]
    reports.push({
      day: before.day,
      stars: record.average,
      moneyKr: state.moneyKr,
      orders: end.orderQueue.orders.length,
      delivered: record.delivered,
      restaurants: restaurantCount(before),
      spawnIntervalSec: balance.orders.spawnIntervalSec,
      events: (balance.events ?? []).map((event) => event.event),
    })
  }
  return { state, days: reports }
}
