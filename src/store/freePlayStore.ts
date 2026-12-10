import { create } from 'zustand'
import { persist, type PersistStorage } from 'zustand/middleware'
import { closeDay, startFreePlay, type DayEnd, type FreePlayState } from '../game/freePlay'
import { hireFreeRider, setRiderVehicle } from '../game/freePlayGarage'
import { buyNeighborhood } from '../game/freePlayCity'
import { bestDaysWith } from '../game/freePlayRecord'
import { cleanRun, FREE_PLAY_SAVE_VERSION } from '../game/freePlaySave'
import { browserStorage } from './safeStorage'

interface SavedFreePlay {
  /** The run being played; null before the first one. */
  readonly run: FreePlayState | null
  /** Record: the most days a run lasted (0 before the first day ends). */
  readonly bestDays: number
}

interface FreePlayStore extends SavedFreePlay {
  /** "Partida nueva": day 1 of a new run, with a seed of its own. */
  newRun: () => void
  /** A day finished: its money, experience and tomorrow's restaurants go into the run. */
  finishDay: (end: DayEnd) => void
  hire: () => void
  /** Puts one rider (by place, 0 = rider 1) on another vehicle. */
  setVehicle: (place: number, vehicle: string) => void
  /** Buys a neighborhood next to an open one: it opens tomorrow with its first restaurants. */
  buy: (neighborhood: string) => void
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
      bestDays: 0,
      newRun: () => set({ run: startFreePlay(Math.floor(Math.random() * SEEDS)) }),
      finishDay: (end) =>
        set((state) => {
          if (!state.run || state.run.closed) return state
          const run = closeDay(state.run, end)
          return { run, bestDays: bestDaysWith(state.bestDays, run) }
        }),
      hire: () => set((state) => (state.run ? { run: hireFreeRider(state.run) } : state)),
      setVehicle: (place, vehicle) => set((state) => (state.run ? { run: setRiderVehicle(state.run, place, vehicle) } : state)),
      buy: (neighborhood) => set((state) => (state.run ? { run: buyNeighborhood(state.run, neighborhood) } : state)),
    }),
    {
      name: 'despacho-free-play',
      version: FREE_PLAY_SAVE_VERSION,
      storage: browserStorage as PersistStorage<SavedFreePlay>,
      partialize: (state): SavedFreePlay => ({ run: state.run, bestDays: state.bestDays }),
      // Whatever comes from the browser is checked before the game uses it: a broken run is dropped.
      merge: (persisted, current) => {
        const saved = persisted as Partial<SavedFreePlay> | undefined
        const best = saved?.bestDays
        return {
          ...current,
          run: cleanRun(saved?.run) ?? null,
          bestDays: typeof best === 'number' && Number.isInteger(best) && best > 0 ? best : 0,
        }
      },
    },
  ),
)
