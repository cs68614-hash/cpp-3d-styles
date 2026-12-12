import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import type { Material, World } from './compiler.ts'
import { assetNames } from './compiler.ts'

// Linear radiance, including lights considerably brighter than diffuse white.
// Three prefilters equirectangular environment maps for each roughness level.
function panorama(preset: string) {
  const w = 512,
    h = 256,
    data = new Uint16Array(w * h * 4)
  const color = new T.Color(),
    sun = new T.Vector3(-0.7, 0.14, -0.65).normalize()
  const dir = new T.Vector3()
  for (let j = 0; j < h; j++) {
    const lat = Math.PI * ((j + 0.5) / h - 0.5),
      y = Math.sin(lat)
    for (let i = 0; i < w; i++) {
      const lon = 2 * Math.PI * ((i + 0.5) / w - 0.5)
      const x = Math.cos(lat) * Math.cos(lon),
        z = Math.cos(lat) * Math.sin(lon)
      dir.set(x, y, z)
      if (preset === 'studio') {
        const softbox = (width: number, height: number) =>
          T.MathUtils.smoothstep(width, 0, 0.045) * T.MathUtils.smoothstep(height, 0, 0.045)
        const key = softbox(0.45 - Math.abs(x + 0.51), 0.29 - Math.abs(y - 0.43)) * (z > 0 ? 15 : 0)
        const strip = softbox(0.09 - Math.abs(x - 0.77), 0.63 - Math.abs(y - 0.17)) * (z < 0 ? 19 : 0)
        const top = softbox(0.39 - Math.abs(x), 0.31 - Math.abs(z)) * (y > 0 ? 7 : 0)
        const floor = 0.035 + 0.18 * Math.max(0, -y)
        color.setRGB(
          floor + key + strip * 0.74 + top,
          floor + key * 0.91 + strip * 0.88 + top,
          floor + key * 0.81 + strip + top,
        )
      } else {
        const alignment = Math.max(0, dir.dot(sun))
        const overcast = preset === 'overcast'
        const sky = 0.18 + 0.64 * Math.max(0, y) + 0.3 * Math.exp(-Math.abs(y) * 7)
        const light = overcast ? 2.5 * alignment ** 7 : 7 * alignment ** 32 + 180 * alignment ** 800
        const ground = T.MathUtils.smoothstep(y, -0.15, 0.02)
        color.setRGB(
          0.045 + ground * (sky * (overcast ? 0.75 : 0.38) + light),
          0.052 + ground * (sky * (overcast ? 0.9 : 0.48) + light * (overcast ? 0.93 : 0.43)),
          0.065 + ground * (sky * (overcast ? 1.1 : 0.76) + light * (overcast ? 0.82 : 0.15)),
        )
      }
      const k = (j * w + i) * 4
      data[k] = T.DataUtils.toHalfFloat(color.r)
      data[k + 1] = T.DataUtils.toHalfFloat(color.g)
      data[k + 2] = T.DataUtils.toHalfFloat(color.b)
      data[k + 3] = 0x3c00
    }
  }
  const tex = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType)
  tex.magFilter = tex.minFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

export class Textures {
  cache = new Map<string, T.Texture>()
  async prepare(world: World) {
    const names = assetNames(world)
    if (world.environment) names.add(world.environment.source)
    for (const name of names) {
      if (name.endsWith('.glb') || this.cache.has(name)) continue
      const url = '/assets/' + name
      try {
        const tex = !name.includes('.')
          ? panorama(name)
          : name.endsWith('.hdr')
            ? await new HDRLoader().loadAsync(url)
            : await new T.TextureLoader().loadAsync(url)
        if (world.environment?.source === name) {
          tex.mapping = T.EquirectangularReflectionMapping
          tex.colorSpace = T.LinearSRGBColorSpace
        }
        this.cache.set(name, tex)
      } catch {
        throw Error('Cannot load assets/' + name + ' · check the file and restart Studio with this script')
      }
    }
  }
  light(scene: T.Scene, world: World) {
    const e = world.environment
    if (!e) return
    const map = this.cache.get(e.source)!
    scene.environment = map
    scene.environmentIntensity = e.intensity
    scene.environmentRotation.y = T.MathUtils.degToRad(e.rotate)
    if (e.visible) {
      scene.background = map
      scene.backgroundIntensity = e.intensity
      scene.backgroundRotation.copy(scene.environmentRotation)
    }
  }
  copy(name: string, tile = 1, srgb = false) {
    const t = this.cache.get(name)!.clone()
    t.wrapS = t.wrapT = T.RepeatWrapping
    t.repeat.set(tile, tile)
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace
    t.needsUpdate = true
    return t
  }
  dispose() {
    this.cache.forEach((t) => t.dispose())
    this.cache.clear()
  }
}

// Object coordinates keep the finish attached to moving geometry, including
// the unwrapped composite props. Modulate albedo, roughness and surface slope.
const patterns: Record<NonNullable<Material['finish']>, string> = {
  oak: `float knots=surfaceNoise(q*vec3(1.2,3.,3.));
    float radial=length(q.yz+vec2(1.,.08)*knots*.15);
    float grain=sin(100.*radial+knots*6.+fine*.6);
    float relief=grain*.18+surfaceNoise(q*vec3(5.,96.,86.))*.6;
    diffuseColor.rgb*=mix(vec3(.49,.28,.12),vec3(1.18,1.07,.92),.53+.36*grain+.19*(fine-.5));`,
  wet: `float relief=.5*surfaceNoise(q*5.)+.38*fine;
    diffuseColor.rgb*=.56+relief*.64;`,
  brushed: `float relief=surfaceNoise(q*vec3(3.,240.,3.));
    diffuseColor.rgb*=.81+.34*relief;`,
  stone: `float relief=.52*surfaceNoise(q*5.)+.35*fine+.13*surfaceNoise(q*86.);
    diffuseColor.rgb*=.47+.86*relief+smoothstep(.65,.82,relief)*.4;`,
  rubber: `float relief=.3*fine;diffuseColor.rgb*=.9+.2*fine;`,
  enamel: `float relief=.08*fine;`,
}
export function physical(m: Material, base: T.MeshStandardMaterialParameters, textures?: Textures) {
  const mat = new T.MeshPhysicalMaterial({
    ...base,
    roughness: m.rough,
    metalness: m.metal,
    clearcoat: m.coat ?? 0,
    clearcoatRoughness: m.coatRough ?? 0.14,
    emissive: m.color,
    emissiveIntensity: m.glow,
  })
  if (textures) {
    if (m.albedo) mat.map = textures.copy(m.albedo, m.tile, true)
    if (m.normal) mat.normalMap = textures.copy(m.normal, m.tile)
    if (m.orm) mat.aoMap = mat.roughnessMap = mat.metalnessMap = textures.copy(m.orm, m.tile)
  }
  if (!m.finish) return mat
  const pattern = patterns[m.finish]
  mat.customProgramCacheKey = () => m.finish!
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.textureScale = { value: m.tile ?? 1 }
    shader.vertexShader =
      'varying vec3 pObject;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\npObject=position;')
    shader.fragmentShader =
      `
     varying vec3 pObject;
     uniform float textureScale;
     float surfaceHash(vec3 p){
       p=fract(p*.1031);p+=dot(p,p.zyx+33.33);
       return fract((p.x+p.y)*p.z);
     }
     float surfaceNoise(vec3 p){
       vec3 q=floor(p),t=fract(p);
       t=t*t*(3.-2.*t);
       return mix(mix(mix(surfaceHash(q),surfaceHash(q+vec3(1,0,0)),t.x),mix(surfaceHash(q+vec3(0,1,0)),surfaceHash(q+vec3(1,1,0)),t.x),t.y),
         mix(mix(surfaceHash(q+vec3(0,0,1)),surfaceHash(q+vec3(1,0,1)),t.x),mix(surfaceHash(q+vec3(0,1,1)),surfaceHash(q+vec3(1,1,1)),t.x),t.y),t.z);
     }
   ` +
      shader.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
        vec3 q=pObject*textureScale;
        float fine=surfaceNoise(q*46.);
        ${pattern}
        roughnessFactor=clamp(roughnessFactor*(.79+.48*relief),.04,1.);
      `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
        vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);
        vec3 rx=cross(sy,normal),ry=cross(normal,sx);
        float det=dot(sx,rx);
        vec3 slope=sign(det)*(dFdx(relief)*rx+dFdy(relief)*ry);
        normal=normalize(normal-.003*slope/max(abs(det),1e-7));
      `,
        )
  }
  return mat
}
