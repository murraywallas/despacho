/**
 * The city of a shift: the street network of the area and where the restaurants are.
 * Everything in the game stands on a crossing of the network (a node id). Pure.
 */
import { randomInt, type Random } from './random'
import { mutuallyReachable, type StreetNetwork } from './routing'
import { distanceM, FLAG, type LonLat } from './streetGraph'

/** A crossing of the street network. */
export type NodeId = number

export interface Restaurant {
  /** "r1", "r2"… */
  readonly id: string
  /** Short label drawn on the map: "A", "B"… */
  readonly label: string
  readonly node: NodeId
  /**
   * Free play: the neighborhood it stands in and its id there ("r1"…), which give it its name. Missing in a
   * level, where the id is already the one of the neighborhood.
   */
  readonly home?: { readonly neighborhood: string; readonly id: string }
}

export interface CityMap {
  /** The streets of the area as a bike sees them: positions, addresses and restaurants are placed on it. */
  readonly network: StreetNetwork
  /** The streets as each vehicle of the fleet sees them, by vehicle id. */
  readonly networks: Readonly<Record<string, StreetNetwork>>
  readonly restaurants: readonly Restaurant[]
  /**
   * Crossings where people live: on a street cars can use (not inside a park), and with a route to and from
   * every other one. Customers and riders start here.
   */
  readonly addresses: readonly NodeId[]
}

const FIRST_LABEL = 'A'.charCodeAt(0)

/** Where a crossing is on the map. */
export function positionOf(map: Pick<CityMap, 'network'>, node: NodeId): LonLat {
  return map.network.streets.nodes[node]
}

/** The crossing closest to the middle of the area: the seed for "everything reachable from everything". */
function centralNode(network: StreetNetwork): NodeId {
  const [south, west, north, east] = network.streets.bbox
  const middle: LonLat = [(west + east) / 2, (south + north) / 2]
  let best = 0
  let bestDistance = Infinity
  network.graph.forEachNode((node) => {
    const distance = distanceM(network.streets.nodes[node.id as number], middle)
    if (distance < bestDistance) {
      bestDistance = distance
      best = node.id as number
    }
  })
  return best
}

/** The streets a vehicle uses on this map (the bike's, for a vehicle without its own). */
export function networkFor(map: Pick<CityMap, 'network' | 'networks'>, vehicle: string): StreetNetwork {
  return map.networks[vehicle] ?? map.network
}

/**
 * Crossings on streets cars can use, reachable both ways from the middle of the area by every vehicle given,
 * in id order.
 */
export function findAddresses(network: StreetNetwork, kind?: 'major', others: readonly StreetNetwork[] = []): NodeId[] {
  const everyone = [network, ...others].map((each) => mutuallyReachable(each, centralNode(network)))
  const reachable = { has: (node: NodeId) => everyone.every((set) => set.has(node)) }
  const nodes = new Set<NodeId>()
  for (const [a, b, , kindIndex, flags] of network.streets.edges) {
    if (!(flags & FLAG.car)) continue
    if (kind && network.streets.kinds[kindIndex] !== kind) continue
    if (reachable.has(a)) nodes.add(a)
    if (reachable.has(b)) nodes.add(b)
  }
  return [...nodes].sort((a, b) => a - b)
}

/** Several restaurants close together (Kødbyen in Vesterbro): many orders leave from the same corner. */
export interface RestaurantCluster {
  readonly center: LonLat
  readonly radiusM: number
  /** How many of the restaurants stand inside the circle. */
  readonly count: number
}

/**
 * Picks `count` different crossings for the restaurants: first the cluster's, on any street inside its circle,
 * then the rest on main streets anywhere. The cluster's restaurants get the first letters (A, B…). No two stand
 * closer than minSpacingM, so their pins don't cover each other on the map.
 */
export function placeRestaurants(
  network: StreetNetwork,
  count: number,
  random: Random,
  others: readonly StreetNetwork[] = [],
  cluster?: RestaurantCluster,
  minSpacingM = 0,
): Restaurant[] {
  const spots = findAddresses(network, 'major', others)
  const inCluster = Math.min(cluster?.count ?? 0, count)
  const clusterSpots = cluster
    ? findAddresses(network, undefined, others).filter(
        (node) => distanceM(network.streets.nodes[node], cluster.center) <= cluster.radiusM,
      )
    : []
  if (inCluster > clusterSpots.length) throw new Error(`No entran ${inCluster} restaurantes en la zona elegida.`)
  if (count - inCluster > spots.length) throw new Error(`No entran ${count} restaurantes en las avenidas del barrio.`)
  const restaurants: Restaurant[] = []
  while (restaurants.length < count) {
    const from = restaurants.length < inCluster ? clusterSpots : spots
    const node = from[randomInt(random, from.length)]
    const position = network.streets.nodes[node]
    const tooClose = (restaurant: Restaurant) =>
      restaurant.node === node || distanceM(network.streets.nodes[restaurant.node], position) < minSpacingM
    if (restaurants.some(tooClose)) continue
    const number = restaurants.length + 1
    restaurants.push({ id: `r${number}`, label: String.fromCharCode(FIRST_LABEL + number - 1), node })
  }
  return restaurants
}

/** Free play: the restaurants of one open neighborhood, on its own crossings of the joined area. */
export interface RestaurantGroup {
  readonly neighborhood: string
  readonly count: number
  readonly nodes: ReadonlySet<NodeId>
}

/**
 * Picks the restaurants of each neighborhood on main streets inside it, in the order given: letters and ids run
 * across the whole city (A, B, C…), and each one keeps its place in its own neighborhood for its name. No two
 * stand closer than minSpacingM.
 */
export function placeGroupedRestaurants(
  network: StreetNetwork,
  groups: readonly RestaurantGroup[],
  random: Random,
  others: readonly StreetNetwork[] = [],
  minSpacingM = 0,
): Restaurant[] {
  const spots = findAddresses(network, 'major', others)
  const restaurants: Restaurant[] = []
  for (const group of groups) {
    const own = spots.filter((node) => group.nodes.has(node))
    if (group.count > own.length) throw new Error(`No entran ${group.count} restaurantes en las avenidas de ${group.neighborhood}.`)
    let placed = 0
    let tries = 0
    while (placed < group.count) {
      if (tries++ > own.length * 50) throw new Error(`No entran ${group.count} restaurantes separados en ${group.neighborhood}.`)
      const node = own[randomInt(random, own.length)]
      const position = network.streets.nodes[node]
      const tooClose = (restaurant: Restaurant) =>
        restaurant.node === node || distanceM(network.streets.nodes[restaurant.node], position) < minSpacingM
      if (restaurants.some(tooClose)) continue
      placed++
      const number = restaurants.length + 1
      restaurants.push({
        id: `r${number}`,
        label: String.fromCharCode(FIRST_LABEL + number - 1),
        node,
        home: { neighborhood: group.neighborhood, id: `r${placed}` },
      })
    }
  }
  return restaurants
}

/**
 * The city of a shift. networks: the streets of each vehicle of the fleet, by vehicle id. With groups (free play),
 * each neighborhood's restaurants stand inside it and restaurantCount and cluster are not used.
 */
export function createCityMap(
  network: StreetNetwork,
  restaurantCount: number,
  random: Random,
  networks: Readonly<Record<string, StreetNetwork>> = {},
  cluster?: RestaurantCluster,
  minSpacingM = 0,
  groups?: readonly RestaurantGroup[],
): CityMap {
  const others = Object.values(networks)
  return {
    network,
    networks,
    restaurants: groups
      ? placeGroupedRestaurants(network, groups, random, others, minSpacingM)
      : placeRestaurants(network, restaurantCount, random, others, cluster, minSpacingM),
    addresses: findAddresses(network, undefined, others),
  }
}

/** A random address at least minDistanceM away (straight line) from a crossing. */
export function randomAddress(map: CityMap, random: Random, awayFrom: NodeId, minDistanceM: number): NodeId {
  const from = positionOf(map, awayFrom)
  for (;;) {
    const node = map.addresses[randomInt(random, map.addresses.length)]
    if (distanceM(positionOf(map, node), from) >= minDistanceM) return node
  }
}
