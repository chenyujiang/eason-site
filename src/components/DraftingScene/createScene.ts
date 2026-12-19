import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Points,
  PointsMaterial,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
  type Material,
  type Texture,
} from 'three'

// Palette mirrors src/styles/tokens.css; WebGL can't read CSS custom properties cheaply.
const PAPER = '#edf1f5'
const COBALT = '#2747d6'
const INK = '#15233f'
const MARKER = '#ffe45c'

// Camera flies this far along -z between the top and the bottom of the page.
const TRAVEL = 70
const CAMERA_HEIGHT = 11

interface Motif {
  spinner: Group
  floater: Group
  spin: number
  bob: number
  update?: (elapsed: number, dt: number) => void
}

/** Line-segment geometry from a flat list of [x, y, z, x, y, z, ...] pairs. */
function lines(points: number[]): BufferGeometry {
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
}

/** Small deterministic PRNG so the motifs look the same on every load. */
function seeded(seed: number): () => number {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

// Floor extent: wide enough to fill the frame at the fog's far edge.
const FLOOR_X = 40
const FLOOR_NEAR = 20
const FLOOR_FAR = -(TRAVEL + 40)
const SEGMENT = 5

/** Grid lines on y = 0 for the line indices `keep` accepts, split into SEGMENT-long pieces. */
function gridGeometry(step: number, keep: (index: number) => boolean): BufferGeometry {
  const points: number[] = []
  for (let x = -FLOOR_X; x <= FLOOR_X; x += step) {
    if (!keep(Math.round(x / step))) continue
    for (let z = FLOOR_NEAR; z > FLOOR_FAR; z -= SEGMENT) points.push(x, 0, z, x, 0, z - SEGMENT)
  }
  for (let z = FLOOR_NEAR; z >= FLOOR_FAR; z -= step) {
    if (!keep(Math.round(z / step))) continue
    for (let x = -FLOOR_X; x < FLOOR_X; x += SEGMENT) points.push(x, 0, z, x + SEGMENT, 0, z)
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
}

export interface DraftingSceneHandle {
  setReducedMotion(reduced: boolean): void
  dispose(): void
}

/**
 * Builds the drafting-table background: a receding grid floor and AI motifs
 * (neural nets with travelling signals, embedding spaces, attention maps, token
 * streams) drawn in cobalt pen with highlighter accents. The camera glides
 * forward as the page scrolls and leans toward the pointer.
 */
export function createScene(canvas: HTMLCanvasElement, reducedMotion: boolean): DraftingSceneHandle {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'low-power',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  scene.fog = new Fog(PAPER, 12, 40)

  const camera = new PerspectiveCamera(48, 1, 0.1, 120)

  const disposables: Array<BufferGeometry | Material | Texture> = []
  const track = <T extends BufferGeometry | Material | Texture>(item: T) => {
    disposables.push(item)
    return item
  }

  // Floor: fine 1-unit cells with a stronger line every 5, like the CSS grid it
  // replaces. Lines are cut into short segments: one long line running behind
  // the camera gets dropped by some GPU line clippers.
  const fineMat = track(new LineBasicMaterial({ color: COBALT, transparent: true, opacity: 0.12 }))
  const majorMat = track(new LineBasicMaterial({ color: COBALT, transparent: true, opacity: 0.26 }))
  const floor = new Group()
  floor.add(
    new LineSegments(track(gridGeometry(1, (i) => i % 5 !== 0)), fineMat),
    new LineSegments(track(gridGeometry(1, (i) => i % 5 === 0)), majorMat),
  )
  scene.add(floor)

  const penLine = track(new LineBasicMaterial({ color: COBALT, transparent: true, opacity: 0.6 }))
  const wireLine = track(new LineBasicMaterial({ color: COBALT, transparent: true, opacity: 0.22 }))
  const inkLine = track(new LineBasicMaterial({ color: INK, transparent: true, opacity: 0.4 }))
  const dimLine = track(new LineBasicMaterial({ color: COBALT, transparent: true, opacity: 0.22 }))
  const markerLine = track(new LineBasicMaterial({ color: MARKER, transparent: false }))
  const paperFill = track(
    new MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0.85,
      side: DoubleSide,
    }),
  )
  const markerFill = track(new MeshBasicMaterial({ color: MARKER, side: DoubleSide }))
  const acrylic = track(
    new MeshBasicMaterial({
      color: COBALT,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
      side: DoubleSide,
    }),
  )

  // Dashed construction circle with a centre cross, drawn on the floor under each motif.
  const footprint = (() => {
    const points: number[] = []
    const r = 2.2
    const dashes = 40
    for (let i = 0; i < dashes; i++) {
      const a0 = (i / dashes) * Math.PI * 2
      const a1 = a0 + Math.PI / dashes
      points.push(Math.cos(a0) * r, 0, Math.sin(a0) * r, Math.cos(a1) * r, 0, Math.sin(a1) * r)
    }
    points.push(-0.4, 0, 0, 0.4, 0, 0, 0, 0, -0.4, 0, 0, 0.4)
    return track(lines(points))
  })()

  /** Crisp round dot drawn once to a canvas: paper fill with a cobalt ring, or solid cobalt. */
  function dotTexture(ring: boolean): CanvasTexture {
    const size = 64
    const canvas2d = document.createElement('canvas')
    canvas2d.width = canvas2d.height = size
    const ctx = canvas2d.getContext('2d')
    if (ctx) {
      ctx.beginPath()
      ctx.arc(size / 2, size / 2, ring ? size / 2 - 5 : size / 2 - 2, 0, Math.PI * 2)
      ctx.fillStyle = ring ? '#ffffff' : COBALT
      ctx.fill()
      if (ring) {
        ctx.lineWidth = 5
        ctx.strokeStyle = COBALT
        ctx.stroke()
      }
    }
    return track(new CanvasTexture(canvas2d))
  }
  const nodeMaterial = track(new SpriteMaterial({ map: dotTexture(true), transparent: true, opacity: 0.9 }))
  const pointMap = dotTexture(false)
  const pulseGeometry = track(new SphereGeometry(0.075, 10, 8))

  const motifs: Motif[] = []

  function place(
    body: Group,
    position: [number, number, number],
    options: { spin?: number; update?: Motif['update'] } = {},
  ) {
    const floater = new Group()
    floater.add(body)
    const spinner = new Group()
    spinner.add(floater)
    const [, y] = position
    const holder = new Group()
    holder.position.set(...position)
    const drop = new LineSegments(track(lines([0, -0.9, 0, 0, -y, 0])), dimLine)
    const ring = new LineSegments(footprint, dimLine)
    ring.position.y = -y + 0.01
    holder.add(spinner, drop, ring)
    scene.add(holder)
    motifs.push({
      spinner,
      floater,
      spin: options.spin ?? 0.1,
      bob: (position[2] * 0.37) % 6,
      update: options.update,
    })
  }

  /** Feed-forward network: node layers, full wiring, and highlighter signals running forward. */
  function neuralNet(layerSizes: number[], seed: number): { body: Group; update: Motif['update'] } {
    const rand = seeded(seed)
    const body = new Group()
    const spacingX = 1.15
    const spacingY = 0.62
    const layers: Vector3[][] = layerSizes.map((size, l) =>
      Array.from(
        { length: size },
        (_, i) => new Vector3((l - (layerSizes.length - 1) / 2) * spacingX, (i - (size - 1) / 2) * spacingY, 0),
      ),
    )
    const wires: number[] = []
    for (let l = 0; l < layers.length - 1; l++) {
      for (const a of layers[l]) {
        for (const b of layers[l + 1]) {
          wires.push(a.x, a.y, a.z, b.x, b.y, b.z)
        }
      }
    }
    body.add(new LineSegments(track(lines(wires)), wireLine))
    for (const layer of layers) {
      for (const p of layer) {
        const node = new Sprite(nodeMaterial)
        node.position.copy(p)
        node.scale.setScalar(0.3)
        body.add(node)
      }
    }
    // Signals hop layer to layer: each one picks a random wire out of the node it reached.
    const signals = Array.from({ length: 4 }, (_, i) => {
      const mesh = new Mesh(pulseGeometry, markerFill)
      body.add(mesh)
      return {
        mesh,
        layer: i % (layers.length - 1),
        from: layers[0][0],
        to: layers[1][0],
        t: rand(),
      }
    })
    const pickWire = (signal: (typeof signals)[number]) => {
      const fromLayer = layers[signal.layer]
      const toLayer = layers[signal.layer + 1]
      signal.from = signal.layer === 0 ? fromLayer[Math.floor(rand() * fromLayer.length)] : signal.to
      signal.to = toLayer[Math.floor(rand() * toLayer.length)]
    }
    for (const signal of signals) {
      signal.from = layers[signal.layer][Math.floor(rand() * layers[signal.layer].length)]
      signal.to = layers[signal.layer + 1][Math.floor(rand() * layers[signal.layer + 1].length)]
    }
    const update = (_elapsed: number, dt: number) => {
      for (const signal of signals) {
        signal.t += dt * 0.9
        if (signal.t >= 1) {
          signal.t = 0
          signal.layer = signal.layer + 1 >= layers.length - 1 ? 0 : signal.layer + 1
          pickWire(signal)
        }
        signal.mesh.position.lerpVectors(signal.from, signal.to, signal.t)
      }
    }
    return { body, update }
  }

  /** Embedding space: three ticked axes and clustered points, with one query vector in highlighter. */
  function embeddingSpace(seed: number): Group {
    const rand = seeded(seed)
    const body = new Group()
    const L = 1.8
    const axes: number[] = [0, 0, 0, L, 0, 0, 0, 0, 0, 0, L, 0, 0, 0, 0, 0, 0, L]
    for (let i = 1; i <= 4; i++) {
      const t = (i / 4) * L
      axes.push(t, -0.06, 0, t, 0.06, 0, -0.06, t, 0, 0.06, t, 0, 0, -0.06, t, 0, 0.06, t)
    }
    body.add(new LineSegments(track(lines(axes)), inkLine))
    const centres = [
      [0.5, 1.2, 0.4],
      [1.3, 0.5, 0.6],
      [0.6, 0.5, 1.3],
    ]
    const points: number[] = []
    for (const [cx, cy, cz] of centres) {
      for (let i = 0; i < 16; i++) {
        points.push(cx + (rand() - 0.5) * 0.55, cy + (rand() - 0.5) * 0.55, cz + (rand() - 0.5) * 0.55)
      }
    }
    const cloud = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(points, 3))
    body.add(
      new Points(
        track(cloud),
        track(new PointsMaterial({ map: pointMap, size: 0.13, transparent: true, alphaTest: 0.4, opacity: 0.85 })),
      ),
    )
    // Query vector from the origin into the first cluster, with a dashed projection to the floor plane.
    const [qx, qy, qz] = centres[0]
    body.add(new LineSegments(track(lines([0, 0, 0, qx, qy, qz])), markerLine))
    const query = new Mesh(pulseGeometry, markerFill)
    query.position.set(qx, qy, qz)
    body.add(query)
    const dash: number[] = []
    for (let i = 0; i < 6; i++) {
      const y0 = qy * (1 - i / 6)
      dash.push(qx, y0, qz, qx, y0 - qy / 12, qz)
    }
    body.add(new LineSegments(track(lines(dash)), dimLine))
    body.position.set(-L / 2, -L / 2, -L / 2)
    const wrap = new Group()
    wrap.add(body)
    return wrap
  }

  /** Causal attention map: lower-triangular heat grid on a floating plate. */
  function attentionMap(size: number, seed: number): Group {
    const rand = seeded(seed)
    const body = new Group()
    const cell = 0.3
    const half = (size * cell) / 2
    const positions: number[] = []
    const colors: number[] = []
    const paper = new Color('#ffffff')
    const cobalt = new Color(COBALT)
    const shade = new Color()
    for (let row = 0; row < size; row++) {
      for (let col = 0; col <= row; col++) {
        // Strongest on the diagonal and the first token, like a real attention head.
        const weight = col === row ? 0.7 : col === 0 ? 0.45 : rand() * 0.35
        shade.copy(paper).lerp(cobalt, weight)
        const x0 = col * cell - half
        const y0 = half - row * cell
        const x1 = x0 + cell
        const y1 = y0 - cell
        positions.push(x0, y0, 0, x1, y1, 0, x1, y0, 0, x0, y0, 0, x0, y1, 0, x1, y1, 0)
        for (let v = 0; v < 6; v++) colors.push(shade.r, shade.g, shade.b)
      }
    }
    const heat = new BufferGeometry()
      .setAttribute('position', new Float32BufferAttribute(positions, 3))
      .setAttribute('color', new Float32BufferAttribute(colors, 3))
    body.add(
      new Mesh(
        track(heat),
        track(
          new MeshBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.5,
            side: DoubleSide,
          }),
        ),
      ),
    )
    const grid: number[] = []
    for (let i = 0; i <= size; i++) {
      const t = i * cell - half
      grid.push(t, half, 0.002, t, -half, 0.002, -half, t, 0.002, half, t, 0.002)
    }
    body.add(new LineSegments(track(lines(grid)), wireLine))
    const frame = new BoxGeometry(size * cell + 0.3, size * cell + 0.3, 0.06)
    body.add(new Mesh(track(frame), acrylic))
    body.add(new LineSegments(track(new EdgesGeometry(frame)), penLine))
    // One highlighted cell: the query's strongest key.
    const pick = new Mesh(track(new BoxGeometry(cell, cell, 0.02)), markerFill)
    pick.position.set(-half + cell * 0.5, half - cell * (size - 0.5), 0.02)
    body.add(pick)
    body.rotation.x = -0.35
    return body
  }

  /** Token sequence: a row of tiles riding a slow wave, one in highlighter. */
  function tokenStream(count: number): {
    body: Group
    update: Motif['update']
  } {
    const body = new Group()
    const tile = new BoxGeometry(0.55, 0.36, 0.08)
    track(tile)
    const tileEdges = track(new EdgesGeometry(tile))
    const tiles: Group[] = []
    for (let i = 0; i < count; i++) {
      const g = new Group()
      g.add(new Mesh(tile, i === Math.floor(count * 0.6) ? markerFill : paperFill))
      g.add(new LineSegments(tileEdges, penLine))
      g.position.x = (i - (count - 1) / 2) * 0.68
      body.add(g)
      tiles.push(g)
    }
    // Arrow out of the last token: the next prediction.
    const end = ((count - 1) / 2) * 0.68 + 0.4
    body.add(
      new LineSegments(
        track(
          lines([
            end,
            0,
            0,
            end + 0.7,
            0,
            0,
            end + 0.7,
            0,
            0,
            end + 0.55,
            0.1,
            0,
            end + 0.7,
            0,
            0,
            end + 0.55,
            -0.1,
            0,
          ]),
        ),
        inkLine,
      ),
    )
    const update = (elapsed: number) => {
      tiles.forEach((g, i) => {
        g.position.y = Math.sin(elapsed * 1.2 - i * 0.55) * 0.14
      })
    }
    return { body, update }
  }

  // Motifs sit to either side of the camera path so the centred content column stays clear.
  {
    const net = neuralNet([3, 5, 5, 2], 7)
    place(net.body, [-7.5, 3.4, 1], { spin: 0.08, update: net.update })
  }
  place(embeddingSpace(3), [7.5, 3.4, -7], { spin: -0.12 })
  place(attentionMap(8, 11), [-7.5, 3.4, -15], { spin: 0.06 })
  {
    const tokens = tokenStream(6)
    place(tokens.body, [7.5, 3.4, -23], { spin: -0.05, update: tokens.update })
  }
  {
    const net = neuralNet([4, 6, 4, 3], 21)
    place(net.body, [-7.5, 3.4, -31], { spin: 0.07, update: net.update })
  }
  place(attentionMap(7, 5), [7.5, 3.4, -39], { spin: -0.07 })
  place(embeddingSpace(9), [-7.5, 3.4, -47], { spin: 0.1 })
  {
    const net = neuralNet([2, 4, 4, 2], 33)
    place(net.body, [7.5, 3.4, -55], { spin: -0.08, update: net.update })
  }
  {
    const tokens = tokenStream(5)
    place(tokens.body, [-7.5, 3.4, -63], { spin: 0.05, update: tokens.update })
  }
  place(embeddingSpace(17), [7.5, 3.4, -71], { spin: -0.1 })

  // Pointer lean and scroll travel are eased toward their targets each frame.
  const pointer = { x: 0, y: 0 }
  const lean = { x: 0, y: 0 }
  let scrollTarget = 0
  let scrollCurrent = 0
  let reduced = reducedMotion

  function readScroll() {
    const max = document.documentElement.scrollHeight - window.innerHeight
    scrollTarget = max > 0 ? window.scrollY / max : 0
  }

  function resize() {
    const width = window.innerWidth
    const height = window.innerHeight
    renderer.setSize(width, height, false)
    camera.aspect = width / height
    // Narrow screens pull the camera back so side solids stay in frame.
    camera.fov = width < 700 ? 62 : 48
    camera.updateProjectionMatrix()
  }

  function placeCamera() {
    const z = 10 - scrollCurrent * TRAVEL
    camera.position.set(lean.x * 1.6, CAMERA_HEIGHT + lean.y * 0.8, z)
    camera.lookAt(lean.x * 0.6, 0, z - 12)
  }

  let frame = 0
  let last = performance.now()
  let elapsed = 0

  function tick(now: number) {
    frame = requestAnimationFrame(tick)
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    elapsed += dt

    const ease = 1 - Math.pow(0.002, dt)
    scrollCurrent += (scrollTarget - scrollCurrent) * ease
    lean.x += (pointer.x - lean.x) * ease * 0.6
    lean.y += (pointer.y - lean.y) * ease * 0.6

    for (const motif of motifs) {
      motif.spinner.rotation.y += motif.spin * dt
      motif.floater.position.y = Math.sin(elapsed * 0.7 + motif.bob) * 0.16
      motif.update?.(elapsed, dt)
    }

    placeCamera()
    renderer.render(scene, camera)
  }

  // Reduced motion: one still frame, redrawn only when the viewport changes.
  function renderStill() {
    scrollCurrent = 0
    lean.x = lean.y = 0
    placeCamera()
    renderer.render(scene, camera)
  }

  function start() {
    cancelAnimationFrame(frame)
    if (reduced || document.hidden) {
      if (reduced) renderStill()
      return
    }
    last = performance.now()
    frame = requestAnimationFrame(tick)
  }

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return
    pointer.x = (event.clientX / window.innerWidth) * 2 - 1
    pointer.y = -((event.clientY / window.innerHeight) * 2 - 1)
  }
  const onResize = () => {
    resize()
    readScroll()
    if (reduced) renderStill()
  }
  const onVisibility = () => start()

  window.addEventListener('pointermove', onPointerMove, { passive: true })
  window.addEventListener('scroll', readScroll, { passive: true })
  window.addEventListener('resize', onResize)
  document.addEventListener('visibilitychange', onVisibility)

  resize()
  readScroll()
  scrollCurrent = scrollTarget
  start()

  return {
    setReducedMotion(next) {
      reduced = next
      start()
    },
    dispose() {
      cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('scroll', readScroll)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
      for (const item of disposables) item.dispose()
      renderer.dispose()
    },
  }
}
