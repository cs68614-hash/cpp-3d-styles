import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compile, sample, Diagnostic, assetNames, type Key } from './compiler.ts'
import { project } from './director.ts'
import { cradlePose } from './cradle.ts'

const source = readFileSync(new URL('../examples/cradle.film', import.meta.url), 'utf8')
const film = compile(source)
const rig = film.scenes[0].cradle!
test('551 remake needs no plate or external media and retains all four contacts', () => {
  assert.equal(film.frames, 144)
  assert.equal(film.fps, 24)
  assert.equal(film.shots[0].plate, undefined)
  assert.equal(assetNames(film.scenes[0]).size, 0)
  for (const [j, f] of [23, 56, 89, 122].entries()) {
    const now = cradlePose(rig, f),
      next = cradlePose(rig, f + 1)
    for (let i = 0; i < rig.count; i++) {
      assert(Math.abs(now[i][1] - rig.height) < 1e-9)
      assert(Math.abs(now[i][0] - (2 * i - rig.count + 1) * rig.radius) < 1e-9)
      const moved = Math.abs(next[i][0] - now[i][0]) > 0.001
      assert.equal(moved, j % 2 === 0 ? i === 4 : i === 0)
    }
  }
})

test('pendulum length and non-overlap hold between frames, including shutter samples', () => {
  for (let f = 0; f < 144; f += 0.25) {
    const centers = cradlePose(rig, f)
    for (const [i, [x, y]] of centers.entries()) {
      const pin = (2 * i - rig.count + 1) * rig.radius
      assert(Math.abs(Math.hypot(x - pin, y - rig.length - rig.height) - rig.length) < 1e-8)
      if (i) assert(x - centers[i - 1][0] >= 2 * rig.radius - 1e-8)
    }
  }
  const pose = cradlePose(rig, 6)
  cradlePose(rig, 120)
  assert.deepEqual(cradlePose(rig, 6), pose)
  const lift = (t: number) => cradlePose(rig, t)[4][1]
  assert(lift(39.5) > lift(105.5))
})

test('director keeps optical controls in the expanded script', () => {
  const { script, film } = project(
    readFileSync(new URL('../examples/cradle-jade.director', import.meta.url), 'utf8'),
  )
  assert.deepEqual(compile(script), film)
  assert.equal(film.scenes[0].cradle?.count, 7)
  assert.equal(film.scenes[0].cradle?.optics?.glass, '#0ad084')
})

test('reject invalid optical dimensions, timing, IOR and duplicate settings', () => {
  for (const [before, after] of [
    ['count 5', 'count 10'],
    ['height 0.984', 'height 0.1'],
    ['length 3.096', 'length 0.6'],
    ['interval 33f', 'interval 0f'],
    ['20f 143f', '20f 20f'],
    ['ior 1.52', 'ior .9'],
    ['reflect 0.134', 'reflect 0.2\nchecker #000000 #ffffff size 1 reflect 0.1'],
    ['cradle count', 'swing angle 1\ncradle count'],
    ['32.703750 smooth', '32.703750 spline'],
  ]) {
    assert.throws(() => compile(source.replace(before, after)), Diagnostic, after)
  }
})

test('camera spline is continuous at unevenly spaced keys and interpolates exactly', () => {
  const keys: Key[] = [2, 8, 14, 23].map((frame) => ({
    frame,
    value: [frame, Math.sin(frame), 1],
    ease: 'spline',
  }))
  const at = (frame: number) => sample(keys, frame, [0, 0, 1])
  for (const k of keys) assert.deepEqual(at(k.frame), k.value)
  const step = 0.00001
  for (const f of [2, 8, 14]) {
    const left = (at(f)[1] - at(f - step)[1]) / step
    const right = (at(f + step)[1] - at(f)[1]) / step
    assert(Math.abs(left - right) < 0.0001)
  }
  assert.equal(at(3.5)[0], 3.5)
})
