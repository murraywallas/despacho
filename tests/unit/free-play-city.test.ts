import { describe, expect, test } from 'vitest'
import { closeDay, dayBalance, neighborhoodPriceKr, startFreePlay, type FreePlayState } from '../../src/game/freePlay'
import { freePlay } from '../../src/game/freePlayBalance'
import {
  buyNeighborhood,
  canBuyNeighborhood,
  cityNeighborhoods,
  missingKrForNeighborhood,
  neighborhoodsForSale,
  neighborhoodStatusOf,
} from '../../src/game/freePlayCity'
import { cleanRun } from '../../src/game/freePlaySave'
import { createAreaShift, playAreaOf } from '../../src/game/levels'
import { nodesOfNeighborhood } from '../../src/game/neighborhoods'

const withMoney = (state: FreePlayState, moneyKr: number): FreePlayState => ({ ...state, moneyKr })

/** The shift of the run's day, as the game builds it. */
function shiftOf(run: FreePlayState) {
  const balance = dayBalance(run)
  const area = playAreaOf(balance, run.neighborhoods[0])
  return { area, shift: createAreaShift(balance, balance.seed, area, run.xp).shift }
}

describe('comprar barrios en el modo libre', () => {
  test('desde Nørrebro solo se vende Frederiksberg; Vesterbro, después de Frederiksberg', () => {
    const run = startFreePlay(1)
    expect(neighborhoodsForSale(run)).toEqual(['frederiksberg'])
    expect(neighborhoodStatusOf(run, 'vesterbro')).toBe('notNeighbor')
    expect(canBuyNeighborhood(withMoney(run, 100_000), 'vesterbro')).toBe(false)

    const bought = buyNeighborhood(withMoney(run, 100_000), 'frederiksberg')
    expect(neighborhoodsForSale(bought)).toEqual(['vesterbro'])
    expect(neighborhoodStatusOf(bought, 'frederiksberg')).toBe('open')
  })

  test('cada compra cuesta la base más un escalón por cada barrio ya comprado', () => {
    const run = withMoney(startFreePlay(1), 10_000)
    expect(neighborhoodPriceKr(run)).toBe(freePlay.neighborhoodBaseKr)
    const first = buyNeighborhood(run, 'frederiksberg')
    expect(first.moneyKr).toBe(10_000 - freePlay.neighborhoodBaseKr)
    expect(neighborhoodPriceKr(first)).toBe(freePlay.neighborhoodBaseKr + freePlay.neighborhoodStepKr)
    const second = buyNeighborhood(first, 'vesterbro')
    expect(second.moneyKr).toBe(first.moneyKr - freePlay.neighborhoodBaseKr - freePlay.neighborhoodStepKr)
    expect(second.neighborhoods).toEqual(['norrebro', 'frederiksberg', 'vesterbro'])
  })

  test('sin plata suficiente no se compra, y se sabe cuánto falta', () => {
    const price = freePlay.neighborhoodBaseKr
    const poor = withMoney(startFreePlay(1), price - 300)
    expect(missingKrForNeighborhood(poor)).toBe(300)
    expect(canBuyNeighborhood(poor, 'frederiksberg')).toBe(false)
    expect(buyNeighborhood(poor, 'frederiksberg')).toBe(poor)
    expect(missingKrForNeighborhood(withMoney(poor, price))).toBe(0)
    expect(canBuyNeighborhood(withMoney(poor, price), 'frederiksberg')).toBe(true)
  })

  test('una central cerrada o un barrio ya abierto no se compran', () => {
    const run = withMoney(startFreePlay(1), 100_000)
    expect(buyNeighborhood({ ...run, closed: true }, 'frederiksberg').neighborhoods).toEqual(['norrebro'])
    expect(canBuyNeighborhood(run, 'norrebro')).toBe(false)
  })

  test('el barrio comprado abre al día siguiente con sus restaurantes, dentro de sus calles', () => {
    const run = buyNeighborhood(withMoney(startFreePlay(7), 100_000), 'frederiksberg')
    expect(run.restaurants.frederiksberg).toBe(freePlay.newNeighborhoodRestaurants)
    expect(dayBalance(run).restaurants.count).toBe(freePlay.startRestaurants + freePlay.newNeighborhoodRestaurants)

    const { area, shift } = shiftOf(run)
    expect(area).toEqual(['norrebro', 'frederiksberg'])
    const inFrederiksberg = shift.map.restaurants.filter((restaurant) => restaurant.home?.neighborhood === 'frederiksberg')
    expect(inFrederiksberg.map((restaurant) => restaurant.home?.id)).toEqual(['r1', 'r2'].slice(0, freePlay.newNeighborhoodRestaurants))
    const own = nodesOfNeighborhood(area, 'frederiksberg')
    expect(inFrederiksberg.every((restaurant) => own.has(restaurant.node))).toBe(true)
    // Ids and letters stay unique across the city.
    expect(new Set(shift.map.restaurants.map((restaurant) => restaurant.id)).size).toBe(shift.map.restaurants.length)
    expect(new Set(shift.map.restaurants.map((restaurant) => restaurant.label)).size).toBe(shift.map.restaurants.length)
  })

  test('después de un día, el barrio nuevo (el que tiene menos) suma el restaurante del día', () => {
    const run = buyNeighborhood(withMoney(startFreePlay(7), 100_000), 'frederiksberg')
    const next = closeDay(run, { orders: [], riders: [] })
    expect(next.restaurants.frederiksberg).toBe(freePlay.newNeighborhoodRestaurants + freePlay.restaurantsPerDay)
    expect(next.restaurants.norrebro).toBe(freePlay.startRestaurants)
  })

  test('un nivel sigue jugándose en su barrio, sin restaurantes por barrio', () => {
    const run = startFreePlay(1)
    expect(playAreaOf({ ...dayBalance(run), restaurants: { count: 3 } }, 'vesterbro')).toEqual(['vesterbro'])
  })

  test('el mapa muestra los barrios con calles y los "próximamente" de la planilla', () => {
    const ids = cityNeighborhoods()
    expect(ids).toEqual(expect.arrayContaining(['norrebro', 'vesterbro', 'frederiksberg', 'indre_by', 'christianshavn', 'osterbro']))
    expect(ids).not.toContain('greater_copenhagen')
    expect(neighborhoodStatusOf(startFreePlay(1), 'indre_by')).toBe('soon')
  })

  test('la compra queda en la partida guardada; barrios sueltos o repetidos no se cargan', () => {
    const run = buyNeighborhood(withMoney(startFreePlay(1), 100_000), 'frederiksberg')
    const saved = cleanRun(JSON.parse(JSON.stringify(run)))
    expect(saved?.neighborhoods).toEqual(['norrebro', 'frederiksberg'])
    expect(saved?.restaurants.frederiksberg).toBe(freePlay.newNeighborhoodRestaurants)
    expect(cleanRun({ ...run, neighborhoods: ['norrebro', 'vesterbro'], restaurants: { norrebro: 3, vesterbro: 2 } })).toBeUndefined()
    expect(cleanRun({ ...run, neighborhoods: ['norrebro', 'norrebro'] })).toBeUndefined()
    expect(cleanRun({ ...run, neighborhoods: ['norrebro', 'indre_by'], restaurants: { norrebro: 3, indre_by: 2 } })).toBeUndefined()
  })
})
