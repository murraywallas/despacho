import { create } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'
import { closeDay, startFreePlay, type DayEnd, type FreePlayState } from '../game/freePlay'
import { hireFreeRider, setRiderVehicle } from '../game/freePlayGarage'
import { cleanRun, FREE_PLAY_SAVE_VERSION } from '../game/freePlaySave'
import { browserStorage } from './safeStorage'

interface SavedFreePlay {
  /** The run being played; null before the first one. */
  readonly run: FreePlayState | null
}

interface FreePlayStore extends SavedFreePlay {
  /** "Partida nueva": day 1 of a new run, with a seed of its own. */
  newRun: () => void
  /** A day finished: its money, experience and tomorrow's restaurants go into the run. */
  finishDay: (end: DayEnd) => void
  hire: () => void
  /** Puts one rider (by place, 0 = rider 1) on another vehicle. */
  setVehicle: (place: number, vehicle: string) => void
}

/** Seeds of new runs: any whole number up to this one. */
const SEEDS = 1_000_000

/**
 * Free play, saved by itself in this browser: the levels' progress never touches it, and it never touches the
 * levels'. Reloading between days continues on the same day, with the same money and riders.
 */
export const useFreePlayStore = create<FreePlayStore>()(
  persist(
    (set) => ({
      run: null,
      newRun: () => set({ run: startFreePlay(Math.floor(Math.random() * SEEDS)) }),
      finishDay: (end) => set((state) => (state.run && !state.run.closed ? { run: closeDay(state.run, end) } : state)),
      hire: () => set((state) => (state.run ? { run: hireFreeRider(state.run) } : state)),
      setVehicle: (place, vehicle) => set((state) => (state.run ? { run: setRiderVehicle(state.run, place, vehicle) } : state)),
    }),
    {
      name: 'despacho-free-play',
      version: FREE_PLAY_SAVE_VERSION,
      storage: browserStorage as PersistStorage<SavedFreePlay>,
      partialize: (state): SavedFreePlay => ({ run: state.run }),
      // Whatever comes from the browser is checked before the game uses it: a broken run is dropped.
      merge: (persisted, current) => ({
        ...current,
        run: cleanRun((persisted as Partial<SavedFreePlay> | undefined)?.run) ?? null,
      }),
    },
  ),
)
