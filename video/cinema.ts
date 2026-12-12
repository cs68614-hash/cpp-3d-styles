import { compose, optics } from './finish.ts'
import { lightUniforms, shafts } from './weather.ts'
import * as T from 'three'
import type { Actor, Focus, Shot, World, Post } from './compiler.ts'

// Evaluate in scene time rather than stepping a mixer. Seeking, cuts and temporal
// supersampling must produce the same pose even when frames arrive out of order.
export function clipWeights(actor: Actor, frame: number) {
  const keys = actor.cues ?? []
  let i = keys.length - 1
  while (i >= 0 && keys[i].frame > frame) i--
  const current = keys[i]
  if (!current) return actor.clip ? [{ name: actor.clip, time: frame, weight: 1 }] : []
  const dt = frame - current.frame
  const prev = keys[i - 1]
  const name = prev?.name ?? actor.clip
  if (!name || dt >= current.blend) return [{ name: current.name, time: dt, weight: 1 }]
  const w = dt / current.blend
  return [
    { name, time: frame - (prev?.frame ?? 0), weight: 1 - w },
    { name: current.name, time: dt, weight: w },
  ]
}

export function animator(actor: Actor, root: T.Object3D, clips: T.AnimationClip[]) {
  const mixer = new T.AnimationMixer(root)
  // Two copies allow a clip to crossfade into a restarted version of itself.
  const actions = new Map<string, T.AnimationAction>()
  function sample(frame: number, fps: number) {
    for (const a of actions.values()) a.setEffectiveWeight(0)
    const poses = clipWeights(actor, frame)
    poses.forEach(({ name, time, weight }, index) => {
      const duplicate = index === 1 && poses[0].name === name
      const key = (duplicate ? '1:' : '0:') + name
      let action = actions.get(key)
      if (!action) {
        const clip = clips.find((c) => c.name === name)!
        action = mixer.clipAction(duplicate ? clip.clone() : clip)
        action.play()
        action.paused = true
        actions.set(key, action)
      }
      action.time = (time / fps) % action.getClip().duration
      action.setEffectiveWeight(weight)
    })
    mixer.update(0)
  }
  return { sample, dispose: () => mixer.uncacheRoot(root) }
}

export function rackDistance(focus: Focus, frame: number, a: number, b: number) {
  const x = T.MathUtils.clamp((frame - focus.start) / (focus.end - focus.start), 0, 1)
  const t = x * x * (3 - 2 * x)
  return 1 / ((1 - t) / Math.max(0.02, a) + t / Math.max(0.02, b))
}
export function exposureTimes(shot: Shot, local: number) {
  if (!shot.shutter) return [local]
  const { angle, samples } = shot.shutter
  return Array.from({ length: samples }, (_, i) =>
    T.MathUtils.clamp(local + (((i + 0.5) / samples - 0.5) * angle) / 360, 0, shot.frames - 1),
  )
}

// Sample a disk whose radius depends on the difference in reciprocal depths.
// Keep the film's 2D overlays out of the depth pass.
export class Lens {
  target: T.WebGLRenderTarget
  quad: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  hdr: boolean
  constructor(w: number, h: number, hdr = false) {
    this.hdr = hdr
    this.target = new T.WebGLRenderTarget(w, h, {
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      depthTexture: new T.DepthTexture(w, h),
      samples: 4,
    })
    this.target.texture.generateMipmaps = true
    this.target.texture.minFilter = T.LinearMipmapLinearFilter
    this.quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        uniforms: {
          ...lightUniforms(),
          finish: { value: new T.Vector4() },
          filmCurve: { value: false },
          grainFrame: { value: 0 },
          occlusion: { value: 0 },
          fogLayer: { value: new T.Vector4() },
          fogMotion: { value: new T.Vector2() },
          fillSky: { value: false },
          topSky: { value: new T.Color() },
          lowSky: { value: new T.Color() },
          unproject: { value: new T.Matrix4() },
          eyeToWorld: { value: new T.Matrix4() },
          colorTex: { value: this.target.texture },
          depthTex: { value: this.target.depthTexture },
          pixel: { value: new T.Vector2(1 / w, 1 / h) },
          nearFar: { value: new T.Vector2() },
          focus: { value: 1 },
          strength: { value: 0 },
          grade: { value: 0 },
        },
        depthTest: false,
        depthWrite: false,
        vertexShader: `varying vec2 vUv;
        void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
        fragmentShader: `
        varying vec2 vUv;
        uniform sampler2D colorTex,depthTex;
        uniform vec2 pixel,nearFar;
        uniform float focus,strength,grade;
        ${shafts}
        ${optics}
        float coc(vec2 p) {
          float d=texture2D(depthTex,p).x;
          float reciprocal=mix(1./nearFar.x,1./nearFar.y,d);
          float delta=focus*reciprocal-1.;
          return sign(delta)*clamp((abs(delta)-.045)*strength*1.7,0.,1.);
        }
        void main(){
          vec4 c=texture2D(colorTex,vUv);
          float r=coc(vUv);
          if(abs(r)>.03){
            vec2 dir=vec2(1.,0.);
            float lod=max(0.,log2(max(1.,abs(r)*.004/pixel.y)));
            c=textureLod(colorTex,vUv,lod);
            float mass=1.;
            for(int j=0;j<28;j++){
              dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
              vec2 p=vUv+dir*sqrt((float(j)+.5)/28.)*abs(r)*pixel*(.018/pixel.y);
              float w=1.-smoothstep(.06,.35,max(coc(p)-r,0.));
              c+=textureLod(colorTex,p,lod)*w;
              mass+=w;
            }
            c/=mass;
          }
          if(filmCurve||fogLayer.a>0.){
            ${compose}
          }
          if(count>0){
             float z=1./mix(1./nearFar.x,1./nearFar.y,texture2D(depthTex,vUv).x);
             vec3 scatter=mist(vUv,z);
             c.rgb+=scatter;
             c.a=max(c.a,clamp(max(scatter.r,max(scatter.g,scatter.b)),0.,1.));
          }
          if(grade>0.){
            vec3 rgb=c.rgb/max(c.a,.001);
            float y=dot(rgb,vec3(.2126,.7152,.0722));
            if(grade>2.5)rgb=vec3(y)*vec3(1.,.99,.94);
            else if(grade>1.5)rgb*=vec3(.82,1.02,1.16);
            else rgb=rgb*vec3(1.12,1.,.89)+vec3(.002,.006,.016)*(1.-clamp(y,0.,1.));
            vec2 uv=vUv-.5;
            c.rgb=rgb*(1.-.67*dot(uv,uv))*c.a;
          }
          c.rgb/=max(.001,c.a);
          if(filmCurve){
             vec2 v=vUv*2.-1.;
             c.rgb=filmic(c.rgb*exp2(finish.x))*(1.-finish.z*smoothstep(.15,2.,dot(v,v)));
          }
          gl_FragColor=c;
          #include <colorspace_fragment>
          if(finish.w>0.){
            float n=hashMist(gl_FragCoord.xy+mod(grainFrame,1024.)*vec2(2.13,19.11))-.5;
            gl_FragColor.rgb+=n*finish.w*.14;
          }
          gl_FragColor.rgb*=c.a;
        }`,
      }),
    )
  }
  draw(
    gl: T.WebGLRenderer,
    scene: T.Scene,
    camera: T.PerspectiveCamera,
    shot: Shot,
    local: number,
    objects: Map<string, T.Object3D>,
    lights: ReturnType<typeof lightUniforms> | undefined,
    world: World,
    post: Post | undefined,
    frame: number,
  ) {
    gl.setRenderTarget(this.target)
    try {
      gl.render(scene, camera)
    } finally {
      gl.setRenderTarget(null)
    }
    const u = this.quad.material.uniforms
    u.count.value = lights?.count.value ?? 0
    u.unproject.value.copy(camera.projectionMatrixInverse)
    u.eyeToWorld.value.copy(camera.matrixWorld)
    u.fillSky.value = !shot.plate
    u.topSky.value.set(world.sky)
    u.lowSky.value.set(world.horizon ?? world.sky)
    u.filmCurve.value = !!post
    u.finish.value.set(post?.exposure ?? 0, post?.bloom ?? 0, post?.vignette ?? 0, post?.grain ?? 0)
    u.occlusion.value = post?.occlusion ?? 0
    u.grainFrame.value = frame
    u.fogLayer.value.set(0, 0, 0, 0)
    if (world.mist) {
      const { color, density, height, drift } = world.mist
      const c = new T.Color(color)
      u.fogLayer.value.set(c.r, c.g, c.b, density)
      u.fogMotion.value.set(height, drift)
    }
    if (lights) {
      u.weatherTime.value = lights.weatherTime.value
      for (const name of ['axes', 'lamps', 'tints'] as const) u[name].value = lights[name].value
    }
    u.nearFar.value.set(camera.near, camera.far)
    u.grade.value = shot.grade ? ['', 'warm', 'cool', 'noir'].indexOf(shot.grade) : 0
    u.strength.value = shot.focus?.strength ?? 0
    if (shot.focus) {
      const depth = (name: string) =>
        -camera.worldToLocal(objects.get(name)!.getWorldPosition(new T.Vector3())).z
      u.focus.value = rackDistance(shot.focus, local, depth(shot.focus.from), depth(shot.focus.to))
    }
    gl.render(this.quad, this.camera)
  }
  dispose() {
    this.target.dispose()
    this.quad.material.dispose()
    this.quad.geometry.dispose()
  }
}
