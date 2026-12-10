import { House, RotateCcw } from 'lucide-react'
import { freePlay } from '../game/freePlayBalance'
import { runSummary } from '../game/freePlayRecord'
import { t } from '../i18n'
import { useFreePlayStore } from '../store/freePlayStore'
import { useScreenStore } from '../store/screenStore'
import { BackdropMap } from './BackdropMap'
import { formatKr } from './formatKr'
import { formatRating } from './formatRating'
import { PANEL_INSET } from './levelText'
import './garage.css'
import './levels.css'
import './free-play.css'

/** The dispatch center closed (#161): how long the run lasted, the record, and a new run or back to the start. */
export function FreePlayOverScreen() {
  const run = useFreePlayStore((state) => state.run)
  const bestDays = useFreePlayStore((state) => state.bestDays)
  const newRun = useFreePlayStore((state) => state.newRun)
  const showFreeGarage = useScreenStore((state) => state.showFreeGarage)
  const showLevels = useScreenStore((state) => state.showLevels)
  if (!run) return null
  const summary = runSummary(run)
  const stats = [
    { key: 'days', label: t('free.over.days'), value: String(summary.days) },
    { key: 'delivered', label: t('free.over.delivered'), value: String(summary.delivered) },
    { key: 'money', label: t('results.money.total'), value: formatKr(summary.moneyKr) },
    { key: 'neighborhoods', label: t('free.over.neighborhoods'), value: String(summary.neighborhoods) },
  ]

  return (
    <main className="levels" aria-labelledby="free-over-title">
      <BackdropMap leftInset={PANEL_INSET} neighborhood={run.neighborhoods[0]} />
      <section className="levels__panel floating-panel garage" data-testid="free-over">
        <p className="levels__app">{t('free.eyebrow')}</p>
        <h1 className="levels__title" id="free-over-title">
          {t('free.over.title')}
        </h1>
        <p className="levels__intro">{t('free.over.intro', { days: summary.days, bad: freePlay.badDaysToClose, below: formatRating(freePlay.badDayBelow) })}</p>

        <dl className="garage__money free-over__stats" data-testid="free-over-stats">
          {stats.map((stat) => (
            <div key={stat.key} data-testid={`free-over-${stat.key}`}>
              <dt>{stat.label}</dt>
              <dd>{stat.value}</dd>
            </div>
          ))}
        </dl>

        <p className="free-over__record" data-testid="free-over-record">
          {summary.days >= bestDays ? t('free.over.newRecord', { days: summary.days }) : t('free.record', { days: bestDays })}
        </p>

        <div className="briefing__actions">
          <button type="button" className="briefing__back" onClick={showLevels}>
            <House size={16} aria-hidden />
            {t('free.backToStart')}
          </button>
          <button
            type="button"
            className="briefing__start"
            onClick={() => {
              newRun()
              showFreeGarage()
            }}
            autoFocus
          >
            <RotateCcw size={16} aria-hidden />
            {t('free.entry.new')}
          </button>
        </div>
      </section>
    </main>
  )
}
