import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, Diagnostic, locate, sample } from './compiler.ts'

const example = (id: string) =>
  readFileSync(new URL('../examples/' + id + '.film', import.meta.url), 'utf8')
const first = example('first')

test('shots have half-open frame ranges and continue the same scene', () => {
  const film = compile(example('orbit'))
  assert.equal(film.frames, 240)
  assert.equal(locate(film, 95).shot.id, 'approach')
  assert.equal(locate(film, 96).shot.id, 'signal')
  assert.equal(locate(film, 96).local, 0)
  assert.equal(locate(film, 96).sceneFrame, 96)
  assert.equal(locate(film, 168).local, 0)
  assert.throws(() => locate(film, 240))
  assert.deepEqual(JSON.parse(JSON.stringify(film)), film)
})

test('interpolation is stateless and samples the declared initial transform', () => {
  const w = compile(first).scenes[0]
  const track = w.tracks['orb.position']
  const base = w.actors.find((a) => a.id === 'orb')!.position
  assert.equal(sample(track, 100, base)[0], 2)
  assert.equal(sample(track, 24, base)[0], -1.375)
  assert.equal(sample(track, 48, base)[0], 0)
  assert.equal(sample([{ ...track[0], ease: 'hold' }], 95, base)[0], -2)
  assert.equal(sample([{ ...track[0], ease: 'hold' }], 96, base)[0], 2)
})

test('plate time maps 30fps cuts to 24fps source without overrunning', () => {
  const film = compile(example('rain').replace('24fps', '30fps'))
  assert.equal(locate(film, 120).plateFrame, 96)
  assert.equal(locate(film, 179).plateFrame, 143)
})

test('comments, quotes, Unicode and model clips survive compilation', () => {
  const code = first
    .replace('First light', '月球 // 01')
    .replace('  sky', '  model hero "hero.glb" clip "Take 01" at (0,1,2) // ok\n  sky')
  const film = compile(code)
  assert.equal(film.title, '月球 // 01')
  assert.equal(film.scenes[0].actors[0].clip, 'Take 01')
})

for (const [name, code, pattern] of [
  ['unknown reference', first.replace('follow orb', 'follow foo'), /Unknown actor/],
  ['duplicate name', first.replace('mesh arc', 'mesh orb'), /Duplicate/],
  ['unknown material', first.replace('sphere coral', 'sphere rust'), /Declare mat/],
  ['missing parent', first.replace('at (-2,0,0)', 'parent future'), /Unknown actor/],
  ['duplicate key', first.replace('key arc.rotation', 'key orb.position'), /increase/],
  ['non-frame time', first.replace('2s {', '0.1s {'), /Try 2f/],
  ['oversized plate', example('rain').replace('from 4s', 'from 5s'), /6s/],
  ['unclosed shot', first.trim().slice(0, -1), /Unclosed/],
  ['model traversal', first.replace('  sky', '  model bad "../hero.glb"\n  sky'), /filename/],
  ['unexpected code', first.replace('  sky', '  eval "x"\n  sky'), /Unknown/],
  ['bad resolution', first.replace('960x540', '961x540'), /even/],
  ['conflicting camera', first.replace('  fade', '  key camera.aim 2s (1,2,3)\n  fade'), /follow/],
  ['negative scale', first.replace('1.6,1.6', '1.6,-1.6'), /number/],
  ['unbounded repeat', first.replace('sphere coral', 'sphere coral repeat 9999 step (1,1,1)'), /integer/],
] as const)
  test('reject ' + name, () => {
    assert.throws(
      () => compile(code),
      (e) => e instanceof Diagnostic && e.line > 0 && pattern.test(e.message),
    )
  })

test('the tournament keeps a continuous arena clock across twelve cuts', () => {
  const film = compile(example('ring'))
  assert.equal(film.frames, 492)
  assert.equal(film.shots.length, 12)
  for (const shot of film.shots) assert.equal(shot.from, shot.start)
  assert.deepEqual(
    film.shots.map((s) => s.score?.active),
    [12, 12, 12, 12, 12, 6, 6, 2, 2, 2, undefined, undefined],
  )
  assert.equal(locate(film, 384).shot.score?.remaining, 24)
  assert.equal(film.shots.at(-1)?.titles[0].punch, true)
})

test('a score cannot have an impossible count or expire inside a shot', () => {
  const demo = (cmd: string) => first.replace('shot wide gallery 2s {', 'shot wide gallery 2s {\n  ' + cmd)
  for (const bad of [
    'score 3 of 2 remaining 48f',
    'score 0 of 2 remaining 48f',
    'score 2 of 2 remaining 47f',
    'punch "hi" 1f 49f at 0.5 0.5 size 0.2 #ffffff',
  ]) {
    assert.throws(() => compile(demo(bad)), Diagnostic)
  }
  assert.deepEqual(compile(demo('score 1 of 2 remaining 48f')).shots[0].score, {
    active: 1,
    total: 2,
    remaining: 48,
  })
})
