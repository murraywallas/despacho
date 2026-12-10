import { describe, expect, test } from 'vitest'
import { applyPick, triageBot } from '../../src/game/autoplay'
import { balanceFor, createAreaShift, createLevelShift, levelsOf } from '../../src/game/levels'
import { setSpeed } from '../../src/game/clock'
import { createRandom } from '../../src/game/random'
import { advanceShift, settingsAt, shiftSettingsFrom } from '../../src/game/shift'
import { clock as clockBalance, clockSpeeds, vehicles } from '../../src/game/balance'
import {
  addressesOfArea,
  areaOf,
  areNeighbors,
  bikeNetworkOfArea,
  isConnectedArea,
  networkOfArea,
  streetsOf,
  streetsOfArea,
} from '../../src/game/neighborhoods'
import { createCityMap } from '../../src/game/cityMap'
import { findRoute, nearestNode, type StreetNetwork } from '../../src/game/routing'
import { mergeStreetGraphs, type LonLat, type StreetGraphFile } from '../../src/game/streetGraph'

const ALL = ['norrebro', 'vesterbro', 'frederiksberg']
const VEHICLES = Object.keys(vehicles)

// Squares that only one neighborhood covers, far from the borders.
const NORREBROS_RUNDDEL: LonLat = [12.5491, 55.694]
const ENGHAVE_PLADS: LonLat = [12.5471, 55.6667]
const FREDERIKSBERG_RUNDDEL: LonLat = [12.5193, 55.6786]

const keyOf = (point: LonLat) => `${point[0]},${point[1]}`
const crossingsOf = (streets: StreetGraphFile) => new Set(streets.nodes.map(keyOf))

/** A crossing of the route that is in both neighborhoods' files: where it goes over the border. */
function bordersCrossed(network: StreetNetwork, nodes: readonly number[], a: string, b: string): number {
  const inA = crossingsOf(streetsOf(a))
  const inB = crossingsOf(streetsOf(b))
  return nodes.filter((node) => {
    const key = keyOf(network.streets.nodes[node])
    return inA.has(key) && inB.has(key)
  }).length
}

function routeBetween(network: StreetNetwork, from: LonLat, to: LonLat) {
  return findRoute(network, nearestNode(network, from), nearestNode(network, to))
}

describe('un área con varios barrios', () => {
  test('armar la red en bici de los 3 barrios juntos tarda menos de 2 s', () => {
    const start = performance.now()
    const network = bikeNetworkOfArea(ALL)
    const elapsedMs = performance.now() - start
    expect(network.graph.getNodesCount()).toBeGreaterThan(streetsOf('norrebro').nodes.length)
    expect(elapsedMs).toBeLessThan(2000)
  })

  test('los barrios vecinos comparten calles en el borde; Nørrebro y Vesterbro no se tocan', () => {
    expect(areNeighbors('norrebro', 'frederiksberg')).toBe(true)
    expect(areNeighbors('vesterbro', 'frederiksberg')).toBe(true)
    expect(areNeighbors('norrebro', 'vesterbro')).toBe(false)
    expect(isConnectedArea(ALL)).toBe(true)
    expect(isConnectedArea(['norrebro', 'vesterbro'])).toBe(false)
    expect(() => streetsOfArea(['norrebro', 'vesterbro'])).toThrow(/no forman un área continua/)
  })

  test('el orden de los barrios no cambia el área: siempre el de la hoja Barrios', () => {
    expect(areaOf(['frederiksberg', 'norrebro', 'norrebro'])).toEqual(['norrebro', 'frederiksberg'])
    expect(streetsOfArea(['frederiksberg', 'norrebro'])).toBe(streetsOfArea(['norrebro', 'frederiksberg']))
  })

  test('un solo barrio es su propio archivo: los niveles juegan en las mismas calles que antes', () => {
    for (const id of ALL) {
      expect(streetsOfArea(id)).toBe(streetsOf(id))
      expect(streetsOfArea([id])).toBe(streetsOf(id))
    }
  })

  test('cada cruce del borde aparece una sola vez y cada tramo compartido también', () => {
    const merged = streetsOfArea(ALL)
    expect(crossingsOf(merged).size).toBe(merged.nodes.length)
    const edgeKeys = new Set(merged.edges.map(([from, to, , kind, flags]) => `${from}-${to}-${kind}-${flags}`))
    expect(edgeKeys.size).toBe(merged.edges.length)
    const separate = ALL.reduce((sum, id) => sum + streetsOf(id).nodes.length, 0)
    expect(merged.nodes.length).toBeLessThan(separate)
    expect(merged.attribution).toContain('OpenStreetMap')
  })

  test('el primer barrio conserva sus cruces y unir es determinista', () => {
    const norrebro = streetsOf('norrebro')
    const merged = mergeStreetGraphs([norrebro, streetsOf('frederiksberg')])
    expect(merged.nodes.slice(0, norrebro.nodes.length)).toEqual(norrebro.nodes)
    expect(mergeStreetGraphs([norrebro, streetsOf('frederiksberg')])).toEqual(merged)
  })

  test('con Nørrebro y Frederiksberg abiertos, una bici va de un barrio al otro cruzando el borde', () => {
    const network = bikeNetworkOfArea(['norrebro', 'frederiksberg'])
    const route = routeBetween(network, NORREBROS_RUNDDEL, FREDERIKSBERG_RUNDDEL)
    expect(route).toBeDefined()
    expect(route!.lengthM).toBeGreaterThan(1500)
    expect(bordersCrossed(network, route!.nodes, 'norrebro', 'frederiksberg')).toBeGreaterThan(0)
  })

  test.each(VEHICLES)('con los 3 barrios abiertos, %s va de Nørrebro a Vesterbro pasando por Frederiksberg', (vehicle) => {
    const network = networkOfArea(ALL, vehicle)
    const route = routeBetween(network, NORREBROS_RUNDDEL, ENGHAVE_PLADS)
    expect(route).toBeDefined()
    expect(route!.lengthM).toBeGreaterThan(2500)
    expect(bordersCrossed(network, route!.nodes, 'norrebro', 'frederiksberg')).toBeGreaterThan(0)
    expect(bordersCrossed(network, route!.nodes, 'vesterbro', 'frederiksberg')).toBeGreaterThan(0)
    // And back.
    expect(routeBetween(network, ENGHAVE_PLADS, NORREBROS_RUNDDEL)).toBeDefined()
  })

  test('las direcciones de clientes cubren los 3 barrios y tienen ruta de ida y vuelta para cada vehículo', () => {
    const networks = Object.fromEntries(VEHICLES.map((vehicle) => [vehicle, networkOfArea(ALL, vehicle)]))
    const map = createCityMap(bikeNetworkOfArea(ALL), 6, createRandom(7), networks)
    for (const id of ALL) {
      const own = crossingsOf(streetsOf(id))
      const others = ALL.filter((other) => other !== id).map((other) => crossingsOf(streetsOf(other)))
      const onlyHere = map.addresses.filter((node) => {
        const key = keyOf(map.network.streets.nodes[node])
        return own.has(key) && others.every((set) => !set.has(key))
      })
      expect(onlyHere.length, id).toBeGreaterThan(500)
    }
    const random = createRandom(11)
    const pick = () => map.addresses[Math.floor(random() * map.addresses.length)]
    for (let i = 0; i < 15; i++) {
      const a = pick()
      const b = pick()
      for (const vehicle of VEHICLES) {
        expect(findRoute(networks[vehicle], a, b), `${vehicle} ${a}→${b}`).toBeDefined()
        expect(findRoute(networks[vehicle], b, a), `${vehicle} ${b}→${a}`).toBeDefined()
      }
    }
  })

  test('las direcciones reales del área juntan las de sus barrios, cada una una vez', () => {
    const book = addressesOfArea(ALL)
    const keys = new Set(book.addresses.map(([, , street, number]) => `${book.streets[street]} ${number}`))
    expect(keys.size).toBe(book.addresses.length)
    expect(book.streets).toContain('Nørrebrogade')
    expect(book.streets).toContain('Istedgade')
    expect(book.streets).toContain('Gammel Kongevej')
    expect(addressesOfArea('norrebro')).toBe(addressesOfArea(['norrebro']))
  })
})

describe('un turno con los 3 barrios abiertos', () => {
  test('a velocidad 3x, cada cuadro del juego se calcula muy por debajo de lo que dura un cuadro', () => {
    // The busiest shift of the game, played on the three neighborhoods joined.
    const balance = balanceFor('frederiksberg_friday')
    const settings = shiftSettingsFrom(balance)
    const created = createAreaShift(balance, balance.seed, ALL)
    let shift = { ...created.shift, clock: setSpeed(created.shift.clock, Math.max(...clockSpeeds(clockBalance))) }
    const frameSec = 1 / 60
    const times: number[] = []
    let nextLookSec = 0
    while (!shift.clock.finished) {
      const start = performance.now()
      if (shift.clock.elapsedSec >= nextLookSec) {
        nextLookSec = shift.clock.elapsedSec + 3
        const pick = triageBot(shift, settingsAt(settings, shift.clock.elapsedSec))
        shift = (pick && applyPick(shift, pick, settings)) || shift
      }
      shift = advanceShift(shift, frameSec, created.random, settings)
      times.push(performance.now() - start)
    }
    const delivered = shift.orderQueue.orders.filter((order) => order.status === 'delivered').length
    expect(delivered).toBeGreaterThan(0)
    times.sort((a, b) => a - b)
    const median = times[Math.floor(times.length / 2)]
    const p99 = times[Math.floor(times.length * 0.99)]
    // A frame at 60 fps lasts about 16 ms; the game logic must leave most of it for drawing the map.
    expect(median).toBeLessThan(4)
    expect(p99).toBeLessThan(16)
  })

  test('los niveles de Frederiksberg siguen saliendo iguales', () => {
    for (const levelId of levelsOf('frederiksberg')) {
      const a = createLevelShift(levelId).shift.map.restaurants
      const b = createAreaShift(balanceFor(levelId), balanceFor(levelId).seed, 'frederiksberg').shift.map.restaurants
      expect(b).toEqual(a)
    }
  })
})
