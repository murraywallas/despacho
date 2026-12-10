import { beforeEach, describe, expect, test } from 'vitest'
import { badDaysLeft, closeDay, startFreePlay, type DayEnd, type FreePlayState } from '../../src/game/freePlay'
import { freePlay } from '../../src/game/freePlayBalance'
import { bestDaysWith, daysSurvived, runSummary } from '../../src/game/freePlayRecord'
import type { Order } from '../../src/game/orders'
import { useFreePlayStore } from '../../src/store/freePlayStore'

const order = (id: number, delivered: boolean): Order => ({
  id: `o${id}`,
  number: id,
  restaurantId: 'r1',
  customer: 6,
  createdAtSec: 0,
  readyAtSec: 10,
  deadlineAtSec: 200,
  ...(delivered
    ? { status: 'delivered', riderId: 'rider1', pickedUpAtSec: 10, deliveredAtSec: 20 }
    : { status: 'cancelled', cancelledAtSec: 180 }),
})
const goodDay: DayEnd = { orders: [order(1, true), order(2, true)], riders: [{ id: 'rider1', number: 1 }] }
const badDay: DayEnd = { orders: [order(1, false)], riders: [] }

/** Plays these days one after the other. */
const play = (days: readonly DayEnd[], run: FreePlayState = startFreePlay(1)) => days.reduce((state, day) => closeDay(state, day), run)

describe('cierre de la central', () => {
  test('un día bueno corta la racha de días malos', () => {
    const run = play([badDay, badDay, goodDay])
    expect(run.badDays).toBe(0)
    expect(badDaysLeft(run)).toBe(freePlay.badDaysToClose)
  })

  test('la central cierra justo al llegar al máximo de días malos seguidos, no antes', () => {
    const almost = play(Array(freePlay.badDaysToClose - 1).fill(badDay))
    expect(almost.closed).toBe(false)
    expect(badDaysLeft(almost)).toBe(1)
    const closed = closeDay(almost, badDay)
    expect(closed.closed).toBe(true)
    expect(badDaysLeft(closed)).toBe(0)
  })
})

describe('fin de partida y récord', () => {
  test('el resumen cuenta los días jugados, los pedidos entregados, la plata y los barrios', () => {
    const run = play([goodDay, goodDay, badDay])
    expect(runSummary(run)).toEqual({ days: 3, delivered: 4, moneyKr: run.moneyKr, neighborhoods: 1 })
    expect(daysSurvived(startFreePlay(1))).toBe(0)
  })

  test('el récord se queda con la partida que más días aguantó', () => {
    expect(bestDaysWith(0, play([badDay, badDay]))).toBe(2)
    expect(bestDaysWith(5, play([badDay, badDay]))).toBe(5)
    expect(bestDaysWith(2, play([goodDay, goodDay, goodDay]))).toBe(3)
  })
})

describe('el récord guardado', () => {
  beforeEach(() => useFreePlayStore.setState({ run: null, bestDays: 0 }))

  test('cada día terminado lo sube, y una partida nueva más corta no lo baja', () => {
    const store = useFreePlayStore.getState()
    store.newRun()
    for (let day = 0; day < freePlay.badDaysToClose; day++) useFreePlayStore.getState().finishDay(badDay)
    expect(useFreePlayStore.getState().run?.closed).toBe(true)
    expect(useFreePlayStore.getState().bestDays).toBe(freePlay.badDaysToClose)

    // Cerrada, ya no se juega: otro día no cuenta.
    useFreePlayStore.getState().finishDay(goodDay)
    expect(useFreePlayStore.getState().run?.history).toHaveLength(freePlay.badDaysToClose)

    useFreePlayStore.getState().newRun()
    useFreePlayStore.getState().finishDay(goodDay)
    expect(useFreePlayStore.getState().run?.day).toBe(2)
    expect(useFreePlayStore.getState().bestDays).toBe(freePlay.badDaysToClose)
  })
})
