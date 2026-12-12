import { physical, type Textures } from './surfaces.ts'
import * as T from 'three'
import type { Vec, Material } from './compiler.ts'

// Metres, Y up. Batch the small fittings and rails into two vertex-coloured
// buffers so a change of angle shows solid construction even at close range.
export function maritime(kind: string, material: Material, textures: Textures) {
  const paint = material.color
  const root = new T.Group()
  const mapped = !!(material.albedo || material.normal || material.orm)
  const buckets = [0, 1, 2].map(() => ({ xyz: [] as number[], rgb: [] as number[], norm: [] as number[] }))
  let seed = 279
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const dark = '#151f23',
    metal = '#45555a',
    white = '#d2c9b4',
    light = '#ffc676',
    red = '#963e2c'
  const add = (geo: T.BufferGeometry, color: string, p: Vec, lit = false) => {
    const g = geo.index ? geo.toNonIndexed() : geo
    g.translate(...p)
    const { position: v, normal: n } = g.attributes
    const c = new T.Color(color)
    const { xyz, rgb, norm } =
      buckets[
        lit
          ? 1
          : mapped && (kind === 'shoal' || color === paint || (kind === 'lighthouse' && color === white))
            ? 2
            : 0
      ]
    for (let i = 0; i < v.count; i++) {
      xyz.push(v.getX(i), v.getY(i), v.getZ(i))
      norm.push(n.getX(i), n.getY(i), n.getZ(i))
      rgb.push(c.r, c.g, c.b)
    }
    g.dispose()
    if (g !== geo) geo.dispose()
  }
  const box = (c: string, p: Vec, w: number, h: number, d: number, lit = false) =>
    add(new T.BoxGeometry(w, h, d), c, p, lit)
  const drum = (c: string, y: number, b: number, t: number, h: number, x = 0, z = 0) =>
    add(new T.CylinderGeometry(t, b, h, 48), c, [x, y, z])
  const rail = (a: Vec, b: Vec, r = 0.025, c = dark) => {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b)
    const v = end.clone().sub(start)
    const g = new T.CylinderGeometry(r, r, v.length(), 7)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()))
    add(g, c, start.lerp(end, 0.5).toArray())
  }
  if (kind === 'lighthouse') {
    drum(metal, -1.6, 4.54, 3.1, 5)
    drum(white, 6.9, 2.79, 1.84, 12.3)
    drum(paint, 9.84, 2.24, 2.034, 2.72)
    for (let i = 0; i < 26; i++)
      if (i < 16 || i > 22) drum('#625d53', 0.91 + 0.46 * i, 2.79 - 0.0355 * i, 2.79 - 0.0355 * i, 0.016)
    drum(white, 13.34, 1.92, 2.64, 0.68)
    drum(dark, 13.78, 2.8, 2.8, 0.23)
    drum(paint, 14.22, 1.72, 1.72, 0.8)
    drum(metal, 14.69, 1.81, 1.81, 0.14)
    drum(metal, 16.94, 1.91, 1.91, 0.16)
    drum(paint, 17.49, 1.99, 0.37, 0.98)
    drum(dark, 18.5, 0.1, 0.04, 1.26)
    for (let i = 0; i < 32; i++) {
      const p = (j: number, r: number, y: number): Vec => [
        Math.sin((j * Math.PI) / 16) * r,
        y,
        Math.cos((j * Math.PI) / 16) * r,
      ]
      rail(p(i, 2.64, 13.84), p(i, 2.64, 14.94), 0.034)
      for (const y of [14.36, 14.92]) rail(p(i, 2.64, y), p(i + 1, 2.64, y), 0.035)
      if (i % 2 === 0) {
        rail(p(i, 1.67, 14.69), p(i, 1.67, 16.9), 0.045)
        rail(p(i, 1.67, 14.69), p(i + 2, 1.67, 16.9), 0.014)
        rail(p(i, 2.62, 13.76), p(i, 1.75, 12.7), 0.085)
        rail(p(i, 1.96, 17), p(i, 0.29, 18), 0.024)
      }
    }
    drum(dark, 15.13, 0.37, 0.22, 0.8)
    for (let j = 0; j < 25; j++) {
      const r = 0.59 - 0.0009 * (j - 12) ** 2
      add(
        new T.CylinderGeometry(r, r - 0.04, 0.051, 40),
        j % 4 === 0 ? '#ffa948' : '#fff1b6',
        [0, 15.2 + j * 0.055, 0],
        true,
      )
    }
    for (let j = 0; j < 3; j++) drum(dark, 15.16 + j * 0.7, 0.61, 0.61, 0.035)
    for (let j = 0; j < 10; j++) {
      const x = Math.sin(j * 0.628) * 0.61,
        z = Math.cos(j * 0.628) * 0.61
      rail([x, 15.13, z], [x, 16.58, z], 0.021)
    }
    for (const x of [-0.26, 0.26]) rail([x, 0, -2.85], [x, 13.86, -2.07], 0.041)
    for (let j = 0; j < 38; j++)
      rail([-0.26, 0.36 * j, -2.85 + 0.021 * j], [0.26, 0.36 * j, -2.85 + 0.021 * j], 0.025)
    for (const y of [2.7, 6.4, 10.05, 12.15]) {
      const z = 2.87 - y * 0.077
      box(metal, [0, y, z], 0.7, 1.18, 0.25)
      box(y === 6.4 ? dark : light, [0, y, z + 0.14], 0.48, 0.91, 0.04, y !== 6.4)
      box(dark, [0, y, z + 0.17], 0.055, 1, 0.04)
      box(dark, [0, y, z + 0.17], 0.56, 0.05, 0.04)
      box(white, [0, y - 0.62, z], 0.88, 0.12, 0.44)
    }
    for (let i = 0; i < 3; i++) {
      const x = -5.3 - 2.8 * i,
        y = -0.9 * i,
        z = -0.6 - i
      box(white, [x, y - 0.75, z], 3.45, 6.7, 3.9)
      for (let j = 0; j < 11; j++) box(white, [x, y + 2.61 + 0.09 * j, z], 3.45 - 0.31 * j, 0.11, 3.88)
      for (let j = 0; j < 8; j++) box(metal, [x - 1.55 + j * 0.42, y + 2.5, z + 1.96], 0.057, 0.17, 0.11)
      for (const sign of [-1, 1])
        add(new T.BoxGeometry(2.3, 0.19, 4.3).rotateZ(-sign * 0.5), paint, [x + sign * 0.98, y + 3.06, z])
      for (const dx of [-1, 1]) box(light, [x + dx, y + 1.42, z + 1.97], 0.52, 0.89, 0.06, true)
      box(metal, [x - 1.26, y + 3.13, z - 1], 0.38, 1.64, 0.45)
    }
  } else if (kind === 'shoal') {
    for (let i = 0; i < 430; i++) {
      const angle = rnd() * 6.283,
        r = i === 0 ? 0 : Math.pow(rnd(), 0.74),
        size = i === 0 ? 1 : 0.08 + rnd() * 0.48
      const x = Math.sin(angle) * r * 19,
        z = Math.cos(angle) * r * 9
      const g = new T.IcosahedronGeometry(1, 3),
        v = g.attributes.position
      for (let j = 0; j < v.count; j++) {
        const a = v.getX(j),
          b = v.getY(j),
          c = v.getZ(j)
        const s =
          1 + 0.14 * Math.sin(a * 7 + b * 2) * Math.cos(c * 6) + 0.054 * Math.sin(a * 19 + c * 15 + b * 13)
        v.setXYZ(j, a * s + b * 0.33, Math.sign(b) * Math.pow(Math.abs(b), 0.7) * s, c * s)
      }
      g.scale(6 * size, 4 * size, 4.2 * size)
        .rotateY(rnd() * 6)
        .computeVertexNormals()
      add(g, '#' + new T.Color(paint).multiplyScalar(0.45 + rnd()).getHexString(), [
        x,
        i === 0 ? -0.66 : 2.2 - r * r * 3.9 - size * 2,
        z,
      ])
    }
  } else {
    // Tapered double-curvature hull with raised prow.
    const hull = (x: number, t: number, side: number): Vec => {
      const w = 1.83 * Math.sqrt(Math.max(0, 1 - Math.pow((x + 1.4) / 7.4, 4))) * (0.55 + 0.45 * t)
      return [
        x - 0.84 * (1 - t) * Math.max(0, x / 6),
        -1.4 + t * (2.68 + 0.68 * Math.pow((x + 4) / 10, 3)),
        side * w,
      ]
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 40; i++) {
        const x = i * 0.3 - 6
        for (const [y, u, c] of [
          [0, 0.49, red],
          [0.49, 0.9, paint],
          [0.9, 0.94, white],
          [0.94, 1, dark],
        ] as const) {
          const g = new T.BufferGeometry()
          const a = hull(x, y, sign),
            b = hull(x + 0.3, y, sign),
            d = hull(x, u, sign),
            e = hull(x + 0.3, u, sign)
          g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...d, ...b, ...e, ...d], 3))
          g.computeVertexNormals()
          add(g, c, [0, 0, 0])
        }
        const low = hull(x, 1, sign),
          next = hull(x + 0.3, 1, sign)
        if (i % 4 === 0) rail(low, [low[0], low[1] + 0.68, low[2]], 0.027, metal)
        for (const h of [0, 0.68])
          rail([x, low[1] + h, low[2]], [x + 0.3, next[1] + h, next[2]], h ? 0.023 : 0.085)
      }
      for (let x = -4.9; x < 4; x += 2.6) {
        const v = hull(x, 0.86, sign)
        rail([x, 1.55, v[2]], v, 0.03, white)
        add(new T.TorusGeometry(0.285, 0.1, 8, 24), dark, v)
      }
      for (let i = 0; i < 4; i++) {
        const x = -1.86 + i * 0.79
        box(
          ['#df9849', '#ffc572', '#ffe1a1', '#ffc773'][i],
          [x, 3.18, sign * 1.278],
          0.66,
          0.73,
          0.05,
          true,
        )
        box(metal, [x, 3.41, sign * 1.31], 0.68, 0.037, 0.04)
        if (i % 2 === 0) rail([x - 0.25, 2.79, sign * 1.31], [x - 0.04, 3.34, sign * 1.31], 0.019)
      }
      rail([-0.55, 8.68, 0], [-4.83, 1.36, sign * 1.36], 0.018)
      rail([-0.55, 7.3, 0], [4.95, 1.94, sign * 0.86], 0.018)
      rail([-3.1, 1.34, sign * 1.56], [-3.1, 5.46, sign * 1.54], 0.069)
    }
    for (const sign of [-1, 1]) {
      for (let i = 0; i < 5; i++) box(metal, [-2.29 + i * 0.812, 3.16, sign * 1.32], 0.061, 1.11, 0.14)
      for (let j = 0; j < 3; j++) box(metal, [-1.85 + j * 1.45, 2.11, sign * 1.32], 0.46, 0.41, 0.09)
      box(metal, [1.14, 2.19, sign * 1.34], 0.79, 1.28, 0.11)
      box(dark, [1.14, 2.51, sign * 1.41], 0.51, 0.42, 0.09)
      add(new T.TorusGeometry(0.34, 0.082, 12, 36), '#d55621', [-1.55, 2.18, sign * 1.44])
      for (let i = 0; i < 6; i++)
        rail([-2.79, 1.75 + i * 0.34, sign * 1.26], [-2.12, 1.75 + i * 0.34, sign * 1.26], 0.033)
      rail([-3.11, 5.46, sign * 1.51], [-5.44, 4.29, sign * 1.51], 0.065)
      rail([-5.44, 4.29, sign * 1.51], [-5.5, 1.24, sign * 1.51], 0.023)
      for (let i = 0; i < 6; i++) {
        const y = 1.62 + rnd() * 0.23
        add(new T.SphereGeometry(0.115, 12, 9), i % 2 ? white : red, [-3.1 - i * 0.39, y, sign * 1.76])
      }
      for (let j = 0; j < 4; j++)
        rail([-0.55, 6.02 + j * 0.42, 0], [-0.55, 6.02 + j * 0.42, sign * 0.47], 0.031)
    }
    box(dark, [0, 1.2, 0], 10.9, 0.28, 2.94)
    box(paint, [-5.92, 0, 0], 0.16, 2.54, 3.07)
    box(white, [-0.55, 2.05, 0], 4.56, 1.55, 2.62)
    box(dark, [-0.68, 3.16, 0], 3.63, 1.15, 2.54)
    box(white, [-0.68, 3.82, 0], 3.98, 0.21, 2.88)
    for (const s of [-1, 0, 1]) box(light, [1.15, 3.21, s * 0.8], 0.05, 0.71, 0.68, true)
    drum(metal, 6.2, 0.11, 0.055, 5.1, -0.55)
    drum(red, 4.42, 0.33, 0.31, 1.25, -1.93)
    drum(dark, 5, 0.35, 0.35, 0.26, -1.93)
    rail([-0.55, 7, -1.85], [-0.55, 7, 1.85], 0.047)
    rail([-3.1, 5.46, -1.54], [-3.1, 5.46, 1.54], 0.072)
    rail([-3.1, 5.46, 0], [-0.55, 7, 0], 0.025)
    box('#f6784b', [-0.55, 8.76, 0], 0.12, 0.15, 0.12, true)
    drum(metal, 1.71, 0.32, 0.32, 0.84, 3.78)
    drum(dark, 2.09, 0.42, 0.42, 0.13, 3.78)
    for (let i = 0; i < 8; i++) drum('#876241', 1.58 + 0.054 * i, 0.36, 0.36, 0.047, 3.78)
    for (let i = 0; i < 2; i++) {
      const x = -2.01 - i * 0.87
      rail([x, 3.4, 0], [x - 0.11, 6.1 + i * 0.58, 0], 0.027)
    }
    rail([-0.55, 7.86, 0], [1.01, 4, 0], 0.017)
    for (let j = 0; j < 5; j++) box(dark, [-0.29 + j * 0.34, 3.99, -0.97], 0.21, 0.25, 0.24)
    box(white, [0.51, 4.14, 0], 0.83, 0.49, 0.57)
    drum(dark, 4.46, 0.17, 0.14, 0.23, 0.51)
    box(metal, [-1.3, 4.49, 0], 0.88, 0.18, 0.26)
  }
  for (const [i, { xyz, rgb, norm }] of buckets.entries()) {
    if (!xyz.length) continue
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(norm, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
    if (i === 2) {
      // Box projection in object space. Pick one plane for the entire triangle.
      const uv: number[] = []
      for (let j = 0; j < xyz.length; j += 9) {
        const [x, y, z] = [Math.abs(norm[j]), Math.abs(norm[j + 1]), Math.abs(norm[j + 2])]
        const u = x > y && x > z ? 2 : 0,
          v = y > x && y > z ? 2 : 1
        for (let k = j; k < j + 9; k += 3) uv.push(xyz[k + u], xyz[k + v])
      }
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    }
    const useFinish = i === 2 || (!mapped && (material.finish || material.coat))
    const m =
      i === 1
        ? new T.MeshBasicMaterial({ vertexColors: true, fog: false })
        : useFinish
          ? physical(material, { vertexColors: true, side: T.DoubleSide }, textures)
          : new T.MeshStandardMaterial({
              vertexColors: true,
              roughness: kind === 'shoal' ? 0.33 : 0.72,
              side: T.DoubleSide,
            })
    if (!i && !useFinish)
      m.onBeforeCompile = (shader) => {
        shader.vertexShader =
          'varying vec3 localPos;\n' +
          shader.vertexShader.replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\nlocalPos=position;',
          )
        shader.fragmentShader =
          `varying vec3 localPos;
        float hash3(vec3 p){
          p=fract(p*.1031);
          p+=dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }
        float valueNoise(vec3 p){
          vec3 q=floor(p),t=fract(p);
          t=t*t*(3.-2.*t);
          return mix(mix(mix(hash3(q),hash3(q+vec3(1,0,0)),t.x),mix(hash3(q+vec3(0,1,0)),hash3(q+vec3(1,1,0)),t.x),t.y),
          mix(mix(hash3(q+vec3(0,0,1)),hash3(q+vec3(1,0,1)),t.x),mix(hash3(q+vec3(0,1,1)),hash3(q+vec3(1,1,1)),t.x),t.y),t.z);
        }
        ` +
          shader.fragmentShader
            .replace(
              '#include <color_fragment>',
              `#include <color_fragment>
          vec3 loc=localPos;
          float worn=valueNoise(loc*vec3(18.,1.4,18.))*.43+valueNoise(loc*5.)*.3+valueNoise(loc*52.)*.27;
          diffuseColor.rgb*=(.35+worn*.89)*mix(vec3(.62,.38,.21),vec3(1.),smoothstep(.24,.44,worn));
          diffuseColor.rgb*=.58+.42*smoothstep(.0,1.6,loc.y);
        `,
            )
            .replace(
              '#include <normal_fragment_maps>',
              `#include <normal_fragment_maps>
          normal=normalize(normal+.085*vec3(worn-.5,valueNoise(loc*33.)-.5,valueNoise(loc*26.)-.5));
        `,
            )
      }
    root.add(new T.Mesh(g, m))
  }
  return {
    root,
    dispose() {
      for (const obj of root.children)
        if (obj instanceof T.Mesh) {
          obj.geometry.dispose()
          for (const t of [obj.material.map, obj.material.normalMap, obj.material.aoMap]) t?.dispose()
          obj.material.dispose()
        }
    },
  }
}
