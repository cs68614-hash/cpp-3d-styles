// These operations run in linear light. Grain is added after display encoding.
// The depth buffer is camera space. Reconstruct positions for short-range
// occlusion instead of darkening every high-contrast edge in the color buffer.
export const optics = `
 uniform vec4 finish;
 uniform float occlusion,grainFrame;
 uniform vec4 fogLayer;
 uniform vec2 fogMotion;
 uniform vec3 topSky,lowSky;
 uniform bool fillSky,filmCurve;
 float linearZ(vec2 p){
   return 1./mix(1./nearFar.x,1./nearFar.y,texture2D(depthTex,p).x);
 }
 vec3 viewPoint(vec2 uv){
   return (unproject*vec4(uv*2.-1.,1.,1.)).xyz*linearZ(uv);
 }
 float contact(vec2 p,vec3 pos){
   vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
   float radius=clamp(-pos.z*.032,.09,1.6);
   float size=clamp(radius/(-2.*pos.z*unproject[1].y),.008,.105);
   float sum=0.;
   vec2 dir=vec2(.7071,.7071);
   for(int i=0;i<18;i++){
     float d=(float(i)+1.)/18.;
     dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
     vec2 uv=p+dir*size*d*d*vec2(pixel.x/pixel.y,1.);
     vec3 v=viewPoint(uv)-pos;
     float range=max(.00001,length(v));
     sum+=max(0.,dot(n,v)/range-.12)*(1.-smoothstep(radius*.13,radius,range));
   }
   return 1.-occlusion*clamp(sum*.22,0.,.91);
 }
 // A broad and a tight lobe. Sample the prefiltered radiance pyramid,
 // thresholding on radiance instead of on sRGB channel values.
 vec3 halation(vec2 uv){
   vec3 b=vec3(0.);
   vec2 dir=vec2(1.,0.);
   float base=log2(max(1.,1./(pixel.y*360.)));
   for(int j=0;j<12;j++){
     dir=mat2(-.73737,.67549,-.67549,-.73737)*dir;
     float level=base+1.+float(j%4);
     vec3 v=textureLod(colorTex,uv+dir*exp2(level)*pixel*.92,level).rgb;
     float l=dot(v,vec3(.2126,.7152,.0722));
     b+=min(vec3(8.),v)*smoothstep(.31,1.18,l);
   }
   return b/12.;
 }
 vec3 filmic(vec3 c){
   vec3 x=max(vec3(0.),c);
   return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);
 }
 float hashMist(vec2 p){
   vec3 p3=fract(vec3(p.xyx)*.1031);
   p3+=dot(p3,p3.yzx+33.33);
   return fract((p3.x+p3.y)*p3.z);
 }
 float fogNoise(vec2 p){
   vec2 i=floor(p),t=fract(p);
   t=t*t*(3.-2.*t);
   return mix(mix(hashMist(i),hashMist(i+vec2(1,0)),t.x),mix(hashMist(i+vec2(0,1)),hashMist(i+1.),t.x),t.y);
 }
 float groundMist(vec3 dir,float depth){
   vec3 eye=eyeToWorld[3].xyz;
   float height=fogMotion.x;
   float limit=min(depth,300.);
   float extinction=0.;
   // Quadratic spacing concentrates the samples near the camera.
   for(int j=0;j<16;j++){
     float s=(float(j)+.5)/16.;
     vec3 p=eye+dir*(limit*s*s);
     vec2 q=(p.xz-vec2(weatherTime*fogMotion.y,0.))/max(1.,height*3.);
     float fine=1.-smoothstep(.25,1.8,limit*s/height/24.);
     float dust=.65*fogNoise(q)+.35*mix(.5,fogNoise(q*3.+.035*weatherTime),fine);
     dust=mix(.5,dust,1.-smoothstep(1.,3.,limit*s/height/24.));
     float cloud=exp(-max(0.,p.y)/height)*smoothstep(.18,.78,dust);
     extinction+=cloud*(2.*limit*s/16.);
   }
   return 1.-exp(-fogLayer.a*extinction);
 }
`
export const compose = `
  vec3 view=viewPoint(vUv);
  vec3 direction=normalize(mat3(eyeToWorld)*view);
  if(fillSky){
    vec3 sky=mix(lowSky,topSky,smoothstep(.0,.4,direction.y));
    c.rgb+=sky*(1.-c.a);
    c.a=1.;
  }
  if(occlusion>0.){
    float ao=contact(vUv,view);
    if(-view.z<nearFar.y*.99)c.rgb*=ao;
  }
  if(fogLayer.a>0.){
    float fog=groundMist(direction,length(view));
    c=mix(c,vec4(fogLayer.rgb,1.),fog);
  }
  if(finish.y>0.){
    vec3 b=halation(vUv)*finish.y;
    c.rgb+=b;
    c.a=max(c.a,min(1.,max(b.r,max(b.b,b.g))));
  }
`
