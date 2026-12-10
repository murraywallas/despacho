import { clock, levels, type PrototypeBalance } from '../game/balance'
import type { MapLight } from '../map/nightStyle'
import { balanceFor } from '../game/levels'
import { hasText, t } from '../i18n'
import { formatGameTime, type GameTime } from './formatClock'

/** The game clock of a shift's rules: its own start hour. */
export function gameTimeFrom(balance: PrototypeBalance): GameTime {
  return { startHour: balance.shift.startHour, gameSecondsPerRealSecond: clock.gameSecondsPerRealSecond }
}

/** The game clock of a level: its own start hour. */
export function gameTimeOf(levelId: string | null): GameTime {
  return gameTimeFrom(balanceFor(levelId))
}

/** "Almuerzo"; the id itself when es.json has no name for it. */
export function levelName(levelId: string): string {
  const key = `levels.${levelId}.name`
  return hasText(key) ? t(key) : levelId
}

export function levelTagline(levelId: string): string {
  const key = `levels.${levelId}.tagline`
  return hasText(key) ? t(key) : ''
}

/** "12:00 a 13:10". */
export function levelHours(levelId: string): string {
  const time = gameTimeOf(levelId)
  const from = formatGameTime(0, time)
  const to = formatGameTime(balanceFor(levelId).shift.durationSec, time)
  return t('levels.hours', { from, to })
}

/** "Nørrebro". */
export function neighborhoodName(id: string): string {
  const key = `neighborhoods.${id}`
  return hasText(key) ? t(key) : id
}

/** Width of the floating panel of the start and briefing screens, plus its margin: the map shows beside it. */
export const PANEL_INSET = 460

/** The map's light for a level (Niveles tab); night for the prototype or an unknown value. */
export function mapLightOf(levelId: string | null): MapLight {
  const light = levelId === null ? undefined : levels[levelId]?.light
  return light === 'noon' || light === 'dusk' || light === 'night' ? light : 'night'
}
