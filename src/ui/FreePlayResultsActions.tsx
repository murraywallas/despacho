import { ArrowRight, Flag, House } from 'lucide-react'
import { badDaysLeft } from '../game/freePlay'
import { freePlay } from '../game/freePlayBalance'
import { t } from '../i18n'
import { useFreePlayStore } from '../store/freePlayStore'
import { useScreenStore } from '../store/screenStore'
import { formatRating } from './formatRating'
import './free-play.css'

const ICON_SIZE = 18

/**
 * The end of a day of free play: how many more bad days the dispatch center takes (from the first one), then on to
 * the garage of the next day, or back to the start (the run stays saved). Once the center closed, to the end of the
 * run (#161).
 */
export function FreePlayResultsActions() {
  const run = useFreePlayStore((state) => state.run)
  const showFreeGarage = useScreenStore((state) => state.showFreeGarage)
  const showFreeOver = useScreenStore((state) => state.showFreeOver)
  const showLevels = useScreenStore((state) => state.showLevels)
  if (!run) return null
  const below = formatRating(freePlay.badDayBelow)

  return (
    <>
      {run.closed ? (
        <p className="free-results__status" role="status" data-testid="free-results-status">
          {t('free.results.closed', { bad: freePlay.badDaysToClose, below })}
        </p>
      ) : (
        run.badDays > 0 && (
          <p className="free-results__status" role="status" data-testid="free-results-status">
            {t('free.results.badDay', { below, left: badDaysLeft(run) })}
          </p>
        )
      )}
      <div className="results__actions">
        {run.closed ? (
          <button type="button" className="results__again" onClick={showFreeOver} autoFocus data-testid="free-to-over">
            <Flag size={ICON_SIZE} aria-hidden />
            {t('free.results.toOver')}
          </button>
        ) : (
          <button type="button" className="results__again" onClick={showFreeGarage} autoFocus data-testid="free-to-garage">
            <ArrowRight size={ICON_SIZE} aria-hidden />
            {t('free.results.toGarage', { day: run.day })}
          </button>
        )}
        {!run.closed && (
          <button type="button" className="results__secondary" onClick={showLevels}>
            <House size={ICON_SIZE} aria-hidden />
            {t('free.backToStart')}
          </button>
        )}
      </div>
    </>
  )
}
