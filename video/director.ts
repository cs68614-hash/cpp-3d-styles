import { performance } from './actors.ts'
import { planStory } from './story.ts'
import { compile, Diagnostic, parseTime, type Film, type Vec } from './compiler.ts'
import { cast, moods } from './presets.ts'

// Emit ordinary .film lines, retaining their original line numbers for CLI and editor diagnostics.
type Line = { text: string; line: number }
type Action = {
  id: string
  prop: 'position' | 'rotation' | 'scale'
  target: string
  start: number
  end: number
  ease: string
  line: number
}
type Scene = { name: string; start: Line; body: Line[]; actions: Action[]; clock: number }
type Take = { scene: Scene; start: Line; length: number; body: Line[]; frame?: Line; motion?: Line }
export type Project = { film: Film; script: string; director: boolean; plan?: string }

const row = (text: string, line: number): Line => ({ text, line })
const vector = (v: Vec) => '(' + v.map((x) => Number(x.toFixed(6))).join(',') + ')'
function fail(line: number, message: string): never {
  throw new Diagnostic(line, message)
}
function words(text: string) {
  const tokens = text.match(/"(?:\\.|[^"\\])*"|\/\/.*|\([^()]*\)|[{}]|[^\s{}()"]+|./g) ?? []
  return tokens.filter((s) => s.trim() && !s.startsWith('//'))
}
function number(token: string, line: number, min: number, max: number) {
  if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(token) || Number(token) < min || Number(token) > max)
    fail(line, 'Expected ' + min + ' to ' + max + ', got ' + (token ?? 'nothing'))
  return Number(token)
}
function time(token: string, length: number, fps: number, line: number) {
  if (token?.endsWith('%')) return Math.round((number(token.slice(0, -1), line, 0, 100) * length) / 100)
  return parseTime(token ?? '', fps, line)
}
function scatter(parts: string[], line: number) {
  const [, id, kind, material, count, inside, a, b, size, min, max, seed, value] = parts
  if (parts.length !== 13 || inside !== 'in' || size !== 'size' || seed !== 'seed')
    fail(line, 'Use scatter ID SHAPE MAT COUNT in (x,y,z) (x,y,z) size MIN MAX seed N')
  const n = number(count, line, 1, 256)
  const lo = number(min, line, 0.001, 1000),
    hi = number(max, line, lo, 1000)
  let state = number(value, line, 0, 1e5)
  if (!Number.isInteger(n) || !Number.isInteger(state)) fail(line, 'Count and seed must be integers')
  const rand = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  function point(token: string) {
    const xyz = token.slice(1, -1).split(',')
    if (!token.startsWith('(') || xyz.length !== 3) fail(line, 'Expected a 3D corner')
    return xyz.map((s) => number(s.trim(), line, -1e4, 1e4))
  }
  const from = point(a),
    to = point(b)
  const lines = ['group ' + id]
  for (let i = 0; i < n; i++) {
    const at = from.map((x, j) => x + rand() * (to[j] - x)) as Vec
    const r = lo + rand() * (hi - lo)
    lines.push(
      (kind === 'prop' ? 'prop ' : 'mesh ') +
        id +
        '_' +
        i +
        ' ' +
        (kind === 'prop' ? '' : kind + ' ') +
        material +
        ' at ' +
        vector(at) +
        ' scale ' +
        vector([r, r, r]) +
        (kind === 'prop' ? ' rotate ' + vector([0, rand() * 360, 0]) : '') +
        ' parent ' +
        id,
    )
  }
  return lines
}

function action(take: Take, src: Line, parts: string[], fps: number) {
  const [verb, id, target, ...options] = parts
  const prop = verb === 'move' ? 'position' : verb === 'turn' ? 'rotation' : 'scale'
  if (!id || !target?.startsWith('('))
    fail(src.line, 'Use ' + verb + ' ACTOR (x,y,z) [during START END] [ease]')
  let start = 0,
    end = take.length
  if (options[0] === 'during') {
    options.shift()
    start = time(options.shift()!, take.length, fps, src.line)
    end = time(options.shift()!, take.length, fps, src.line)
  }
  if (start >= end || end > take.length)
    fail(src.line, 'Action must have a positive duration inside its take')
  if (options.length > 1) fail(src.line, 'Unexpected action option ' + options[1])
  const base = take.scene.clock
  take.scene.actions.push({
    id,
    prop,
    target,
    start: base + start,
    end: base + end,
    ease: options[0] ?? 'smooth',
    line: src.line,
  })
}

function perform(take: Take, src: Line, parts: string[], fps: number) {
  const [verb, id, expression, ...rest] = parts
  const { line } = src
  let start = 0,
    end = take.length
  if (rest.length) {
    if (rest.length !== 3 || rest[0] !== 'during') fail(line, 'Use during START END')
    start = time(rest[1], take.length, fps, line)
    end = time(rest[2], take.length, fps, line)
  }
  if (start >= end || end > take.length) fail(line, 'Gesture must fit inside its take')
  let text = expression
  if (verb === 'say') {
    try {
      text = JSON.parse(expression)
    } catch {
      fail(line, 'Use say ID "dialogue"')
    }
    if (typeof text !== 'string' || !text.trim()) fail(line, 'Dialogue needs quoted text')
    take.body.push(row('speech ' + id + ' ' + expression + ' ' + start + 'f ' + end + 'f', line))
  }
  for (const pose of performance(verb, text, line, end - start)) {
    if (end - start < pose.points.length)
      fail(line, 'Give ' + verb + ' at least ' + pose.points.length + ' frames')
    const tick = (i: number) =>
      take.scene.clock + start + Math.round((i * (end - start)) / pose.points.length)
    pose.points.forEach((v, i) =>
      take.scene.actions.push({
        id: id + '_' + pose.part,
        prop: pose.channel,
        target: vector(v),
        start: tick(i),
        end: tick(i + 1),
        ease: 'smooth',
        line,
      }),
    )
  }
}

// A span is the width in world units at the subject plane. The lens selects perspective.
const framing = new Map([
  ['wide', [16, 30]],
  ['full', [8, 40]],
  ['medium', [4.6, 52]],
  ['close', [2.4, 75]],
  ['detail', [1, 90]],
])
function camera(take: Take): Line[] {
  const src = take.frame ?? fail(take.start.line, 'Each take needs a frame, e.g. frame medium hero')
  const [, size, subject, ...args] = words(src.text)
  const preset = framing.get(size) ?? fail(src.line, 'Use wide, full, medium, close or detail')
  if (!subject) fail(src.line, 'Frame an actor or a fixed (x,y,z) point')
  let [span, lens] = preset,
    yaw = 0,
    pitch = 0
  const seen = new Set<string>()
  while (args.length) {
    const key = args.shift()!,
      v = args.shift()!
    if (seen.has(key)) fail(src.line, 'Duplicate ' + key)
    seen.add(key)
    if (key === 'span') span = number(v, src.line, 0.1, 1000)
    else if (key === 'lens') lens = number(v, src.line, 5, 300)
    else if (key === 'yaw') yaw = number(v, src.line, -360, 360)
    else if (key === 'pitch') pitch = number(v, src.line, -89, 89)
    else fail(src.line, 'Unknown framing option ' + key)
  }
  const fixed = subject.startsWith('(')
  const center: Vec = [0, 0, 0]
  if (fixed) {
    const coords = subject.slice(1, -1).split(',')
    if (coords.length !== 3) fail(src.line, 'Use a point (x,y,z)')
    coords.forEach((s, i) => (center[i] = number(s.trim(), src.line, -1e5, 1e5)))
  }
  function position(angle: number, scale = 1) {
    const a = (angle * Math.PI) / 180,
      p = (pitch * Math.PI) / 180,
      r = ((span * lens) / 36) * scale
    return vector([
      center[0] + r * Math.sin(a) * Math.cos(p),
      center[1] + r * Math.sin(p),
      center[2] + r * Math.cos(a) * Math.cos(p),
    ])
  }
  const target = fixed ? 'aim ' + vector(center) : 'ride ' + subject
  const lines = [row('camera ' + position(yaw) + ' ' + target + ' lens ' + lens, src.line)]
  if (!take.motion) return lines
  const { text, line } = take.motion
  const [verb, amount, ...rest] = words(text)
  if (rest.length || !amount) fail(line, 'Use push 20%, pull 30% or orbit 45')
  if (verb === 'orbit') {
    const angle = number(amount, line, -360, 360)
    const count = Math.min(take.length, Math.ceil(Math.abs(angle) / 6))
    if (!count) fail(line, 'Orbit requires a nonzero angle')
    for (let i = 1; i <= count; i++) {
      const f = Math.round((i * take.length) / count)
      lines.push(row('key camera.position ' + f + 'f ' + position(yaw + (angle * f) / take.length), line))
    }
  } else {
    if (!amount.endsWith('%')) fail(line, 'Use a percentage such as ' + verb + ' 25%')
    const pct = number(amount.slice(0, -1), line, 1, verb === 'push' ? 95 : 500)
    const scale = 1 + ((verb === 'push' ? -1 : 1) * pct) / 100
    lines.push(row('key camera.position ' + take.length + 'f ' + position(yaw, scale) + ' smooth', line))
  }
  return lines
}

function checked(lines: Line[]) {
  const script = lines.map((x) => x.text).join('\n') + '\n'
  try {
    return { script, film: compile(script) }
  } catch (e) {
    if (e instanceof Diagnostic) fail(lines[e.line - 1]?.line ?? 1, e.message)
    throw e
  }
}

export function project(source: string): Project {
  const rows = source
    .split(/\r?\n/)
    .map((text, i) => row(text.trim(), i + 1))
    .filter((r) => r.text && !r.text.startsWith('//'))
  if (/^story\b/.test(rows[0]?.text ?? '')) {
    const plan = planStory(source)
    return { ...project(plan), plan }
  }
  if (!/^director\b/.test(rows[0]?.text ?? ''))
    return { film: compile(source), script: source, director: false }
  const header = rows.shift()!
  header.text = header.text.replace(/^director\b/, 'film')
  const fps = Number(words(header.text)[3]?.replace(/fps$/, ''))
  if (!Number.isInteger(fps) || fps < 1 || fps > 60)
    fail(header.line, 'Use director "Title" 1280x720 24fps')
  const scenes = new Map<string, Scene>(),
    takes: Take[] = []
  let scene: Scene | undefined, take: Take | undefined
  for (const src of rows) {
    const { line } = src
    const parts = words(src.text)
    const [cmd, name, world, duration, brace] = parts
    if (cmd === '}') {
      if (parts.length !== 1 || (!take && !scene)) fail(line, 'Unexpected }')
      if (take) take.scene.clock += take.length
      scene = undefined
      take = undefined
    } else if (scene) {
      if (cmd === 'mood') {
        const mood = moods.get(name)
        if (!mood || parts.length !== 2) fail(line, 'Choose mood ' + [...moods.keys()].join(', '))
        scene.body.push(...mood.map((s) => row(s, line)))
      } else if (cmd === 'scatter') {
        scene.body.push(...scatter(parts, line).map((s) => row(s, line)))
      } else if (cmd === 'cast') {
        scene.body.push(...cast(parts, line).map((s) => row(s, line)))
      } else scene.body.push(src)
    } else if (take) {
      if (cmd === 'frame') {
        if (take.frame) fail(line, 'Duplicate frame')
        take.frame = src
      } else if (['push', 'pull', 'orbit'].includes(cmd)) {
        if (take.motion) fail(line, 'Use one camera move per take')
        take.motion = src
      } else if (['act', 'look', 'say'].includes(cmd)) {
        perform(take, src, parts, fps)
      } else if (cmd === 'play') {
        if (parts.length !== 7 || parts[3] !== 'at' || parts[5] !== 'blend')
          fail(line, 'Use play ID "Clip" at T blend T')
        const offset = time(parts[4], take.length, fps, line)
        const blend = time(parts[6], take.length, fps, line)
        if (offset >= take.length || offset + blend > take.length)
          fail(line, 'Clip transition must fit in its take')
        take.scene.body.push(
          row(
            'play ' + name + ' ' + world + ' at ' + (take.scene.clock + offset) + 'f blend ' + blend + 'f',
            line,
          ),
        )
      } else if (cmd === 'focus' && parts[4] === 'during') {
        parts[5] = time(parts[5], take.length, fps, line) + 'f'
        parts[6] = time(parts[6], take.length, fps, line) + 'f'
        take.body.push(row(parts.join(' '), line))
      } else if (cmd === 'flap') {
        const count = number(world, line, 1, 100)
        if (parts.length !== 3 || !Number.isInteger(count) || 2 * count > take.length)
          fail(line, 'Use flap CRANE CYCLES with at least two frames per cycle')
        for (const side of [1, -1]) {
          const id = name + (side === 1 ? '_near' : '_far')
          for (let i = 0; i < 2 * count; i++) {
            const t = (n: number) => take!.scene.clock + Math.round((n * take!.length) / (2 * count))
            take.scene.actions.push({
              id,
              prop: 'rotation',
              target: vector([side * (i % 2 === 0 ? 24 : -22), 0, 0]),
              start: t(i),
              end: t(i + 1),
              ease: 'smooth',
              line,
            })
          }
        }
      } else if (['move', 'turn', 'resize'].includes(cmd)) action(take, src, parts, fps)
      else if (
        ['beat', 'title', 'speech', 'fade', 'plate', 'focus', 'grade', 'shutter', 'post'].includes(cmd)
      )
        take.body.push(src)
      else fail(line, 'Unknown take command ' + cmd)
    } else if (cmd === 'scene' && world === '{' && parts.length === 3) {
      if (scenes.has(name)) fail(line, 'Duplicate scene ' + name)
      scene = { name, start: src, body: [], actions: [], clock: 0 }
      scenes.set(name, scene)
    } else if (cmd === 'take' && brace === '{' && parts.length === 5) {
      const stage = scenes.get(world) ?? fail(line, 'Unknown scene ' + world)
      const length = parseTime(duration, fps, line)
      if (!length) fail(line, 'A take must last at least one frame')
      const start = row('shot ' + name + ' ' + world + ' ' + length + 'f from ' + stage.clock + 'f {', line)
      take = { start, scene: stage, length, body: [] }
      takes.push(take)
    } else fail(line, 'Use scene ID { or take ID SCENE DURATION {')
  }
  if (scene || take) fail((scene ?? take)!.start.line, 'Unclosed block')
  if (!takes.length) fail(header.line, 'Add at least one take')
  const shotLines = takes.flatMap((t) => [t.start, ...camera(t), ...t.body, row('}', t.start.line)])
  const assemble = () => [
    header,
    ...[...scenes.values()].flatMap((s) => [s.start, ...s.body, row('}', s.start.line)]),
    ...shotLines,
  ]
  // Resolve declarations first so delayed actions can hold the actor's actual initial pose.
  const base = checked(assemble()).film
  for (const world of base.scenes) {
    const stage = scenes.get(world.id)!
    const last = new Map<string, { end: number; value: string }>()
    for (const a of stage.actions) {
      const actor =
        world.actors.find((x) => x.id === a.id) ?? fail(a.line, 'Unknown actor ' + a.id + ' in ' + world.id)
      const path = a.id + '.' + a.prop
      if (world.tracks[path]) fail(a.line, 'Do not mix scene keys and take actions on ' + path)
      const prev = last.get(path) ?? { end: 0, value: vector(actor[a.prop]) }
      if (a.start < prev.end) fail(a.line, 'Overlapping or out-of-order actions on ' + path)
      if (a.start > prev.end)
        stage.body.push(row('key ' + path + ' ' + a.start + 'f ' + prev.value + ' hold', a.line))
      stage.body.push(row('key ' + path + ' ' + a.end + 'f ' + a.target + ' ' + a.ease, a.line))
      last.set(path, { end: a.end, value: a.target })
    }
  }
  return { director: true, ...checked(assemble()) }
}
