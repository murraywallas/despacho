import { economy, experience, prototype, vehicles } from '../game/balance'
import { salaryKr } from '../game/experience'
import { suggestedFleetOf } from '../game/campaign'
import { startingFleetOf } from '../game/freePlay'
import { shiftMoney, type ShiftMoney } from '../game/money'
import type { Order } from '../game/orders'

/** What a vehicle of the Vehículos tab costs per shift. */
function costOf(vehicle: string): number {
  return vehicles[vehicle]?.costPerShiftKr ?? 0
}

/** The fleet that goes out free: a level's own (#141), or the starting fleet of free play. */
export function freeFleetOf(levelId: string | null, freeDay: number | null = null): readonly string[] {
  if (freeDay !== null) return startingFleetOf()
  return levelId ? suggestedFleetOf(levelId) : []
}

/**
 * The money of a shift with the game's numbers: the orders the riders handled, their salaries, and what their
 * vehicles cost beyond the fleet that comes free.
 */
export function moneyOfShift(
  orders: readonly Order[],
  riders: readonly { readonly vehicle: string; readonly level?: number }[],
  base: readonly string[] = [],
): ShiftMoney {
  return shiftMoney(
    orders,
    riders.map((rider) => rider.vehicle),
    costOf,
    prototype.heat,
    prototype.rating,
    economy,
    riders.reduce((sum, rider) => sum + salaryKr(rider.level ?? 0, experience), 0),
    base,
  )
}
