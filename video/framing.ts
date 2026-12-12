import { buoyancy } from './waves.ts'
import * as T from 'three'
import { sample, type Actor, type Film, type Shot, type World, type Vec } from './compiler.ts'

// Shared between the WebGL renderer and the preflight check. Both evaluate
// the same hierarchy and the same lens at an absolute position on the timeline.
export function pose(obj: T.Object3D, actor: Actor, world: World, frame: number, fps: number) {
  const value = (key: 'position' | 'rotation' | 'scale') =>
    sample(world.tracks[actor.id + '.' + key], frame, actor[key])
  obj.position.set(...value('position'))
  obj.rotation.set(...(value('rotation').map(T.MathUtils.degToRad) as Vec))
  obj.scale.set(...value('scale'))
  if (actor.floatLength && world.ocean) buoyancy(obj, actor.floatLength, world.ocean, frame / fps)
}

export function aim(
  camera: T.PerspectiveCamera,
  objects: Map<string, T.Object3D>,
  shot: Shot,
  local: number,
) {
  const cam = shot.camera
  camera.position.set(...sample(shot.tracks['camera.position'], local, cam.position))
  if (cam.follow) {
    const target = objects.get(cam.follow)!.getWorldPosition(new T.Vector3())
    if (cam.ride) camera.position.add(target)
    camera.lookAt(target)
  } else camera.lookAt(...sample(shot.tracks['camera.aim'], local, cam.aim))
  const lens = sample(shot.tracks['camera.lens'], local, [cam.lens, 0, 0])[0]
  camera.fov = 2 * T.MathUtils.radToDeg(Math.atan(18 / camera.aspect / lens))
  camera.updateProjectionMatrix()
}

export type Warning = {
  shot: string
  frame: number
  subject: string
  issue: 'offscreen' | 'near-edge' | 'behind-camera'
}
export function framingCheck(film: Film) {
  const warnings: Warning[] = []
  const camera = new T.PerspectiveCamera(45, film.width / film.height, 0.02, 3000)
  let samples = 0
  for (const s of film.shots) {
    const world = film.scenes.find((w) => w.id === s.scene)!
    const subjects = new Map<string, { start: number; end: number }[]>()
    const actors = new Map(world.actors.map((a) => [a.id, a]))
    function add(id: string, start: number, end: number) {
      const ranges = subjects.get(id) ?? []
      ranges.push({ start, end })
      subjects.set(id, ranges)
    }
    for (const line of s.lines ?? [])
      add(actors.has(line.actor + '_eyes') ? line.actor + '_eyes' : line.actor, line.start, line.end)
    if (s.camera.follow) add(s.camera.follow, 0, s.frames)
    if (s.focus) {
      add(s.focus.from, 0, s.focus.end)
      add(s.focus.to, s.focus.start, s.frames)
    }
    if (!subjects.size) continue
    const objects = new Map<string, T.Object3D>()
    function include(id: string) {
      if (objects.has(id)) return
      const obj = new T.Object3D()
      objects.set(id, obj)
      const parent = actors.get(id)!.parent
      if (parent) {
        include(parent)
        objects.get(parent)!.add(obj)
      }
    }
    for (const name of subjects.keys()) include(name)
    for (const [subject, ranges] of subjects) {
      let worst: Warning | undefined
      for (const { start, end } of ranges) {
        const frames = new Set([start, Math.floor((start + end) / 2), end - 1])
        for (let f = start; f < end; f += Math.max(1, Math.round(film.fps / 4))) frames.add(f)
        for (const f of [...frames].sort((a, b) => a - b)) {
          for (const [id, obj] of objects) pose(obj, actors.get(id)!, world, s.from + f, film.fps)
          aim(camera, objects, s, f)
          camera.updateMatrixWorld()
          const p = objects
            .get(subject)!
            .getWorldPosition(new T.Vector3())
            .applyMatrix4(camera.matrixWorldInverse)
          const behind = p.z >= 0
          p.applyMatrix4(camera.projectionMatrix)
          samples++
          const edge = Math.max(Math.abs(p.x), Math.abs(p.y))
          const issue = behind
            ? 'behind-camera'
            : edge > 1 || Math.abs(p.z) > 1
              ? 'offscreen'
              : edge > 0.9
                ? 'near-edge'
                : null
          if (issue && (!worst || (worst.issue === 'near-edge' && issue !== 'near-edge')))
            worst = { shot: s.id, frame: s.start + f, subject, issue }
        }
      }
      if (worst) warnings.push(worst)
    }
  }
  return { samples, warnings }
}
