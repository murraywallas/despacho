import { Ban, Bike, CircleAlert, PackageCheck, Radio, ReceiptText, UserCheck } from 'lucide-react'
import type { RadioKind } from '../game/radio'
import { t } from '../i18n'
import { useRadioStore } from '../store/radioStore'
import { useShiftStore } from '../store/shiftStore'
import { formatGameTime } from './formatClock'
import { gameTimeFrom } from './levelText'
import { customerFor } from './customerText'
import { addressLine } from '../game/customers'
import { radioText } from './radioText'
import { useArea } from './useNeighborhood'

/** Lines on screen at once: the radio tells what just happened, it is not a log to read. */
const SHOWN = 3
const ICON_SIZE = 14

const ICONS: Record<RadioKind, typeof Radio> = {
  newOrder: ReceiptText,
  pickedUp: Bike,
  delivered: PackageCheck,
  riderFree: UserCheck,
  late: CircleAlert,
  cancelled: Ban,
}

/** The event radio, at the bottom of the map between the panels. It can be hidden. */
export function RadioFeed() {
  const entries = useRadioStore((state) => state.entries)
  const hidden = useRadioStore((state) => state.hidden)
  const toggleHidden = useRadioStore((state) => state.toggleHidden)
  const restaurants = useShiftStore((state) => state.map.restaurants)
  const neighborhood = useShiftStore((state) => state.neighborhood)
  const area = useArea()
  const time = gameTimeFrom(useShiftStore((state) => state.balance))
  const shown = entries.slice(-SHOWN)
  const map = useShiftStore((state) => state.map)
  const orders = useShiftStore((state) => state.orderQueue.orders)
  // "Mette Hansen (Jagtvej 34)": who got a delivery, by its order number.
  const customerOfNumber = (number: number) => {
    const order = orders.find((candidate) => candidate.number === number)
    if (!order) return undefined
    const customer = customerFor(map, order, area)
    return customer.address ? `${customer.name} (${addressLine(customer.address)})` : customer.name
  }

  return (
    <section className={`radio${hidden ? ' radio--hidden' : ''}`} aria-label={t('radio.title')}>
      <button
        type="button"
        className="radio__toggle"
        onClick={toggleHidden}
        aria-pressed={!hidden}
        aria-label={hidden ? t('radio.show') : t('radio.hide')}
        title={hidden ? t('radio.show') : t('radio.hide')}
      >
        <Radio size={ICON_SIZE} aria-hidden />
      </button>
      {!hidden && (
        <ol className="radio__lines floating-panel" role="log" aria-live="polite" data-testid="radio">
          {shown.length === 0 && <li className="radio__line radio__line--empty">{t('radio.empty')}</li>}
          {shown.map(({ id, item }) => {
            const Icon = ICONS[item.kind]
            return (
              <li key={id} className={`radio__line radio__line--${item.kind}${item.mood ? ` radio__line--${item.mood}` : ''}`}>
                <span className="radio__time">{formatGameTime(item.atSec, time)}</span>
                <Icon size={ICON_SIZE} aria-hidden className="radio__icon" />
                <span className="radio__text">{radioText(item, restaurants, neighborhood, customerOfNumber)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
