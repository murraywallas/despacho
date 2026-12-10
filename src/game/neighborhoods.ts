/**
 * The streets of each neighborhood of the game (data/streets/<id>.json, exported from OpenStreetMap with
 * `npm run streets`) and the network each vehicle sees in them. Built once per neighborhood and vehicle.
 */
import frederiksberg from '../../data/streets/frederiksberg.json'
import norrebro from '../../data/streets/norrebro.json'
import vesterbro from '../../data/streets/vesterbro.json'
import frederiksbergAddresses from '../../data/streets/frederiksberg.addresses.json'
import norrebroAddresses from '../../data/streets/norrebro.addresses.json'
import vesterbroAddresses from '../../data/streets/vesterbro.addresses.json'
import type { AddressBookFile } from './addressBook'
import closures from '../../data/closures.json'
import type { Closure } from './closures'
import { neighborhoods, routing, vehicles } from './balance'
import { bikeProfile, createNetwork, vehicleProfile, type StreetNetwork } from './routing'
import { coordinateKey, mergeStreetGraphs, sharesCrossings, type LonLat, type StreetGraphFile } from './streetGraph'

/** Real addresses of each neighborhood (npm run addresses): where customers live, for show. */
export const ADDRESSES: Readonly<Record<string, AddressBookFile>> = {
  norrebro: norrebroAddresses as unknown as AddressBookFile,
  vesterbro: vesterbroAddresses as unknown as AddressBookFile,
  frederiksberg: frederiksbergAddresses as unknown as AddressBookFile,
}

/** Neighborhoods with streets, by the id of the Barrios tab. */
export const STREETS: Readonly<Record<string, StreetGraphFile>> = {
  norrebro: norrebro as unknown as StreetGraphFile,
  vesterbro: vesterbro as unknown as StreetGraphFile,
  frederiksberg: frederiksberg as unknown as StreetGraphFile,
}

/**
 * Zones a level can pack restaurants into (Niveles tab, column zone): the middle of each, as [lon, lat].
 * Places, not game numbers: how many restaurants and how close is in the Niveles tab.
 */
export const ZONES: Readonly<Record<string, LonLat>> = {
  // Kødbyen, the old meatpacking district of Vesterbro, full of restaurants.
  kodbyen: [12.5605, 55.6688],
}

/** Routes that an event can close (marathon…), by id: data/closures.json. */
export const CLOSURES: Readonly<Record<string, Closure>> = closures as unknown as Record<string, Closure>

/** The first neighborhood: the prototype shift and the levels without one play here. */
export const DEFAULT_NEIGHBORHOOD = 'norrebro'

export function streetsOf(neighborhood: string): StreetGraphFile {
  const streets = STREETS[neighborhood]
  if (!streets) throw new Error(`No hay calles para el barrio ${neighborhood}: falta en scripts/streets/config.json.`)
  return streets
}

/**
 * An area of play: one neighborhood (a level) or several neighbors open at once (free play). Its neighborhoods in
 * the order of the Barrios tab, each once, so the same set always gives the same streets and node ids.
 */
export function areaOf(area: string | readonly string[]): string[] {
  const ids = typeof area === 'string' ? [area] : [...new Set(area)]
  if (ids.length === 0) throw new Error('Un área de juego necesita al menos un barrio.')
  const orderOf = (id: string) => neighborhoods[id]?.order ?? Number.MAX_SAFE_INTEGER
  return ids.sort((a, b) => orderOf(a) - orderOf(b) || a.localeCompare(b))
}

/** One text for an area ("norrebro+frederiksberg"), the same for the same neighborhoods in any order. */
export const areaKey = (area: string | readonly string[]): string => areaOf(area).join('+')

/** The neighborhoods of an area from its text (areaKey). */
export const areaFromKey = (key: string): string[] => areaOf(key.split('+'))

/** True when two neighborhoods share streets along their border (Nørrebro and Frederiksberg do; Nørrebro and Vesterbro don't). */
export function areNeighbors(a: string, b: string): boolean {
  return a !== b && sharesCrossings(streetsOf(a), streetsOf(b))
}

/** True when every neighborhood of the area can be reached from the others through neighbors inside it. */
export function isConnectedArea(area: string | readonly string[]): boolean {
  const ids = areaOf(area)
  const reached = new Set([ids[0]])
  const queue = [ids[0]]
  for (let i = 0; i < queue.length; i++) {
    for (const other of ids) {
      if (!reached.has(other) && areNeighbors(queue[i], other)) {
        reached.add(other)
        queue.push(other)
      }
    }
  }
  return reached.size === ids.length
}

const areaStreets = new Map<string, StreetGraphFile>()

/**
 * The streets of an area: a neighborhood's own file, or its neighborhoods joined along their borders. Only the
 * neighborhoods of the area are loaded, never the whole city.
 */
export function streetsOfArea(area: string | readonly string[]): StreetGraphFile {
  const ids = areaOf(area)
  if (ids.length === 1) return streetsOf(ids[0])
  const key = ids.join('+')
  let streets = areaStreets.get(key)
  if (!streets) {
    if (!isConnectedArea(ids)) {
      throw new Error(`Los barrios ${ids.join(', ')} no forman un área continua: falta un barrio vecino que los una.`)
    }
    streets = mergeStreetGraphs(ids.map(streetsOf))
    areaStreets.set(key, streets)
  }
  return streets
}

/** Real addresses of an area: those of each of its neighborhoods, each street and number once. */
export function addressesOfArea(area: string | readonly string[]): AddressBookFile {
  const ids = areaOf(area)
  const books = ids.map((id) => {
    const book = ADDRESSES[id]
    if (!book) throw new Error(`No hay direcciones para el barrio ${id}: falta correr npm run addresses.`)
    return book
  })
  if (books.length === 1) return books[0]
  const streets: string[] = []
  const streetIds = new Map<string, number>()
  const seen = new Set<string>()
  const addresses: [number, number, number, string][] = []
  for (const book of books) {
    for (const [lon, lat, street, number] of book.addresses) {
      const name = book.streets[street]
      const key = `${name}\u0000${number}`
      if (seen.has(key)) continue
      seen.add(key)
      let id = streetIds.get(name)
      if (id === undefined) {
        id = streets.length
        streetIds.set(name, id)
        streets.push(name)
      }
      addresses.push([lon, lat, id, number])
    }
  }
  return {
    attribution: books[0].attribution,
    osmTimestamp: books.map((book) => book.osmTimestamp).sort()[0],
    streets,
    addresses,
  }
}

const areaNodes = new Map<string, ReadonlySet<number>>()

/**
 * The crossings of an area that stand in one of its neighborhoods (by their ids in streetsOfArea). A crossing on the
 * border belongs to both neighbors.
 */
export function nodesOfNeighborhood(area: string | readonly string[], neighborhood: string): ReadonlySet<number> {
  const key = `${areaKey(area)}:${neighborhood}`
  let nodes = areaNodes.get(key)
  if (!nodes) {
    if (!areaOf(area).includes(neighborhood)) throw new Error(`El barrio ${neighborhood} no está en el área ${areaKey(area)}.`)
    const own = new Set(streetsOf(neighborhood).nodes.map(coordinateKey))
    const found = new Set<number>()
    streetsOfArea(area).nodes.forEach((point, id) => {
      if (own.has(coordinateKey(point))) found.add(id)
    })
    nodes = found
    areaNodes.set(key, nodes)
  }
  return nodes
}

const bikeNetworks = new Map<string, StreetNetwork>()
const vehicleNetworks = new Map<string, StreetNetwork>()

/** The streets of an area as a bike sees them: addresses and restaurants are placed on this network. */
export function bikeNetworkOfArea(area: string | readonly string[]): StreetNetwork {
  const key = areaKey(area)
  let network = bikeNetworks.get(key)
  if (!network) {
    network = createNetwork(streetsOfArea(area), bikeProfile(routing))
    bikeNetworks.set(key, network)
  }
  return network
}

/** The streets of an area as a vehicle of the Vehículos tab sees them. */
export function networkOfArea(area: string | readonly string[], vehicle: string): StreetNetwork {
  const key = `${areaKey(area)}:${vehicle}`
  let network = vehicleNetworks.get(key)
  if (!network) {
    const row = vehicles[vehicle]
    if (!row) throw new Error(`El vehículo ${vehicle} no está en la hoja Vehículos.`)
    network = createNetwork(streetsOfArea(area), vehicleProfile(vehicle, row, routing))
    vehicleNetworks.set(key, network)
  }
  return network
}

/** The streets as a bike sees them: addresses and restaurants are placed on this network. */
export function bikeNetworkOf(neighborhood: string): StreetNetwork {
  return bikeNetworkOfArea(neighborhood)
}

/** The streets as a vehicle of the Vehículos tab sees them. */
export function networkOf(neighborhood: string, vehicle: string): StreetNetwork {
  return networkOfArea(neighborhood, vehicle)
}
