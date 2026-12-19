import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineDashedMaterial,
  LineSegments,
  Material,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Object3D,
} from 'three'

// Palette mirrors src/styles/tokens.css; WebGL can't read CSS custom properties cheaply.
const SHEET = '#ffffff'
const INK = '#15233f'
const COBALT = '#2747d6'
const COBALT_TINT = '#e4e9fb'
const COBALT_TINT_DEEP = '#cfd8f6'
const MARKER = '#ffe45c'
const MARKER_TINT = '#fffbe0'
const MARKER_TINT_DEEP = '#fff6c2'

// Camera looks down at the model from this angle, like an isometric drawing.
const ELEVATION = (30 * Math.PI) / 180
const BASE_YAW = (-34 * Math.PI) / 180
// Idle turn: the model swings this far either side of where it was left.
const IDLE_SWING = (25 * Math.PI) / 180
const IDLE_SPEED = 0.35
// Vertical space between layers, assembled and fully exploded.
const GAP_ASSEMBLED = 0.85
const GAP_EXPLODED = 1.9
// Units of model height the view always fits.
const VIEW_HEIGHT = 12

export interface StackPoint {
  x: number
  y: number
}

export interface StackFrame {
  /** Label anchor for each layer, in stack order (top layer first), in canvas pixels. */
  anchors: StackPoint[]
  /** Projected extent of the model, for the dimension line. */
  top: number
  bottom: number
  left: number
}

export interface StackModelOptions {
  /** Layer count must match the stack data: top layer first. */
  reducedMotion: boolean
  /** Fraction of the canvas width where the model's centre sits. */
  focus: number
  onFrame(frame: StackFrame): void
  onHover(index: number | null): void
}

export interface StackModelHandle {
  setHighlight(index: number | null): void
  setReducedMotion(reduced: boolean): void
  setFocus(focus: number): void
  /** 0 = assembled, 1 = fully pulled apart. */
  setExplode(amount: number): void
  /** Pause the loop while the model is off screen. */
  setActive(active: boolean): void
  dispose(): void
}

interface Layer {
  group: Group
  height: number
  /** Footprint points (x, z) used to find the right-most silhouette for the label. */
  rim: Array<[number, number]>
  top: MeshBasicMaterial
  sideA: MeshBasicMaterial
  sideB: MeshBasicMaterial
  edge: LineBasicMaterial
  ghost: Group
  meshes: Mesh[]
  /** Fades: every material that takes part in the intro. */
  fade: Material[]
}

const easeOutExpo = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t))

function lines(points: number[]): BufferGeometry {
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
}

function rectLines(x0: number, z0: number, x1: number, z1: number, y: number): number[] {
  return [x0, y, z0, x1, y, z0, x1, y, z0, x1, y, z1, x1, y, z1, x0, y, z1, x0, y, z1, x0, y, z0]
}

function boxRim(cx: number, cz: number, w: number, d: number): Array<[number, number]> {
  return [
    [cx - w / 2, cz - d / 2],
    [cx + w / 2, cz - d / 2],
    [cx + w / 2, cz + d / 2],
    [cx - w / 2, cz + d / 2],
  ]
}

function circleRim(cx: number, cz: number, r: number): Array<[number, number]> {
  return Array.from({ length: 24 }, (_, i) => {
    const a = (i / 24) * Math.PI * 2
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r] as [number, number]
  })
}

/**
 * The hero's stack model: five layers of the stack drawn as an isometric
 * drafting model in cobalt pen. Layers drop in bottom-up, data pulses run up
 * the connectors, the model idles in a slow turn, follows a drag with inertia,
 * and pulls apart as the hero scrolls away. Labels are HTML: each frame
 * reports where they should point.
 */
export function createStackModel(
  canvas: HTMLCanvasElement,
  layerCount: number,
  options: StackModelOptions,
): StackModelHandle {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100)
  const distance = 30
  camera.position.set(0, Math.sin(ELEVATION) * distance, Math.cos(ELEVATION) * distance)
  camera.lookAt(0, 0, 0)

  const model = new Group()
  model.rotation.y = BASE_YAW
  scene.add(model)

  const ghostMat = new LineDashedMaterial({
    color: COBALT,
    dashSize: 0.16,
    gapSize: 0.12,
    transparent: true,
    opacity: 0,
  })

  function fillMaterial(color: string) {
    // Polygon offset pushes fills back so the pen lines on their edges always win.
    return new MeshBasicMaterial({
      color,
      transparent: true,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
  }

  /** Builds one layer from solids; `solids` gives geometry, position and its rim points. */
  function makeLayer(
    height: number,
    solids: Array<{ geometry: BoxGeometry | CylinderGeometry; x: number; z: number }>,
    rim: Array<[number, number]>,
  ): Layer {
    const group = new Group()
    const top = fillMaterial(SHEET)
    const sideA = fillMaterial(COBALT_TINT)
    const sideB = fillMaterial(COBALT_TINT_DEEP)
    const edge = new LineBasicMaterial({ color: COBALT, transparent: true })
    const ghostGroup = new Group()
    const meshes: Mesh[] = []

    for (const { geometry, x, z } of solids) {
      geometry.translate(x, height / 2, z)
      // BoxGeometry groups: +x, -x, +y, -y, +z, -z. CylinderGeometry: side, top, bottom.
      const materials =
        geometry instanceof BoxGeometry ? [sideA, sideA, top, top, sideB, sideB] : [sideA, top, top]
      const mesh = new Mesh(geometry, materials)
      meshes.push(mesh)
      const edges = new EdgesGeometry(geometry, 30)
      group.add(mesh, new LineSegments(edges, edge))
      const ghost = new LineSegments(edges, ghostMat)
      ghost.computeLineDistances()
      ghostGroup.add(ghost)
    }

    return {
      group,
      height,
      rim,
      top,
      sideA,
      sideB,
      edge,
      ghost: ghostGroup,
      meshes,
      fade: [top, sideA, sideB, edge],
    }
  }

  /** Flat pen lines laid on a layer's top face. */
  function addDetail(layer: Layer, points: number[], options: { dashed?: boolean; opacity?: number } = {}) {
    const material = options.dashed
      ? new LineDashedMaterial({ color: COBALT, dashSize: 0.18, gapSize: 0.12, transparent: true })
      : new LineBasicMaterial({ color: COBALT, transparent: true, opacity: options.opacity ?? 1 })
    const detail = new LineSegments(lines(points), material)
    if (options.dashed) detail.computeLineDistances()
    material.userData.base = options.opacity ?? 1
    layer.group.add(detail)
    layer.fade.push(material)
  }

  // Built in stack order (top layer first) to match the labels.
  const frontend = makeLayer(0.3, [{ geometry: new BoxGeometry(6.6, 0.3, 4.6), x: 0, z: 0 }], boxRim(0, 0, 6.6, 4.6))
  {
    // Screen wireframe: header bar and three panels.
    const y = 0.302
    const pts = [
      ...rectLines(-2.95, -1.95, 2.95, 1.95, y),
      ...rectLines(-2.6, -1.6, -0.2, -1.1, y),
      ...rectLines(-2.6, -0.7, -0.95, 1.55, y),
      ...rectLines(-0.75, -0.7, 0.9, 1.55, y),
      ...rectLines(1.1, -0.7, 2.6, 1.55, y),
    ]
    addDetail(frontend, pts)
  }

  const api = makeLayer(0.32, [{ geometry: new BoxGeometry(6, 0.32, 4.2), x: 0, z: 0 }], boxRim(0, 0, 6, 4.2))
  {
    // Ports along the slab; alternate ones filled.
    const y = 0.322
    const pts: number[] = []
    for (let i = 0; i < 6; i++) {
      const x = -2.5 + i * 1
      pts.push(...rectLines(x - 0.22, -0.2, x + 0.22, 0.2, y))
      if (i % 2 === 1) {
        const portFill = new MeshBasicMaterial({ color: COBALT, transparent: true })
        const port = new Mesh(new PlaneGeometry(0.44, 0.4), portFill)
        port.rotation.x = -Math.PI / 2
        port.position.set(x, y, 0)
        api.group.add(port)
        api.fade.push(portFill)
      }
    }
    addDetail(api, pts)
  }

  const services = makeLayer(
    1.25,
    [
      { geometry: new BoxGeometry(2.5, 1.25, 2.2), x: -1.55, z: 0 },
      { geometry: new BoxGeometry(2.5, 1.25, 2.2), x: 1.55, z: 0 },
    ],
    [...boxRim(-1.55, 0, 2.5, 2.2), ...boxRim(1.55, 0, 2.5, 2.2)],
  )
  {
    // A couple of code lines on each service's top.
    const y = 1.252
    const pts: number[] = []
    for (const cx of [-1.55, 1.55]) {
      pts.push(cx - 0.8, y, -0.5, cx + 0.3, y, -0.5, cx - 0.8, y, -0.15, cx + 0.7, y, -0.15)
    }
    addDetail(services, pts)
  }

  const data = makeLayer(
    1.5,
    [
      { geometry: new CylinderGeometry(1.05, 1.05, 1.5, 40, 1), x: -1.75, z: 0 },
      { geometry: new CylinderGeometry(1.05, 1.05, 1.5, 40, 1), x: 1.75, z: 0 },
    ],
    [...circleRim(-1.75, 0, 1.05), ...circleRim(1.75, 0, 1.05)],
  )
  {
    // Rings around each drum, like stacked disks.
    const pts: number[] = []
    for (const cx of [-1.75, 1.75]) {
      for (const y of [0.5, 1]) {
        for (let i = 0; i < 40; i++) {
          const a0 = (i / 40) * Math.PI * 2
          const a1 = ((i + 1) / 40) * Math.PI * 2
          pts.push(cx + Math.cos(a0) * 1.052, y, Math.sin(a0) * 1.052, cx + Math.cos(a1) * 1.052, y, Math.sin(a1) * 1.052)
        }
      }
    }
    addDetail(data, pts, { opacity: 0.55 })
  }

  const cloud = makeLayer(0.35, [{ geometry: new BoxGeometry(8, 0.35, 6), x: 0, z: 0 }], boxRim(0, 0, 8, 6))
  {
    // Fine grid on the plate, then the two hosting zones as dashed outlines.
    const y = 0.352
    const grid: number[] = []
    for (let x = -3.5; x <= 3.5; x += 0.5) grid.push(x, y, -2.75, x, y, 2.75)
    for (let z = -2.5; z <= 2.5; z += 0.5) grid.push(-3.75, y, z, 3.75, y, z)
    addDetail(cloud, grid, { opacity: 0.22 })
    addDetail(cloud, [...rectLines(-3.6, -2.6, -0.2, 2.6, y), ...rectLines(0.2, -2.6, 3.6, 2.6, y)], {
      dashed: true,
    })
  }

  const layers = [frontend, api, services, data, cloud].slice(0, layerCount)
  for (const layer of layers) model.add(layer.group, layer.ghost)

  // Connectors and pulses between each pair of neighbouring layers.
  interface Link {
    line: LineSegments
    pulse: Group
    lower: number
    phase: number
  }
  const linkMat = new LineDashedMaterial({ color: COBALT, dashSize: 0.08, gapSize: 0.08, transparent: true })
  const pulseGeo = new SphereGeometry(0.1, 16, 12)
  const pulseRingGeo = new SphereGeometry(0.14, 16, 12)
  const pulseMat = new MeshBasicMaterial({ color: MARKER })
  const pulseRingMat = new MeshBasicMaterial({ color: INK, side: BackSide })
  const links: Link[] = []
  for (let lower = layers.length - 1; lower > 0; lower--) {
    for (const x of [-1.65, 1.65]) {
      const line = new LineSegments(lines([0, 0, 0, 0, 1, 0]), linkMat)
      line.position.x = x
      line.computeLineDistances()
      const pulse = new Group()
      pulse.add(new Mesh(pulseGeo, pulseMat), new Mesh(pulseRingGeo, pulseRingMat))
      pulse.position.x = x
      model.add(line, pulse)
      links.push({ line, pulse, lower, phase: links.length * 0.37 })
    }
  }

  const raycaster = new Raycaster()
  const pickables = layers.flatMap((layer, index) =>
    layer.meshes.map((mesh) => {
      mesh.userData.layer = index
      return mesh
    }),
  )

  // --- State
  let reduced = options.reducedMotion
  let focus = options.focus
  let explodeTarget = 0
  let explode = 0
  let highlight: number | null = null
  let hover: number | null = null
  let width = 1
  let height = 1
  let active = true
  let dirty = true

  let yaw = BASE_YAW
  let idleBase = BASE_YAW
  let idleTime = 0
  let velocity = 0
  let dragging = false
  let lastPointerX = 0
  let lastPointerTime = 0
  let lastInteraction = -Infinity

  let intro = reduced ? 10 : 0
  let elapsed = 0

  function resize() {
    width = canvas.clientWidth || 1
    height = canvas.clientHeight || 1
    renderer.setSize(width, height, false)
    const aspect = width / height
    // Fit the model's height, or its width on narrow canvases.
    const viewH = Math.max(VIEW_HEIGHT, 11.5 / (aspect * Math.min(focus, 1 - focus) * 2))
    const viewW = viewH * aspect
    camera.left = -focus * viewW
    camera.right = (1 - focus) * viewW
    camera.top = viewH / 2
    camera.bottom = -viewH / 2
    camera.updateProjectionMatrix()
    dirty = true
  }

  const v = new Vector3()
  function toScreen(x: number, y: number, z: number, object: Object3D): StackPoint {
    v.set(x, y, z)
    object.localToWorld(v)
    v.project(camera)
    return { x: (v.x + 1) * 0.5 * width, y: (1 - v.y) * 0.5 * height }
  }

  /** Places layers for the current gap and intro time; returns layer base heights. */
  function layout() {
    const gap = GAP_ASSEMBLED + (GAP_EXPLODED - GAP_ASSEMBLED) * explode
    // Bottom-up stacking, then centre the whole stack on y = 0.
    const bases: number[] = new Array(layers.length)
    let y = 0
    for (let i = layers.length - 1; i >= 0; i--) {
      bases[i] = y
      y += layers[i].height + (i > 0 ? gap : 0)
    }
    const shift = -y / 2 - 0.4

    layers.forEach((layer, i) => {
      const order = layers.length - 1 - i
      const t = easeOutExpo(Math.max(0, (intro - 0.12 - order * 0.07) / 0.6))
      const base = bases[i] + shift
      layer.group.position.y = base + (1 - t) * 2.6
      layer.ghost.position.y = base
      for (const material of layer.fade) material.opacity = t * ((material.userData.base as number) ?? 1)
      ghostMat.opacity = 0.35 * (1 - easeOutExpo(Math.max(0, (intro - 0.5) / 0.5)))
      bases[i] = base
    })

    const pulsesOn = !reduced && intro > 0.9
    for (const link of links) {
      const from = bases[link.lower] + layers[link.lower].height
      const to = bases[link.lower - 1]
      link.line.position.y = from
      link.line.scale.y = Math.max(to - from, 0.001)
      link.line.visible = intro > 0.6
      link.pulse.visible = pulsesOn
      if (pulsesOn) {
        const f = (elapsed * 0.55 + link.phase) % 1
        link.pulse.position.y = from + f * (to - from)
      }
    }
    linkMat.opacity = Math.min(1, Math.max(0, (intro - 0.6) / 0.3))
    return bases
  }

  function report() {
    const anchors = layers.map((layer) => {
      let best: StackPoint = { x: -Infinity, y: 0 }
      for (const [x, z] of layer.rim) {
        const p = toScreen(x, layer.height / 2, z, layer.group)
        if (p.x > best.x) best = p
      }
      return best
    })
    const topLayer = layers[0]
    const bottomLayer = layers[layers.length - 1]
    let top = Infinity
    for (const [x, z] of topLayer.rim) top = Math.min(top, toScreen(x, topLayer.height, z, topLayer.group).y)
    let bottom = -Infinity
    let left = Infinity
    for (const [x, z] of bottomLayer.rim) {
      const p = toScreen(x, 0, z, bottomLayer.group)
      bottom = Math.max(bottom, p.y)
      left = Math.min(left, p.x)
    }
    options.onFrame({ anchors, top, bottom, left })
  }

  function paintHighlight() {
    const lit = highlight ?? hover
    layers.forEach((layer, i) => {
      const on = i === lit
      layer.top.color.set(on ? MARKER_TINT : SHEET)
      layer.sideA.color.set(on ? MARKER_TINT : COBALT_TINT)
      layer.sideB.color.set(on ? MARKER_TINT_DEEP : COBALT_TINT_DEEP)
      layer.edge.color.set(on ? INK : COBALT)
    })
    dirty = true
  }

  function draw() {
    model.rotation.y = yaw
    layout()
    renderer.render(scene, camera)
    report()
    dirty = false
  }

  let frame = 0
  let last = performance.now()

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now

    if (reduced) {
      if (dirty) draw()
      return
    }

    elapsed += dt
    intro += dt
    explode += (explodeTarget - explode) * (1 - Math.pow(0.001, dt))

    if (!dragging) {
      if (Math.abs(velocity) > 0.02) {
        yaw += velocity * dt
        velocity *= Math.pow(0.04, dt)
        idleBase = yaw
        idleTime = 0
      } else if (now - lastInteraction > 1500) {
        // Ease into the swing from wherever the model was left.
        idleTime += dt
        const ramp = Math.min(1, idleTime / 3)
        yaw += (idleBase + Math.sin(idleTime * IDLE_SPEED) * IDLE_SWING * ramp - yaw) * Math.min(1, dt * 4)
      }
    }

    draw()
  }

  function start() {
    cancelAnimationFrame(frame)
    if (!active || document.hidden) return
    last = performance.now()
    dirty = true
    frame = requestAnimationFrame(tick)
  }

  // --- Pointer: hover picks a layer, drag turns the model.
  const pointer = new Vector2()
  function pick(event: PointerEvent): number | null {
    const rect = canvas.getBoundingClientRect()
    pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObjects(pickables, false)[0]
    return hit ? (hit.object.userData.layer as number) : null
  }

  function setHover(next: number | null) {
    if (next === hover) return
    hover = next
    paintHighlight()
    options.onHover(next)
  }

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return
    dragging = true
    velocity = 0
    lastPointerX = event.clientX
    lastPointerTime = event.timeStamp
    canvas.setPointerCapture(event.pointerId)
    canvas.dataset.dragging = ''
  }
  const onPointerMove = (event: PointerEvent) => {
    if (dragging) {
      const dx = event.clientX - lastPointerX
      const dtp = Math.max((event.timeStamp - lastPointerTime) / 1000, 0.008)
      const turn = dx * 0.009
      yaw += turn
      if (!reduced) velocity = velocity * 0.6 + (turn / dtp) * 0.4
      lastPointerX = event.clientX
      lastPointerTime = event.timeStamp
      lastInteraction = performance.now()
      dirty = true
      return
    }
    if (event.pointerType === 'mouse') setHover(pick(event))
  }
  const onPointerUp = (event: PointerEvent) => {
    if (!dragging) return
    dragging = false
    delete canvas.dataset.dragging
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
    // A pause before release means no fling.
    if (event.timeStamp - lastPointerTime > 80) velocity = 0
    idleBase = yaw
    idleTime = 0
    lastInteraction = performance.now()
  }
  const onPointerLeave = () => setHover(null)
  const onVisibility = () => start()

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerUp)
  canvas.addEventListener('pointercancel', onPointerUp)
  canvas.addEventListener('pointerleave', onPointerLeave)
  document.addEventListener('visibilitychange', onVisibility)
  const resizeObserver = new ResizeObserver(resize)
  resizeObserver.observe(canvas)

  resize()
  start()

  return {
    setHighlight(index) {
      highlight = index
      paintHighlight()
    },
    setReducedMotion(next) {
      reduced = next
      if (reduced) {
        intro = 10
        explode = explodeTarget = 0
        velocity = 0
        yaw = idleBase = BASE_YAW
      }
      dirty = true
    },
    setFocus(next) {
      focus = next
      resize()
    },
    setExplode(amount) {
      if (!reduced) explodeTarget = amount
    },
    setActive(next) {
      if (next === active) return
      active = next
      start()
    },
    dispose() {
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      canvas.removeEventListener('pointerdown', onPointerDown)
      canvas.removeEventListener('pointermove', onPointerMove)
      canvas.removeEventListener('pointerup', onPointerUp)
      canvas.removeEventListener('pointercancel', onPointerUp)
      canvas.removeEventListener('pointerleave', onPointerLeave)
      document.removeEventListener('visibilitychange', onVisibility)
      scene.traverse((object) => {
        if (object instanceof Mesh || object instanceof LineSegments) {
          object.geometry.dispose()
          const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material]
          for (const material of materials) material.dispose()
        }
      })
      renderer.dispose()
    },
  }
}
