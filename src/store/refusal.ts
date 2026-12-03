import type { Rider } from '../game/riders'
import { capacityOf } from '../game/shift'

/** Why a rider couldn't take the orders picked. */
export interface Refusal {
  readonly riderId: string
  readonly reason: 'busy' | 'full'
  readonly seq: number
}

/** Why picking this rider for these orders did nothing, if it's one the player should hear about. */
export function refusalFor(state: { readonly refusal: Refusal | null }, rider: Rider, count: number): { refusal: Refusal } | undefined {
  const reason = rider.status !== 'idle' ? 'busy' : count > capacityOf(rider.vehicle) ? 'full' : undefined
  return reason ? { refusal: { riderId: rider.id, reason, seq: (state.refusal?.seq ?? 0) + 1 } } : undefined
}
