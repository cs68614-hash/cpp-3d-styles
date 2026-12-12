// VideoDSL v1. The browser and CLI use this exact parser and frame sampler.
// Only data crosses the compiler boundary. No expression evaluation or file imports.
import { models } from './library.ts'
export type Vec = [number, number, number]
export type Transform = { position: Vec; rotation: Vec; scale: Vec }
export type ClipCue = { name: string; frame: number; blend: number }
export type Focus = { from: string; to: string; start: number; end: number; strength: number }
export type Actor = Transform & {
  id: string
  kind: string
  parent?: string
  material?: string
  color?: string
  power?: number
  file?: string
  clip?: string
  cues?: ClipCue[]
  floatLength?: number
  points?: [Vec, Vec, Vec]
  count: number
  step: Vec
}
export const finishes = {
  brushed: { metal: 1, rough: 0.31, coat: 0 },
  enamel: { metal: 0.12, rough: 0.32, coat: 0.85 },
  stone: { metal: 0, rough: 0.84, coat: 0 },
  oak: { metal: 0, rough: 0.59, coat: 0.16 },
  rubber: { metal: 0, rough: 0.8, coat: 0 },
  wet: { metal: 0, rough: 0.58, coat: 0.78 },
}
export type Material = {
  id: string
  color: string
  rough: number
  metal: number
  glow: number
  finish?: keyof typeof finishes
  coat?: number
  coatRough?: number
  tile?: number
  albedo?: string
  normal?: string
  orm?: string
}
export type Lighting = { source: string; intensity: number; rotate: number; visible: boolean }
export type Post = {
  occlusion?: number
  exposure?: number
  bloom?: number
  vignette?: number
  grain?: number
}
export function assetNames(w: World) {
  const names = new Set<string>()
  if (w.environment?.source.endsWith('.hdr')) names.add(w.environment.source)
  for (const m of w.materials) for (const file of [m.albedo, m.normal, m.orm]) if (file) names.add(file)
  for (const a of w.actors) if (a.file) names.add(a.file)
  return names
}
export type Key = { frame: number; value: Vec; ease: string }
export type Tracks = Record<string, Key[]>
export type Beam = {
  anchor: string
  color: string
  power: number
  range: number
  angle: number
  flashes: [number, number][]
}
export type Cradle = {
  count: number
  radius: number
  length: number
  height: number
  swing?: { angle: number; contact: number; interval: number; decay: number; start: number; end: number }
  checker?: { a: string; b: string; size: number; reflect: number }
  optics?: { left: string; middle: string; glass: string; ior: number }
  pyramids: { color: string; at: Vec; radius: number; height: number; yaw: number }[]
}
export type World = {
  cradle?: Cradle
  shadow?: { sun: string; span: number }
  environment?: Lighting
  post?: Post
  snow?: { amount: number; wind: number }
  mist?: { color: string; density: number; height: number; drift: number }
  ocean?: { color: string; swell: number; speed: number }
  clouds?: { cover: number; drift: number }
  rain?: { amount: number; wind: number }
  beams?: Beam[]
  id: string
  sky: string
  horizon?: string
  ambient: number
  stars: number
  fog: number
  materials: Material[]
  actors: Actor[]
  tracks: Tracks
}
export type Shot = {
  id: string
  scene: string
  start: number
  frames: number
  from: number
  beat?: string
  lines?: { actor: string; text: string; start: number; end: number }[]
  focus?: Focus
  grade?: 'warm' | 'cool' | 'noir'
  post?: Post
  shutter?: { angle: number; samples: number }
  camera: { position: Vec; aim: Vec; lens: number; follow?: string; ride?: boolean }
  tracks: Tracks
  plate?: { style: number; offset: number }
  fade: [number, number]
  score?: { active: number; total: number; remaining: number }
  titles: {
    punch?: boolean
    text: string
    start: number
    end: number
    x: number
    y: number
    size: number
    color: string
  }[]
}
export type Film = {
  version: 1
  title: string
  width: number
  height: number
  fps: number
  scenes: World[]
  shots: Shot[]
  frames: number
}

export class Diagnostic extends Error {
  line: number
  constructor(line: number, message: string) {
    super(message)
    this.line = line
  }
}

export function parseTime(s: string, fps: number, line: number) {
  function fail(message: string): never {
    throw new Diagnostic(line, message)
  }
  if (/^\d+f$/.test(s) && parseInt(s) <= 3600 * fps) return parseInt(s)
  const f = Number(s.slice(0, -1)) * fps
  if (!/^(?:\d+\.?\d*|\.\d+)s$/.test(s) || f > 3600 * fps) fail('Use a time like 2s or 48f, up to 1 hour')
  if (Math.abs(f - Math.round(f)) > 1e-6) fail(s + ' is between frames. Try ' + Math.round(f) + 'f')
  return Math.round(f)
}

const shapes = [
  'box',
  'roundbox',
  'oval',
  'shade',
  'sphere',
  'cylinder',
  'cone',
  'torus',
  'plane',
  'planet',
  'rings',
  'dish',
  'facet',
  'glow',
  'ridge',
  'lighthouse',
  'trawler',
  'shoal',
]
const zero = (): Vec => [0, 0, 0]
export function compile(source: string): Film {
  const film: Film = {
    version: 1,
    title: '',
    width: 0,
    height: 0,
    fps: 0,
    scenes: [],
    shots: [],
    frames: 0,
  }
  let world: World | undefined, shot: Shot | undefined
  let line = 0,
    blockLine = 0,
    items: string[] = [],
    flags = new Set<string>()
  function fail(message: string): never {
    throw new Diagnostic(line, message)
  }
  function read(label: string) {
    return items.shift() ?? fail('Missing ' + label)
  }
  function expect(word: string) {
    if (read(word) !== word) fail('Expected ' + word)
  }
  function once(word: string) {
    if (flags.has(word)) fail('Duplicate ' + word)
    flags.add(word)
  }
  function literal() {
    const token = read('quoted text')
    if (token.startsWith('"')) {
      try {
        const value: string = JSON.parse(token)
        if (value.trim()) return value
      } catch {
        /* diagnostic below */
      }
    }
    return fail('Expected a nonempty double-quoted string')
  }
  function id() {
    const v = read('identifier')
    return /^[a-zA-Z_][a-zA-Z_0-9-]*$/.test(v) ? v : fail('Invalid identifier ' + v)
  }
  function num(min = -1e5, max = 1e5, integer = false) {
    const s = read('number'),
      v = Number(s)
    if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(s) || v < min || v > max || (integer && !Number.isInteger(v)))
      fail('Expected ' + (integer ? 'integer' : 'number') + ' in [' + min + ', ' + max + '], got ' + s)
    return v
  }
  function vec(positive = false): Vec {
    expect('(')
    const n = () => num(positive ? 0.0001 : -1e5)
    const x = n()
    expect(',')
    const y = n()
    expect(',')
    const z = n()
    expect(')')
    return [x, y, z]
  }
  function color() {
    const s = read('#RRGGBB')
    return /^#[a-f0-9]{6}$/i.test(s) ? s : fail('Expected #RRGGBB, got ' + s)
  }
  function time() {
    return parseTime(read('time'), film.fps, line)
  }
  function actor(w: World, name: string) {
    return w.actors.find((a) => a.id === name) ?? fail('Unknown actor ' + name + ' in ' + w.id)
  }
  function key(block: World | Shot) {
    const path = read('target.property')
    const [name, prop, ...rest] = path.split('.')
    const local = 'camera' in block
    if (
      rest.length ||
      !(local
        ? name === 'camera' && ['position', 'aim', 'lens'].includes(prop)
        : ['position', 'rotation', 'scale'].includes(prop))
    )
      fail(
        local
          ? 'Use camera.position, camera.aim or camera.lens'
          : 'Use actor.position, actor.rotation or actor.scale',
      )
    if (!local && actor(block, name).color && prop !== 'position') fail('Lights only accept position keys')
    const frame = time()
    if (local && frame > block.frames) fail('Camera key outside shot')
    const value: Vec = prop === 'lens' ? [num(5, 300), 0, 0] : vec(prop === 'scale')
    const ease = items.shift() ?? 'linear'
    if (ease === 'spline') {
      if (!local || prop === 'lens') fail('Use spline for camera.position or camera.aim')
    } else if (!['linear', 'smooth', 'in', 'out', 'hold'].includes(ease)) fail('Unknown easing ' + ease)
    const list = (block.tracks[path] ??= [])
    if (list.length && list.at(-1)!.frame >= frame) fail('Keys for ' + path + ' must increase in time')
    list.push({ frame, value, ease })
  }
  function post() {
    const look: Post = {}
    if (!items.length) fail('Add exposure, bloom, vignette, occlusion or grain')
    while (items.length) {
      const option = read('post option')
      if (
        option !== 'occlusion' &&
        option !== 'exposure' &&
        option !== 'bloom' &&
        option !== 'vignette' &&
        option !== 'grain'
      )
        fail('Unknown post option ' + option)
      if (Object.hasOwn(look, option)) fail('Duplicate ' + option)
      look[option] = option === 'exposure' ? num(-6, 6) : num(0, option === 'bloom' ? 3 : 1)
    }
    return look
  }
  function sceneLine(w: World, cmd: string) {
    if (cmd === 'key') return key(w)
    if (cmd === 'cradle') {
      once(cmd)
      expect('count')
      const count = num(2, 9, true)
      expect('radius')
      const radius = num(0.05, 10)
      expect('length')
      const length = num(radius * 1.1, 100)
      expect('height')
      w.cradle = { count, radius, length, height: num(radius, 100), pyramids: [] }
      return
    }
    if (['swing', 'checker', 'optics', 'pyramid'].includes(cmd)) {
      const rig = w.cradle ?? fail('Declare cradle before ' + cmd)
      if (cmd !== 'pyramid') once(cmd)
      if (cmd === 'swing') {
        expect('angle')
        const angle = num(0, 85)
        expect('contact')
        const contact = time()
        expect('interval')
        const interval = time()
        if (interval < 2) fail('Use at least two frames between collisions')
        expect('decay')
        const decay = num(0, 1)
        expect('during')
        const start = time(),
          end = time()
        if (start >= end) fail('Decay must end after it starts')
        rig.swing = { angle, contact, interval, decay, start, end }
      } else if (cmd === 'checker') {
        const a = color(),
          b = color()
        expect('size')
        const size = num(0.01, 100)
        expect('reflect')
        rig.checker = { a, b, size, reflect: num(0, 1) }
      } else if (cmd === 'optics') {
        expect('left')
        const left = color()
        expect('middle')
        const middle = color()
        expect('glass')
        const glass = color()
        expect('ior')
        rig.optics = { left, middle, glass, ior: num(1, 2.5) }
      } else {
        if (rig.pyramids.length >= 6) fail('Use at most six pyramids')
        const tint = color()
        expect('at')
        const at = vec()
        expect('radius')
        const radius = num(0.01, 1000)
        expect('height')
        const height = num(0.01, 1000)
        expect('yaw')
        rig.pyramids.push({ color: tint, at, radius, height, yaw: num(-360, 360) })
      }
      return
    }
    if (cmd === 'shadow') {
      once(cmd)
      const sun = id()
      if (actor(w, sun).kind !== 'sun') fail('Use shadow with an existing sun')
      expect('span')
      w.shadow = { sun, span: num(0.1, 2000) }
      return
    }
    if (cmd === 'environment') {
      once(cmd)
      let source: string
      if (items[0]?.startsWith('"')) {
        source = literal()
        if (!/^[a-zA-Z_0-9-]+[.]hdr$/.test(source)) fail('Use a local file like "coast.hdr" from assets/')
      } else {
        source = read('light preset')
        if (!['studio', 'overcast', 'sunset'].includes(source))
          fail('Choose studio, overcast, sunset or "file.hdr"')
      }
      expect('intensity')
      const intensity = num(0, 10)
      expect('rotate')
      const rotate = num(-360, 360)
      const visible = items[0] === 'visible'
      if (visible) items.shift()
      w.environment = { source, intensity, rotate, visible }
      return
    }
    if (cmd === 'post') {
      once(cmd)
      w.post = post()
      return
    }
    if (cmd === 'mist') {
      once(cmd)
      const tint = color(),
        density = num(0, 1)
      expect('height')
      const height = num(0.1, 1000)
      expect('drift')
      w.mist = { color: tint, density, height, drift: num(-20, 20) }
      return
    }
    if (cmd === 'ocean') {
      once(cmd)
      const tint = color()
      expect('swell')
      const swell = num(0, 3)
      expect('speed')
      w.ocean = { color: tint, swell, speed: num(0, 4) }
      return
    }
    if (cmd === 'clouds') {
      once(cmd)
      const cover = num(0, 1)
      expect('drift')
      w.clouds = { cover, drift: num(-10, 10) }
      return
    }
    if (cmd === 'rain' || cmd === 'snow') {
      once(cmd)
      const amount = num(0, 1)
      expect('wind')
      w[cmd] = { amount, wind: num(-15, 15) }
      return
    }
    if (cmd === 'float') {
      const a = actor(w, id())
      if (!w.ocean || a.parent || a.color || a.floatLength)
        fail('Float a root object once after declaring ocean')
      expect('length')
      a.floatLength = num(0.2, 200)
      return
    }
    if (cmd === 'beam') {
      const anchor = id()
      if (actor(w, anchor).kind !== 'group') fail('Beam requires a group as its anchor')
      const beams = (w.beams ??= [])
      if (beams.length >= 4 || beams.some((b) => b.anchor === anchor))
        fail('Use up to four beams on distinct groups')
      const tint = color(),
        power = num(0, 10)
      expect('range')
      const range = num(1, 2000)
      expect('angle')
      beams.push({ anchor, color: tint, power, range, angle: num(1, 40), flashes: [] })
      return
    }
    if (cmd === 'flash') {
      const name = id()
      const b =
        w.beams?.find((b) => b.anchor === name) ?? fail('Declare beam ' + name + ' before using flash')
      const start = time(),
        end = time()
      if (end <= start || start < (b.flashes.at(-1)?.[1] ?? 0))
        fail('Use ordered, non-overlapping flash intervals')
      b.flashes.push([start, end])
      return
    }
    if (cmd === 'play') {
      const a = actor(w, id())
      if (!a.file) fail('play requires a model')
      const name = literal()
      expect('at')
      const frame = time()
      expect('blend')
      const blend = time()
      const cues = (a.cues ??= [])
      const prev = cues.at(-1)
      if (prev && (frame <= prev.frame || frame < prev.frame + prev.blend))
        fail('Clip changes must increase without overlapping blends')
      if (blend && !prev && !a.clip) fail('Set an initial model clip or use blend 0f')
      cues.push({ name, frame, blend })
      return
    }
    if (cmd === 'sky' || cmd === 'horizon') {
      once(cmd)
      w[cmd] = color()
      return
    }
    if (cmd === 'stars') {
      once(cmd)
      w.stars = num(0, 30000, true)
      return
    }
    if (cmd === 'ambient') {
      once(cmd)
      w.ambient = num(0, 10)
      return
    }
    if (cmd === 'fog') {
      once(cmd)
      w.fog = num(0, 1)
      return
    }
    if (cmd === 'mat') {
      const m: Material = { id: id(), color: color(), metal: 0, rough: 0.6, glow: 0 }
      if (w.materials.some((x) => x.id === m.id)) fail('Duplicate material ' + m.id)
      const seen = new Set()
      while (items.length) {
        const p = read('material option')
        if (seen.has(p)) fail('Duplicate ' + p)
        seen.add(p)
        if (p === 'metal' || p === 'rough' || p === 'glow') m[p] = num(0, p === 'glow' ? 10 : 1)
        else if (p === 'finish') {
          const name = read('finish')
          if (!Object.hasOwn(finishes, name)) fail('Choose ' + Object.keys(finishes).join(', '))
          m.finish = name as keyof typeof finishes
        } else if (p === 'coat' || p === 'coatRough') m[p] = num(0, 1)
        else if (p === 'tile') m.tile = num(0.01, 100)
        else if (p === 'pbr') {
          if (m.albedo || m.normal || m.orm) fail('Use pbr or individual texture filenames')
          const name = id()
          m.albedo = name + '_albedo.jpg'
          m.normal = name + '_normal.jpg'
          m.orm = name + '_orm.jpg'
        } else if (p === 'albedo' || p === 'normal' || p === 'orm') {
          if (seen.has('pbr')) fail('Use pbr or individual texture filenames')
          const file = literal()
          if (!/^[a-zA-Z_0-9-]+[.](?:png|jpg|jpeg|webp)$/.test(file))
            fail('Use a local PNG, JPEG or WebP filename from assets/')
          m[p] = file
        } else fail('Unknown material option ' + p)
      }
      if (m.finish) {
        const preset = finishes[m.finish]
        for (const k of ['rough', 'metal', 'coat'] as const) if (!seen.has(k)) m[k] = preset[k]
      }
      if (m.orm) {
        if (!seen.has('metal')) m.metal = 1
        if (!seen.has('rough')) m.rough = 1
      }
      if (m.tile !== undefined && !m.finish && !m.albedo && !m.normal && !m.orm)
        fail('Use tile with a finish or texture')
      if (m.coatRough !== undefined && !m.coat) fail('coatRough requires a non-zero coat')
      w.materials.push(m)
      return
    }
    if (!['mesh', 'group', 'sun', 'point', 'model', 'prop'].includes(cmd))
      fail('Unknown scene command ' + cmd)
    const a: Actor = {
      id: id(),
      kind: cmd,
      position: zero(),
      rotation: zero(),
      scale: [1, 1, 1],
      count: 1,
      step: zero(),
    }
    if (w.actors.some((x) => x.id === a.id)) fail('Duplicate actor ' + a.id)
    if (cmd === 'mesh') {
      a.kind = read('shape')
      if (!shapes.includes(a.kind)) fail('Shapes: ' + shapes.join(', '))
      a.material = id()
      if (a.kind === 'facet') a.points = [vec(), vec(), vec()]
      const mat = w.materials.find((m) => m.id === a.material)
      if (mat && ['facet', 'glow', 'shade'].includes(a.kind) && (mat.albedo || mat.normal || mat.orm))
        fail('This mesh has no texture UVs. Use a procedural finish on solid geometry')
      if (mat && ['shade', 'glow'].includes(a.kind) && (mat.finish || mat.coat))
        fail('Sprite materials cannot use a physical finish')
      if (!mat) fail('Declare mat ' + a.material + ' before using it')
    } else if (cmd === 'prop') {
      const key = id()
      const model =
        models.find((m) => m.id === key) ?? fail('Unknown prop ' + key + ' · run node video/cli.ts assets')
      a.kind = 'model'
      a.file = model.file
    } else if (cmd === 'model') {
      a.file = literal()
      if (!/^[a-zA-Z0-9_-]+[.]glb$/.test(a.file))
        fail('Use a filename like "probe.glb" inside assets/ next to the script')
      if (items[0] === 'clip') {
        items.shift()
        a.clip = literal()
      }
    } else if (cmd !== 'group') {
      a.color = color()
      a.power = num(0, 10000)
      if (w.actors.filter((x) => x.color).length >= 12) fail('At most 12 lights per scene')
    }
    const seen = new Set()
    while (items.length) {
      const op = read('actor option')
      if (seen.has(op)) fail('Duplicate ' + op)
      seen.add(op)
      if (op === 'at') a.position = vec()
      else if (op === 'rotate' || op === 'scale') {
        if (a.color) fail('Use at to position lights')
        if (op === 'rotate') a.rotation = vec()
        else a.scale = vec(true)
      } else if (op === 'parent' && cmd !== 'sun') {
        a.parent = id()
        if (actor(w, a.parent).kind !== 'group') fail('Parent must be a group')
      } else if (op === 'repeat' && cmd === 'mesh') {
        a.count = num(1, 256, true)
        expect('step')
        a.step = vec()
      } else fail('Invalid ' + cmd + ' option ' + op)
    }
    if (['lighthouse', 'shoal', 'trawler'].includes(a.kind) && a.count > 1)
      fail('Declare each detailed mesh separately')
    if (cmd === 'sun' && !a.position.some(Boolean))
      fail('Place the sun away from the origin with at (x,y,z)')
    if (w.actors.reduce((sum, x) => sum + x.count, 0) + a.count > 2000)
      fail('At most 2000 objects per scene')
    w.actors.push(a)
  }
  function shotLine(s: Shot, cmd: string) {
    if (cmd === 'key') return key(s)
    if (cmd === 'speech') {
      const speaker = actor(film.scenes.find((w) => w.id === s.scene)!, id())
      const text = literal(),
        start = time(),
        end = time()
      const lines = (s.lines ??= [])
      if (start >= end || start < (lines.at(-1)?.end ?? 0) || end > s.frames)
        fail('Dialogue must fit in the shot in order, without overlap')
      lines.push({ actor: speaker.id, text, start, end })
      return
    }
    if (cmd === 'title' || cmd === 'punch') {
      const text = literal(),
        start = time(),
        end = time()
      if (start >= end || end > s.frames) fail('Title must fit in the shot')
      expect('at')
      const x = num(0, 1),
        y = num(0, 1)
      expect('size')
      const size = num(0.005, 0.5)
      s.titles.push({
        text,
        start,
        end,
        x,
        y,
        size,
        color: color(),
        ...(cmd === 'punch' ? { punch: true } : {}),
      })
      return
    }
    once(cmd)
    if (cmd === 'score') {
      const active = num(1, 999, true)
      expect('of')
      const total = num(active, 999, true)
      expect('remaining')
      const remaining = time()
      if (remaining < s.frames) fail('Score clock must cover the shot')
      s.score = { active, total, remaining }
      return
    }
    if (cmd === 'post') {
      s.post = post()
      return
    }
    if (cmd === 'focus') {
      const world = film.scenes.find((w) => w.id === s.scene)!
      const from = actor(world, id()).id
      let to = from,
        start = 0,
        end = s.frames
      if (items[0] === 'to') {
        items.shift()
        to = actor(world, id()).id
        expect('during')
        start = time()
        end = time()
        if (start >= end || end > s.frames) fail('Focus pull must fit inside the shot')
      }
      expect('blur')
      s.focus = { from, to, start, end, strength: num(0, 2) }
      return
    }
    if (cmd === 'grade') {
      const g = read('grade')
      if (g !== 'warm' && g !== 'cool' && g !== 'noir') fail('Use warm, cool or noir')
      s.grade = g
      return
    }
    if (cmd === 'shutter') {
      const angle = num(1, 360)
      expect('samples')
      s.shutter = { angle, samples: num(2, 8, true) }
      return
    }
    if (cmd === 'beat') {
      s.beat = literal()
      return
    }
    if (cmd === 'camera') {
      const c = s.camera
      c.position = vec()
      if (items[0] === 'follow' || items[0] === 'ride') {
        if (items.shift() === 'ride') c.ride = true
        c.follow = id()
        actor(film.scenes.find((w) => w.id === s.scene)!, c.follow)
      } else {
        expect('aim')
        c.aim = vec()
      }
      expect('lens')
      c.lens = num(5, 300)
    } else if (cmd === 'plate') {
      const style = num(1, 630, true)
      expect('from')
      const offset = time()
      if (offset + s.frames > film.fps * 6)
        fail('Plate exceeds the 6s study. Shorten the shot or source offset')
      s.plate = { style, offset }
    } else if (cmd === 'fade') {
      s.fade = [time(), time()]
      if (s.fade[0] + s.fade[1] > s.frames) fail('Fades exceed shot length')
    } else fail('Unknown shot command ' + cmd)
  }

  for (const raw of source.split(/\r?\n/)) {
    line++
    items = raw.match(/"(?:\\.|[^"\\])*"|\/\/.*|[(){},]|[^\s(){},"]+|"/g) ?? []
    if (items.at(-1)?.startsWith('//')) items.pop()
    if (!items.length) continue
    const cmd = read('command')
    if (!film.fps) {
      if (cmd !== 'film') fail('Start with film "Title" 1280x720 24fps')
      film.title = literal()
      const res = /^(\d+)x(\d+)$/.exec(read('resolution'))
      if (!res) fail('Expected WIDTHxHEIGHT')
      film.width = Number(res[1])
      film.height = Number(res[2])
      if ([film.width, film.height].some((v) => v % 2 || v < 64 || v > 4096))
        fail('Use even dimensions between 64 and 4096')
      const rate = read('frame rate')
      if (!/^\d+fps$/.test(rate) || parseInt(rate) < 1 || parseInt(rate) > 60)
        fail('Expected 1fps to 60fps')
      film.fps = parseInt(rate)
    } else if (cmd === '}') {
      if (!world && !shot) fail('Unmatched }')
      if (shot?.camera.follow && shot.tracks['camera.aim']) fail('Cannot key aim when following an actor')
      shot = undefined
      world = undefined
    } else if (world) sceneLine(world, cmd)
    else if (shot) shotLine(shot, cmd)
    else if (cmd === 'scene') {
      const name = id()
      expect('{')
      if (film.scenes.some((x) => x.id === name)) fail('Duplicate scene ' + name)
      world = {
        id: name,
        sky: '#10141c',
        ambient: 0.6,
        stars: 0,
        fog: 0,
        materials: [],
        actors: [],
        tracks: {},
      }
      film.scenes.push(world)
      flags = new Set()
      blockLine = line
    } else if (cmd === 'shot') {
      const name = id(),
        scene = id(),
        frames = time()
      if (!film.scenes.some((x) => x.id === scene)) fail('Unknown scene ' + scene)
      if (film.shots.some((x) => x.id === name)) fail('Duplicate shot ' + name)
      if (!frames || frames + film.frames > film.fps * 3600)
        fail('Use positive shot lengths and at most 1 hour total')
      const from = items[0] === 'from' ? (items.shift(), time()) : 0
      expect('{')
      shot = {
        id: name,
        scene,
        start: film.frames,
        frames,
        from,
        tracks: {},
        titles: [],
        fade: [0, 0],
        camera: { position: [0, 0, 8], aim: zero(), lens: 40 },
      }
      film.frames += frames
      film.shots.push(shot)
      flags = new Set()
      blockLine = line
    } else fail('Expected scene or shot, got ' + cmd)
    if (items.length) fail('Unexpected ' + items[0] + '. Use one statement per line')
  }
  if (world || shot) throw new Diagnostic(blockLine, 'Unclosed block')
  if (!film.shots.length) fail('Add at least one shot')
  return film
}

// A key specifies how the preceding interval arrives at that key.
export function sample(keys: Key[] | undefined, frame: number, base: Vec): Vec {
  let prev = base,
    at = 0
  if (!keys) return prev
  for (const [index, k] of keys.entries()) {
    if (frame < k.frame) {
      const x = (frame - at) / (k.frame - at)
      if (k.ease === 'spline') {
        // Cubic Hermite interpolation with time-aware centred velocities.
        const before = keys[index - 2] ?? { frame: 0, value: base }
        const after = keys[index + 1] ?? k
        const duration = k.frame - at
        return prev.map((v, i) => {
          const a = ((k.value[i] - before.value[i]) * duration) / (k.frame - before.frame)
          const b = ((after.value[i] - v) * duration) / (after.frame - at)
          return v + (k.value[i] - v) * x * x * (3 - 2 * x) + x * (1 - x) * ((1 - x) * a - x * b)
        }) as Vec
      }
      const t =
        k.ease === 'hold'
          ? 0
          : k.ease === 'smooth'
            ? x * x * (3 - 2 * x)
            : k.ease === 'in'
              ? x * x
              : k.ease === 'out'
                ? x * (2 - x)
                : x
      return prev.map((v, i) => v + (k.value[i] - v) * t) as Vec
    }
    prev = k.value
    at = k.frame
  }
  return prev
}
export function locate(film: Film, frame: number) {
  if (!Number.isInteger(frame) || frame < 0 || frame >= film.frames)
    throw new RangeError('Frame outside film')
  const shot = film.shots.find((s) => frame < s.start + s.frames)!
  const local = frame - shot.start
  return {
    shot,
    local,
    sceneFrame: shot.from + local,
    plateFrame: shot.plate ? Math.floor(((local + shot.plate.offset) * 24) / film.fps) : undefined,
  }
}
