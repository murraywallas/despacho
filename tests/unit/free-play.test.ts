import { describe, expect, test } from 'vitest'
import type { ShiftEventBalance } from '../../src/game/balance'
import {
  badDaysLeft,
  closeDay,
  dayBalance,
  dayFleetOf,
  eventCountOf,
  eventsOfDay,
  growRestaurants,
  neighborhoodPriceKr,
  restaurantCount,
  spawnIntervalOf,
  startFreePlay,
  type FreePlayState,
} from '../../src/game/freePlay'
import { freePlay, freePlayFrom, type FreePlayBalance } from '../../src/game/freePlayBalance'
import { batchingBot } from '../../src/game/autoplay'
import { playFreePlay } from '../../src/game/freePlayBot'
import type { Order } from '../../src/game/orders'

// Rules written here, so the tests don't move when the Libre tab of the spreadsheet changes.
const rules: FreePlayBalance = {
  startNeighborhood: 'norrebro',
  startingKr: 700,
  startingFleet: 'bike, bike, skateboard',
  startRestaurants: 3,
  dayDurationSec: 420,
  dayStartHour: 18,
  lastOrderBeforeEndSec: 105,
  startSpawnIntervalSec: 24,
  spawnIntervalStepPct: -0.1,
  minSpawnIntervalSec: 10,
  deadlineSec: 180,
  restaurantsPerDay: 1,
  maxRestaurantsPerNeighborhood: 5,
  newNeighborhoodRestaurants: 2,
  neighborhoodBaseKr: 1500,
  neighborhoodStepKr: 750,
  maxRiders: 10,
  eventsFromDay: 3,
  daysPerExtraEvent: 3,
  maxEventsPerDay: 3,
  badDayBelow: 3,
  badDaysToClose: 3,
}

const order = (id: string, delivered: boolean): Order => ({
  id,
  number: Number(id.slice(1)),
  restaurantId: 'r1',
  customer: 6,
  createdAtSec: 0,
  readyAtSec: 10,
  deadlineAtSec: 200,
  ...(delivered
    ? { status: 'delivered', riderId: 'rider1', pickedUpAtSec: 10, deliveredAtSec: 20 }
    : { status: 'cancelled', cancelledAtSec: 180 }),
})

const goodDay = { orders: [order('o1', true), order('o2', true), order('o3', true)], riders: [{ id: 'rider1', number: 1 }] }
const badDay = { orders: [order('o1', false), order('o2', false)], riders: [{ id: 'rider1', number: 1 }] }

describe('modo libre: el comienzo', () => {
  test('arranca el día 1 en el barrio de inicio, con su plata, sus repartidores y sus restaurantes', () => {
    const state = startFreePlay(7, rules)
    expect(state).toMatchObject({
      day: 1,
      seed: 7,
      moneyKr: 700,
      neighborhoods: ['norrebro'],
      restaurants: { norrebro: 3 },
      fleet: ['bike', 'bike', 'skateboard'],
      xp: [0, 0, 0],
      badDays: 0,
      closed: false,
      history: [],
    })
  })

  test('avisa si el barrio o los vehículos de inicio no existen', () => {
    expect(() => startFreePlay(1, { ...rules, startNeighborhood: 'atlantis' })).toThrow(/atlantis/)
    expect(() => startFreePlay(1, { ...rules, startingFleet: 'bike, jetpack' })).toThrow(/jetpack/)
  })

  test('las reglas del juego salen de la pestaña Libre de la planilla', () => {
    expect(() => startFreePlay(1)).not.toThrow()
    expect(freePlay.badDaysToClose).toBeGreaterThan(0)
  })

  test('si falta una regla en la pestaña Libre, dice cuál', () => {
    const { deadlineSec: _deadline, maxRiders: _riders, ...partial } = rules
    expect(() => freePlayFrom(partial)).toThrow('freePlay.deadlineSec, freePlay.maxRiders')
    expect(() => freePlayFrom(undefined)).toThrow(/freePlay.startNeighborhood/)
  })
})

describe('modo libre: cada día es más difícil', () => {
  test('el día 2 los pedidos llegan más seguido que el día 1', () => {
    expect(spawnIntervalOf(1, rules)).toBe(24)
    expect(spawnIntervalOf(2, rules)).toBeCloseTo(21.6)
    expect(spawnIntervalOf(2, rules)).toBeLessThan(spawnIntervalOf(1, rules))
  })

  test('el intervalo nunca baja del mínimo', () => {
    expect(spawnIntervalOf(30, rules)).toBe(10)
    expect(spawnIntervalOf(100, freePlay)).toBe(freePlay.minSpawnIntervalSec)
  })

  test('los eventos aparecen desde su día y suman uno cada tantos días, hasta el máximo', () => {
    expect([1, 2, 3, 4, 5, 6, 8, 9, 30].map((day) => eventCountOf(day, rules))).toEqual([0, 0, 1, 1, 1, 2, 2, 3, 3])
  })

  test('el turno del día usa el intervalo, el plazo y los restaurantes de la partida, sin hora pico', () => {
    const state = { ...startFreePlay(3, rules), day: 2, restaurants: { norrebro: 4 } }
    const balance = dayBalance(state, rules)
    expect(balance.orders).toMatchObject({ spawnIntervalSec: 21.6, deadlineSec: 180, lastOrderBeforeEndSec: 105 })
    expect(balance.orders.peakFromSec).toBeUndefined()
    expect(balance.shift).toEqual({ startHour: 18, durationSec: 420 })
    expect(balance.restaurants.count).toBe(4)
    expect(balance.riders.fleet).toBe('bike, bike, skateboard')
    expect(balance.events).toEqual([])
  })

  test('cada día de cada partida tiene su propia semilla, y la misma partida se repite igual', () => {
    const seeds = [1, 2].flatMap((seed) => [1, 2, 3].map((day) => dayBalance({ ...startFreePlay(seed, rules), day }, rules).seed))
    expect(new Set(seeds).size).toBe(6)
    const day5 = { ...startFreePlay(4, rules), day: 5 }
    expect(eventsOfDay(day5, rules)).toEqual(eventsOfDay(day5, rules))
  })
})

describe('modo libre: los eventos del día', () => {
  test('salen de la pestaña Eventos de turno, cada uno una vez, dentro del día y con su duración', () => {
    const state = { ...startFreePlay(5, rules), day: 9 }
    const events = eventsOfDay(state, rules)
    expect(events).toHaveLength(3)
    expect(new Set(events.map((event) => event.event)).size).toBe(3)
    for (const event of events) {
      expect(event.fromSec).toBeGreaterThanOrEqual(0)
      expect(event.toSec).toBeLessThanOrEqual(rules.dayDurationSec)
      expect(event.id).toMatch(/_day9$/)
    }
  })

  test('una calle cortada solo pasa si su barrio está abierto', () => {
    const rows: Record<string, ShiftEventBalance> = {
      marathon: { event: 'marathon', fromSec: 84, toSec: 216, announced: true, closure: 'norrebrogade' },
    }
    const inNorrebro = { ...startFreePlay(1, rules), day: 5 }
    const inVesterbro = { ...startFreePlay(1, { ...rules, startNeighborhood: 'vesterbro' }), day: 5 }
    expect(eventsOfDay(inNorrebro, rules, rows)).toHaveLength(1)
    expect(eventsOfDay(inVesterbro, rules, rows)).toEqual([])
  })

  test('un evento más largo que el día se recorta al día', () => {
    const rows: Record<string, ShiftEventBalance> = { rain: { event: 'rain', fromSec: 0, toSec: 9999, announced: true } }
    const [event] = eventsOfDay({ ...startFreePlay(1, rules), day: 3 }, rules, rows)
    expect(event).toMatchObject({ fromSec: 0, toSec: rules.dayDurationSec })
  })

  test('con un paro, sale otro vehículo del barrio en vez del que para', () => {
    const strike = { id: 's', event: 'strike', fromSec: 0, toSec: 300, announced: true, vehicle: 'bike' }
    const fleet = dayFleetOf(startFreePlay(1, rules), [strike])
    expect(fleet).toHaveLength(3)
    expect(fleet).not.toContain('bike')
  })
})

describe('modo libre: cerrar el día', () => {
  test('un buen día suma plata, abre un restaurante y queda en la historia', () => {
    const state = startFreePlay(1, rules)
    const next = closeDay(state, goodDay, { rules })
    expect(next.day).toBe(2)
    expect(next.moneyKr).toBeGreaterThan(state.moneyKr)
    expect(next.restaurants).toEqual({ norrebro: 4 })
    expect(next.badDays).toBe(0)
    expect(next.history).toEqual([
      { day: 1, average: 5, profitKr: next.moneyKr - 700, delivered: 3, cancelled: 0 },
    ])
    expect(next.xp[0]).toBeGreaterThan(0)
  })

  test('los restaurantes crecen hasta el máximo del barrio, primero en el que tiene menos', () => {
    const state: FreePlayState = { ...startFreePlay(1, rules), neighborhoods: ['norrebro', 'vesterbro'], restaurants: { norrebro: 5, vesterbro: 2 } }
    expect(growRestaurants(state, rules)).toEqual({ norrebro: 5, vesterbro: 3 })
    const full = { ...state, restaurants: { norrebro: 5, vesterbro: 5 } }
    expect(growRestaurants(full, rules)).toEqual({ norrebro: 5, vesterbro: 5 })
    expect(restaurantCount(full)).toBe(10)
  })

  test('después de tantos días malos seguidos la central cierra, y ya no se puede jugar', () => {
    let state = startFreePlay(1, rules)
    state = closeDay(state, badDay, { rules })
    state = closeDay(state, badDay, { rules })
    expect(state).toMatchObject({ badDays: 2, closed: false })
    expect(badDaysLeft(state, rules)).toBe(1)
    state = closeDay(state, badDay, { rules })
    expect(state).toMatchObject({ badDays: 3, closed: true })
    expect(badDaysLeft(state, rules)).toBe(0)
    expect(() => closeDay(state, goodDay, { rules })).toThrow(/cerró/)
  })

  test('un buen día corta la racha de días malos', () => {
    let state = startFreePlay(1, rules)
    state = closeDay(state, badDay, { rules })
    state = closeDay(state, badDay, { rules })
    state = closeDay(state, goodDay, { rules })
    expect(state).toMatchObject({ badDays: 0, closed: false })
  })

  test('un día sin pedidos terminados cuenta como malo', () => {
    expect(closeDay(startFreePlay(1, rules), { orders: [], riders: [] }, { rules }).badDays).toBe(1)
  })

  test('cada barrio nuevo cuesta más que el anterior', () => {
    expect(neighborhoodPriceKr({ neighborhoods: ['norrebro'] }, rules)).toBe(1500)
    expect(neighborhoodPriceKr({ neighborhoods: ['norrebro', 'vesterbro'] }, rules)).toBe(2250)
  })
})

describe('modo libre jugado por un bot', () => {
  test('juega 10 días seguidos: los pedidos aumentan, y cada día da estrellas y plata', () => {
    const { days } = playFreePlay(1, 10, batchingBot)
    expect(days.map((day) => day.day)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(days[9].orders).toBeGreaterThan(days[0].orders)
    expect(days[9].spawnIntervalSec).toBeLessThan(days[0].spawnIntervalSec)
    expect(days[0].events).toEqual([])
    expect(days[9].events.length).toBeGreaterThan(0)
    for (const day of days) {
      expect(day.stars).toBeGreaterThan(0)
      expect(day.stars).toBeLessThanOrEqual(5)
      expect(Number.isFinite(day.moneyKr)).toBe(true)
    }
  }, 60_000)

  test('se detiene cuando la central cierra', () => {
    // A bar no day can reach: three bad days and the run is over.
    const { state, days } = playFreePlay(1, 10, batchingBot, { rules: { ...freePlay, badDayBelow: 6 } })
    expect(days).toHaveLength(freePlay.badDaysToClose)
    expect(state.closed).toBe(true)
  }, 60_000)
})
