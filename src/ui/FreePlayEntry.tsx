import { Infinity as Endless, Play, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { t } from '../i18n'
import { useFreePlayStore } from '../store/freePlayStore'
import { useScreenStore } from '../store/screenStore'
import './free-play.css'

/**
 * Free play on the start screen, next to the levels (#159): continue the saved run on its day, or start a new one.
 * A new one over a run still going asks first: that run is lost.
 */
export function FreePlayEntry() {
  const run = useFreePlayStore((state) => state.run)
  const bestDays = useFreePlayStore((state) => state.bestDays)
  const newRun = useFreePlayStore((state) => state.newRun)
  const showFreeGarage = useScreenStore((state) => state.showFreeGarage)
  const [asking, setAsking] = useState(false)
  const going = run !== null && !run.closed
  const startNew = () => {
    newRun()
    setAsking(false)
    showFreeGarage()
  }

  return (
    <section className="free-entry" aria-labelledby="free-entry-title" data-testid="free-entry">
      <h2 className="free-entry__title" id="free-entry-title">
        <Endless size={14} aria-hidden />
        {t('free.eyebrow')}
      </h2>
      <p className="free-entry__text">
        {run?.closed ? t('free.entry.closed', { day: run.day - 1 }) : t('free.entry.text')}
      </p>
      {bestDays > 0 && (
        <p className="free-entry__record" data-testid="free-record">
          {t('free.record', { days: bestDays })}
        </p>
      )}
      {asking && going ? (
        <div className="restart-game" role="alertdialog" aria-labelledby="free-new-title" data-testid="free-new-confirm">
          <p className="restart-game__title" id="free-new-title">
            {t('free.entry.newQuestion', { day: run.day })}
          </p>
          <div className="restart-game__actions">
            <button type="button" className="briefing__back" onClick={() => setAsking(false)} autoFocus>
              {t('free.entry.newCancel')}
            </button>
            <button type="button" className="restart-game__confirm" onClick={startNew}>
              {t('free.entry.newConfirm')}
            </button>
          </div>
        </div>
      ) : (
        <div className="free-entry__actions">
          {going ? (
            <>
              <button type="button" className="briefing__start" onClick={showFreeGarage} data-testid="free-continue">
                <Play size={16} aria-hidden />
                {t('free.entry.continue', { day: run.day })}
              </button>
              <button type="button" className="briefing__back" onClick={() => setAsking(true)} data-testid="free-new">
                <RotateCcw size={14} aria-hidden />
                {t('free.entry.new')}
              </button>
            </>
          ) : (
            <button type="button" className="briefing__start" onClick={startNew} data-testid="free-new">
              <Play size={16} aria-hidden />
              {t(run ? 'free.entry.new' : 'free.entry.start')}
            </button>
          )}
        </div>
      )}
    </section>
  )
}
