import * as T from 'three'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { locate, sample, type Film, type Vec, type World } from './compiler.ts'

function randomStream(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

function starfield(count: number) {
  const rng = randomStream(456),
    positions = [],
    colors = []
  for (let i = 0; i < count; i++) {
    const y = rng() * 2 - 1,
      theta = rng() * Math.PI * 2,
      r = Math.sqrt(1 - y * y)
    positions.push(r * Math.cos(theta) * 300, y * 300, r * Math.sin(theta) * 300)
    const b = 0.15 + 0.85 * rng() ** 4
    colors.push(b * (0.6 + rng() * 0.4), b * 0.91, b)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return new T.Points(geo, new T.PointsMaterial({ size: 1.25, sizeAttenuation: false, vertexColors: true }))
}

// Bands are painted once in spherical UV space. They rotate with the planet.
function cloudMap() {
  const canvas = document.createElement('canvas')
  const w = (canvas.width = 2048),
    h = (canvas.height = 1024)
  const g = canvas.getContext('2d')!,
    image = g.createImageData(w, h)
  const rng = randomStream(71)
  for (let y = 0; y < h; y++) {
    const stripe = rng() * 9
    for (let x = 0; x < w; x++) {
      const a = (x / w) * 2 * Math.PI,
        t =
          y + 7 * Math.sin(3 * a + y * 0.03) + 3 * Math.cos(9 * a + y * 0.08) + Math.sin(18 * a + y * 0.23)
      const band =
        Math.sin(t * 0.031) +
        0.5 * Math.cos(t * 0.077) +
        0.17 * Math.sin(t * 0.391) +
        0.09 * Math.cos(t * 1.42)
      const v = 182 + band * 38 + stripe + 10 * rng()
      const i = 4 * (y * w + x)
      image.data[i] = v + 28
      image.data[i + 1] = v
      image.data[i + 2] = v - 18 + band * 22
      image.data[i + 3] = 255
    }
  }
  g.putImageData(image, 0, 0)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}
function bands() {
  const geo = new T.RingGeometry(0.62, 1, 192, 256),
    pos = geo.attributes.position,
    colors = []
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getY(i))
    const b = 0.6 + 0.15 * Math.sin(r * 95) + 0.22 * Math.sin(r * 510) + 0.08 * Math.sin(r * 1050)
    colors.push(b, b, b, (r > 0.85 && r < 0.87) || (r > 0.956 && r < 0.961) ? 0 : b)
  }
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 4))
  geo.rotateX(-Math.PI / 2)
  return geo
}
function geometry(kind: string) {
  switch (kind) {
    case 'sphere':
    case 'planet':
      return new T.SphereGeometry(1, 96, 64)
    case 'rings':
      return bands()
    case 'dish': {
      const points = Array.from({ length: 25 }, (_, i) => new T.Vector2(i / 24, (i / 24) ** 2))
      return new T.LatheGeometry(points, 64)
    }
    case 'plane':
      return new T.PlaneGeometry(1, 1)
    case 'cylinder':
      return new T.CylinderGeometry(1, 1, 1, 48)
    case 'ridge': {
      // Layered ridgelines with irregular silhouettes, scaled as a single prop.
      const g = new T.PlaneGeometry(2, 1, 96, 1)
      const pos = g.attributes.position
      const random = randomStream(86)
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i)
        const profile = 0.82 + 0.11 * Math.sin(8 * x) + 0.07 * Math.cos(23 * x) + 0.04 * random()
        const rise = profile * Math.pow(1 - Math.abs(x), 0.62)
        pos.setXYZ(i, x, pos.getY(i) > 0 ? rise : -1, 0)
      }
      return g
    }
    case 'cone':
      return new T.ConeGeometry(1, 1, 48)
    case 'torus':
      return new T.TorusGeometry(1, 0.035, 12, 128)
    default:
      return new T.BoxGeometry()
  }
}

async function loadModel(file: string) {
  const manager = new T.LoadingManager()
  manager.setURLModifier((url) => {
    if (!url.startsWith('blob:') && !url.startsWith('data:'))
      throw Error('GLB must embed textures and buffers: ' + file)
    return url
  })
  const res = await fetch('/assets/' + file)
  if (!res.ok)
    throw Error('Missing assets/' + file + ' · restart studio with this .film after adding models')
  return new GLTFLoader(manager).parseAsync(await res.arrayBuffer(), '')
}

// A transparent, camera-facing halo. The texture is shared by all glow sprites.
function haloMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [t, a] of [
    [0, 1],
    [0.12, 0.66],
    [0.25, 0.33],
    [0.5, 0.1],
    [0.75, 0.03],
    [1, 0],
  ])
    grad.addColorStop(t, 'rgba(255,255,255,' + a + ')')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}

function buildWorld(world: World, assets: Map<string, GLTF>) {
  const mixers: T.AnimationMixer[] = []
  const scene = new T.Scene(),
    objects = new Map<string, T.Object3D>()
  scene.add(new T.HemisphereLight(0xfff4ef, 0x8896b0, world.ambient))
  if (world.fog) scene.fog = new T.FogExp2(world.sky, world.fog)
  const stars = world.stars ? starfield(world.stars) : undefined
  if (stars) scene.add(stars)
  const geo = new Map<string, T.BufferGeometry>()
  let halo: T.CanvasTexture | undefined
  const sprites = new Map<string, T.SpriteMaterial>()
  const surfaces = new Map<string, T.MeshStandardMaterial>()
  for (const a of world.actors) {
    let obj: T.Object3D
    if (a.kind === 'sun') obj = new T.DirectionalLight(a.color, a.power)
    else if (a.kind === 'point') obj = new T.PointLight(a.color, a.power)
    else {
      obj = new T.Group()
      if (a.file) {
        const asset = assets.get(a.file)!
        const root = clone(asset.scene)
        obj.add(root)
        if (a.clip) {
          const clip = asset.animations.find((c) => c.name === a.clip)!
          const mixer = new T.AnimationMixer(root)
          mixer.clipAction(clip).play()
          mixers.push(mixer)
        }
      }
      if (a.material && a.kind === 'glow') {
        const m = world.materials.find((x) => x.id === a.material)!
        if (!sprites.has(m.id))
          sprites.set(
            m.id,
            new T.SpriteMaterial({
              map: (halo ??= haloMap()),
              color: m.color,
              transparent: true,
              blending: T.AdditiveBlending,
              depthWrite: false,
              opacity: Math.min(1, m.glow || 0.65),
            }),
          )
        for (let i = 0; i < a.count; i++) obj.add(new T.Sprite(sprites.get(m.id)))
      } else if (a.material) {
        const m = world.materials.find((x) => x.id === a.material)!
        const key = a.kind + ':' + m.id
        if (!surfaces.has(key))
          surfaces.set(
            key,
            new T.MeshStandardMaterial({
              color: m.color,
              roughness: m.rough,
              metalness: m.metal,
              emissive: m.color,
              emissiveIntensity: m.glow,
              side: T.DoubleSide,
              vertexColors: a.kind === 'rings',
              transparent: a.kind === 'rings',
              depthWrite: a.kind !== 'rings',
              map: a.kind === 'planet' ? cloudMap() : null,
            }),
          )
        const geometryKey = a.points ? 'facet:' + a.id : a.kind
        if (a.points) {
          const g = new T.BufferGeometry()
          g.setAttribute('position', new T.Float32BufferAttribute(a.points.flat(), 3))
          g.computeVertexNormals()
          geo.set(geometryKey, g)
        } else if (!geo.has(a.kind)) geo.set(a.kind, geometry(a.kind))
        for (let i = 0; i < a.count; i++) {
          const part = new T.Mesh(geo.get(geometryKey), surfaces.get(key))
          part.position.set(...a.step).multiplyScalar(i)
          obj.add(part)
        }
      }
    }
    objects.set(a.id, obj)
    const parent = a.parent ? objects.get(a.parent)! : scene
    parent.add(obj)
  }
  function update(frame: number, fps: number) {
    for (const mixer of mixers) mixer.setTime(frame / fps)
    for (const a of world.actors) {
      const obj = objects.get(a.id)!
      const value = (name: 'position' | 'rotation' | 'scale') =>
        sample(world.tracks[a.id + '.' + name], frame, a[name])
      obj.position.set(...value('position'))
      obj.rotation.set(...(value('rotation').map(T.MathUtils.degToRad) as Vec))
      obj.scale.set(...value('scale'))
      if (a.count > 1)
        obj.children.forEach((child, i) => {
          child.position
            .set(...a.step)
            .multiplyScalar(i)
            .divide(obj.scale)
        })
    }
  }
  function dispose() {
    mixers.forEach((m) => m.uncacheRoot(m.getRoot()))
    scene.traverse((obj) => {
      if (obj instanceof T.SkinnedMesh) obj.skeleton.dispose()
    })
    halo?.dispose()
    sprites.forEach((m) => m.dispose())
    geo.forEach((g) => g.dispose())
    surfaces.forEach((m) => {
      m.map?.dispose()
      m.dispose()
    })
    stars?.geometry.dispose()
    stars?.material.dispose()
  }
  return { scene, stars, objects, update, dispose }
}

export class Projector {
  film: Film
  canvas: HTMLCanvasElement
  gl = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  camera = new T.PerspectiveCamera(45, 1, 0.02, 3000)
  assets = new Map<string, GLTF>()
  current?: ReturnType<typeof buildWorld>
  world?: World
  constructor(canvas: HTMLCanvasElement, film: Film) {
    this.canvas = canvas
    this.film = film
    this.load(film)
  }
  load(film: Film) {
    this.current?.dispose()
    for (const [file, gltf] of this.assets) {
      if (film.scenes.some((s) => s.actors.some((a) => a.file === file))) continue
      gltf.scene.traverse((node) => {
        if (!(node instanceof T.Mesh)) return
        node.geometry.dispose()
        for (const mat of [node.material].flat()) {
          for (const val of Object.values(mat)) if (val instanceof T.Texture) val.dispose()
          mat.dispose()
        }
      })
      this.assets.delete(file)
    }
    this.current = undefined
    this.film = film
    this.canvas.width = film.width
    this.canvas.height = film.height
    this.gl.setSize(film.width, film.height)
    this.camera.aspect = film.width / film.height
  }
  async draw(frame: number) {
    const { width: w, height: h, fps } = this.film
    const { shot, local, sceneFrame, plateFrame } = locate(this.film, frame)
    const world = this.film.scenes.find((s) => s.id === shot.scene)!
    const ctx = this.canvas.getContext('2d', { alpha: false })!
    let img: HTMLImageElement | undefined
    if (shot.plate) {
      img = new Image()
      img.src = '/plate/' + shot.plate.style + '/' + plateFrame + '.jpg'
      try {
        await img.decode()
      } catch {
        throw Error('Prepare style first: npm run film -- plate ' + shot.plate.style)
      }
    }
    if (!this.current || this.world !== world) {
      for (const actor of world.actors) {
        if (!actor.file) continue
        if (!this.assets.has(actor.file)) this.assets.set(actor.file, await loadModel(actor.file))
        const clips = this.assets.get(actor.file)!.animations.map((c) => c.name)
        if (actor.clip && !clips.includes(actor.clip))
          throw Error(actor.file + ' has no clip ' + actor.clip + '. Available: ' + clips.join(', '))
      }
      this.current?.dispose()
      this.current = buildWorld(world, this.assets)
      this.world = world
    }
    const stage = this.current,
      c = this.camera,
      cam = shot.camera
    stage.update(sceneFrame, fps)
    c.position.set(...sample(shot.tracks['camera.position'], local, cam.position))
    if (cam.follow) {
      const target = stage.objects.get(cam.follow)!.getWorldPosition(new T.Vector3())
      if (cam.ride) c.position.add(target)
      c.lookAt(target)
    } else c.lookAt(...sample(shot.tracks['camera.aim'], local, cam.aim))
    const lens = sample(shot.tracks['camera.lens'], local, [cam.lens, 0, 0])[0]
    c.fov = 2 * T.MathUtils.radToDeg(Math.atan(18 / c.aspect / lens))
    c.updateProjectionMatrix()
    stage.stars?.position.copy(c.position)
    this.gl.render(stage.scene, c)
    ctx.fillStyle = world.sky
    if (world.horizon && !img) {
      const horizon =
        h / 2 +
        (c.getWorldDirection(new T.Vector3()).y * h) / (2 * Math.tan(T.MathUtils.degToRad(c.fov / 2)))
      const gradient = ctx.createLinearGradient(0, horizon - h, 0, horizon + h * 0.5)
      gradient.addColorStop(0, world.sky)
      gradient.addColorStop(0.24, world.sky)
      gradient.addColorStop(0.74, world.horizon)
      gradient.addColorStop(1, world.sky)
      ctx.fillStyle = gradient
    }
    ctx.fillRect(0, 0, w, h)
    if (img) {
      const scale = Math.max(w / img.width, h / img.height)
      ctx.drawImage(
        img,
        (w - img.width * scale) / 2,
        (h - img.height * scale) / 2,
        img.width * scale,
        img.height * scale,
      )
    }
    ctx.drawImage(this.gl.domElement, 0, 0)
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    for (const title of shot.titles) {
      if (local < title.start || local >= title.end) continue
      const ramp = Math.min(Math.round(fps * 0.25), Math.floor((title.end - title.start) / 3))
      ctx.globalAlpha = Math.min(
        1,
        (local - title.start + 1) / (ramp + 1),
        (title.end - local) / (ramp + 1),
      )
      ctx.fillStyle = title.color
      ctx.font = '500 ' + title.size * h + 'px "Helvetica Neue", sans-serif'
      ctx.shadowColor = '#0009'
      ctx.shadowBlur = 8
      ctx.fillText(title.text, title.x * w, title.y * h, w * 0.95)
    }
    const [intro, outro] = shot.fade
    ctx.globalAlpha =
      1 - Math.min(1, intro ? local / intro : 1, outro ? (shot.frames - 1 - local) / outro : 1)
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}
