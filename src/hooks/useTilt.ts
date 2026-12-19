import { useMemo, type PointerEvent } from 'react'

// Largest lean, in degrees, at a card's corner.
const MAX_TILT = 6

/**
 * Pointer handlers that lean a sheet toward the mouse in 3D. Uses the
 * standalone CSS `rotate` property so it composes with the `transform` that
 * Framer Motion writes for entrances. The parent needs a `perspective`.
 * Mouse only; reduced motion returns no handlers.
 */
export function useTilt(reducedMotion: boolean) {
  return useMemo(() => {
    if (reducedMotion) return {}
    return {
      onPointerMove(event: PointerEvent<HTMLElement>) {
        if (event.pointerType !== 'mouse') return
        const el = event.currentTarget
        const rect = el.getBoundingClientRect()
        const x = (event.clientX - rect.left) / rect.width - 0.5
        const y = (event.clientY - rect.top) / rect.height - 0.5
        const amount = Math.min(Math.hypot(x, y) * 2, 1)
        if (amount === 0) return
        // Axis is perpendicular to the pointer offset, so the near edge dips away.
        el.style.rotate = `${-y} ${x} 0 ${(amount * MAX_TILT).toFixed(2)}deg`
      },
      onPointerLeave(event: PointerEvent<HTMLElement>) {
        event.currentTarget.style.rotate = ''
      },
    }
  }, [reducedMotion])
}
