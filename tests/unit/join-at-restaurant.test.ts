import { describe, expect, test } from 'vitest'
import { assignOrders } from '../../src/game/dispatch'
import { advanceFleet, startTrip, type MovementSettings } from '../../src/game/movement'
import type { Order } from '../../src/game/orders'
import type { Rider } from '../../src/game/riders'
import { BLOCK_M, nodeAt, smallCity } from './smallCity'

// Restaurant 3 blocks east of the rider, one block per second: the rider gets there at 3 s and #1 is ready at 5 s.
// #2 comes in at the same restaurant while the rider is on the way.
const map = smallCity([nodeAt(3, 0), nodeAt(0, 4)])
const START = 10
const withCapacity = (capacity: number): MovementSettings => ({ metersPerSec: { bike: BLOCK_M }, capacity: { bike: capacity } })

const order = (id: string, number: number, customer: number, readyAtSec: number, restaurantId = 'r1'): Order => ({
  id,
  number,
  restaurantId,
  customer,
  createdAtSec: START + 1,
  readyAtSec,
  deadlineAtSec: START + 120,
  status: 'pending',
})
const rider: Rider = { id: 'k1', number: 1, vehicle: 'bike', node: nodeAt(0, 0), status: 'idle' }

/** The rider goes for #1 only; #2 is waiting at the same restaurant, nobody took it. */
function run(seconds: number, second: Order, settings: MovementSettings) {
  const first = order('o1', 1, nodeAt(3, 4), START + 5)
  const result = assignOrders([first, second], [rider], ['o1'], 'k1', 2)
  if (!result.ok) throw new Error(result.error)
  let riders: readonly Rider[] = [startTrip(map, result.riders[0], result.orders)]
  let orders: readonly Order[] = result.orders
  let now = START
  const step = 0.1
  for (let elapsed = 0; elapsed < seconds - 1e-9; elapsed += step) {
    ;({ riders, orders } = advanceFleet(map, riders, orders, step, now, settings))
    now += step
  }
  return { rider: riders[0], byId: (id: string) => orders.find((o) => o.id === id) as Order }
}

describe('un pedido que entra mientras el repartidor va al restaurante', () => {
  test('si ya está listo cuando retira, se lo lleva también', () => {
    const { rider: out, byId } = run(6, order('o2', 2, nodeAt(4, 4), START + 4), withCapacity(2))
    expect(byId('o2')).toMatchObject({ status: 'pickedUp', riderId: 'k1', pickedUpAtSec: expect.closeTo(START + 5) })
    expect(out.orderIds).toEqual(['o1', 'o2'])
  })

  test('después lo entrega, a continuación del suyo', () => {
    const { rider: out, byId } = run(14, order('o2', 2, nodeAt(4, 4), START + 4), withCapacity(2))
    expect(byId('o1').deliveredAtSec).toBeCloseTo(START + 9)
    expect(byId('o2').deliveredAtSec).toBeCloseTo(START + 10)
    expect(out.status).toBe('idle')
  })

  test('si la cocina todavía no lo terminó, no lo espera: queda para otro', () => {
    const { byId } = run(6, order('o2', 2, nodeAt(4, 4), START + 7), withCapacity(2))
    expect(byId('o2')).toMatchObject({ status: 'pending' })
    expect(byId('o2').riderId).toBeUndefined()
  })

  test('si el vehículo va lleno, no lo lleva', () => {
    const { byId } = run(6, order('o2', 2, nodeAt(4, 4), START + 4), withCapacity(1))
    expect(byId('o2').status).toBe('pending')
  })

  test('un pedido de otro restaurante no se suma', () => {
    const { byId } = run(6, order('o2', 2, nodeAt(4, 4), START + 4, 'r2'), withCapacity(2))
    expect(byId('o2').status).toBe('pending')
  })
})
