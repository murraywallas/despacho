import { useEffect, type RefObject } from 'react'
import type { MapLibreMap } from '../map/maplibre'
import { useShiftStore } from '../store/shiftStore'

const RIDER_KEY = 'rider:'

/**
 * Before the shift starts: the riders' markers can be dragged around the map. While dragging, the rider jumps to
 * the street crossing closest to the pointer (where the marker's tip would be), so the player sees where they land.
 * Returns whether the player is placing (for the map's class).
 */
export function useRiderPlacement(
  instanceRef: RefObject<MapLibreMap | null>,
  ready: boolean,
  elements: ReadonlyMap<string, HTMLElement>,
): boolean {
  const placing = useShiftStore((state) => state.placing)

  useEffect(() => {
    const instance = instanceRef.current
    if (!instance || !ready || !placing) return
    const cleanups: (() => void)[] = []
    for (const [key, element] of elements) {
      if (!key.startsWith(RIDER_KEY)) continue
      const riderId = key.slice(RIDER_KEY.length)
      const down = (event: PointerEvent) => {
        if (event.button !== 0) return
        event.preventDefault()
        event.stopPropagation()
        // The pointer grabs the marker somewhere; the rider stands at its tip (bottom center).
        const box = element.getBoundingClientRect()
        const offsetX = box.left + box.width / 2 - event.clientX
        const offsetY = box.bottom - event.clientY
        element.setPointerCapture(event.pointerId)
        element.classList.add('map-marker--dragging')
        instance.dragPan.disable()
        const move = (moved: PointerEvent) => {
          const frame = instance.getContainer().getBoundingClientRect()
          const { lng, lat } = instance.unproject([moved.clientX + offsetX - frame.left, moved.clientY + offsetY - frame.top])
          useShiftStore.getState().placeRider(riderId, [lng, lat])
        }
        const up = (released: PointerEvent) => {
          move(released)
          element.removeEventListener('pointermove', move)
          element.removeEventListener('pointerup', up)
          element.removeEventListener('pointercancel', up)
          element.classList.remove('map-marker--dragging')
          instance.dragPan.enable()
        }
        element.addEventListener('pointermove', move)
        element.addEventListener('pointerup', up)
        element.addEventListener('pointercancel', up)
      }
      // Letting go of a rider isn't picking them: no click while placing.
      const swallowClick = (event: MouseEvent) => event.stopImmediatePropagation()
      element.addEventListener('pointerdown', down)
      element.addEventListener('click', swallowClick, { capture: true })
      cleanups.push(() => {
        element.removeEventListener('pointerdown', down)
        element.removeEventListener('click', swallowClick, { capture: true })
      })
    }
    return () => {
      for (const cleanup of cleanups) cleanup()
    }
  }, [instanceRef, ready, elements, placing])

  return placing
}
