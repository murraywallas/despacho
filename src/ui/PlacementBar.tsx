import { Play } from 'lucide-react'
import { t } from '../i18n'
import { useShiftStore } from '../store/shiftStore'
import './placement.css'

/**
 * Before the clock starts: the player drags the riders on the map to where each one starts (and charges), then
 * starts the shift. The pause key starts it too.
 */
export function PlacementBar() {
  const placing = useShiftStore((state) => state.placing)
  const startShift = useShiftStore((state) => state.startShift)
  if (!placing) return null
  return (
    <aside className="placement floating-panel" data-testid="placement" aria-labelledby="placement-title">
      <div className="placement__text">
        <p className="placement__title" id="placement-title">
          {t('placement.title')}
        </p>
        <p className="placement__hint">{t('placement.hint')}</p>
      </div>
      <button type="button" className="placement__start" onClick={startShift} autoFocus>
        <Play size={16} aria-hidden />
        {t('placement.start')}
      </button>
    </aside>
  )
}
