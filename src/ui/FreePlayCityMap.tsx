import 'maplibre-gl/dist/maplibre-gl.css'
import { Lock, ShoppingCart } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { neighborhoods } from '../game/balance'
import { neighborhoodPriceKr, type FreePlayState } from '../game/freePlay'
import { cityNeighborhoods, missingKrForNeighborhood, neighborhoodStatusOf } from '../game/freePlayCity'
import { STREETS } from '../game/neighborhoods'
import { t } from '../i18n'
import { AttributionControl, MapLibreMap } from '../map/maplibre'
import { fallbackStyle, LIGHTS, loadNightStyle } from '../map/nightStyle'
import { formatKr } from './formatKr'
import { neighborhoodName } from './levelText'

const ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>'
/** Space around the city, in CSS pixels. */
const FIT_PADDING = 48
/** Room for a label centered on a neighborhood at the edge of the city (the "coming soon" ones are just a point). */
const LABEL_ROOM = 96

/** [west, south, east, north] of a neighborhood: its streets, or just its middle when it has none yet. */
function boxOf(id: string): [number, number, number, number] {
  const streets = STREETS[id]
  if (streets) {
    const [south, west, north, east] = streets.bbox
    return [west, south, east, north]
  }
  const { centerLat = 0, centerLon = 0 } = neighborhoods[id] ?? {}
  return [centerLon, centerLat, centerLon, centerLat]
}

/** Where a neighborhood sits on the screen, in CSS pixels. */
interface Placed {
  readonly left: number
  readonly top: number
  readonly width: number
  readonly height: number
}

interface FreePlayCityMapProps {
  readonly run: FreePlayState
  readonly onBuy: (id: string) => void
  /** Part of the screen covered by the floating panel on the left, so the city shows beside it. */
  readonly leftInset: number
}

/**
 * Free play's Copenhagen, between days (#160): the open neighborhoods framed, the closed ones dimmed with their
 * name and price, and a buy button on each one next to an open neighborhood. Those without streets yet show as
 * "coming soon".
 */
export function FreePlayCityMap({ run, onBuy, leftInset }: FreePlayCityMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [placed, setPlaced] = useState<Readonly<Record<string, Placed>>>({})
  const ids = cityNeighborhoods()
  const idsKey = ids.join(',')
  const price = formatKr(neighborhoodPriceKr(run))
  const missing = missingKrForNeighborhood(run)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    let cancelled = false
    const boxes = idsKey.split(',').map((id) => [id, boxOf(id)] as const)
    const instance = new MapLibreMap({
      container,
      style: fallbackStyle(LIGHTS.night),
      bounds: [
        [Math.min(...boxes.map(([, box]) => box[0])), Math.min(...boxes.map(([, box]) => box[1]))],
        [Math.max(...boxes.map(([, box]) => box[2])), Math.max(...boxes.map(([, box]) => box[3]))],
      ],
      fitBoundsOptions: {
        padding: { top: LABEL_ROOM, bottom: LABEL_ROOM, right: FIT_PADDING + LABEL_ROOM, left: leftInset + FIT_PADDING },
      },
      interactive: false,
      attributionControl: false,
    })
    instance.addControl(new AttributionControl({ compact: true, customAttribution: ATTRIBUTION }))
    const place = () => {
      const next: Record<string, Placed> = {}
      for (const [id, [west, south, east, north]] of boxes) {
        const topLeft = instance.project([west, north])
        const bottomRight = instance.project([east, south])
        next[id] = { left: topLeft.x, top: topLeft.y, width: bottomRight.x - topLeft.x, height: bottomRight.y - topLeft.y }
      }
      setPlaced(next)
    }
    place()
    instance.on('resize', place)
    instance.on('move', place)
    void loadNightStyle(fetch, LIGHTS.night).then(({ style, online }) => {
      if (!cancelled && online) instance.setStyle(style)
    })
    return () => {
      cancelled = true
      instance.remove()
    }
  }, [idsKey, leftInset])

  return (
    <div className="city-map">
      <div className="backdrop-map map-view" ref={containerRef} data-testid="free-city-map" />
      {run.neighborhoods.map((id) => placed[id] && <div key={id} className="city-map__outline free-city__open" style={placed[id]} aria-hidden />)}
      <ul className="city-map__areas free-city__areas" aria-label={t('free.city.title')}>
        {ids.map((id) => {
          const spot = placed[id]
          const status = neighborhoodStatusOf(run, id)
          const name = neighborhoodName(id)
          const action = missing > 0 ? t('free.city.missing', { price, missing: formatKr(missing) }) : t('free.city.buy', { price })
          return (
            <li
              key={id}
              className="city-map__area free-city__area"
              data-status={status}
              data-testid="free-neighborhood"
              data-neighborhood={id}
              style={spot ? { left: spot.left + spot.width / 2, top: spot.top + spot.height / 2 } : { visibility: 'hidden' }}
            >
              <span className="city-map__name">{name}</span>
              <span className="city-map__status">
                {status === 'open' && t('free.city.open')}
                {status === 'soon' && t('free.city.soon')}
                {status === 'notNeighbor' && (
                  <>
                    <Lock size={12} aria-hidden />
                    {t('free.city.notNeighbor', { price })}
                  </>
                )}
              </span>
              {status === 'forSale' && !run.closed && (
                <button
                  type="button"
                  className="briefing__start free-city__buy"
                  onClick={() => onBuy(id)}
                  disabled={missing > 0}
                  aria-label={t('free.city.buyLabel', { name, action })}
                  data-testid="free-buy"
                >
                  <ShoppingCart size={14} aria-hidden />
                  {action}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
