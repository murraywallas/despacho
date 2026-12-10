import { ArrowLeft, Play, UserPlus } from 'lucide-react'
import { economy, vehicles } from '../game/balance'
import { dayBalance, neighborhoodPriceKr, startingFleetOf, type FreePlayState } from '../game/freePlay'
import { freePlay } from '../game/freePlayBalance'
import { canHire, dayCostKr, runVehicles, vehicleCostForKr } from '../game/freePlayGarage'
import { t } from '../i18n'
import { useFreePlayStore } from '../store/freePlayStore'
import { useScreenStore } from '../store/screenStore'
import { eventName } from './eventText'
import { formatKr } from './formatKr'
import { formatRating } from './formatRating'
import { FreePlayCityMap } from './FreePlayCityMap'
import { playFreeDay } from './freePlayActions'
import { neighborhoodName, PANEL_INSET } from './levelText'
import { VehicleIcon } from './VehicleIcon'
import { vehicleName } from './vehicleName'
import './garage.css'
import './levels.css'
import './free-play.css'

/** A vehicle in a rider's list: free for a rider of the starting fleet on their own vehicle, its cost per day otherwise. */
function optionLabel(place: number, vehicle: string): string {
  const cost = vehicleCostForKr(place, vehicle)
  if (place >= startingFleetOf().length) return t('garage.option', { vehicle: vehicleName(vehicle), cost: formatKr(cost) })
  return cost > 0
    ? t('garage.optionMore', { vehicle: vehicleName(vehicle), cost: formatKr(cost) })
    : t('garage.optionIncluded', { vehicle: vehicleName(vehicle) })
}

/**
 * Between two days of free play: what today brings, the money, each rider's vehicle, hiring one more (#159) and,
 * on the city map, buying a neighborhood (#160).
 */
export function FreePlayGarageScreen() {
  const run = useFreePlayStore((state) => state.run)
  if (!run) return null
  return <FreeGarage run={run} />
}

function FreeGarage({ run }: { run: FreePlayState }) {
  const showLevels = useScreenStore((state) => state.showLevels)
  const setVehicle = useFreePlayStore((state) => state.setVehicle)
  const hire = useFreePlayStore((state) => state.hire)
  const buy = useFreePlayStore((state) => state.buy)
  const today = dayBalance(run)
  const events = (today.events ?? []).map((event) => eventName(event.event))
  const yesterday = run.history.at(-1)
  const options = runVehicles(run)

  return (
    <main className="levels" aria-labelledby="free-garage-title">
      <FreePlayCityMap run={run} onBuy={buy} leftInset={PANEL_INSET} />
      <section className="levels__panel floating-panel garage" data-testid="free-garage">
        <p className="levels__app">{t('free.eyebrow')}</p>
        <h1 className="levels__title" id="free-garage-title" data-testid="free-garage-day">
          {t('free.day', { day: run.day })}
        </h1>
        <p className="levels__intro" data-testid="free-today">
          {t('free.garage.today', {
            restaurants: today.restaurants.count,
            interval: Math.round(today.orders.spawnIntervalSec),
          })}{' '}
          {events.length > 0 ? t('free.garage.events', { events: events.join(', ') }) : t('free.garage.noEvents')}
        </p>
        {!run.closed && (
          <p className="levels__intro" data-testid="free-neighborhoods">
            {t('free.garage.neighborhoods', {
              names: run.neighborhoods.map(neighborhoodName).join(', '),
              price: formatKr(neighborhoodPriceKr(run)),
              restaurants: freePlay.newNeighborhoodRestaurants,
            })}
          </p>
        )}
        {yesterday && (
          <p className="levels__intro" data-testid="free-yesterday">
            {t('free.garage.yesterday', {
              day: yesterday.day,
              rating: formatRating(yesterday.average),
              profit: formatKr(yesterday.profitKr),
            })}
          </p>
        )}
        {run.badDays > 0 && !run.closed && (
          <p className="garage__warning" role="status" data-testid="free-bad-days">
            {t('free.garage.badDays', { count: run.badDays, max: freePlay.badDaysToClose, below: formatRating(freePlay.badDayBelow) })}
          </p>
        )}

        <dl className="garage__money">
          <div>
            <dt>{t('results.money.total')}</dt>
            <dd data-testid="free-money">{formatKr(run.moneyKr)}</dd>
          </div>
          <div>
            <dt>{t('free.garage.cost')}</dt>
            <dd data-testid="free-cost">{formatKr(dayCostKr(run))}</dd>
          </div>
          <div>
            <dt>{t('free.garage.riders')}</dt>
            <dd data-testid="free-riders">{t('free.garage.ridersValue', { count: run.fleet.length, max: freePlay.maxRiders })}</dd>
          </div>
        </dl>

        <ol className="garage__fleet" data-testid="free-fleet">
          {run.fleet.map((vehicle, place) => {
            const row = vehicles[vehicle]
            const label = t('riders.name', { number: place + 1 })
            return (
              <li key={place} className="garage__rider">
                <span className="briefing__badge" aria-hidden>
                  {place + 1}
                </span>
                <VehicleIcon vehicle={vehicle} size={18} aria-hidden />
                <select
                  className="garage__select"
                  value={vehicle}
                  onChange={(event) => setVehicle(place, event.target.value)}
                  aria-label={t('garage.vehicleOf', { rider: label })}
                  disabled={run.closed}
                >
                  {options.map((option) => (
                    <option key={option} value={option}>
                      {optionLabel(place, option)}
                    </option>
                  ))}
                </select>
                {row && (
                  <span className="briefing__rider-stats">
                    {t('briefing.vehicleStats', { speed: row.speedKmh, capacity: row.capacity })}
                  </span>
                )}
              </li>
            )
          })}
        </ol>

        {!run.closed && (
          <div className="garage__hire">
            <p>{t('free.garage.hireNote', { max: freePlay.maxRiders })}</p>
            {run.fleet.length < freePlay.maxRiders && (
              <button type="button" className="briefing__back" onClick={hire} disabled={!canHire(run)} data-testid="free-hire">
                <UserPlus size={16} aria-hidden />
                {t('free.garage.hire', { cost: formatKr(economy.hireRiderKr) })}
              </button>
            )}
          </div>
        )}

        {run.closed && (
          <p className="garage__warning" role="status" data-testid="free-closed">
            {t('free.garage.closed')}
          </p>
        )}

        <div className="briefing__actions">
          <button type="button" className="briefing__back" onClick={showLevels}>
            <ArrowLeft size={16} aria-hidden />
            {t('free.backToStart')}
          </button>
          {!run.closed && (
            <button type="button" className="briefing__start" onClick={playFreeDay} autoFocus data-testid="free-start">
              <Play size={16} aria-hidden />
              {t('free.garage.start', { day: run.day })}
            </button>
          )}
        </div>
      </section>
    </main>
  )
}
