// An analytic WebGL pass adapted from study 551 (src/138c). The rig is
// evaluated at absolute scene time, including fractional shutter samples.
import * as T from 'three'
import type { Cradle, World, Vec } from './compiler.ts'
import { fragment } from './cradle-shader.ts'

export function cradlePose(rig: Cradle, frame: number): Vec[] {
  const { count, radius, length, height, swing } = rig
  let angle = 0
  if (swing) {
    const wave = Math.sin((Math.PI * (frame - swing.contact)) / swing.interval)
    const decay = 1 - swing.decay * T.MathUtils.smoothstep(frame, swing.start, swing.end)
    // A slightly anharmonic arc. Preserve the specified peak angle.
    angle = (T.MathUtils.degToRad(swing.angle) * decay * wave * (1 + 0.037 * wave * wave)) / 1.037
  }
  return Array.from({ length: count }, (_, i) => {
    const a = i === 0 ? Math.min(0, angle) : i === count - 1 ? Math.max(0, angle) : 0
    const x = (2 * i - count + 1) * radius
    return [x + length * Math.sin(a), height + length * (1 - Math.cos(a)), 0]
  })
}

const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const rgb = (hex: string) => new T.Color().setHex(parseInt(hex.slice(1), 16), T.LinearSRGBColorSpace)
const array = (n: number) => Array.from({ length: n }, () => new T.Vector4())

export function cradleStage(rig: Cradle, w: World, scene: T.Scene, objects: Map<string, T.Object3D>) {
  const { count: n, radius: r, length, height, pyramids } = rig
  const { left, middle, glass, ior } = rig.optics ?? {
    left: '#ff9931',
    middle: '#edf3ff',
    glass: '#e10d26',
    ior: 1.52,
  }
  const { a, b, size, reflect } = rig.checker ?? { a: '#101020', b: '#ffffff', size: 1, reflect: 0.15 }
  const sun = w.actors.find((a) => a.kind === 'sun')
  const balls = array(n),
    pins = array(3 * n + 4),
    bases = array(2 * n + 6),
    axes = array(2 * n + 6)
  const triangles = Math.max(1, 4 * pyramids.length)
  const p0 = array(triangles),
    edge1 = array(triangles),
    edge2 = array(triangles)
  for (const [i, p] of pyramids.entries()) {
    const center = v(...p.at)
    center.z *= -1
    const corner = (j: number) =>
      v(p.radius, 0, p.radius)
        .applyAxisAngle(v(0, 1, 0), T.MathUtils.degToRad(p.yaw + 90 * j))
        .add(center)
    const c = rgb(p.color)
    for (let j = 0; j < 4; j++) {
      const origin = corner(j),
        t = i * 4 + j
      p0[t].set(...origin.toArray(), c.r)
      edge1[t].set(
        ...corner(j + 1)
          .sub(origin)
          .toArray(),
        c.g,
      )
      edge2[t].set(
        ...center
          .clone()
          .add(v(0, p.height, 0))
          .sub(origin)
          .toArray(),
        c.b,
      )
    }
  }
  const uniforms = {
    viewport: { value: new T.Vector2() },
    focal: { value: 1 },
    basis: { value: new T.Matrix3() },
    clipRange: { value: new T.Vector2() },
    lightDir: { value: v(-0.47, 0.862, -0.392).normalize() },
    lightColor: { value: sun ? rgb(sun.color!).multiplyScalar(sun.power!) : new T.Color(1, 1, 1) },
    zenith: { value: rgb(w.sky) },
    horizon: { value: rgb(w.horizon ?? '#fddec7') },
    darkTile: { value: rgb(a) },
    lightTile: { value: rgb(b) },
    tileSize: { value: size },
    polish: { value: reflect },
    gold: { value: rgb(left).multiplyScalar(1.13) },
    chrome: { value: rgb(middle).multiplyScalar(1.013) },
    transmission: { value: rgb(glass) },
    eta: { value: ior },
    balls: { value: balls },
    pins: { value: pins },
    bases: { value: bases },
    axes: { value: axes },
    p0: { value: p0 },
    edge1: { value: edge1 },
    edge2: { value: edge2 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    defines: {
      BALLS: n,
      PINS: pins.length,
      RODS: bases.length,
      FACES: pyramids.length * 4,
      STORAGE: triangles,
    },
    vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: fragment,
    toneMapped: false,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  quad.renderOrder = -100
  scene.add(quad)
  const top = height + length,
    span = (n - 1 + 0.74) * r,
    depth = 1.469 * r
  function rod(i: number, a: T.Vector3, b: T.Vector3, radius: number) {
    const axis = b.clone().sub(a)
    bases[i].set(...a.toArray(), radius)
    const h = axis.length()
    axes[i].set(...axis.normalize().toArray(), h)
  }
  for (const [k, sign] of [-1, 1].entries()) {
    const z = depth * sign
    rod(2 * n + k, v(-span, top, z), v(span, top, z), 0.0854 * r)
    for (const [j, side] of [-1, 1].entries()) {
      const index = 2 * k + j
      const corner = v((span - 0.0186 * r) * side, top, z)
      pins[3 * n + index].set(...corner.toArray(), 0.146 * r)
      rod(2 * n + 2 + index, corner, corner.clone().add(v(0, 7.859 * r, 0)), 0.045 * r)
    }
  }
  function update(camera: T.PerspectiveCamera, width: number, h: number, frame: number) {
    camera.updateMatrixWorld()
    uniforms.viewport.value.set(width, h)
    uniforms.focal.value = h * 0.5 * camera.projectionMatrix.elements[5]
    uniforms.basis.value.setFromMatrix4(camera.matrixWorld)
    uniforms.clipRange.value.set(camera.near, camera.far)
    if (sun) {
      const d = objects.get(sun.id)!.position
      uniforms.lightDir.value.set(d.x, d.y, -d.z).normalize()
    }
    for (const [i, center] of cradlePose(rig, frame).entries()) {
      const x = (2 * i - n + 1) * r
      balls[i].set(...center, r)
      const eye = v(...center).lerp(v(x, top, 0), r / length)
      pins[i * 3].set(...eye.toArray(), 0.12267 * r)
      for (const [k, sign] of [-1, 1].entries()) {
        const anchor = v(x, top, depth * sign)
        pins[i * 3 + k + 1].set(...anchor.toArray(), 0.15217 * r)
        rod(2 * i + k, eye, anchor, 0.019565 * r)
      }
    }
  }
  return {
    update,
    dispose() {
      scene.remove(quad)
      quad.geometry.dispose()
      material.dispose()
    },
  }
}
