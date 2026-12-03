/**
 * Before the shift starts, the player places the riders on the map: where each one is when the clock starts, and
 * the base an electric vehicle goes back to for charging. Pure.
 */
import { networkFor, type CityMap } from './cityMap'
import type { Rider } from './riders'
import { nearestNode } from './routing'
import type { LonLat } from './streetGraph'

/**
 * The riders with this one moved to the street crossing closest to a point (one its vehicle can ride), which is
 * also their new base. Only a free rider moves; the same array when nothing changes.
 */
export function placeRider(map: CityMap, riders: readonly Rider[], riderId: string, point: LonLat): readonly Rider[] {
  const rider = riders.find((candidate) => candidate.id === riderId)
  if (!rider || rider.status !== 'idle') return riders
  const node = nearestNode(networkFor(map, rider.vehicle), point)
  if (node === rider.node && node === rider.home) return riders
  return riders.map((candidate) => (candidate.id === riderId ? { ...candidate, node, home: node } : candidate))
}
