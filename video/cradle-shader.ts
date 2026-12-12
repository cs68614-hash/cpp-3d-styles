// Finite ray paths for the optical stage. Work in the display-referred
// palette of the C++ study. Convert to linear only for a Lens intermediate.
export const fragment = `
uniform vec2 viewport,clipRange;
uniform mat3 basis;
uniform float focal,tileSize,polish,eta;
uniform vec3 lightDir,lightColor,zenith,horizon,darkTile,lightTile,gold,chrome,transmission;
uniform vec4 balls[BALLS],pins[PINS],bases[RODS],axes[RODS];
uniform vec4 p0[STORAGE],edge1[STORAGE],edge2[STORAGE];
const int SKY=0,FLOOR=1,SILVER=2,GOLD=3,GLASS=4,WIRE=5,FACE=6;
struct Hit {float t;int kind;vec3 normal;vec3 tint;};
float sat(float x){return clamp(x,0.,1.);}
float bell(float x){return exp(-x*x);}
vec3 skyColor(vec3 d){
  vec3 c=mix(horizon,zenith,smoothstep(0.,.238,d.y));
  c=mix(c,zenith*vec3(.53,.21,.336),smoothstep(.21,.903,d.y));
  float r=length(d-normalize(vec3(.764,.496,1.)));
  c+=vec3(.964,.509,.328)*(.45*bell(6.*r)+1.-smoothstep(.101,.104,r));
  if(d.z<0.&&d.y>.29&&d.y<.761&&abs(d.x)<.37)c+=1.03;
  return c;
}
void sphere(vec4 ball,vec3 o,vec3 d,int kind,inout Hit hit){
  vec3 q=o-ball.xyz;
  float b=dot(q,d),h=b*b-dot(q,q)+ball.w*ball.w;
  if(h<=0.)return;
  float t=-b-sqrt(h);
  if(t>.00027&&t<hit.t)hit=Hit(t,kind,(q+d*t)/ball.w,ball.xyz);
}
Hit nearest(vec3 o,vec3 d){
  Hit hit=Hit(1.e4,SKY,vec3(0.),vec3(0.));
  if(d.y<-.0000001&&o.y>0.)hit=Hit(-o.y/d.y,FLOOR,vec3(0.,1.,0.),vec3(0.));
  for(int i=0;i<BALLS;i++)sphere(balls[i],o,d,i==0?GOLD:(i==BALLS-1?GLASS:SILVER),hit);
  if(o.y>min(balls[0].y,balls[BALLS-1].y)+.5*balls[0].w||d.y>0.){
    for(int i=0;i<PINS;i++)sphere(pins[i],o,d,GOLD,hit);
    for(int i=0;i<RODS;i++){
      vec3 u=axes[i].xyz,q=o-bases[i].xyz;
      float m=dot(d,u),n=dot(q,u);
      float a=1.-m*m,b=dot(d,q)-m*n,c=dot(q,q)-n*n-bases[i].w*bases[i].w;
      float h=b*b-a*c;
      if(a<.000001||h<0.)continue;
      float t=(-b-sqrt(h))/a,along=n+m*t;
      if(t>.00035&&t<hit.t&&along>0.&&along<axes[i].w){
        int type=i>=2*BALLS&&i<2*BALLS+2?SILVER:WIRE;
        hit=Hit(t,type,normalize(q+d*t-u*along),vec3(0.));
      }
    }
  }
  for(int i=0;i<FACES;i++){
    vec3 u=edge1[i].xyz,v=edge2[i].xyz,q=o-p0[i].xyz;
    vec3 p=cross(d,v);
    float det=dot(u,p);
    if(abs(det)<1.e-6)continue;
    float a=dot(q,p)/det;
    if(a<0.||a>1.)continue;
    vec3 s=cross(q,u);
    float b=dot(d,s)/det,t=dot(v,s)/det;
    if(b>=0.&&a+b<=1.&&t>.001&&t<hit.t)
      hit=Hit(t,FACE,normalize(cross(u,v)),vec3(p0[i].w,edge1[i].w,edge2[i].w));
  }
  return hit;
}
vec3 visibility(vec3 p){
  vec3 c=lightColor;
  for(int i=0;i<BALLS;i++){
    vec3 q=balls[i].xyz-p;
    float t=dot(q,lightDir);
    if(t>.0009&&dot(q,q)-t*t<balls[i].w*balls[i].w-.00056){
      if(i!=BALLS-1)return vec3(0.);
      c*=.81*min(vec3(1.),transmission*vec3(1.135,1.15,.9));
    }
  }
  return c;
}
float wave(float a){return 1.-abs(2.*fract(.5*a)-1.);}
float filtered(float x,float r){
  if(r>.83)return 0.;
  r=max(.00052,r);
  return (wave(x+r)-wave(x-r))/(2.*r);
}
// Accumulate radiance along each path. Save the reflected path at the
// first glass crossing and resume it after the transmitted ray terminates.
vec3 trace(vec3 origin,vec3 direction,out float first){
  vec3 o=origin,d=direction,weight=vec3(1.),sum=vec3(0.);
  vec3 altO=vec3(0.),altD=vec3(0.),altW=vec3(0.);
  float width=0.,altWidth=0.;
  int altDepth=0,depth=0;
  first=1.e4;
  for(int path=0;path<2;path++){
    for(int j=0;j<6;j++){
      Hit h=nearest(o,d);
      if(path==0&&j==0)first=h.t;
      if(h.kind==SKY){sum+=weight*skyColor(d);break;}
      vec3 p=o+h.t*d,n=normalize(h.normal);
      if(dot(d,n)>0.)n=-n;
      vec3 bounce=reflect(d,n),offset=p+.0012*n;
      float fresnel=pow(sat(1.+dot(d,n)),5.);
      float diffuse=sat(dot(n,lightDir)),shine=pow(sat(dot(bounce,lightDir)),119.);
      width+=h.t*.209/focal;
      if(h.kind==FLOOR){
        float w=clamp(width*1.18,.0009,2.);
        float check=filtered(p.x/tileSize+.5,w)*filtered(p.z/tileSize+.5,w/max(.045,abs(d.y)));
        vec3 c=mix(darkTile,lightTile,.5+.5*check)*(.224+visibility(p)*.736);
        vec3 g=balls[BALLS-1].xyz;
        if(lightDir.y>.001){
          float dist=length(p-(g-lightDir*g.y/lightDir.y))*.644/balls[0].w;
          c+=lightColor*min(vec3(1.),transmission*vec3(1.135,.72,.81))*(.522*bell((dist-.188)*12.)+.36*bell(dist*4.));
        }
        float haze=smoothstep(17.,94.,h.t);
        float mirror=depth==0&&width<.327?min(1.,polish*(1.+1.142*fresnel)):0.;
        sum+=weight*mix(c*(1.-mirror),vec3(.968,.867,.804),haze);
        if(mirror<=0.)break;
        weight*=mirror*(1.-haze);o=offset;d=bounce;
      }else if(h.kind==FACE){
        vec3 c=h.tint*(.313+.688*diffuse*lightColor)+lightColor*.27*shine;
        sum+=weight*mix(c,vec3(.973,.76,.802),smoothstep(12.,35.,h.t)*.48);
        break;
      }else if(h.kind==WIRE){
        sum+=weight*(vec3(.051,.051,.101)+lightColor*(.32*diffuse+.8*shine));
        break;
      }else{
        sum+=weight*visibility(offset)*1.536*shine;
        if(h.kind==GLASS){
          vec3 inside=refract(d,n,1./eta);
          float chord=-2.*dot(p-h.tint,inside);
          vec3 end=p+chord*inside,exitN=normalize(h.tint-end);
          vec3 leave=refract(inside,exitN,eta);
          float k=.098+.889*fresnel;
          if(path==0&&altDepth==0&&depth<5){
            altDepth=depth+1;altW=weight*k;altO=offset;altD=bounce;altWidth=width*1.253;
          }else sum+=weight*k*skyColor(bounce);
          weight*=1.-k;
          sum+=weight*transmission*vec3(.155,.156,.128)*diffuse;
          weight*=pow(max(vec3(.00001),transmission),vec3(max(chord,0.)));
          width*=1.47;o=end-exitN*.0017;d=leave;
          if(depth>=4){sum+=weight*skyColor(d);break;}
        }else{
          weight*=h.kind==GOLD?gold:chrome;
          sum+=weight*(.022+.043*diffuse);
          weight*=.952;
          width*=1.253;o=offset;d=bounce;
          if(depth>=5){sum+=weight*skyColor(d);break;}
        }
      }
      depth++;
    }
    if(altDepth==0)break;
    o=altO;d=altD;weight=altW;depth=altDepth;width=altWidth;
  }
  return sum;
}
void main(){
  vec2 xy=gl_FragCoord.xy-.5*viewport;
  vec3 c=vec3(0.);
  float z=clipRange.y;
  for(int i=0;i<4;i++){
    vec2 delta=vec2(i%2,i/2)*.5-.25;
    vec3 local=normalize(vec3(xy+delta,-focal));
    vec3 flip=vec3(1.,1.,-1.);
    float t;
    c+=.25*trace(cameraPosition*flip,(basis*local)*flip,t);
    z=min(z,-local.z*t);
  }
  float near=clipRange.x,far=clipRange.y;
  gl_FragDepth=clamp(far/(far-near)*(1.-near/z),0.,1.);
  vec2 uv=xy/viewport;
  c*=1.-.085*dot(uv,uv);
  c=min(c,.84+.16*(1.-exp(-6.25*max(c-.84,vec3(0.)))));
  gl_FragColor=sRGBTransferEOTF(vec4(c,1.));
  #include <colorspace_fragment>
}
`
