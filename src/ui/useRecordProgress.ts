import { useEffect } from 'react'
import { prototype } from '../game/balance'
import { averageRating } from '../game/rating'
import { useFreePlayStore } from '../store/freePlayStore'
import { useProgressStore } from '../store/progressStore'
import { useShiftStore } from '../store/shiftStore'
import { freeFleetOf, moneyOfShift } from './moneyOfShift'

/**
 * When a shift ends, saves what it won. A level's: its stars (the best of each level is kept), its profit and the
 * experience each rider earned. A day of free play: closes that day of the run, which is saved apart (#159).
 */
export function useRecordProgress(): void {
  useEffect(
    () =>
      useShiftStore.subscribe((state, previous) => {
        if (!state.clock.finished || previous.clock.finished) return
        if (state.freeDay !== null) {
          const free = useFreePlayStore.getState()
          // Only the day the run is on: a day played twice (or from an old tab) never counts twice.
          if (free.run?.day === state.freeDay) free.finishDay({ orders: state.orderQueue.orders, riders: state.riders })
          return
        }
        if (state.levelId === null) return
        const average = averageRating(state.orderQueue.orders, prototype.heat, prototype.rating)
        if (average !== undefined) useProgressStore.getState().record(state.levelId, average)
        useProgressStore.getState().earn(moneyOfShift(state.orderQueue.orders, state.riders, freeFleetOf(state.levelId)).profitKr)
        useProgressStore.getState().gainXp(state.riders, state.orderQueue.orders)
      }),
    [],
  )
}
