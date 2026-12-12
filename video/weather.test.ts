import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { readFileSync } from 'node:fs'
import { project } from './director.ts'
import { compile, Diagnostic } from './compiler.ts'
import { aim, pose } from './framing.ts'
import { beamPower, wave } from './waves.ts'

const source = readFileSync(new URL('../examples/reply.film', import.meta.url), 'utf8')
const film = compile(source),
  coast = film.scenes[0]
test('coast film clocks, flashes and poses survive seeking', () => {
  assert.equal(film.frames, 480)
  assert(film.shots.every((s) => s.start === s.from))
  const radio = coast.beams![1]
  assert.deepEqual(
    [287, 288, 289, 299, 300, 311, 313, 336].map((f) => beamPower(radio, f) / radio.power),
    [0, 0.5, 1, 0.5, 0, 0, 1, 0],
  )
  const boat = coast.actors.find((a) => a.id === 'skipper')!
  const obj = new T.Group()
  const sample = (f: number) => {
    pose(obj, boat, coast, f, film.fps)
    obj.updateMatrix()
    return obj.matrix.toArray()
  }
  const mid = sample(239)
  assert.notDeepEqual(sample(282), mid)
  assert.deepEqual(sample(239), mid)
  assert(Math.abs(obj.position.y) < 1.2)
  assert(Number.isFinite(wave(0, 0, 3)))
})
test('director lowering shares the weather commands and clock with film', () => {
  const code = `director "Dawn" 640x360 24fps
scene c {
ocean #124564 swell 0.6 speed 0.7
clouds 0.7 drift -1
rain 0.1 wind 5
group buoy
float buoy length 2
group top at (0,2,0) parent buoy
beam top #ffd680 2 range 60 angle 7
flash top 1s 2s
}
take wide c 1s {
frame wide buoy
}
take insert c 1s {
frame close top
turn top (0,90,0)
}`
  const d = project(code)
  assert.deepEqual(compile(d.script), d.film)
  assert.equal(d.film.shots[1].from, 24)
  assert.deepEqual(d.film.scenes[0].beams![0].flashes, [[24, 48]])
})
for (const [was, bad] of [
  ['swell 0.96', 'swell -1'],
  ['speed 1', 'speed 5'],
  ['rain 0.77', 'rain 2'],
  ['wind -3', 'wind -20'],
  ['clouds 0.84', 'clouds 1.01'],
  ['angle 5.8', 'angle 0'],
  ['beam fresnel', 'beam reef'],
  ['flash radio 13s', 'flash radio 12s'],
  ['flash radio 16s', 'flash lamp 16s'],
  ['float skipper', 'float fresnel'],
  ['length 11', 'length 0'],
  ['rain 0.77 wind -3', 'rain 0.3 wind -1\nrain 0.7 wind 1'],
]) {
  test('reject ' + bad, () => {
    assert(source.includes(was))
    assert.throws(() => compile(source.replace(was, bad)), Diagnostic)
  })
}

test('keep the mast clear of the frame during the reply, including on the swell', () => {
  const s = film.shots.find((s) => s.id === 'answer')!
  const actor = coast.actors.find((o) => o.id === 'skipper')!
  const boat = new T.Group()
  const camera = new T.PerspectiveCamera(45, film.width / film.height, 0.02, 3000)
  for (let i = 0; i < s.frames; i++) {
    pose(boat, actor, coast, s.from + i, film.fps)
    aim(camera, new Map(), s, i)
    camera.updateMatrixWorld()
    const tip = boat.localToWorld(new T.Vector3(-0.55, 8.84, 0)).project(camera)
    assert(tip.y < 0.9 && Math.abs(tip.x) < 0.9, 'Mast clipped at frame ' + (i + s.start))
  }
})
