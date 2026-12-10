import type { CityMap } from '../game/cityMap'
import { addressLine, customerOf, type Customer } from '../game/customers'
import { ADDRESSES, addressesOfArea, areaFromKey } from '../game/neighborhoods'
import type { Order } from '../game/orders'

// Finding the nearest address goes through thousands of them: once per order is enough.
const known = new Map<string, Customer>()

const books = new Map<string, ReturnType<typeof addressesOfArea> | undefined>()

/** The addresses of an area, joined once (free play opens several neighborhoods); none if one has no addresses. */
function bookOf(area: string) {
  if (!books.has(area)) {
    const ids = areaFromKey(area)
    books.set(area, ids.every((id) => ADDRESSES[id]) ? addressesOfArea(ids) : undefined)
  }
  return books.get(area)
}

/**
 * Who ordered and where they live, remembered per order. area: the neighborhood of the shift, or its open
 * neighborhoods as one text in free play (areaKey).
 */
export function customerFor(map: CityMap, order: Pick<Order, 'id' | 'customer'>, area: string): Customer {
  const key = `${area}:${order.id}:${order.customer}`
  let customer = known.get(key)
  if (!customer) {
    customer = customerOf(map, order, bookOf(area))
    known.set(key, customer)
  }
  return customer
}

/** "Mette Hansen · Jagtvej 34" (just the name where the area has no addresses). */
export function customerLabel(customer: Customer): string {
  return customer.address ? `${customer.name} · ${addressLine(customer.address)}` : customer.name
}
