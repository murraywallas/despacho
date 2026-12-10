import { dayBalance } from '../game/freePlay'
import { useFreePlayStore } from '../store/freePlayStore'
import { useScreenStore } from '../store/screenStore'
import { useShiftStore } from '../store/shiftStore'

/** Goes out to the day the run is on: its rules, on the streets of the first neighborhood, with each rider's experience. */
export function playFreeDay(): void {
  const run = useFreePlayStore.getState().run
  if (!run || run.closed) return
  useShiftStore.getState().startFreeDay(run.day, dayBalance(run), run.neighborhoods[0], run.xp)
  useScreenStore.getState().showShift()
}
