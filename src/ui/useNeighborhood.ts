import { playAreaOf } from '../game/levels'
import { areaKey } from '../game/neighborhoods'
import { useShiftStore } from '../store/shiftStore'

/** The neighborhood of the shift being played (in free play, the first one opened). */
export function useNeighborhood(): string {
  return useShiftStore((state) => state.neighborhood)
}

/**
 * Where the shift is played, as one text (areaKey): its neighborhood, or every open neighborhood of free play.
 * Customers' addresses come from all of them.
 */
export function useArea(): string {
  return useShiftStore((state) => areaKey(playAreaOf(state.balance, state.neighborhood)))
}
