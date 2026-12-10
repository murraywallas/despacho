import { useEffect } from 'react'
import { levelIds, progression } from './game/balance'
import { isUnlocked } from './game/levels'
import { useProgressStore } from './store/progressStore'
import { useScreenStore } from './store/screenStore'
import { useShiftStore } from './store/shiftStore'
import { BriefingScreen } from './ui/BriefingScreen'
import { FreePlayGarageScreen } from './ui/FreePlayGarageScreen'
import { FreePlayOverScreen } from './ui/FreePlayOverScreen'
import { GarageScreen } from './ui/GarageScreen'
import { LevelSelect } from './ui/LevelSelect'
import { TitleScreen } from './ui/TitleScreen'
import { ShiftScreen } from './ui/ShiftScreen'
import { useRecordProgress } from './ui/useRecordProgress'
import { useApplySettings } from './ui/useApplySettings'
import { useSounds } from './ui/useSounds'
import { useLanguage } from './ui/useLanguage'

/** `?level=<id>` opens that level straight away, if it is unlocked (handy to share or test a level). */
const LEVEL_PARAM = 'level'

export default function App() {
  const screen = useScreenStore((state) => state.screen)
  // Every text follows the language: changing it draws the screen again from scratch.
  const language = useLanguage()
  useSounds()
  useApplySettings()
  useRecordProgress()

  useEffect(() => {
    const levelId = new URLSearchParams(window.location.search).get(LEVEL_PARAM)
    if (!levelId || !levelIds.includes(levelId)) return
    // A link to a level skips the title; a locked one opens the neighborhoods instead.
    if (!isUnlocked(levelIds, useProgressStore.getState().best, levelId, progression.unlockAvgRating)) {
      useScreenStore.getState().play()
      return
    }
    useShiftStore.getState().startLevel(levelId, undefined, useProgressStore.getState().xp)
    useScreenStore.getState().showShift()
  }, [])

  // The shift only redraws its texts: the map isn't built again (#151).
  if (screen === 'shift') return <ShiftScreen />
  if (screen === 'briefing') return <BriefingScreen key={language} />
  if (screen === 'garage') return <GarageScreen key={language} />
  if (screen === 'freeGarage') return <FreePlayGarageScreen key={language} />
  if (screen === 'freeOver') return <FreePlayOverScreen key={language} />
  // The title only redraws its texts: the map and the shift behind it keep going (#149).
  if (screen === 'title') return <TitleScreen />
  // The level select only redraws its texts: the city map isn't built again.
  return <LevelSelect />
}
