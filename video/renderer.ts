import { cradleStage } from './cradle.ts'
import { physical, Textures } from './surfaces.ts'
import { weather } from './weather.ts'
import { maritime } from './maritime.ts'
import { aim, pose } from './framing.ts'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { drawScore, drawPunch } from './broadcast.ts'
import { animator, exposureTimes, Lens } from './cinema.ts'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { locate, type Film, type World } from './compiler.ts'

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
    case 'roundbox':
      return new RoundedBoxGeometry(1, 1, 1, 4, 0.22)
    case 'oval':
      return new T.SphereGeometry(1, 32, 20)
    case 'shade':
      return new T.CircleGeometry(1, 48).rotateX(-Math.PI / 2)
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

function buildWorld(world: World, assets: Map<string, GLTF>, textures: Textures) {
  const mixers: ReturnType<typeof animator>[] = []
  const scene = new T.Scene(),
    objects = new Map<string, T.Object3D>()
  textures.light(scene, world)
  scene.add(new T.HemisphereLight(0xfff4ef, 0x8896b0, world.ambient))
  if (world.fog) scene.fog = new T.FogExp2(world.sky, world.fog)
  const stars = world.stars ? starfield(world.stars) : undefined
  if (stars) scene.add(stars)
  const details: (() => void)[] = []
  const geo = new Map<string, T.BufferGeometry>()
  let halo: T.CanvasTexture | undefined
  const shades = new Map<string, T.MeshBasicMaterial>()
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
        if (a.clip || a.cues) mixers.push(animator(a, root, asset.animations))
      }
      if (a.material && ['trawler', 'lighthouse', 'shoal'].includes(a.kind)) {
        const part = maritime(a.kind, world.materials.find((m) => m.id === a.material)!, textures)
        obj.add(part.root)
        details.push(part.dispose)
      } else if (a.material && (a.kind === 'glow' || a.kind === 'shade')) {
        const m = world.materials.find((x) => x.id === a.material)!
        if (a.kind === 'shade') {
          if (!geo.has('shade')) geo.set('shade', geometry('shade'))
          if (!shades.has(m.id))
            shades.set(
              m.id,
              new T.MeshBasicMaterial({
                map: (halo ??= haloMap()),
                color: m.color,
                transparent: true,
                depthWrite: false,
              }),
            )
          for (let i = 0; i < a.count; i++) obj.add(new T.Mesh(geo.get('shade'), shades.get(m.id)))
        } else {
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
        }
      } else if (a.material) {
        const m = world.materials.find((x) => x.id === a.material)!
        const key = a.kind + ':' + m.id
        if (!surfaces.has(key)) {
          const common: T.MeshStandardMaterialParameters = {
            color: m.color,
            side: T.DoubleSide,
            vertexColors: a.kind === 'rings',
            transparent: a.kind === 'rings',
            depthWrite: a.kind !== 'rings',
            map: a.kind === 'planet' && !m.albedo ? cloudMap() : null,
          }
          surfaces.set(
            key,
            m.finish || m.coat || m.albedo || m.normal || m.orm
              ? physical(m, common, textures)
              : new T.MeshStandardMaterial({
                  ...common,
                  roughness: m.rough,
                  metalness: m.metal,
                  emissive: m.color,
                  emissiveIntensity: m.glow,
                }),
          )
        }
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
  if (world.shadow) {
    const sun = objects.get(world.shadow.sun) as T.DirectionalLight
    sun.castShadow = true
    const r = world.shadow.span / 2
    Object.assign(sun.shadow.camera, {
      left: -r,
      right: r,
      top: r,
      bottom: -r,
      near: 0.02,
      far: Math.max(r * 4, 3000),
    })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.normalBias = r * 0.0014
    sun.shadow.radius = 3
    scene.traverse((o) => {
      if (o instanceof T.Mesh && !o.material.transparent) o.castShadow = o.receiveShadow = true
    })
    details.push(() => sun.dispose())
  }
  const rig = world.cradle ? cradleStage(world.cradle, world, scene, objects) : undefined
  if (rig) details.push(rig.dispose)
  const fx =
    world.clouds || world.ocean || world.rain || world.beams || world.snow || world.mist
      ? weather(world, scene, objects)
      : undefined
  function update(frame: number, fps: number) {
    for (const mixer of mixers) mixer.sample(frame, fps)
    for (const a of world.actors) {
      const obj = objects.get(a.id)!
      pose(obj, a, world, frame, fps)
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
    fx?.dispose()
    details.forEach((f) => f())
    mixers.forEach((m) => m.dispose())
    shades.forEach((m) => m.dispose())
    scene.traverse((obj) => {
      if (obj instanceof T.SkinnedMesh) obj.skeleton.dispose()
    })
    halo?.dispose()
    sprites.forEach((m) => m.dispose())
    geo.forEach((g) => g.dispose())
    surfaces.forEach((m) => {
      for (const t of new Set([m.map, m.normalMap, m.aoMap])) t?.dispose()
      m.dispose()
    })
    stars?.geometry.dispose()
    stars?.material.dispose()
  }
  return { scene, stars, objects, update, dispose, fx, rig }
}

export class Projector {
  film: Film
  canvas: HTMLCanvasElement
  gl = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  camera = new T.PerspectiveCamera(45, 1, 0.02, 3000)
  assets = new Map<string, GLTF>()
  textures = new Textures()
  current?: ReturnType<typeof buildWorld>
  world?: World
  lens?: Lens
  accumulation = document.createElement('canvas')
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
    this.textures.dispose()
    this.current = undefined
    this.lens?.dispose()
    this.lens = undefined
    this.film = film
    this.canvas.width = film.width
    this.canvas.height = film.height
    this.gl.setSize(film.width, film.height)
    this.camera.aspect = film.width / film.height
  }
  async draw(frame: number) {
    const { width: w, height: h, fps } = this.film
    const { shot, local: frameInShot, plateFrame } = locate(this.film, frame)
    const world = this.film.scenes.find((s) => s.id === shot.scene)!
    const output = this.canvas.getContext('2d', { alpha: false })!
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
        for (const name of [actor.clip, ...(actor.cues ?? []).map((x) => x.name)])
          if (name && !clips.includes(name))
            throw Error(actor.file + ' has no clip ' + name + '. Available: ' + clips.join(', '))
      }
      await this.textures.prepare(world)
      this.current?.dispose()
      this.current = buildWorld(world, this.assets, this.textures)
      this.world = world
    }
    const stage = this.current,
      c = this.camera
    this.gl.shadowMap.enabled = !!world.shadow
    const post = shot.post || world.post ? { ...world.post, ...shot.post } : undefined
    const times = exposureTimes(shot, frameInShot)
    if (times.length > 1 && (this.accumulation.width !== w || this.accumulation.height !== h)) {
      this.accumulation.width = w
      this.accumulation.height = h
    }
    for (const [i, local] of times.entries()) {
      const ctx = times.length === 1 ? output : this.accumulation.getContext('2d', { alpha: false })!
      stage.update(shot.from + local, fps)
      aim(c, stage.objects, shot, local)
      stage.rig?.update(c, w, h, shot.from + local)
      stage.stars?.position.copy(c.position)
      stage.fx?.prepare(this.gl, c, shot.from + local, fps)
      if (shot.focus || shot.grade || world.beams || world.mist || post) {
        const hdr = !!post && this.gl.extensions.has('EXT_color_buffer_float')
        if (this.lens && this.lens.hdr !== hdr) {
          this.lens.dispose()
          this.lens = undefined
        }
        this.lens ??= new Lens(w, h, hdr)
        this.lens.draw(
          this.gl,
          stage.scene,
          c,
          shot,
          local,
          stage.objects,
          stage.fx?.lights,
          world,
          post,
          frame,
        )
      } else this.gl.render(stage.scene, c)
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
      if (times.length > 1) {
        output.globalAlpha = 1 / (i + 1)
        output.drawImage(this.accumulation, 0, 0)
        output.globalAlpha = 1
      }
    }
    const ctx = output,
      local = frameInShot
    ctx.save()
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    if (shot.score) drawScore(ctx, shot.score, local, fps, w, h)
    for (const title of shot.titles) {
      if (local < title.start || local >= title.end) continue
      if (title.punch) {
        drawPunch(ctx, title, local, fps, w, h)
        continue
      }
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
    const speech = shot.lines?.find((t) => local >= t.start && local < t.end)
    if (speech) {
      ctx.globalAlpha = 1
      ctx.shadowBlur = 0
      const size = h * 0.046
      ctx.font = '600 ' + size + 'px "Helvetica Neue", sans-serif'
      const lines: string[] = []
      let line = ''
      for (const char of speech.text) {
        if (ctx.measureText(line + char).width > w * 0.84 && line) {
          lines.push(line)
          line = ''
        }
        line += char
      }
      lines.push(line)
      const lead = size * 1.34,
        y = 0.888 * h - (lines.length - 1) * lead
      const width = Math.min(
        w * 0.94,
        Math.max(...lines.map((s) => ctx.measureText(s).width)) + size * 1.45,
      )
      ctx.fillStyle = 'rgba(7,13,24,0.72)'
      ctx.beginPath()
      ctx.roundRect(
        (w - width) / 2,
        y - size * 0.87,
        width,
        lead * (lines.length - 1) + size * 1.7,
        size * 0.37,
      )
      ctx.fill()
      ctx.fillStyle = '#fffaf0'
      lines.forEach((s, i) => ctx.fillText(s, w / 2, y + lead * i, w * 0.9))
    }
    const [intro, outro] = shot.fade
    ctx.globalAlpha =
      1 - Math.min(1, intro ? local / intro : 1, outro ? (shot.frames - 1 - local) / outro : 1)
    ctx.fillStyle = 'black'
    ctx.fillRect(0, 0, w, h)
    ctx.restore()
  }
}
