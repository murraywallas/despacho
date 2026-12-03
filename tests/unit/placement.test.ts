import { beforeEach, describe, expect, test } from 'vitest'
import { placeRider } from '../../src/game/placement'
import { useShiftStore } from '../../src/store/shiftStore'
import type { Rider } from '../../src/game/riders'
import { lonLatAt, nodeAt, smallCity } from './smallCity'

const map = smallCity([nodeAt(3, 0), nodeAt(0, 4)])
const riders: readonly Rider[] = [
  { id: 'k1', number: 1, vehicle: 'bike', node: nodeAt(0, 0), home: nodeAt(0, 0), status: 'idle' },
  { id: 'k2', number: 2, vehicle: 'bike', node: nodeAt(1, 0), home: nodeAt(1, 0), status: 'toRestaurant' },
]

describe('ubicar a los repartidores antes del turno', () => {
  test('el repartidor va a la esquina más cercana al punto, y esa pasa a ser su base', () => {
    const placed = placeRider(map, riders, 'k1', lonLatAt(2.2, 3.1))
    expect(placed[0]).toMatchObject({ node: nodeAt(2, 3), home: nodeAt(2, 3) })
    expect(placed[1]).toBe(riders[1])
  })

  test('fuera del barrio, queda en la esquina del borde más cercana', () => {
    expect(placeRider(map, riders, 'k1', lonLatAt(-3, 9))[0].node).toBe(nodeAt(0, 4))
  })

  test('soltarlo donde ya está, o mover a uno ocupado o que no existe, no cambia nada', () => {
    expect(placeRider(map, riders, 'k1', lonLatAt(0.1, 0.1))).toBe(riders)
    expect(placeRider(map, riders, 'k2', lonLatAt(3, 3))).toBe(riders)
    expect(placeRider(map, riders, 'k9', lonLatAt(3, 3))).toBe(riders)
  })
})

describe('el turno espera a que el jugador ubique a los repartidores', () => {
  beforeEach(() => useShiftStore.getState().startLevel('lunch'))

  test('el reloj no corre hasta "Comenzar turno"', () => {
    useShiftStore.getState().tick(5)
    expect(useShiftStore.getState()).toMatchObject({ placing: true, clock: { elapsedSec: 0 } })
    useShiftStore.getState().startShift()
    useShiftStore.getState().tick(5)
    expect(useShiftStore.getState().placing).toBe(false)
    expect(useShiftStore.getState().clock.elapsedSec).toBeGreaterThan(0)
  })

  test('la tecla de pausa también lo empieza', () => {
    useShiftStore.getState().togglePause()
    expect(useShiftStore.getState()).toMatchObject({ placing: false, clock: { paused: false } })
  })

  test('mientras se ubica, mover a un repartidor cambia de dónde arranca y su base; después ya no', () => {
    const { map, riders } = useShiftStore.getState()
    const [first, second] = riders
    const target = map.network.streets.nodes[second.node]
    useShiftStore.getState().placeRider(first.id, target)
    expect(useShiftStore.getState().riders[0]).toMatchObject({ node: second.node, home: second.node })
    useShiftStore.getState().startShift()
    useShiftStore.getState().placeRider(first.id, map.network.streets.nodes[first.node])
    expect(useShiftStore.getState().riders[0].node).toBe(second.node)
  })

  test('jugar otra vez vuelve a pedir que se ubiquen', () => {
    useShiftStore.getState().startShift()
    useShiftStore.getState().restartShift()
    expect(useShiftStore.getState().placing).toBe(true)
  })
})
