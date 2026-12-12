import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { project } from './director.ts'
import { compile, Diagnostic, sample } from './compiler.ts'

const tiny = `director "One // Two" 640x360 24fps
scene harbor {
  mood moonlight
  group boat at (1,0,0)
}
scene room {
  mood studio
}
take start harbor 2s {
  beat "船出发 // at dawn"
  frame full boat yaw 0 pitch 0 lens 36
  push 25%
  move boat (5,0,0) during 25% 75% linear
}
take insert room 1s {
  frame medium (1, 2, 0) span 5 lens 36
  orbit 90
}
take end harbor 1s {
  frame close boat
  move boat (8,0,0) during 6f 1s
  turn boat (0,90,0)
}`

test('lowering is lossless for director projects and a no-op for legacy source', () => {
  const s = readFileSync(new URL('../examples/paper-moon.director', import.meta.url), 'utf8')
  const { film, script } = project(s)
  assert.deepEqual(compile(script), film)
  assert.equal(project(script).script, script)
  assert.equal(project(script).director, false)
  assert.equal(film.frames, 288)
  assert.equal(film.shots[2].from, 144)
  assert.equal(film.scenes[0].tracks['ivory_near.rotation'].length, 16)
  assert.equal(project(s).script, script)
})
test('camera span, actor-relative motion and fixed-point orbit', () => {
  const [a, b] = project(tiny).film.shots
  assert.equal(a.beat, '船出发 // at dawn')
  assert.equal(a.camera.ride, true)
  assert.deepEqual(a.camera.position, [0, 0, 8])
  assert.deepEqual(a.tracks['camera.position'][0].value, [0, 0, 6])
  assert.deepEqual(b.camera.position, [1, 2, 5])
  assert.deepEqual(b.tracks['camera.position'].at(-1)?.value, [6, 2, 0])
  assert.equal(b.tracks['camera.position'].at(-1)?.frame, 24)
})
test('a cutaway pauses the scene clock, gaps hold, percentages retime', () => {
  for (const seconds of [2, 4]) {
    const { film } = project(tiny.replace('harbor 2s', 'harbor ' + seconds + 's'))
    const track = film.scenes[0].tracks['boat.position'],
      n = seconds * 24
    assert.equal(film.shots[2].start, n + 24)
    assert.equal(film.shots[2].from, n)
    assert.deepEqual(
      track.map((k) => k.frame),
      [n / 4, n * 0.75, n + 6, n + 24],
    )
    assert.deepEqual(
      [0, n / 4, n / 2, n, n + 6, n + 24].map((f) => sample(track, f, [1, 0, 0])[0]),
      [1, 1, 3, 5, 5, 8],
    )
    assert.equal(film.scenes[0].tracks['boat.rotation'][0].frame, n)
  }
})
test('different seeds change spatial distribution', () => {
  const source = tiny.replace(
    'mood studio',
    'mat dust #d0e0ff\nscatter dusts glow dust 10 in (-1,-1,0) (1,1,1) size 0.1 1 seed 4',
  )
  const a = project(source).film.scenes[1].actors
  assert.equal(a.length, 11)
  assert.notDeepEqual(a, project(source.replace('seed 4', 'seed 7')).film.scenes[1].actors)
})
for (const [original, replacement, pattern] of [
  ['mood moonlight', 'mood missing', /mood/],
  ['move boat (5,0,0)', 'move ghost (5,0,0)', /Unknown actor/],
  ['move boat (5,0,0)', 'move boat (5,0)', /Expected/],
  ['turn boat (0,90,0)', 'move boat (2,0,0)', /Overlapping/],
  ['frame close boat', 'frame close missing', /Unknown actor/],
  ['frame close boat', 'frame vague boat', /wide/],
  ['push 25%', 'push 100%', /95/],
  ['during 25% 75%', 'during 25% 5s', /inside/],
  ['turn boat (0,90,0)', 'resize boat (0,1,0)', /number/],
  ['turn boat (0,90,0)', 'flap boat 1', /Unknown actor/],
  ['mood studio', 'scatter a sphere m 999 in (0,0,0) (1,1,1) size 0.1 1 seed 1', /256/],
  ['push 25%', 'push 20%\n  orbit 30', /one camera/],
] as const)
  test('source diagnostics: ' + replacement, () => {
    const s = tiny.replace(original, replacement)
    const line = s.slice(0, s.indexOf(replacement) + replacement.length).split('\n').length
    assert.throws(
      () => project(s),
      (e) => e instanceof Diagnostic && e.line === line && pattern.test(e.message),
    )
  })
