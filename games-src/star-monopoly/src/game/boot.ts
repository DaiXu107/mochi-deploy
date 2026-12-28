import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { MTLLoader } from 'three/addons/loaders/MTLLoader.js'
import { GameLoop } from './engine'
import { BOARD, GROUP_COLORS, tilePosition } from './data'
import { gameStore } from './store'

const SPECIAL_COLORS: Record<string, string> = {
  start: '#63e6d7', event: '#e89af7', wormhole: '#7c9cff', meteor: '#ff8066', tax: '#f1dc78',
  supply: '#63e6d7', quarantine: '#91a3b8', gotoQuarantine: '#ff8066', rest: '#e89af7',
}

function seeded(seed: number): () => number {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed)
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t
    return ((t ^ t >>> 14) >>> 0) / 4294967296
  }
}

function labelTexture(tile: typeof BOARD[number]): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512; canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const color = tile.type === 'property' ? GROUP_COLORS[tile.group!] : SPECIAL_COLORS[tile.type]
  ctx.fillStyle = '#101827'; ctx.fillRect(0, 0, 512, 512)
  ctx.fillStyle = color; ctx.fillRect(0, 0, 512, 54)
  ctx.strokeStyle = '#40506a'; ctx.lineWidth = 5; ctx.strokeRect(5, 5, 502, 502)
  ctx.fillStyle = '#f2f5f4'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.font = '600 55px "Noto Sans CJK SC", "Microsoft YaHei", sans-serif'
  const chars = [...tile.short]
  const lines = tile.short.length > 3 ? [chars.slice(0, Math.ceil(chars.length / 2)).join(''), chars.slice(Math.ceil(chars.length / 2)).join('')] : [tile.short]
  lines.forEach((line, i) => ctx.fillText(line, 256, 190 + i * 68))
  ctx.fillStyle = color
  ctx.font = '500 34px ui-monospace, monospace'
  const footer = tile.type === 'property' ? `¤ ${tile.price}` : ({ start: '+200', event: 'EVENT', wormhole: 'WARP', meteor: 'DANGER', tax: '-100', supply: '+140', quarantine: 'DOCK', gotoQuarantine: 'ALERT', rest: 'REST' } as Record<string, string>)[tile.type]
  ctx.fillText(footer ?? '', 256, 400)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = 4
  return texture
}

function textTexture(text: string, sub: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 256
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 1024, 256)
  ctx.textAlign = 'center'; ctx.fillStyle = '#f3f5ee'
  ctx.font = '800 86px ui-monospace, monospace'; ctx.fillText(text, 512, 115)
  ctx.fillStyle = '#63e6d7'; ctx.font = '500 31px "Noto Sans CJK SC", sans-serif'; ctx.fillText(sub, 512, 184)
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

type ShipSources = Record<ShipModelId, Promise<THREE.Group>>

let glowTexture: THREE.CanvasTexture | null = null
function getGlowTexture(): THREE.CanvasTexture {
  if (glowTexture) return glowTexture
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(32, 32, 1, 32, 32, 31)
  gradient.addColorStop(0, '#ffffff'); gradient.addColorStop(0.22, '#a9fff1'); gradient.addColorStop(1, 'rgba(99,230,215,0)')
  context.fillStyle = gradient; context.fillRect(0, 0, 64, 64)
  glowTexture = new THREE.CanvasTexture(canvas)
  return glowTexture
}

function createShip(color: string, modelId: ShipModelId, actualShipId: ShipId, sources: ShipSources): THREE.Group {
  const group = new THREE.Group()
  const shipId = actualShipId
  group.userData.shipId = shipId
  group.userData.modelId = modelId
  group.userData.baseYaw = shipId === 'capital' ? -0.48 : shipId === 'escape' ? -0.20 : 0.24
  group.rotation.y = group.userData.baseYaw
  const playerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.39, 0.015, 5, 36),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.64 }),
  )
  playerRing.rotation.x = Math.PI / 2
  playerRing.position.y = 0.025
  group.add(playerRing)
  group.userData.flame = playerRing

  void sources[modelId].then((source) => {
    if (group.userData.disposed) return
    const model = source.clone(true)
    const materials = new Set<THREE.Material>()
    model.traverse((object) => {
      if (!(object instanceof THREE.Mesh)) return
      const originals = Array.isArray(object.material) ? object.material : [object.material]
      const copies = originals.map((original) => {
        const material = original.clone()
        if ((material.name === 'metalRed' || material.name === 'metal') && (material instanceof THREE.MeshStandardMaterial || material instanceof THREE.MeshPhongMaterial)) {
          material.color.set(color)
          material.emissive.set(color)
          material.emissiveIntensity = 0.16
        }
        materials.add(material)
        return material
      })
      object.material = Array.isArray(object.material) ? copies : copies[0]
    })
    const normalized = new THREE.Group()
    normalized.add(model)
    model.updateMatrixWorld(true)
    const bounds = new THREE.Box3().setFromObject(model)
    const center = bounds.getCenter(new THREE.Vector3())
    const size = bounds.getSize(new THREE.Vector3())
    const targetSize = shipId === 'capital' ? 1.02 : shipId === 'escape' ? 0.98 : 0.96
    const scale = targetSize / Math.max(size.x, size.y, size.z)
    model.scale.multiplyScalar(scale)
    model.position.set(-center.x * scale, -bounds.min.y * scale + 0.055, -center.z * scale)
    normalized.name = `Kenney ${modelId} model`
    group.add(normalized)
    const engineGlows: THREE.Sprite[] = []
    for (const side of [-1, 1]) {
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: getGlowTexture(), color: shipId === 'lucky' ? '#f0b0ff' : '#a9fff1',
        transparent: true, opacity: 0.82, depthWrite: false, blending: THREE.AdditiveBlending,
      }))
      glow.position.set(side * 0.16, 0.18, -0.40)
      glow.scale.set(0.16, 0.16, 0.16)
      group.add(glow)
      engineGlows.push(glow)
    }
    group.userData.engineGlows = engineGlows
    group.userData.modelLoaded = true
  })
  return group
}

import type { GameSnapshot } from './types'
import type { ShipId, ShipModelId } from './ships'

const ASSET_BASE = import.meta.env.BASE_URL // './'：子目录部署时资源按相对路径取

declare global {
  interface Window {
    __GAME_READY__?: boolean
    __starState?: () => GameSnapshot
    __STAR_STORE__?: typeof gameStore
    __gameProbe?: () => { x: number; y: number; z: number }
    __gameStats?: () => { drawCalls: number; triangles: number; textures: number; fps: number }
    __cameraProbe?: () => { mode: string; x: number; y: number; z: number }
    __shipProbe?: () => { shipId: ShipId | null; modelId: ShipModelId | null; modelLoaded: boolean }[]
    __flightProbe?: () => { progress: number; trailVisible: number }
  }
}

let session: { dispose: () => void; resetCamera: () => void } | null = null

export function startGame(canvas: HTMLCanvasElement): void {
  stopGame()
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.05

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100)
  const controls = new OrbitControls(camera, canvas)
  controls.enableDamping = true; controls.dampingFactor = 0.07
  controls.minDistance = 5.5; controls.maxDistance = 26
  controls.minPolarAngle = 0.45; controls.maxPolarAngle = 1.28
  controls.enablePan = true
  controls.touches.ONE = THREE.TOUCH.ROTATE
  controls.touches.TWO = THREE.TOUCH.DOLLY_PAN
  controls.autoRotateSpeed = 0.42

  scene.add(new THREE.AmbientLight('#c5d8ff', 1.4))
  const key = new THREE.DirectionalLight('#fff1d4', 2.3); key.position.set(3, 10, 6); scene.add(key)
  const rim = new THREE.PointLight('#63e6d7', 22, 18); rim.position.set(-4, 5, -3); scene.add(rim)

  const boardBase = new THREE.Mesh(new THREE.CylinderGeometry(6.25, 6.4, 0.24, 64), new THREE.MeshStandardMaterial({ color: '#111827', metalness: 0.72, roughness: 0.40, transparent: true, opacity: 0.94 }))
  boardBase.position.y = -0.20; scene.add(boardBase)
  const grid = new THREE.GridHelper(8.4, 6, '#294356', '#1d3042'); grid.position.y = -0.065; scene.add(grid)

  const tileMeshes: THREE.Mesh[] = []
  const ownershipRings: THREE.Mesh[] = []
  const stationGroups: THREE.Group[] = []
  const tileMaterials: THREE.Material[] = []
  for (const tile of BOARD) {
    const { x, z } = tilePosition(tile.id)
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.29, 0.18, 1.29), new THREE.MeshStandardMaterial({ color: '#172235', metalness: 0.55, roughness: 0.42 }))
    base.position.set(x, 0, z); base.userData.tileId = tile.id; scene.add(base); tileMeshes.push(base)
    const texture = labelTexture(tile)
    const mat = new THREE.MeshBasicMaterial({ map: texture, toneMapped: false })
    const label = new THREE.Mesh(new THREE.PlaneGeometry(1.19, 1.19), mat)
    label.rotation.x = -Math.PI / 2; label.position.set(x, 0.096, z); label.userData.tileId = tile.id; scene.add(label); tileMeshes.push(label); tileMaterials.push(mat)
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.52, 0.026, 6, 32), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.92 }))
    ring.rotation.x = Math.PI / 2; ring.position.set(x, 0.125, z); ring.visible = false; scene.add(ring); ownershipRings.push(ring)
    const stations = new THREE.Group(); stations.position.set(x, 0.13, z); scene.add(stations); stationGroups.push(stations)
    for (let level = 0; level < 3; level++) {
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.065, 0.14 + level * 0.05, 8), new THREE.MeshStandardMaterial({ color: '#eef5f1', emissive: '#63e6d7', emissiveIntensity: 0.18, metalness: 0.6 }))
      tower.position.set(-0.39 + level * 0.16, 0.09 + level * 0.025, -0.39); tower.visible = false; stations.add(tower)
    }
  }
  const selection = new THREE.Mesh(new THREE.TorusGeometry(0.65, 0.035, 8, 4), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9 }))
  selection.rotation.x = Math.PI / 2; selection.rotation.z = Math.PI / 4; scene.add(selection)

  const titlePlane = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 1.25), new THREE.MeshBasicMaterial({ map: textTexture('STAROPOLY', '星际大富翁 · GALACTIC PROPERTY LEAGUE'), transparent: true, toneMapped: false }))
  titlePlane.rotation.x = -Math.PI / 2; titlePlane.position.y = 0.015; scene.add(titlePlane)
  const loader = new THREE.TextureLoader()
  const gltfLoader = new GLTFLoader()
  const objLoader = new OBJLoader()
  const mtlLoader = new MTLLoader()
  const loadObj = (name: string): Promise<THREE.Group> => mtlLoader.loadAsync(`${ASSET_BASE}assets/ships/${name}.mtl`).then((materials) => {
    materials.preload()
    objLoader.setMaterials(materials)
    return objLoader.loadAsync(`${ASSET_BASE}assets/ships/${name}.obj`)
  })
  const shipSources: ShipSources = {
    capital: gltfLoader.loadAsync(`${ASSET_BASE}assets/ships/capital.glb`).then((gltf) => gltf.scene),
    capitalHeavy: loadObj('capitalHeavy'),
    escape: gltfLoader.loadAsync(`${ASSET_BASE}assets/ships/escape.glb`).then((gltf) => gltf.scene),
    escapeTwin: loadObj('escapeTwin'),
    lucky: gltfLoader.loadAsync(`${ASSET_BASE}assets/ships/lucky.glb`).then((gltf) => gltf.scene),
    luckyScout: loadObj('luckyScout'),
    pirate: loadObj('pirate'),
    fuel: loadObj('fuel'),
    inspector: loadObj('inspector'),
  }
  const mars = new THREE.Sprite(new THREE.SpriteMaterial({ map: loader.load(`${ASSET_BASE}assets/mars.png`), transparent: true, depthWrite: false }))
  mars.scale.set(2.15, 2.15, 1); mars.position.set(-1.7, 1.25, -0.35); scene.add(mars)
  const jupiter = new THREE.Sprite(new THREE.SpriteMaterial({ map: loader.load(`${ASSET_BASE}assets/jupiter.png`), transparent: true, depthWrite: false }))
  jupiter.scale.set(1.5, 1.5, 1); jupiter.position.set(1.9, 0.85, 0.45); scene.add(jupiter)
  const orbit = new THREE.Mesh(new THREE.TorusGeometry(2.65, 0.015, 4, 96), new THREE.MeshBasicMaterial({ color: '#63e6d7', transparent: true, opacity: 0.40 }))
  orbit.rotation.x = Math.PI / 2.35; orbit.position.y = 0.7; scene.add(orbit)

  const random = seeded(24831)
  const starPositions = new Float32Array(650 * 3)
  for (let i = 0; i < 650; i++) {
    const radius = 14 + random() * 20; const angle = random() * Math.PI * 2
    starPositions[i * 3] = Math.cos(angle) * radius
    starPositions[i * 3 + 1] = 2 + random() * 16
    starPositions[i * 3 + 2] = Math.sin(angle) * radius
  }
  const starGeo = new THREE.BufferGeometry(); starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#e7edff', size: 0.045, transparent: true, opacity: 0.75 })); scene.add(stars)

  const ships = [0, 1, 2].map(() => {
    const ship = new THREE.Group(); scene.add(ship); return ship
  })
  const targetPositions = ships.map(() => new THREE.Vector3())
  const jetTrails = ships.map(() => Array.from({ length: 14 }, (_, index) => {
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
      map: getGlowTexture(), transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, color: '#a9fff1',
    }))
    sprite.visible = false
    sprite.scale.setScalar(0.13 - index * 0.004)
    scene.add(sprite)
    return sprite
  }))
  let activeFlightId = -1
  let flightProgress = 0
  const flightPoint = new THREE.Vector3()
  const flightAhead = new THREE.Vector3()
  const placeOnFlight = (path: number[], progress: number, playerId: number, out: THREE.Vector3) => {
    const scaled = THREE.MathUtils.clamp(progress, 0, 1) * (path.length - 1)
    const index = Math.min(path.length - 2, Math.floor(scaled))
    const amount = Math.min(1, scaled - index)
    const from = tilePosition(path[index])
    const to = tilePosition(path[Math.min(path.length - 1, index + 1)])
    const offsets = [[-0.22, 0.20], [0.22, 0.20], [0, -0.23]]
    out.set(
      THREE.MathUtils.lerp(from.x, to.x, amount) + offsets[playerId][0],
      0.22 + Math.sin(progress * Math.PI) * 0.32,
      THREE.MathUtils.lerp(from.z, to.z, amount) + offsets[playerId][1],
    )
  }
  let cameraMode: 'overview' | 'follow' | 'free' = 'overview'
  let lastScreen = ''
  let lastCurrent = -1
  const followTarget = new THREE.Vector3()
  const followDelta = new THREE.Vector3()
  const setOverview = () => {
    cameraMode = 'overview'
    controls.target.set(0, 0, 0)
    if (canvas.clientWidth < 600) camera.position.set(0, 16.5, 16.5)
    else camera.position.set(0, 14.2, 15.4)
  }
  const resetCamera = () => {
    const s = gameStore.getSnapshot()
    if (s.screen === 'title' || !s.players.length) { setOverview(); return }
    cameraMode = 'follow'
    const ship = ships[s.current]
    followTarget.copy(ship.position)
    controls.target.copy(followTarget)
    const mobile = canvas.clientWidth < 600
    camera.position.copy(followTarget).add(new THREE.Vector3(mobile ? 3.3 : 4.5, mobile ? 5.2 : 6.2, mobile ? 5.7 : 6.8))
    controls.update()
  }
  controls.addEventListener('start', () => {
    if (gameStore.getSnapshot().screen === 'playing') cameraMode = 'free'
  })
  const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2(); let downX = 0; let downY = 0
  const onDown = (event: PointerEvent) => { downX = event.clientX; downY = event.clientY }
  const onUp = (event: PointerEvent) => {
    if (Math.hypot(event.clientX - downX, event.clientY - downY) > 6) return
    const rect = canvas.getBoundingClientRect()
    pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1)
    raycaster.setFromCamera(pointer, camera)
    const hit = raycaster.intersectObjects(tileMeshes, false)[0]
    if (hit) gameStore.selectTile(hit.object.userData.tileId)
  }
  canvas.addEventListener('pointerdown', onDown); canvas.addEventListener('pointerup', onUp)

  let lastVersion = -1; let elapsed = 0; let fps = 60; let fpsTime = 0; let frames = 0
  const sync = () => {
    const s = gameStore.getSnapshot()
    controls.autoRotate = s.screen === 'title'
    const selected = tilePosition(s.selectedTile); selection.position.set(selected.x, 0.16, selected.z)
    for (const tile of BOARD) {
      const owner = s.owners[tile.id]
      const ring = ownershipRings[tile.id]
      ring.visible = owner !== undefined && owner !== null
      if (ring.visible) (ring.material as THREE.MeshBasicMaterial).color.set(s.players[owner!]?.color ?? '#ffffff')
      const level = s.levels[tile.id] ?? 0
      stationGroups[tile.id].children.forEach((tower, i) => { tower.visible = i < level })
    }
    s.players.forEach((player, id) => {
      const pos = tilePosition(player.position)
      const offsets = [[-0.22, 0.20], [0.22, 0.20], [0, -0.23]]
      targetPositions[id].set(pos.x + offsets[id][0], 0.18, pos.z + offsets[id][1])
      if (player.shipId && player.modelId && ships[id].userData.modelId !== player.modelId) {
        ships[id].userData.disposed = true
        scene.remove(ships[id])
        const model = createShip(player.color, player.modelId, player.shipId, shipSources)
        model.position.copy(ships[id].position)
        ships[id] = model
        scene.add(model)
      }
      ships[id].visible = s.screen !== 'title' && !!player.shipId && !player.bankrupt
      ships[id].scale.setScalar(s.current === id && s.screen === 'playing' ? 1.14 : 0.90)
    })
    if (lastScreen !== s.screen || (lastCurrent !== s.current && s.screen === 'playing')) resetCamera()
    lastScreen = s.screen
    lastCurrent = s.current
  }

  const resize = () => {
    const width = Math.max(1, canvas.clientWidth); const height = Math.max(1, canvas.clientHeight)
    renderer.setSize(width, height, false); camera.aspect = width / height
    if (cameraMode === 'overview') setOverview()
    camera.updateProjectionMatrix(); controls.update()
  }
  resize()
  const observer = new ResizeObserver(resize); observer.observe(canvas)

  const loop = new GameLoop({
    update: (dt) => {
      elapsed += dt
      mars.material.rotation = Math.sin(elapsed * 0.18) * 0.06
      mars.position.y = 1.25 + Math.sin(elapsed * 0.9) * 0.10
      jupiter.position.y = 0.85 + Math.sin(elapsed * 1.1 + 2) * 0.08
      orbit.rotation.z += dt * 0.08
      stars.rotation.y += dt * 0.003
      const state = gameStore.getSnapshot()
      const flight = state.flight
      if (flight && flight.id !== activeFlightId) { activeFlightId = flight.id; flightProgress = 0 }
      if (!flight) { activeFlightId = -1; flightProgress = 0 }
      if (flight && !state.paused) flightProgress = Math.min(1, flightProgress + dt * 1000 / flight.duration)
      const easedFlight = flightProgress * flightProgress * (3 - 2 * flightProgress)
      ships.forEach((ship, id) => {
        const flying = flight?.playerId === id && state.screen === 'playing'
        ship.position.lerp(targetPositions[id], 1 - Math.pow(0.0008, dt))
        if (flying && flight) {
          placeOnFlight(flight.path, easedFlight, id, ship.position)
          placeOnFlight(flight.path, Math.min(1, easedFlight + 0.008), id, flightAhead)
          const dx = flightAhead.x - ship.position.x
          const dz = flightAhead.z - ship.position.z
          if (Math.abs(dx) + Math.abs(dz) > 0.0001) ship.rotation.y = Math.atan2(dx, dz)
        } else {
          ship.rotation.y = (ship.userData.baseYaw ?? 0) + Math.sin(elapsed * 0.65 + id) * 0.18
        }
        const flame = ship.userData.flame as THREE.Mesh | undefined
        if (flame) flame.scale.y = 0.8 + Math.sin(elapsed * 12 + id) * 0.18
        const glows = (ship.userData.engineGlows ?? []) as THREE.Sprite[]
        for (const glow of glows) glow.scale.setScalar((flying ? 0.25 : 0.15) + Math.sin(elapsed * 10 + id) * 0.025)
        const playerShip = state.players[id]?.shipId
        jetTrails[id].forEach((sprite, index) => {
          const visible = !!flying && !!flight && flightProgress > (index + 1) * 0.012
          sprite.visible = visible
          if (!visible || !flight) return
          const trailProgress = Math.max(0, easedFlight - (index + 1) * 0.014)
          placeOnFlight(flight.path, trailProgress, id, flightPoint)
          flightPoint.y -= 0.08
          sprite.position.copy(flightPoint)
          sprite.material.color.set(playerShip === 'lucky' ? '#f0b0ff' : '#a9fff1')
          sprite.material.opacity = 0.64 * (1 - index / 15)
          sprite.scale.setScalar(0.15 - index * 0.005)
        })
      })
      selection.material.opacity = 0.55 + Math.sin(elapsed * 3) * 0.30
      if (cameraMode === 'follow' && state.players.length) {
        followTarget.copy(ships[state.current].position)
        followDelta.copy(followTarget).sub(controls.target).multiplyScalar(1 - Math.pow(0.002, dt))
        controls.target.add(followDelta)
        camera.position.add(followDelta)
      }
      controls.update()
      fpsTime += dt; frames += 1
      if (fpsTime >= 1) { fps = frames / fpsTime; fpsTime = 0; frames = 0 }
    },
    render: () => {
      if (lastVersion !== gameStore.getSnapshot().version) { sync(); lastVersion = gameStore.getSnapshot().version }
      renderer.render(scene, camera)
      window.__GAME_READY__ = true
    },
  })
  loop.start()

  window.__gameProbe = () => ({ x: ships[0].position.x, y: ships[0].position.y, z: ships[0].position.z })
  window.__starState = () => gameStore.getSnapshot()
  window.__STAR_STORE__ = gameStore
  window.__gameStats = () => ({ drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, textures: renderer.info.memory.textures, fps: Math.round(fps) })
  window.__cameraProbe = () => ({ mode: cameraMode, x: controls.target.x, y: controls.target.y, z: controls.target.z })
  window.__shipProbe = () => ships.map((ship) => ({ shipId: ship.userData.shipId ?? null, modelId: ship.userData.modelId ?? null, modelLoaded: ship.userData.modelLoaded === true }))
  window.__flightProbe = () => ({ progress: flightProgress, trailVisible: jetTrails.flat().filter((sprite) => sprite.visible).length })
  session = {
    resetCamera,
    dispose: () => {
      loop.stop(); observer.disconnect(); controls.dispose()
      ships.forEach((ship) => { ship.userData.disposed = true })
      canvas.removeEventListener('pointerdown', onDown); canvas.removeEventListener('pointerup', onUp)
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Sprite) {
          object.geometry?.dispose()
          const material = object.material as THREE.Material | THREE.Material[]
          const dispose = (m: THREE.Material & { map?: THREE.Texture }) => { m.map?.dispose(); m.dispose() }
          if (Array.isArray(material)) material.forEach(dispose); else dispose(material)
        }
      })
      renderer.dispose(); delete window.__gameProbe; delete window.__gameStats; delete window.__cameraProbe; delete window.__shipProbe; delete window.__flightProbe; delete window.__starState; delete window.__STAR_STORE__; window.__GAME_READY__ = false
    },
  }
}

export function stopGame(): void { session?.dispose(); session = null }
export function resetCamera(): void { session?.resetCamera() }
