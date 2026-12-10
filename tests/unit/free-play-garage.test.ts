import { describe, expect, test } from 'vitest'
import { economy, neighborhoods, vehicles } from '../../src/game/balance'
import { closeDay, dayBalance, startFreePlay, startingFleetOf, type FreePlayState } from '../../src/game/freePlay'
import { freePlay } from '../../src/game/freePlayBalance'
import { canHire, dayCostKr, hireFreeRider, runVehicles, setRiderVehicle, vehicleCostForKr } from '../../src/game/freePlayGarage'
import { cleanRun } from '../../src/game/freePlaySave'
import { useFreePlayStore } from '../../src/store/freePlayStore'
import { useProgressStore } from '../../src/store/progressStore'
import { useShiftStore } from '../../src/store/shiftStore'

const costOf = (vehicle: string) => vehicles[vehicle].costPerShiftKr
const rich = (state: FreePlayState, moneyKr = 100_000): FreePlayState => ({ ...state, moneyKr })

describe('garage del modo libre', () => {
  test('los vehículos son los de los barrios abiertos, cada uno una vez', () => {
    const run = startFreePlay(1)
    expect(runVehicles(run)).toEqual(neighborhoods[freePlay.startNeighborhood].vehicles)
    const two = runVehicles({ neighborhoods: ['norrebro', 'frederiksberg'] })
    expect(new Set(two).size).toBe(two.length)
    expect(two).toEqual(expect.arrayContaining([...neighborhoods.norrebro.vehicles, ...neighborhoods.frederiksberg.vehicles]))
  })

  test('cambiar el vehículo de un repartidor; uno que el barrio no tiene no cambia nada', () => {
    const run = startFreePlay(1)
    const other = runVehicles(run).find((vehicle) => vehicle !== run.fleet[0])!
    expect(setRiderVehicle(run, 0, other).fleet[0]).toBe(other)
    expect(setRiderVehicle(run, 0, 'jetpack')).toBe(run)
    expect(setRiderVehicle(run, run.fleet.length, other)).toBe(run)
  })

  test('contratar cobra una vez, suma un repartidor sin experiencia en el vehículo más barato', () => {
    const run = rich(startFreePlay(1), 1000)
    const hired = hireFreeRider(run)
    const cheapest = [...runVehicles(run)].sort((a, b) => costOf(a) - costOf(b))[0]
    expect(hired.moneyKr).toBe(1000 - economy.hireRiderKr)
    expect(hired.fleet).toEqual([...run.fleet, cheapest])
    expect(hired.xp).toEqual([...run.xp, 0])
  })

  test('sin plata o con la flota llena no se contrata', () => {
    const poor = { ...startFreePlay(1), moneyKr: economy.hireRiderKr - 1 }
    expect(canHire(poor)).toBe(false)
    expect(hireFreeRider(poor)).toBe(poor)
    const full = rich({ ...startFreePlay(1), fleet: Array(freePlay.maxRiders).fill('bike') })
    expect(canHire(full)).toBe(false)
  })

  test('la flota del comienzo sale gratis; un vehículo más caro paga la diferencia y un contratado paga todo', () => {
    const run = startFreePlay(1)
    expect(dayCostKr(run)).toBe(0)
    const base = startingFleetOf()
    const dearer = runVehicles(run).find((vehicle) => costOf(vehicle) > costOf(base[0]))!
    expect(vehicleCostForKr(0, dearer)).toBe(costOf(dearer) - costOf(base[0]))
    expect(dayCostKr(setRiderVehicle(run, 0, dearer))).toBe(costOf(dearer) - costOf(base[0]))
    const hired = hireFreeRider(rich(run))
    expect(dayCostKr(hired)).toBe(costOf(hired.fleet.at(-1)!))
    expect(vehicleCostForKr(base.length, 'bike')).toBe(costOf('bike'))
  })
})

describe('el día 2', () => {
  test('tiene más restaurantes y pedidos más seguidos que el día 1', () => {
    const day1 = startFreePlay(3)
    const day2 = closeDay(day1, { orders: [], riders: [] })
    expect(dayBalance(day2).restaurants.count).toBeGreaterThan(dayBalance(day1).restaurants.count)
    expect(dayBalance(day2).orders.spawnIntervalSec).toBeLessThan(dayBalance(day1).orders.spawnIntervalSec)
  })
})

describe('partida guardada', () => {
  test('una partida buena vuelve igual', () => {
    const run = closeDay(startFreePlay(9), { orders: [], riders: [] })
    expect(cleanRun(JSON.parse(JSON.stringify(run)))).toEqual(run)
  })

  test('una partida rota no se carga', () => {
    const run = startFreePlay(9)
    expect(cleanRun(undefined)).toBeUndefined()
    expect(cleanRun('día 3')).toBeUndefined()
    expect(cleanRun({ ...run, day: 0 })).toBeUndefined()
    expect(cleanRun({ ...run, neighborhoods: ['atlantis'] })).toBeUndefined()
    expect(cleanRun({ ...run, fleet: ['jetpack'] })).toBeUndefined()
    expect(cleanRun({ ...run, restaurants: {} })).toBeUndefined()
    expect(cleanRun({ ...run, closed: 'no' })).toBeUndefined()
  })

  test('la experiencia se acomoda a la flota y lo raro de la historia se descarta', () => {
    const run = startFreePlay(9)
    const raw = { ...run, xp: [5, 'mucho'], history: [{ day: 1, average: 4, profitKr: 10, delivered: 3, cancelled: 0 }, { day: 'x' }] }
    const clean = cleanRun(raw)!
    expect(clean.xp).toEqual([5, 0, 0])
    expect(clean.history).toEqual([{ day: 1, average: 4, profitKr: 10, delivered: 3, cancelled: 0 }])
  })
})

describe('el modo libre y los niveles no se mezclan', () => {
  test('terminar un día cambia la partida libre y no el progreso de los niveles', () => {
    const progress = useProgressStore.getState()
    const before = { moneyKr: progress.moneyKr, played: progress.played, best: progress.best, xp: progress.xp }
    useFreePlayStore.getState().newRun()
    const run = useFreePlayStore.getState().run!
    useFreePlayStore.getState().finishDay({ orders: [], riders: [] })
    expect(useFreePlayStore.getState().run!.day).toBe(run.day + 1)
    const after = useProgressStore.getState()
    expect({ moneyKr: after.moneyKr, played: after.played, best: after.best, xp: after.xp }).toEqual(before)
  })

  test('empezar de cero en los niveles no borra la partida libre', () => {
    useFreePlayStore.getState().newRun()
    const run = useFreePlayStore.getState().run
    useProgressStore.getState().restart()
    expect(useFreePlayStore.getState().run).toBe(run)
  })

  test('el turno de un día libre lleva su día, sus reglas y su barrio, sin nivel', () => {
    useFreePlayStore.getState().newRun()
    const run = useFreePlayStore.getState().run!
    const balance = dayBalance(run)
    useShiftStore.getState().startFreeDay(run.day, balance, run.neighborhoods[0], run.xp)
    const shift = useShiftStore.getState()
    expect(shift).toMatchObject({ levelId: null, freeDay: 1, neighborhood: freePlay.startNeighborhood, placing: true })
    expect(shift.balance).toBe(balance)
    expect(shift.riders.map((rider) => rider.vehicle)).toEqual(run.fleet)
    expect(shift.map.restaurants).toHaveLength(freePlay.startRestaurants)
    // Volver a jugar el mismo día lo arma igual.
    useShiftStore.getState().restartShift()
    expect(useShiftStore.getState().freeDay).toBe(1)
    expect(useShiftStore.getState().map).toEqual(shift.map)
  })
})
