import { ArrowRight, House } from 'lucide-react'
import { t } from '../i18n'
import { useFreePlayStore } from '../store/freePlayStore'
import { useScreenStore } from '../store/screenStore'

const ICON_SIZE = 18

/**
 * The end of a day of free play: on to the garage of the next day, or back to the start (the run stays saved). Once
 * the dispatch center closed, only back to the start.
 */
export function FreePlayResultsActions() {
  const run = useFreePlayStore((state) => state.run)
  const showFreeGarage = useScreenStore((state) => state.showFreeGarage)
  const showLevels = useScreenStore((state) => state.showLevels)
  const going = run !== null && !run.closed

  return (
    <div className="results__actions">
      {going && (
        <button type="button" className="results__again" onClick={showFreeGarage} autoFocus data-testid="free-to-garage">
          <ArrowRight size={ICON_SIZE} aria-hidden />
          {t('free.results.toGarage', { day: run.day })}
        </button>
      )}
      <button type="button" className={going ? 'results__secondary' : 'results__again'} onClick={showLevels} autoFocus={!going}>
        <House size={ICON_SIZE} aria-hidden />
        {t('free.backToStart')}
      </button>
    </div>
  )
}
