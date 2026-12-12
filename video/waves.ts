import type * as T from 'three'
import type { World, Beam } from './compiler.ts'

// Dispersion in deep water. Share these modes with the GPU so a hull follows
// the same moving surface even after a backward seek or a cutaway.
const modes = [
  [0.46, 0.36, 0.21],
  [0.24, -0.19, 0.56],
  [0.17, 0.72, -0.52],
  [0.12, 0.16, 1.26],
  [0.074, -1.9, 0.72],
  [0.045, 1.4, 2.36],
  [0.026, 3.92, -1.08],
].map(([a, x, z]) => ({ a, x, z, omega: Math.sqrt(9.81 * Math.hypot(x, z)) }))
export const waveGLSL =
  'float swellAt(vec2 p,float t){return ' +
  modes
    .map(({ a, x, z, omega }) => a + '*sin(dot(p,vec2(' + x + ',' + z + '))-t*' + omega.toFixed(8) + ')')
    .join('+') +
  ';}'
export function wave(x: number, z: number, t: number) {
  return modes.reduce((v, m) => v + m.a * Math.sin(x * m.x + z * m.z - t * m.omega), 0)
}
export function buoyancy(
  obj: T.Object3D,
  length: number,
  sea: NonNullable<World['ocean']>,
  seconds: number,
) {
  const { x, z } = obj.position,
    yaw = obj.rotation.y
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const h = (d: number, w: number) =>
    sea.swell * wave(x + c * d + s * w, z - s * d + c * w, seconds * sea.speed)
  const d = length * 0.39,
    w = length * 0.14
  const fore = h(d, 0),
    aft = h(-d, 0)
  obj.position.y += 0.25 * (fore + aft) + 0.5 * h(0, 0)
  obj.rotateZ(Math.atan2(fore - aft, 2 * d))
  obj.rotateX(Math.atan2(h(0, -w) - h(0, w), 2 * w))
}
export function beamPower(b: Beam, frame: number) {
  if (!b.flashes.length) return b.power
  const active = b.flashes.find(([a, z]) => frame >= a && frame < z)
  if (!active) return 0
  return b.power * Math.min(1, (frame - active[0] + 1) / 2, (active[1] - frame) / 2)
}
