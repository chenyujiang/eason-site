import { useEffect, useRef, useState } from 'react'
import { stack } from '../../data/stack'
import type { StackFrame, StackModelHandle } from './createStackModel'
import styles from './StackModel.module.css'

interface StackModelProps {
  reducedMotion: boolean
}

type Mode = 'callouts' | 'pins' | 'list'

// Below this stage width the labels move into a legend and the model gets numbered pins.
const CALLOUT_MIN_WIDTH = 560
// Smallest vertical distance between two callouts, in px.
const CALLOUT_GAP = 54
const pad = (n: number) => String(n).padStart(2, '0')

function hasWebGL(): boolean {
  try {
    const probe = document.createElement('canvas')
    return Boolean(probe.getContext('webgl2') ?? probe.getContext('webgl'))
  } catch {
    return false
  }
}

/**
 * Hero figure: the stack drawn as a 3D drafting model (three.js, lazy chunk)
 * with HTML callouts. The callout list is the accessible content; the canvas
 * is decoration. Without WebGL the list stays as a plain legend.
 */
export function StackModel({ reducedMotion }: StackModelProps) {
  const stageRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const leadersRef = useRef<SVGGElement>(null)
  const dimRef = useRef<SVGGElement>(null)
  const labelRefs = useRef<Array<HTMLLIElement | null>>([])
  const pinRefs = useRef<Array<HTMLSpanElement | null>>([])
  const handleRef = useRef<StackModelHandle | null>(null)
  const reducedRef = useRef(reducedMotion)
  const modeRef = useRef<Mode>('list')

  const [mode, setMode] = useState<Mode>('list')
  const [lit, setLit] = useState<number | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas || !hasWebGL()) return
    let cancelled = false

    // Callouts track the model every frame; written straight to the DOM, not through state.
    function placeLabels(frame: StackFrame) {
      const stage = stageRef.current
      const leaders = leadersRef.current
      const dim = dimRef.current
      if (!stage || !leaders || !dim) return
      const current = modeRef.current
      const paths: string[] = []

      if (current === 'callouts') {
        const labelX = stage.clientWidth - (labelRefs.current[0]?.offsetWidth ?? 150)
        let previous = -Infinity
        frame.anchors.forEach((anchor, i) => {
          const y = Math.max(anchor.y, previous + CALLOUT_GAP)
          previous = y
          const label = labelRefs.current[i]
          if (label) label.style.transform = `translate(${labelX}px, ${y - 9}px)`
          paths.push(`M${anchor.x} ${anchor.y} L${labelX - 30} ${y} L${labelX - 8} ${y}`)
        })
        const x = Math.round(frame.left - 26)
        dim.style.display = ''
        dim.setAttribute('transform', `translate(${x} 0)`)
        dim.querySelector('line')?.setAttribute('y1', String(frame.top))
        dim.querySelector('line')?.setAttribute('y2', String(frame.bottom))
        dim.querySelector('path')?.setAttribute('d', `M-5 ${frame.top}H5M-5 ${frame.bottom}H5`)
        dim
          .querySelector('text')
          ?.setAttribute('transform', `translate(-8 ${(frame.top + frame.bottom) / 2}) rotate(-90)`)
      } else {
        dim.style.display = 'none'
        frame.anchors.forEach((anchor, i) => {
          const pin = pinRefs.current[i]
          if (pin) pin.style.transform = `translate(${anchor.x + 18}px, ${anchor.y}px)`
          paths.push(`M${anchor.x} ${anchor.y} H${anchor.x + 9}`)
        })
      }

      const path = leaders.querySelector('path')
      path?.setAttribute('d', paths.join(' '))
      const dots = leaders.querySelectorAll('circle')
      frame.anchors.forEach((anchor, i) => {
        dots[i]?.setAttribute('cx', String(anchor.x))
        dots[i]?.setAttribute('cy', String(anchor.y))
      })
    }

    const readMode = () => {
      const next: Mode = stage.clientWidth >= CALLOUT_MIN_WIDTH ? 'callouts' : 'pins'
      setMode(next)
      modeRef.current = next
      handleRef.current?.setFocus(0.5)
    }
    const resizeObserver = new ResizeObserver(readMode)

    // Pull the layers apart as the hero scrolls away.
    const onScroll = () => {
      const rect = stage.getBoundingClientRect()
      const amount = Math.min(1, Math.max(0, (120 - rect.top) / (rect.height * 0.8)))
      handleRef.current?.setExplode(amount)
    }
    const visibility = new IntersectionObserver(([entry]) => handleRef.current?.setActive(entry.isIntersecting))

    import('./createStackModel')
      .then(({ createStackModel }) => {
        if (cancelled) return
        const wide = stage.clientWidth >= CALLOUT_MIN_WIDTH
        setMode(wide ? 'callouts' : 'pins')
        modeRef.current = wide ? 'callouts' : 'pins'
        handleRef.current = createStackModel(canvas, stack.length, {
          reducedMotion: reducedRef.current,
          focus: 0.5,
          onFrame: placeLabels,
          onHover: setLit,
        })
        resizeObserver.observe(stage)
        visibility.observe(stage)
        window.addEventListener('scroll', onScroll, { passive: true })
        onScroll()
        setReady(true)
      })
      .catch(() => {
        // Chunk failed to load: the legend stays as plain content.
      })

    return () => {
      cancelled = true
      resizeObserver.disconnect()
      visibility.disconnect()
      window.removeEventListener('scroll', onScroll)
      handleRef.current?.dispose()
      handleRef.current = null
    }
  }, [])

  useEffect(() => {
    reducedRef.current = reducedMotion
    handleRef.current?.setReducedMotion(reducedMotion)
  }, [reducedMotion])

  const highlight = (index: number | null) => {
    setLit(index)
    handleRef.current?.setHighlight(index)
  }

  return (
    <figure className={styles.figure} data-mode={mode} data-ready={ready || undefined}>
      <div ref={stageRef} className={styles.stage}>
        <canvas ref={canvasRef} className={styles.canvas} aria-hidden="true" />
        <svg className={styles.overlay} aria-hidden="true">
          <g ref={dimRef} className={styles.dim} style={{ display: 'none' }}>
            <line x1="0" x2="0" />
            <path />
            <text textAnchor="middle">Full stack · {stack.length} layers</text>
          </g>
          <g ref={leadersRef} className={styles.leaders}>
            <path />
            {stack.map((layer, i) => (
              <circle key={layer.id} r="2.6" data-lit={lit === i || undefined} />
            ))}
          </g>
        </svg>
        {stack.map((layer, i) => (
          <span
            key={layer.id}
            ref={(el) => {
              pinRefs.current[i] = el
            }}
            className={styles.pin}
            data-lit={lit === i || undefined}
            aria-hidden="true"
          >
            {pad(i + 1)}
          </span>
        ))}
        <ol className={styles.labels} aria-label="The stack I work across">
          {stack.map((layer, i) => (
            <li
              key={layer.id}
              ref={(el) => {
                labelRefs.current[i] = el
              }}
              className={styles.label}
              data-lit={lit === i || undefined}
              onPointerEnter={(event) => event.pointerType === 'mouse' && highlight(i)}
              onPointerLeave={() => highlight(null)}
            >
              <span className={styles.head}>
                <span className={styles.num}>{pad(i + 1)}</span>
                <span className={styles.name}>{layer.name}</span>
              </span>
              <span className={styles.tech}>{layer.tech}</span>
            </li>
          ))}
        </ol>
      </div>
      <figcaption className={styles.caption}>Fig. 1 · The stack I work across</figcaption>
    </figure>
  )
}
