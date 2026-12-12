// Build ordinary VideoDSL from a tournament bracket and a camera list.
import { readFileSync } from 'node:fs'
import { compile } from '../video/compiler.ts'
import type schema from './ring.json'

const plan: typeof schema = JSON.parse(
  readFileSync(process.argv[2] ?? new URL('ring.json', import.meta.url), 'utf8'),
)
const { teams, rounds, shots } = plan
const end = shots.reduce((t, s) => t + s.frames, 0)
const final = rounds.at(-1)!
const q = JSON.stringify
const v = (...values: number[]) => '(' + values.map((x) => +x.toFixed(4)).join(',') + ')'
const out: string[] = []
function add(line: string) {
  out.push('  ' + line)
}
function key(id: string, frame: number, value: string, ease = 'smooth') {
  add('key ' + id + ' ' + frame + 'f ' + value + ' ' + ease)
}
let active = teams.map((_, i) => i),
  radius = 11.9,
  previous = 0
for (const r of rounds) {
  if (
    r.open <= previous ||
    r.close - r.open < 24 ||
    r.radius >= radius ||
    r.radius < 2 ||
    !r.advance.length ||
    new Set(r.advance).size !== r.advance.length ||
    r.advance.some((i) => !active.includes(i))
  )
    throw Error('Invalid round')
  active = r.advance
  previous = r.close
  radius = r.radius
}
if (active.length !== 1 || end - final.close < 60) throw Error('Allow a winner and time for the reveal')
out.push('film ' + q(plan.title) + ' 1152x648 24fps', '', 'scene grove {')
add('sky #749ec4')
add('horizon #ffda9a')
add('fog 0.012')
add('environment "kiara_1_dawn.hdr" intensity 0.47 rotate 130')
add('ambient 0.55')
add('sun keylight #ffdbaf 3.2 at (-18,24,10)')
add('shadow keylight span 36')
add('sun rim #c1e1ff 1.6 at (3,4,-10)')
add('post exposure 0.04 bloom 0.14 vignette 0.21 grain 0.018')
add('mat stone #a6b1bc pbr concrete_wall_004 tile 8')
add('mat iron #243441 metal 0.66 rough 0.32')
add('mat shell #f5f8ff metal 0.22 rough 0.26')
add('mat face #071326 metal 0.56 rough 0.16')
add('mat floor #485566 pbr asphalt_02 tile 8')
add('mat red #ff1718 glow 3')
add('mat gold #ffae20 metal 0.73 rough 0.25 glow 0.28')
add('mat led #aaffff glow 3')
add('mat lime #e1ff54 glow 1.2')
add('mat stripe #ffd943')
add('mat shadeMat #0c1723')
add('mesh land plane floor at (0,-0.55,0) rotate (-90,0,0) scale (100,100,1)')
add('mesh stage cylinder stone at (0,-0.32,0) scale (13.5,0.6,13.5)')
add('mesh pitch cylinder floor at (0,-0.02,0) scale (12.6,0.04,12.6)')
add('mesh edge torus stripe at (0,0,0) rotate (90,0,0) scale (12.9,12.9,1)')
add('mesh safe torus red at (0,0.18,0) rotate (90,0,0) scale (11.9,11.9,6)')
radius = 11.9
for (const r of rounds) {
  key('safe.scale', r.open, v(radius, radius, 6))
  radius = r.radius
  key('safe.scale', r.close - 5, v(radius, radius, 6))
}
key('safe.scale', final.close + 14, v(0.01, 0.01, 0.01))
for (let i = 0; i < 24; i++) {
  const a = i * 15,
    rad = (a * Math.PI) / 180
  const at = (dist: number, y: number) => v(Math.sin(rad) * dist, y, Math.cos(rad) * dist)
  const size = 1.9 + 0.75 * Math.sin(i * 35)
  add(
    'prop tree' +
      i +
      ' tree_small_02 at ' +
      at(20 + (i % 3) * 3, -0.65) +
      ' rotate ' +
      v(0, a * 3, 0) +
      ' scale ' +
      v(size, size, size),
  )
  add('group rim' + i + ' at ' + at(13.25, 0) + ' rotate ' + v(0, a, 0))
  add('mesh curb' + i + ' box iron at (0,0.1,0) scale (3.37,0.32,0.5) parent rim' + i)
  add(
    'mesh mark' +
      i +
      ' box lime at (-1.25,0.266,0) scale (0.18,0.01,0.4) repeat 7 step (0.36,0,0) parent rim' +
      i,
  )
  if (i % 2) {
    add('group light' + i + ' at ' + at(16, 0) + ' rotate ' + v(0, a, 0))
    add('mesh tower' + i + ' box iron at (0,2,0) scale (0.24,5,0.24) parent light' + i)
    add('mesh flood' + i + ' box iron at (0,4.6,0) scale (2.5,1.1,0.35) parent light' + i)
    for (let j = 0; j < 2; j++)
      add(
        'mesh lights' +
          i +
          'x' +
          j +
          ' box led at ' +
          v(-0.96, 4.36 + j * 0.48, -0.19) +
          ' scale (0.38,0.36,0.1) repeat 5 step (0.48,0,0) parent light' +
          i,
      )
  }
}
add('group vault')
add('mesh base cylinder iron at (0,0.35,0) scale (1.13,0.7,1.13) parent vault')
add('mesh band cylinder lime at (0,0.62,0) scale (1.15,0.08,1.15) parent vault')
add('mesh slab cylinder gold at (0,0.73,0) scale (0.97,0.08,0.97) parent vault')
for (let j = 0; j < 4; j++) {
  add('group ingot' + j + ' at ' + v(0, 0.9 + 0.26 * j, 0) + ' rotate ' + v(0, j * 32, 0) + ' parent vault')
  add(
    'mesh stack' +
      j +
      ' roundbox gold at (-0.51,0,0) scale (0.48,0.25,0.95) repeat 3 step (0.51,0,0) parent ingot' +
      j,
  )
}
key('vault.rotation', end, v(0, 420, 0), 'linear')
key('vault.position', final.close, v(0, 0, 0))
key('vault.position', final.close + 24, v(1.3, 0.45, 0))
for (const [i, color] of teams.entries()) {
  const id = 'team' + i,
    angle = (360 * (i + 1)) / teams.length,
    theta = (angle * Math.PI) / 180
  const at = (dist: number, y = 1.27) => v(Math.sin(theta) * dist, y, Math.cos(theta) * dist)
  add('mat ' + id + 'Paint ' + color + ' metal 0.22 rough 0.29 glow 0.14')
  add('group ' + id + ' at ' + at(10) + ' rotate ' + v(0, angle, 0))
  add('mesh pad' + i + ' cylinder ' + id + 'Paint at ' + at(10, 0.06) + ' scale (1.22,0.12,1.22)')
  add('group track' + i + ' rotate ' + v(0, angle, 0))
  add(
    'mesh lane' +
      i +
      ' box ' +
      id +
      'Paint at (0,0.009,3.35) scale (0.1,0.012,0.57) repeat 6 step (0,0,1) parent track' +
      i,
  )
  const part = (name: string, shape: string, mat: string, xyz: number[], scale: number[]) =>
    add(
      'mesh ' +
        id +
        name +
        ' ' +
        shape +
        ' ' +
        (mat === 'paint' ? id + 'Paint' : mat) +
        ' at ' +
        v(...xyz) +
        ' scale ' +
        v(...scale) +
        ' parent ' +
        id,
    )
  part('Head', 'roundbox', 'paint', [0, 0.3, 0], [1.63, 1.21, 1.28])
  part('Visor', 'roundbox', 'face', [0, 0.32, 0.507], [1.44, 0.81, 0.44])
  part('Suit', 'roundbox', 'shell', [0, -0.54, 0], [0.96, 0.69, 0.78])
  part('Chest', 'roundbox', 'paint', [0, -0.53, 0.35], [0.65, 0.38, 0.16])
  part('Collar', 'cylinder', 'iron', [0, -0.31, 0], [0.41, 0.2, 0.41])
  part('Jet', 'cylinder', 'led', [0, -0.95, 0], [0.28, 0.12, 0.28])
  part('Aerial', 'cylinder', 'iron', [0.44, 1, 0], [0.045, 0.36, 0.045])
  part('Bulb', 'oval', 'lime', [0.44, 1.22, 0], [0.1, 0.1, 0.1])
  for (const side of [-1, 1]) {
    const tag = side > 0 ? 'R' : 'L'
    part('Eye' + tag, 'oval', 'led', [0.28 * side, 0.34, 0.727], [0.078, 0.186, 0.04])
    part('Ear' + tag, 'roundbox', 'shell', [0.82 * side, 0.28, -0.04], [0.2, 0.52, 0.54])
    part('Arm' + tag, 'roundbox', 'paint', [0.68 * side, -0.56, 0], [0.31, 0.56, 0.47])
  }
  let d = 10
  for (const r of rounds) {
    const pass = r.advance.includes(i)
    key(id + '.position', r.open, at(d))
    key(id + '.rotation', r.open, v(0, angle, 0))
    key(id + '.rotation', r.open + 11, v(-14, angle, pass ? 8 : -17))
    if (!pass) {
      if (r === final) key(id + '.rotation', r.close + 4, v(0, angle, 14))
      key(id + '.position', r === final ? r.close + 6 : r.close - 12, at((d + r.radius) / 2, 1.42))
      key(id + '.position', r === final ? r.close + 22 : r.close, at((d + r.radius) / 2, 0.15), 'in')
      key(id + '.scale', r === final ? r.close + 8 : r.close - 10, v(1, 1, 1))
      key(id + '.scale', r === final ? r.close + 22 : r.close, v(0.001, 0.001, 0.001), 'in')
      key(id + '.rotation', r === final ? r.close + 22 : r.close, v(-45, angle, 50))
      break
    }
    d = r.radius - 1.13
    key(id + '.position', r.close - 10, at(d, 1.44))
    key(id + '.position', r.close, at(d))
    key(id + '.rotation', r.close, v(0, angle, 0))
    if (r === final) {
      key(id + '.position', r.close + 30, v(-1.15, 1.32, 0.42))
      key(id + '.rotation', r.close + 30, v(0, angle + 350, 0))
      key(id + '.position', end - 32, v(-1.15, 1.78, 0.42))
      key(id + '.position', end, v(-1.15, 1.43, 0.42))
      key(id + '.rotation', end, v(0, 333, 0))
    }
  }
}
for (let i = 0; i < 75; i++) {
  const a = i * 2.4,
    dist = 2 + (i % 7) * 0.4,
    f = final.close + 14 + (i % 13)
  add(
    'mesh confetti' +
      i +
      ' box ' +
      ['gold', 'lime', 'led', 'red'][i % 4] +
      ' at (0,-2,0) scale (0.11,0.2,0.03)',
  )
  key('confetti' + i + '.position', f, v(2.1 * Math.sin(a), 0, -1.3 + Math.cos(a)), 'hold')
  key('confetti' + i + '.position', f + 23, v(dist * Math.sin(a), 3 + (i % 5), -1.7 + Math.cos(a)), 'out')
  key('confetti' + i + '.position', end, v(dist * 1.3 * Math.sin(a), 0.1, -1.7 + Math.cos(a)), 'in')
  key('confetti' + i + '.rotation', end, v(i * 31, 930, 671), 'linear')
}
out.push('}')
let time = 0
for (const shot of shots) {
  const { frames, id, eye, aim, lens, to, text, line } = shot
  out.push('', 'shot ' + id + ' grove ' + frames + 'f from ' + time + 'f {')
  add('camera ' + v(...eye) + ' aim ' + v(...aim) + ' lens ' + lens)
  key('camera.position', frames, v(...to), 'linear')
  const index = rounds.findIndex((r) => r.close > time)
  if (index >= 0) {
    const count = index ? rounds[index - 1].advance.length : teams.length
    add('score ' + count + ' of ' + teams.length + ' remaining ' + (rounds[index].close - time) + 'f')
  }
  if (text)
    add(
      'punch ' +
        q(text.replace('$PRIZE', plan.prize)) +
        ' 0f ' +
        frames +
        'f at 0.5 0.814 size ' +
        (id === 'prize' ? 0.148 : 0.098) +
        ' ' +
        (id === 'out' ? '#ff5650' : '#ffec48'),
    )
  if (line) add('beat ' + q(line.replace('$PRIZE', plan.spokenPrize)))
  out.push('}')
  time += frames
}
const source = out.join('\n') + '\n'
compile(source)
process.stdout.write(source)
