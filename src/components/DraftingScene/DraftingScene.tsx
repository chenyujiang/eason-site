import { useEffect, useRef } from 'react'
import type { DraftingSceneHandle } from './createScene'
import styles from './DraftingScene.module.css'

interface DraftingSceneProps {
  reducedMotion: boolean
}

function hasWebGL(): boolean {
  try {
    const probe = document.createElement('canvas')
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * Fixed 3D backdrop behind every page. three.js loads in its own chunk after
 * first paint; until then (or without WebGL) the flat CSS grid stays visible.
 */
export function DraftingScene({ reducedMotion }: DraftingSceneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const handleRef = useRef<DraftingSceneHandle | null>(null)
  const reducedRef = useRef(reducedMotion)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !hasWebGL()) return
    let cancelled = false
    const root = document.documentElement

    import('./createScene')
      .then(({ createScene }) => {
        if (cancelled) return
        handleRef.current = createScene(canvas, reducedRef.current)
        // The 3D floor takes over from the CSS grid only once it has drawn.
        root.dataset.scene = '3d'
      })
      .catch(() => {
        // Chunk failed to load: keep the CSS grid.
      })

    return () => {
      cancelled = true
      handleRef.current?.dispose()
      handleRef.current = null
      delete root.dataset.scene
    }
  }, [])

  useEffect(() => {
    reducedRef.current = reducedMotion
    handleRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  return <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
}
