import { useShiftStore } from '../store/shiftStore'

/** The neighborhood of the shift being played. */
export function useNeighborhood(): string {
  return useShiftStore((state) => state.neighborhood)
}
