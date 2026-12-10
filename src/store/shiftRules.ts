/**
 * The rules of the shift being played (a level, the prototype or a day of free play) and its random stream. The
 * shift store builds every new shift here; the map and the riders read the speeds and closed streets from here.
 */
import { prototype, type PrototypeBalance } from '../game/balance'
import { createAreaShift, playAreaOf, withFleet } from '../game/levels'
import type { Speeds } from '../game/movement'
import type { OrderSettings } from '../game/orders'
import type { Random } from '../game/random'
import { movementAt, shiftSettingsFrom, streetConditionsAt, type ShiftSettings } from '../game/shift'
import type { ShiftEvent } from '../game/shiftEvents'
import type { StreetGraphFile } from '../game/streetGraph'

/** What a shift is built from: a level (null is the prototype shift) or a day of free play. */
export interface ShiftSource {
  /** Level being played (a row of the Niveles tab); null in the prototype shift and in free play. */
  readonly levelId: string | null
  /** Day of free play being played; null in a level. */
  readonly freeDay: number | null
  /** The rules of the shift, before the garage's fleet. */
  readonly balance: PrototypeBalance
  /**
   * Neighborhood whose streets the shift is played on. In free play, the first one opened: the day is played on
   * every open neighborhood joined (balance.restaurants.byNeighborhood).
   */
  readonly neighborhood: string
}

/** The prototype's rules. Vehicle speeds are the same in every level, so the interface reads them from here. */
export const settings = shiftSettingsFrom(prototype)
export const orderSettings: OrderSettings = settings.orders

// The rules of the shift being played (orders, deadlines, events): they change with every new shift.
let current: ShiftSettings = settings
// The random stream of the current shift (orders keep drawing from it as they appear).
let random: Random

/** The rules of the shift being played. */
export const currentSettings = (): ShiftSettings => current
/** The random stream of the shift being played. */
export const currentRandom = (): Random => random

/** A fresh shift from its source, with the garage's fleet (or the source's own) and each rider's experience. */
export function buildShift(source: ShiftSource, fleet: readonly string[] | null, xp: readonly number[]) {
  current = shiftSettingsFrom(source.balance)
  const balance = withFleet(source.balance, fleet ?? undefined)
  const fresh = createAreaShift(balance, balance.seed, playAreaOf(balance, source.neighborhood), xp)
  random = fresh.random
  return fresh.shift
}

/** Vehicle speeds at this second of the shift being played, with its events (rain slows them down). */
export function speedsAt(nowSec: number): Speeds {
  return movementAt(current, nowSec).metersPerSec
}

/** Streets closed right now in the shift being played (marathon), if any. */
export function closedStretchesAt(nowSec: number, streets: StreetGraphFile): ReadonlySet<string> | undefined {
  return streetConditionsAt(current, nowSec, streets)?.closed
}

/** Events of the shift being played (rain…), with when each one starts and ends. */
export function levelEvents(): readonly ShiftEvent[] {
  return current.events
}
