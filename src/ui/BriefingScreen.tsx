import { ArrowLeft, Map as MapIcon, Wrench } from 'lucide-react'
import { levels, shift as shiftBalance, vehicles } from '../game/balance'
import { balanceFor, briefingOf, createLevelShift, neighborhoodOf } from '../game/levels'
import { positionOf } from '../game/cityMap'
import { shiftSettingsFrom } from '../game/shift'
import { hasText, locale, t } from '../i18n'
import { useProgressStore } from '../store/progressStore'
import { useScreenStore } from '../store/screenStore'
import { useShiftStore } from '../store/shiftStore'
import { formatGameTime, gameMinutes } from './formatClock'
import { formatRating } from './formatRating'
import { levelHours, levelName, gameTimeOf, mapLightOf, neighborhoodName, PANEL_INSET } from './levelText'
import { VEHICLE_TEXT, VehicleIcon } from './VehicleIcon'
import { BackdropMap, type BackdropPin } from './BackdropMap'
import { formatKr } from './formatKr'
import { EventIcon } from './EventNotices'
import { eventEffect, eventName, isMoment } from './eventText'
import { useGarage } from './useGarage'
import { WeatherAdviceNote } from './WeatherAdviceNote'
import { LanguageSwitch } from './LanguageSwitch'
import './garage.css'
import './levels.css'

/** "Kødbyen"; the id itself when es.json has no name for it. */
function zoneName(zone: string): string {
  const key = `zones.${zone}`
  return hasText(key) ? t(key) : zone
}

const METERS_PER_KM = 1000

/** "1,1" ("1.1" in English): kilometers with one decimal. */
function formatKm(meters: number): string {
  return (meters / METERS_PER_KM).toLocaleString(locale(), { maximumFractionDigits: 1 })
}

const pinsByLevel = new Map<string, readonly BackdropPin[]>()

/** The level's restaurants, where its shift puts them (same seed, same places). Worked out once per level. */
function restaurantPins(levelId: string): readonly BackdropPin[] {
  const known = pinsByLevel.get(levelId)
  if (known) return known
  const { map } = createLevelShift(levelId).shift
  const pins = map.restaurants.map((restaurant) => ({
    key: restaurant.id,
    label: restaurant.label,
    lngLat: positionOf(map, restaurant.node),
  }))
  pinsByLevel.set(levelId, pins)
  return pins
}

/** What's coming before a shift: the fleet, how many orders, the deadline and the rush hour. */
export function BriefingScreen() {
  const levelId = useScreenStore((state) => state.briefingLevelId)
  if (!levelId || !levels[levelId]) return null
  return <Briefing levelId={levelId} />
}

function Briefing({ levelId }: { levelId: string }) {
  const showLevels = useScreenStore((state) => state.showLevels)
  const showGarage = useScreenStore((state) => state.showGarage)
  const startFromBriefing = useScreenStore((state) => state.startFromBriefing)
  const startLevel = useShiftStore((state) => state.startLevel)
  const garage = useGarage(levelId)

  const balance = balanceFor(levelId)
  const pins = restaurantPins(levelId)
  const briefing = briefingOf(balance, shiftSettingsFrom(balance).orders)
  const time = gameTimeOf(levelId)
  const start = () => {
    startLevel(levelId, garage.fleet, useProgressStore.getState().xp)
    startFromBriefing()
  }

  return (
    <main className="levels" aria-labelledby="briefing-title">
      <BackdropMap pins={pins} leftInset={PANEL_INSET} light={mapLightOf(levelId)} neighborhood={neighborhoodOf(levelId)} />
      <section className="briefing levels__panel floating-panel" data-testid="briefing">
        <div className="levels__top">
          <p className="levels__app">{t('briefing.eyebrow')}</p>
          <LanguageSwitch />
        </div>
        <h1 className="levels__title" id="briefing-title">
          {levelName(levelId)}
        </h1>
        <p className="levels__intro">
          {neighborhoodName(levels[levelId].neighborhood)} · {levelHours(levelId)}
        </p>

        <dl className="briefing__facts">
          <div className="briefing__fact">
            <dt>{t('briefing.orders')}</dt>
            <dd data-testid="briefing-orders">{t('briefing.ordersValue', { count: briefing.orders })}</dd>
          </div>
          <div className="briefing__fact">
            <dt>{t('briefing.deadline')}</dt>
            <dd>{t('briefing.deadlineValue', { minutes: gameMinutes(briefing.deadlineSec, time) })}</dd>
          </div>
          <div className="briefing__fact">
            <dt>{t('briefing.peak')}</dt>
            <dd>
              {briefing.peak
                ? t('briefing.peakValue', {
                    from: formatGameTime(briefing.peak.fromSec, time),
                    to: formatGameTime(briefing.peak.toSec, time),
                  })
                : t('briefing.noPeak')}
            </dd>
          </div>
        </dl>

        {balance.restaurants.zone && balance.restaurants.zoneRestaurants !== undefined && (
          <p className="briefing__zone" data-testid="briefing-zone">
            {t('briefing.zone', {
              count: balance.restaurants.zoneRestaurants,
              total: balance.restaurants.count,
              zone: zoneName(balance.restaurants.zone),
            })}
          </p>
        )}

        {(balance.events ?? [])
          .filter((event) => event.announced)
          .map((event) => (
            <p key={event.id} className="briefing__zone briefing__event" data-testid="briefing-event">
              <EventIcon event={event.event} size={14} />
              {event.fromSec <= 0 && event.toSec >= balance.shift.durationSec
                ? t('briefing.eventAllShift', { name: eventName(event.event), effect: eventEffect(event) })
                : isMoment(event)
                  ? t('briefing.eventAt', { name: eventName(event.event), from: formatGameTime(event.fromSec, time), effect: eventEffect(event) })
                  : t('briefing.event', {
                      name: eventName(event.event),
                      from: formatGameTime(event.fromSec, time),
                      to: formatGameTime(event.toSec, time),
                      effect: eventEffect(event),
                    })}
            </p>
          ))}

        {garage.advice && (
          <WeatherAdviceNote
            advice={garage.advice}
            fleet={garage.fleet}
            className="briefing__zone briefing__event"
            testId="briefing-weather"
          />
        )}

        {levels[levelId].minCustomerDistanceM !== undefined && (
          <p className="briefing__zone" data-testid="briefing-far">
            {t('briefing.far', { km: formatKm(balance.orders.minCustomerDistanceM) })}
          </p>
        )}

        <div className="briefing__fleet-head">
          <h2 className="briefing__subtitle">{t('briefing.fleet')}</h2>
          <span className="briefing__fleet-cost" data-testid="briefing-cost">
            {t('briefing.fleetCost', { cost: formatKr(garage.costKr), money: formatKr(garage.moneyKr) })}
          </span>
        </div>
        <ol className="briefing__fleet" data-testid="briefing-fleet">
          {garage.fleet.map((vehicle, index) => {
            const key = VEHICLE_TEXT[vehicle]
            const row = vehicles[vehicle]
            const noteKey = `vehicles.${vehicle}.note`
            return (
              <li key={`${vehicle}-${index}`} className="briefing__rider">
                <span className="briefing__badge" aria-hidden>
                  {index + 1}
                </span>
                <VehicleIcon vehicle={vehicle} size={18} aria-hidden />
                <span className="briefing__rider-body">
                  <span className="briefing__rider-name">
                    {t('riders.name', { number: index + 1 })} · {key ? t(key) : vehicle}
                  </span>
                  {hasText(noteKey) && <span className="briefing__rider-note">{t(noteKey)}</span>}
                </span>
                {row && (
                  <span className="briefing__rider-stats">
                    {t('briefing.vehicleStats', { speed: row.speedKmh, capacity: row.capacity })}
                  </span>
                )}
              </li>
            )
          })}
        </ol>

        {!garage.canStart && (
          <p className="briefing__warning" role="status" data-testid="briefing-warning">
            {t('garage.tooExpensive')}
          </p>
        )}

        <p className="briefing__goal">{t('briefing.goal', { win: formatRating(shiftBalance.winAtLeast) })}</p>

        <div className="briefing__actions">
          <button type="button" className="briefing__back" onClick={showLevels}>
            <ArrowLeft size={16} aria-hidden />
            {t('briefing.back')}
          </button>
          <button type="button" className="briefing__back" onClick={showGarage} data-testid="briefing-garage">
            <Wrench size={16} aria-hidden />
            {t('briefing.garage')}
          </button>
          <button type="button" className="briefing__start" onClick={start} disabled={!garage.canStart} autoFocus>
            <MapIcon size={16} aria-hidden />
            {t('briefing.start')}
          </button>
        </div>
      </section>
    </main>
  )
}
