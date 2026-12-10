/**
 * The street graph format shared by the exporter (scripts/streets) and the game. Pure, no imports:
 * the exporter runs it straight from Node.
 */

/** major: main streets · minor: residential and small streets · cycleway: bike only · foot: pedestrian ways. */
export const STREET_KINDS = ['major', 'minor', 'cycleway', 'foot'] as const
export type StreetKind = (typeof STREET_KINDS)[number]

/** Flags of a stretch, as bits. */
export const FLAG = {
  bike: 1,
  car: 2,
  /** Cars may only go from the first node to the second. */
  carOneway: 4,
  /** Bikes may only go from the first node to the second. */
  bikeOneway: 8,
  /** Has a cycle track or lane (or is a cycleway). */
  cycleTrack: 16,
  /** Paved with cobblestones (sett): slow for small wheels. */
  cobblestone: 32,
  /** A pedestrian way (pedestrian street, footway, path): only vehicles allowed on foot ways use it. */
  foot: 64,
} as const

export const ATTRIBUTION = '© OpenStreetMap contributors (ODbL), https://www.openstreetmap.org/copyright'

/** [lon, lat] */
export type LonLat = readonly [number, number]

/** [from, to, length in meters, kind index, flags] */
export type StreetEdge = readonly [number, number, number, number, number]

export interface StreetGraphFile {
  readonly attribution: string
  /** When OpenStreetMap had this data. */
  readonly osmTimestamp: string
  /** [south, west, north, east] */
  readonly bbox: readonly [number, number, number, number]
  readonly kinds: readonly StreetKind[]
  /** [lon, lat] per node; the index is the node id. */
  readonly nodes: readonly LonLat[]
  readonly edges: readonly StreetEdge[]
}

const EARTH_RADIUS_M = 6_371_000

/** Distance in meters between two [lon, lat] points. */
export function distanceM(a: LonLat, b: LonLat): number {
  const toRad = Math.PI / 180
  const dLat = (b[1] - a[1]) * toRad
  const dLon = (b[0] - a[0]) * toRad
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

export const coordinateKey = (point: LonLat): string => `${point[0]},${point[1]}`

/**
 * One street graph out of the graphs of neighboring areas. Neighbors share the crossings along their border: the
 * same OpenStreetMap node has the same coordinates in both files, so it becomes one crossing and a route can go
 * from one area into the other. A stretch in both files is kept once. The first file keeps its node ids.
 */
export function mergeStreetGraphs(files: readonly StreetGraphFile[]): StreetGraphFile {
  if (files.length === 0) throw new Error('No hay calles para unir.')
  if (files.length === 1) return files[0]
  const kinds = files[0].kinds
  const nodes: LonLat[] = []
  const nodeIds = new Map<string, number>()
  const edges: StreetEdge[] = []
  const edgeKeys = new Set<string>()
  for (const file of files) {
    if (file.kinds.join() !== kinds.join()) throw new Error('Los archivos de calles tienen tipos de calle distintos.')
    const idOf = file.nodes.map((point) => {
      const key = coordinateKey(point)
      let id = nodeIds.get(key)
      if (id === undefined) {
        id = nodes.length
        nodeIds.set(key, id)
        nodes.push(point)
      }
      return id
    })
    for (const [from, to, lengthM, kind, flags] of file.edges) {
      // Two OSM ways over the same pair of crossings (a street and a footway) stay as two stretches.
      const edge: StreetEdge = [idOf[from], idOf[to], lengthM, kind, flags]
      const key = `${edge[0]}-${edge[1]}-${kind}-${flags}`
      if (edgeKeys.has(key)) continue
      edgeKeys.add(key)
      edges.push(edge)
    }
  }
  const boxes = files.map((file) => file.bbox)
  return {
    attribution: files[0].attribution,
    // The oldest data among the files.
    osmTimestamp: files.map((file) => file.osmTimestamp).sort()[0],
    bbox: [
      Math.min(...boxes.map((box) => box[0])),
      Math.min(...boxes.map((box) => box[1])),
      Math.max(...boxes.map((box) => box[2])),
      Math.max(...boxes.map((box) => box[3])),
    ],
    kinds,
    nodes,
    edges,
  }
}

/** True when two street graphs share at least one crossing: their areas touch and a route can cross the border. */
export function sharesCrossings(a: StreetGraphFile, b: StreetGraphFile): boolean {
  const keys = new Set(a.nodes.map(coordinateKey))
  return b.nodes.some((point) => keys.has(coordinateKey(point)))
}
