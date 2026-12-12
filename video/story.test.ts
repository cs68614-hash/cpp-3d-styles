import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import { project } from './director.ts'
import { compile, Diagnostic, locate } from './compiler.ts'
import { animator, clipWeights, exposureTimes, rackDistance } from './cinema.ts'
import { framingCheck } from './framing.ts'
import { dialogue } from './speech.ts'

const source = readFileSync(new URL('../examples/last-light.story', import.meta.url), 'utf8')
const draft = project(source)

test('story, expanded director and film have identical data and timing', () => {
  assert.deepEqual(project(draft.plan!).film, draft.film)
  assert.deepEqual(compile(draft.script), draft.film)
  assert.equal(draft.film.shots.length, 5)
  assert.equal(draft.film.shots[1].frames, 84)
  assert.equal(draft.film.shots[3].focus?.to, 'right_eyes')
  assert.equal(draft.film.shots[4].lines?.[0].actor, 'left')
  assert.match(draft.plan!, /act left light/)
  assert.match(draft.plan!, /act left tilt/)
  assert.equal(locate(draft.film, 180).local, 0)
  assert.equal(locate(draft.film, 180).sceneFrame, 180)
})

test('quoted dialogue is data even with slash comments, braces and escaped characters', () => {
  const text = 'He said "go" // { }'
  const { film } = project('story "Robots" studio\nA: ' + text + '\nB: OK!')
  assert.equal(film.shots.length, 2)
  assert.equal(film.shots[0].lines![0].text, text)
})

test('voice windows have absolute sample positions and distinct speakers', () => {
  const cues = dialogue(draft.film)
  assert.equal(cues.length, 5)
  assert.equal(cues[1].start, 53000)
  assert.equal(cues[1].actor, 'right')
  assert(cues.every((c, i) => c.start < c.end && (!i || cues[i - 1].end <= c.start)))
})
test('every built-in direction compiles in each set', () => {
  for (const stage of ['rooftop', 'festival', 'studio']) {
    for (const expression of ['点头', '摇头', '挥手', '指向', '亮灯', '歪头', '低头', '惊讶', '眨眼']) {
      const film = project('story "A" ' + stage + '\nA（' + expression + '）：来了\nB：好').film
      assert.equal(film.shots.length, 2)
    }
  }
})
test('framing check follows nested actors and reports missing screen coverage', () => {
  assert.deepEqual(framingCheck(draft.film).warnings, [])
  const s =
    'film "x" 640x360 24fps\nscene s {\ngroup rig at (0,0,0)\ngroup a parent rig\nkey rig.position 1s (5,0,0)\n}\nshot x s 1s {\nspeech a "here" 0s 1s\n}\n'
  assert.equal(framingCheck(compile(s)).warnings[0].issue, 'offscreen')
  assert.equal(
    framingCheck(compile(s.replace('at (0,0,0)', 'at (0,0,10)'))).warnings[0].issue,
    'behind-camera',
  )
})
test('rack focuses smoothly in diopters and shutter cannot cross a cut', () => {
  const focus = draft.film.shots[3].focus!
  assert.equal(rackDistance(focus, 0, 2, 6), 2)
  assert.equal(rackDistance(focus, focus.end, 2, 6), 6)
  assert.equal(rackDistance(focus, (focus.start + focus.end) / 2, 2, 6), 3)
  const shot = draft.film.shots[2]
  assert(exposureTimes(shot, 0).every((x) => x >= 0))
  assert(exposureTimes(shot, 47).every((x) => x <= 47))
  assert.equal(exposureTimes(shot, 30).length, 2)
})
test('GLB clips crossfade by scene frame with deterministic backward seeks', () => {
  const s =
    'director "actor" 640x360 24fps\nscene s {\nmodel hero "a.glb" clip "A"\n}\ntake first s 1s {\nframe full hero\n}\ntake next s 2s {\nframe full hero\nplay hero "B" at 25% blend 12f\n}'
  const actor = project(s).film.scenes[0].actors[0]
  assert.deepEqual(actor.cues, [{ frame: 36, name: 'B', blend: 12 }])
  assert.deepEqual(
    clipWeights(actor, 42).map((v) => v.weight),
    [0.5, 0.5],
  )
  const root = new T.Group(),
    bone = new T.Bone()
  bone.name = 'elbow'
  root.add(bone)
  const clips = ['A', 'B'].map(
    (name, i) =>
      new T.AnimationClip(name, 4, [new T.NumberKeyframeTrack('elbow.rotation[x]', [0, 4], [i, i + 1])]),
  )
  const a = animator(actor, root, clips)
  for (const f of [24, 42, 60, 42, 0, 48, 36]) {
    a.sample(f, 24)
    const expected = clipWeights(actor, f).reduce(
      (sum, k) => sum + k.weight * ((k.name === 'A' ? 0 : 1) + k.time / 96),
      0,
    )
    assert(Math.abs(bone.rotation.x - expected) < 0.0001)
  }
  a.dispose()
})
for (const [bad, line] of [
  [source + '\n陌生人：好', 9],
  [source.replace('（低头）', '（跳舞）'), 4],
  ['story "A"\nA: 1', 1],
  ['story "A"\nA: 1\nmissing actor', 3],
] as const)
  test('report original line ' + line, () => {
    assert.throws(
      () => project(bad),
      (e) => e instanceof Diagnostic && e.line === line,
    )
  })
for (const [from, to] of [
  ['focus left_eyes blur 0.42', 'focus missing blur 0.1'],
  ['during 12% 58%', 'during 58% 12%'],
  ['grade warm', 'grade missing'],
  ['shutter 150 samples 2', 'shutter 150 samples 1'],
  ['act left light', 'act left missing'],
  ['flap bird 2', 'play bird "Walk" at 2s blend 1s'],
]) {
  test('reject ' + to, () => {
    const code = from.startsWith('flap')
      ? 'director "a" 640x360 24fps\nscene s {\ncast bird crane #ffff00\n}\ntake x s 1s {\nframe wide bird\nflap bird 2\n}'
      : draft.plan!
    assert.throws(() => project(code.replace(from, to)), Diagnostic)
  })
}

test('cutaways resume the set clock and preserve cast, silent beats leave space in the audio', () => {
  const echo = readFileSync(new URL('../examples/echo.story', import.meta.url), 'utf8')
  const { film, plan, script } = project(echo)
  assert.equal(film.scenes.length, 2)
  assert.deepEqual(project(plan!).film, film)
  assert.deepEqual(compile(script), film)
  const shots = film.shots
  assert.equal(shots[1].frames, 30)
  assert.equal(shots[1].lines, undefined)
  assert.equal(shots[2].from, 0)
  assert.equal(shots[2].lines![0].actor, 'right')
  assert.equal(shots[5].from, shots[0].frames + 30)
  assert.equal(shots[5].lines![0].actor, 'left')
  const cues = dialogue(film)
  assert.equal(cues.length, 5)
  assert(cues[1].start - cues[0].end >= 30000)
  assert.deepEqual(framingCheck(film).warnings, [])
})
for (const [suffix, line] of [
  ['cut studio', 4],
  ['cut space', 4],
  ['cut studio\ncut festival', 5],
  ['A（挥手） 2f', 4],
  ['A（挥手） 11s', 4],
  ['A 24f', 4],
] as const)
  test('reject misplaced cut or invalid silent action ' + suffix, () => {
    assert.throws(
      () => project('story "A"\nA: 1\nB: 2\n' + suffix),
      (e) => e instanceof Diagnostic && e.line === line,
    )
  })
