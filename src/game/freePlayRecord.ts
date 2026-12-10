/**
 * The end of a free play run and the record (#161): how long the dispatch center lasted, and the best run so far,
 * which is the one that lasted the most days. Pure.
 */
import type { FreePlayState } from './freePlay'

/** What the run leaves when the dispatch center closes (or so far). */
export interface RunSummary {
  /** Days played, the bad ones too. */
  readonly days: number
  /** Orders delivered in every day. */
  readonly delivered: number
  readonly moneyKr: number
  readonly neighborhoods: number
}

/** Days the run lasted: every day played to its end. */
export const daysSurvived = (run: Pick<FreePlayState, 'history'>): number => run.history.length

export function runSummary(run: FreePlayState): RunSummary {
  return {
    days: daysSurvived(run),
    delivered: run.history.reduce((sum, day) => sum + day.delivered, 0),
    moneyKr: run.moneyKr,
    neighborhoods: run.neighborhoods.length,
  }
}

/** The record after this run: the most days any run lasted. */
export function bestDaysWith(best: number, run: Pick<FreePlayState, 'history'>): number {
  return Math.max(best, daysSurvived(run))
}
