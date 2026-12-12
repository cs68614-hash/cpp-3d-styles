import * as T from 'three'
import type { World } from './compiler.ts'
import { beamPower, waveGLSL } from './waves.ts'

const common = `
uniform float clock;
uniform vec3 sky,haze;
uniform sampler2D noiseField;
float noiseAt(vec2 p){
 vec2 i=floor(p), f=fract(p);
 return texture2D(noiseField,(i+f*f*(3.-2.*f)+.5)/256.).r;
}
float fbm(vec2 p){
 float f=0.,a=.52;
 for(int i=0;i<6;i++){
   f+=a*noiseAt(p);
   p=mat2(1.68,1.17,-1.17,1.68)*p+12.67;
   a*=.5;
 }
 return f;
}
`
const skyShader =
  common +
  `
varying vec3 ray;
uniform float cover,drift;
void main(){
 vec3 d=normalize(ray);
 float h=max(.0,d.y);
 vec2 p=d.xz*1.4/(.085+h)+vec2(-clock*.038*drift,0.);
 float m=fbm(p*.42);
 float n=fbm(p*1.8+m*3.+.017*clock*drift);
 float v=m*.6+.4*n;
 float opening=smoothstep(cover*.55-.08,cover*.55+.31,v);
 vec3 c=mix(haze*1.38,sky*.38,smoothstep(-.055,.42,h));
 vec3 glow=vec3(.37,.17,.067)*exp(-5.3*length((d.xy-vec2(.33,.031))*vec2(.8,3.)))*max(0.,-d.z);
 c+=glow*(.48+opening*.7);
 vec3 clouds=mix(sky*.23,haze*.83,smoothstep(.2,.7,v))*(.42+n);
 c=mix(clouds,c,opening);
 c=mix(c,haze+glow*.42,exp(-h*19.)*.78);
 for(int i=0;i<3;i++){
  float a=float(i);
  float ridge=.11*fbm(d.xz*vec2(7.,9.)+a*72.)-.046-.009*a+.016*fbm(d.xz*120.);
  c=mix(c,mix(haze*.81,sky*.69,a*.4)+glow*.10,1.-smoothstep(ridge-.006,ridge+.005,d.y));
 }
 c=mix(c,haze*.64,.94*exp(-h*49.));
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`

const seaVertex =
  waveGLSL +
  `
uniform float clock,swell,speed;
varying vec3 wp;
varying vec2 slope;
void main(){
 float r=position.y;
 vec2 p=cameraPosition.xz+vec2(sin(position.x),cos(position.x))*r;
 float t=clock*speed;
 float h=swellAt(p,t),e=.045;
 slope=vec2(swellAt(p+vec2(e,0),t)-h,swellAt(p+vec2(0,e),t)-h)*swell/e;
 wp=vec3(p.x,h*swell,p.y);
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`

const lamps = `
uniform vec4 lamps[4],axes[4],tints[4];
uniform int count;
`
const seaShader =
  common +
  lamps +
  `
uniform vec3 deep;
uniform float swell,speed,density;
uniform mat4 reflected;
uniform sampler2D mirror;
uniform vec4 hulls[4];
uniform vec2 along[4];
uniform int vessels;
varying vec3 wp;
varying vec2 slope;
void main(){
 vec3 E=normalize(cameraPosition-wp);
 float dist=distance(cameraPosition,wp);
 float t=clock*speed;
 vec2 p=wp.xz;
 vec2 q=p*vec2(1.8,4.2)+vec2(t*.65,-t*1.8);
 float a=fbm(q),b=fbm(q.yx*.9+4.8*a+vec2(-t,0.));
 float r=noiseAt(q*4.+t);
 vec2 micro=(vec2(a,b)-.5)*.47+(vec2(r,noiseAt(q.yx*6.))-.5)*.069;
 vec2 grad=slope+micro*min(1.,swell*3.);
 vec3 N=normalize(vec3(-grad.x,1.,-grad.y)),R=reflect(-E,N);
 float f=pow(1.-clamp(dot(N,E),0.,1.),3.);
 vec4 proj=reflected*vec4(wp.x,0.,wp.z,1.);
 vec2 uv=proj.xy/proj.w*.5+.5;
 vec2 wobble=(viewMatrix*vec4(grad.x,0.,grad.y,0.)).xy;
 uv+=vec2(wobble.x*.17,dot(grad,E.xz)*.45);
 vec4 refl=texture2D(mirror,clamp(uv,.002,.998));
 vec3 env=min(refl.rgb,vec3(.42))+haze*(1.-refl.a);
 vec3 c=deep*(.27+.7*smoothstep(-.7,.65,wp.y)+.35*b);
 c+=env*(.14+.66*f)*(.67+.41*smoothstep(-.1,.2,R.y));
 c+=haze*max(0.,N.z)*.15;
 float foam=smoothstep(.65,1.08,wp.y/max(.01,swell)+a*.54+r*.19-.36)*smoothstep(.15,.6,swell);
 for(int j=0;j<4;j++){
    if(j>=vessels)break;
    vec2 delta=p-hulls[j].xy;
    vec2 pos=vec2(dot(delta,along[j]),dot(delta,vec2(-along[j].y,along[j].x)))/hulls[j].z;
    float chine=abs(pos.y)-.162*sqrt(max(0.,1.-pow(abs((pos.x+.11)/.62),4.)));
    float edge=abs(chine+.062*(a-.5));
    float inside=smoothstep(-.62,-.43,pos.x)*(1.-smoothstep(.41,.55,pos.x));
    float wash=exp(-edge*21.)*inside;
    float trail=smoothstep(.13,.56,-pos.x)*(1.-smoothstep(.56,2.1,-pos.x))*exp(-abs(abs(pos.y)-.16+.15*(pos.x+.48))*14.);
    c*=1.-.77*inside*(1.-smoothstep(-.03,.085,chine));
    foam+=min(1.,wash+trail*.61)*smoothstep(.4,.86,b*.66+r*.34);
 }
 c+=foam*vec3(.33,.48,.5)*(.3+b);
 for(int i=0;i<4;i++){
   if(i>=count) break;
   vec3 L=lamps[i].xyz-wp;
   float d=length(L);
   L/=d;
   float cone=smoothstep(axes[i].w,.99999,dot(-L,axes[i].xyz));
   float spec=max(0.,dot(R,L));
   float flicker=pow(spec,195.)+.18*pow(spec,33.);
   c+=tints[i].rgb*(.074+cone*1.6)*(flicker+.08*cone)*exp(-d/lamps[i].w);
 }
 c=mix(c,haze*.64,1.-exp(-pow(dist*max(density*.64,.0028),2.)));
 gl_FragColor=vec4(c,1.);
 #include <colorspace_fragment>
}`

// Integrate forward scattering along the view ray, clipped by the first opaque
// surface. Bound the interval around the closest point on the beam as in #569.
export const shafts =
  lamps +
  `
uniform float weatherTime;
uniform mat4 eyeToWorld,unproject;
vec3 mist(vec2 uv,float z){
 vec3 eye=eyeToWorld[3].xyz;
 vec4 ray=unproject*vec4(uv*2.-1.,1.,1.);
 vec3 D=normalize(mat3(eyeToWorld)*ray.xyz);
 float stop=z*length(ray.xyz)/abs(ray.z);
 vec3 light=vec3(0.);
 for(int i=0;i<4;i++){
   if(i>=count)break;
   vec3 P=eye-lamps[i].xyz,A=axes[i].xyz;
   float range=lamps[i].w;
   float q=dot(D,A),p=dot(P,A),u=dot(P,D);
   float s=max(.0001,1.-q*q);
   float t=(p*q-u)/s;
   float k=tan(acos(axes[i].w));
   float span=(.45+k*max(.0,p+t*q))/max(.01,sqrt(s)-k*abs(q));
   float lo=max(.02,t-span),hi=min(stop,t+span);
   float total=0.;
   if(hi>lo){
     float dt=(hi-lo)/26.;
     for(int j=0;j<26;j++){
       vec3 X=P+D*(lo+(float(j)+.5)*dt);
       float h=dot(X,A);
       float rho=length(X-A*h)/(.20+max(.0,h)*k);
       float slice=exp(-3.1*rho*rho)*smoothstep(0.,.35,h)*(1.-smoothstep(.43,1.,h/range));
       vec3 wp=lamps[i].xyz+X;
       float drift=weatherTime*.85;
       float mistDensity=.92+.14*sin(wp.x*1.6+wp.z*.57+drift)*sin(wp.y*2.5+wp.x*.81+drift*.39)+.08*sin(wp.y*5.8+wp.z*1.64+drift*2.);
       total+=mistDensity*slice*dt/(1.5+max(0.,h)*.23);
     }
   }
   float r=length(cross(P,D));
   float glint=(.052/(.05+r*r)+exp(-r*.63)*.147)*smoothstep(-1.1,-.25,stop+u)*step(u,0.);
   float phase=pow(max(.0,-q),48.);
   light+=tints[i].rgb*(total*(.117+.18*phase)+glint*(.66+phase*3.));
 }
 return light;
}`
export function lightUniforms() {
  const vectors = () => ({ value: Array.from({ length: 4 }, () => new T.Vector4()) })
  return {
    weatherTime: { value: 0 },
    count: { value: 0 },
    axes: vectors(),
    lamps: vectors(),
    tints: vectors(),
  }
}

export function weather(world: World, scene: T.Scene, objects: Map<string, T.Object3D>) {
  const lights = lightUniforms()
  let seed = 8925
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const noise = new T.DataTexture(
    Uint8Array.from({ length: 256 * 256 }, () => random() * 256),
    256,
    256,
    T.RedFormat,
  )
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = noise.minFilter = T.LinearFilter
  noise.needsUpdate = true
  const uniforms = {
    ...lights,
    noiseField: { value: noise },
    clock: { value: 0 },
    sky: { value: new T.Color(world.sky) },
    haze: { value: new T.Color(world.horizon ?? world.sky) },
  }
  const parts: (T.Mesh | T.LineSegments | T.Points)[] = []
  function add<TObj extends T.Mesh | T.LineSegments | T.Points>(m: TObj) {
    m.frustumCulled = false
    parts.push(m)
    scene.add(m)
    return m
  }
  if (world.clouds) {
    const sky = add(
      new T.Mesh(
        new T.SphereGeometry(1600, 48, 24),
        new T.ShaderMaterial({
          uniforms: {
            ...uniforms,
            cover: { value: world.clouds.cover },
            drift: { value: world.clouds.drift },
          },
          side: T.BackSide,
          depthWrite: false,
          vertexShader: `varying vec3 ray;void main(){ray=position;gl_Position=projectionMatrix*viewMatrix*vec4(cameraPosition+position,1.);}`,
          fragmentShader: skyShader,
        }),
      ),
    )
    sky.renderOrder = -10
  }
  const floaters = world.actors.filter((a) => a.floatLength).slice(0, 4)
  const hulls = Array.from({ length: 4 }, () => new T.Vector4())
  const along = Array.from({ length: 4 }, () => new T.Vector2())
  const spots = (world.beams ?? []).map((b) => {
    const lamp = new T.SpotLight(b.color, 0, b.range, T.MathUtils.degToRad(b.angle), 0.62, 2)
    scene.add(lamp, lamp.target)
    return lamp
  })
  const reflected = new T.Matrix4(),
    cam = new T.PerspectiveCamera()
  let sea: T.Mesh | undefined, target: T.WebGLRenderTarget | undefined
  if (world.ocean) {
    const o = world.ocean
    target = new T.WebGLRenderTarget(1024, 576)
    const g = new T.PlaneGeometry(2 * Math.PI, 1, 640, 320)
    const v = g.attributes.position
    for (let i = 0; i < v.count; i++) v.setY(i, Math.expm1((v.getY(i) + 0.5) * Math.log(1101)))
    sea = add(
      new T.Mesh(
        g,
        new T.ShaderMaterial({
          uniforms: {
            ...uniforms,
            hulls: { value: hulls },
            along: { value: along },
            vessels: { value: floaters.length },
            deep: { value: new T.Color(o.color) },
            swell: { value: o.swell },
            speed: { value: o.speed },
            density: { value: world.fog },
            mirror: { value: target.texture },
            reflected: { value: reflected },
          },
          side: T.DoubleSide,
          vertexShader: seaVertex,
          fragmentShader: seaShader,
        }),
      ),
    )
  }
  let rain: T.LineSegments | undefined
  if (world.rain?.amount) {
    const data = []
    for (let n = 0; n < world.rain.amount * 35000; n++) {
      const x = random() * 45,
        y = random() * 32,
        z = random() * 45
      data.push(x, y, z, x, y, z)
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(data, 3))
    rain = add(
      new T.LineSegments(
        g,
        new T.ShaderMaterial({
          uniforms: { ...uniforms, wind: { value: world.rain.wind } },
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
          vertexShader: `uniform float clock,wind;varying float strength;
     void main(){
       float n=fract(position.x*23.87);
       vec3 vel=vec3(wind,-11.-5.*n,.5);
       vec3 box=vec3(45.,32.,45.);
       vec3 p=mod(position+clock*vel-cameraPosition,box)-box*.5;
       float end=mod(float(gl_VertexID),2.);
       vec3 w=p+cameraPosition+vel*end*.013;
       strength=(.028+.11*n)*(1.-smoothstep(8.,21.,length(p)))*smoothstep(1.,5.,length(p))*(1.-end*.8);
       gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);
     }`,
          fragmentShader: `varying float strength;void main(){gl_FragColor=vec4(.58,.75,.89,strength);}`,
        }),
      ),
    )
  }
  let snow: T.Points | undefined
  if (world.snow?.amount) {
    const g = new T.BufferGeometry()
    const xyz = Float32Array.from(
      { length: 3 * Math.round(world.snow.amount * 22000) },
      () => random() * 34,
    )
    g.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
    snow = add(
      new T.Points(
        g,
        new T.ShaderMaterial({
          uniforms: { clock: uniforms.clock, wind: { value: world.snow.wind }, pixelHeight: { value: 1 } },
          transparent: true,
          depthWrite: false,
          vertexShader: `uniform float clock,wind,pixelHeight;
       varying float opacity;
       void main(){
         float seed=fract(position.x*11.82+position.z*6.62);
         float a=seed*6.283+clock*(.45+seed*.75);
         vec3 p=position+clock*vec3(wind,-.7-1.3*seed,.08)+vec3(sin(a),.09*sin(3.*a),cos(a))*.48;
         p=mod(p-cameraPosition,34.)-17.;
         vec4 v=viewMatrix*vec4(p+cameraPosition,1.);
         gl_Position=projectionMatrix*v;
         gl_PointSize=clamp(pixelHeight*projectionMatrix[1].y*(.005+seed*.018)/max(.1,-v.z),1.,21.);
         opacity=(.38+.47*seed)*smoothstep(.35,1.8,-v.z)*(1.-smoothstep(9.,16.,length(p)));
       }`,
          fragmentShader: `varying float opacity;
       void main(){
         float a=1.-smoothstep(.07,.49,length(gl_PointCoord-.5));
         gl_FragColor=vec4(.84,.90,1.,opacity*a);
         #include <colorspace_fragment>
       }`,
        }),
      ),
    )
  }
  function prepare(gl: T.WebGLRenderer, c: T.PerspectiveCamera, frame: number, fps: number) {
    if (snow) (snow.material as T.ShaderMaterial).uniforms.pixelHeight.value = gl.domElement.height
    uniforms.clock.value = lights.weatherTime.value = frame / fps
    lights.count.value = world.beams?.length ?? 0
    for (const [i, b] of (world.beams ?? []).entries()) {
      const obj = objects.get(b.anchor)!,
        p = obj.getWorldPosition(new T.Vector3()),
        axis = obj.getWorldDirection(new T.Vector3())
      lights.lamps.value[i].set(p.x, p.y, p.z, b.range)
      lights.axes.value[i].set(axis.x, axis.y, axis.z, Math.cos(T.MathUtils.degToRad(b.angle)))
      const power = beamPower(b, frame)
      const col = new T.Color(b.color).multiplyScalar(power)
      const spot = spots[i]
      spot.position.copy(p).addScaledVector(axis, 1.5)
      spot.target.position.copy(p).addScaledVector(axis, 4)
      spot.intensity = power * 540
      lights.tints.value[i].set(col.r, col.g, col.b, 0)
    }
    if (!sea || !target) return
    floaters.forEach((a, i) => {
      const o = objects.get(a.id)!,
        p = o.position
      const dir = new T.Vector3(1, 0, 0).applyQuaternion(o.quaternion)
      hulls[i].set(p.x, p.z, a.floatLength!, 0)
      along[i].set(dir.x, dir.z).normalize()
    })
    // Mirror the live camera and geometry about y=0. The water shader perturbs
    // these projected coordinates with both long-wave slopes and capillary noise.
    cam.copy(c)
    cam.position.y *= -1
    const dir = c.getWorldDirection(new T.Vector3())
    dir.y *= -1
    cam.lookAt(dir.add(cam.position))
    cam.updateMatrixWorld()
    reflected.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)
    sea.visible = false
    if (rain) rain.visible = false
    if (snow) snow.visible = false
    gl.setRenderTarget(target)
    try {
      gl.render(scene, cam)
    } finally {
      gl.setRenderTarget(null)
      sea.visible = true
      if (rain) rain.visible = true
      if (snow) snow.visible = true
    }
  }
  return {
    lights,
    prepare,
    dispose() {
      spots.forEach((spot) => spot.dispose())
      noise.dispose()
      target?.dispose()
      for (const p of parts) {
        p.geometry.dispose()
        ;(p.material as T.Material).dispose()
      }
    },
  }
}
