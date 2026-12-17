import * as THREE from 'three';
import { FILM, TREE, cascadeTime, hash, isCompact, worldTime } from '../config.js?v=31';

const { starBurst, release } = FILM.cues;
const frozenAge = worldTime(release) - worldTime(starBurst);
export const K = 6;
const gravity = 1.6;
const armSpeed = 16.5;
export function shellRadius(age) {
  return 14 * (1 - (1 - THREE.MathUtils.clamp(age / .45, 0, 1)) ** 3);
}
const tau = Math.PI * 2;

// 当初速度背向灯泡时，直落的三次曲线会在顶点形成尖角。
// 初始化时按 60 Hz 检查切线，优先保留外侧进场，只为急弯选择侧向控制柄。
function landingControl(v,target,land,tree,kind) {
  const dir=v.clone().normalize(),go=Math.max(release,land-1.1),span=land-go;
  const drag=(1-Math.exp(-K*frozenAge))/K;
  const p=v.clone().multiplyScalar(drag);
  // 轮廓与星芒仅受阻尼，落点计算和 GPU 采样使用相同的起点。
  if(kind!==0) p.y-=gravity*(frozenAge-drag)/K;
  p.multiplyScalar(.9).addScaledVector(dir,.15*(1-Math.exp(-4*(go-release))));
  p.y+=TREE.starY;
  const b=dir.clone().multiplyScalar(.55);
  b.y+=.09;
  const end=target.clone().sub(p);
  const radial=target.clone().setY(0).normalize();
  const c=end.clone().addScaledVector(radial,tree?1.1:.4);
  c.y+=.9;
  const prev=new THREE.Vector3(),vel=new THREE.Vector3();
  function quality(control) {
    prev.copy(b).normalize();
    let worst=1;
    const pos=new THREE.Vector3(),last=new THREE.Vector3();
    for(let i=1;i<=Math.ceil(span*60);i++){
      const s=Math.min(1,i/(span*60))**(span<.55?1.35:2),q=1-s;
      pos.copy(b).multiplyScalar(3*s*q*q).addScaledVector(control,3*q*s*s).addScaledVector(end,s*s*s);
      vel.subVectors(pos,last).normalize();
      last.copy(pos);
      worst=Math.min(worst,prev.dot(vel));
      prev.copy(vel);
    }
    return worst;
  }
  const threshold=Math.cos(24*Math.PI/180);
  let best=quality(c);
  if(best<threshold){
    const axis=b.clone().normalize();
    const side=end.clone().addScaledVector(axis,-axis.dot(end)).normalize();
    const trial=new THREE.Vector3();
    for(const offset of [.25,.5,.85,1.2,1.6,2.1,3]){
      trial.copy(end).multiplyScalar(.5).addScaledVector(side,offset);
      const score=quality(trial);
      if(score>best){c.copy(trial);best=score;}
      if(best>=threshold)break;
    }
    if(best<threshold){
      // 极靠近树顶的灯泡飞行时间很短，沿侧向绕开速度为零的拐点。
      for(const shift of [.5,1,1.6,2.2,3,4]){
        for(const offset of [.5,1,1.5,2,3]){
          trial.copy(end).multiplyScalar(.55).addScaledVector(side,offset).addScaledVector(axis,shift);
          const score=quality(trial);
          if(score>best){c.copy(trial);best=score;}
        }
        if(best>=threshold)break;
      }
    }
  }
  return {point:c.add(p),score:best};
}

// 一次生成全部初值。按高度打散灯号，紧凑屏也能覆盖树顶和底层。
export function crownSeeds(bulbs, count) {
  const data = [];
  const normal = new THREE.Vector3(Math.sin(TREE.starYaw),0,Math.cos(TREE.starYaw));
  const right = new THREE.Vector3(normal.z,0,-normal.x);
  const vertices = Array.from({length:10}, (_, i) => {
    const a = Math.PI/2 + i*tau/10;
    return right.clone().multiplyScalar(Math.cos(a)).setY(Math.sin(a))
      .multiplyScalar(i%2 ? .382 : 1);
  });
  let hits = 0;
  for (let i=0; i<count; i++) {
    const random = k => hash(16*i+k);
    const j = i % 20;
    // 每 20 颗中 9 颗勾边、3 颗沿星芒，其余分别为球壳、内核和冰晶。
    const block = Math.floor(i/20);
    const kind = j<12 ? 0 : j<15 ? 1 : j<18 ? 2 : 3;
    const v = new THREE.Vector3();
    if (kind===0) {
      if (j<9) {
        // 十条边等长，每条边按弧长分层采样。
        const edge = (block*9+j+random(0))*10/(count*.45);
        const k = Math.floor(edge);
        v.lerpVectors(vertices[k],vertices[(k+1)%10],edge-k)
          .multiplyScalar(armSpeed*(.97+.06*random(1)));
      } else {
        const ray = block*3+j-9;
        const s = (Math.floor(ray/5)+random(0))/Math.ceil((count*.15-ray%5)/5);
        v.copy(vertices[2*(ray%5)]).multiplyScalar(armSpeed*(.15+.85*s));
      }
      v.addScaledVector(normal,(2*random(2)-1)*.08*K/.865);
    } else {
      const index = kind===1 ? block*3+j-12 : block*2+j-18;
      const y = kind===2 ? 2*random(1)-1 : 1-2*(index+.5)/(count*(kind===1 ? .15 : .1));
      const a = (kind===2 ? random(2)*tau : index*2.39996323) + .052*(2*random(3)-1);
      const r = Math.sqrt(1-y*y);
      v.set(r*Math.sin(a),y,r*Math.cos(a)).multiplyScalar(
        kind===1 ? 4+2.5*random(4) : kind===2 ? 1.5+2*random(4) : 5+1.5*random(4));
    }
    const tree = kind===0 || (kind===1 && i%2===0);
    const target = new THREE.Vector3();
    let land;
    if (tree) {
      const n = Math.floor(hits++ * Math.max(1,bulbs.count/(count*.675))) * 137 % bulbs.count;
      target.fromArray(bulbs.instanceMatrix.array,16*n+12);
      const scale = 1+.06/Math.hypot(target.x,target.z);
      target.x *= scale;
      target.z *= scale;
      land = cascadeTime(target.y);
    } else {
      const a = tau*random(5), r = 2.8+3.2*random(6);
      target.set(r*Math.cos(a),TREE.baseY+.025,r*Math.sin(a));
      land = 14.2+3.2*random(7);
    }
    data.push({kind,v,target,land,tree,control:landingControl(v,target,land,tree,kind),seed:random(8)});
  }
  // 交换同类落点，保持每盏灯的击中时刻和总粒子数不变。
  const limit=Math.cos(24.5*Math.PI/180);
  for(const [i,a] of data.entries()){
    if(a.kind===3 || a.control.score>=limit)continue;
    for(let j=1;j<160;j++){
      const b=data[(i+j*173)%count];
      if(b.tree!==a.tree || b.kind===3)continue;
      const ca=landingControl(a.v,b.target,b.land,a.tree,a.kind);
      if(ca.score<limit)continue;
      const cb=landingControl(b.v,a.target,a.land,b.tree,b.kind);
      if(cb.score<limit)continue;
      [a.target,b.target]=[b.target,a.target];
      [a.land,b.land]=[b.land,a.land];
      a.control=ca;
      b.control=cb;
      break;
    }
  }
  for(const particle of data)particle.control=particle.control.point;
  return data;
}

function geometry(bulbs,count) {
  const quad = new THREE.PlaneGeometry();
  const geo = new THREE.InstancedBufferGeometry();
  geo.index = quad.index;
  geo.setAttribute('position',quad.attributes.position);
  geo.instanceCount = count;
  const seeds = crownSeeds(bulbs,count);
  function attr(name,size,fn) {
    geo.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(seeds.flatMap(fn)),size));
  }
  attr('aKind',1,p=>p.kind);
  attr('aVelocity',3,p=>p.v.toArray());
  attr('aTarget',3,p=>p.target.toArray());
  attr('aControl',3,p=>p.control.toArray());
  attr('aMeta',3,p=>[p.land,+p.tree,p.seed]);
  // 雪面按落点查询击中时间，避免每个像素遍历全部金雨。
  const map = new Float32Array(256*256*4);
  for (const {kind,target,land,tree} of seeds) {
    if (kind===3 || tree) continue;
    const x=Math.floor((target.x+8)*16), z=Math.floor((target.z+8)*16);
    for(let dx=-2;dx<=2;dx++) for(let dz=-2;dz<=2;dz++)
      map.set([target.x,target.z,land,1],4*((z+dz)*256+x+dx));
  }
  const rain = new THREE.DataTexture(map,256,256,THREE.RGBAFormat,THREE.FloatType);
  rain.needsUpdate = true;
  return {geo,rain};
}

const vertexShader = /* glsl */ `
  attribute vec3 aVelocity, aTarget, aMeta, aControl;
  attribute float aKind;
  uniform float film, age, priorAge, clock, dpr;
  uniform vec2 resolution;
  varying vec2 point;
  varying vec3 tint;
  const vec3 S = vec3(0.,${TREE.starY},0.);
  vec3 burst(float t) {
    const float k=${K.toFixed(1)};
    float d=(1.-exp(-k*t))/k;
    float g=aKind==0. ? 0. : ${gravity};
    return aVelocity*d-vec3(0.,g*(t-d)/k,0.);
  }
  vec3 samplePath(float t,float story) {
    if(t<13.) return S+burst(story)*(1.-.1*smoothstep(12.55,13.,t));
    vec3 dir=normalize(aVelocity);
    vec3 p=S+.9*burst(${frozenAge});
    if(aKind>2.5) return p+dir*(t-13.)*1.4;
    float go=max(13.,aMeta.x-1.1);
    vec3 radial=normalize(vec3(aTarget.x,0.,aTarget.z));
    float s=clamp((t-go)/(aMeta.x-go),0.,1.);
    s=(aMeta.x-go<.55)?pow(s,1.35):s*s;
    float q=1.-s;
    // 外漂在出发时平滑刹住，保留偏移作为曲线起点，避免跳回星心。
    float wait=max(.001,go-13.);
    p+=dir*.15*(1.-exp(-4.*wait))*smoothstep(13.,13.+wait,t);
    vec3 b=p+dir*.55+vec3(0.,.09,0.);
    vec3 c=aControl;
    return q*q*q*p+3.*q*s*(q*b+s*c)+s*s*s*aTarget
      +(1.-aMeta.y)*radial*.2*smoothstep(0.,.35,t-aMeta.x);
  }
  void main(){
    float dt=film-aMeta.x;
    float chargeUp=smoothstep(12.55,13.,film)*(1.-smoothstep(13.,13.4,film));
    float fade=aKind>2.5 ? 1.-smoothstep(13.,13.6,film) : 1.-smoothstep(0.,mix(.35,.6,aMeta.y),dt);
    if(fade<=0.) { gl_Position=vec4(2.,2.,2.,1.);return; }
    vec4 p=projectionMatrix*viewMatrix*vec4(samplePath(film,age),1.);
    vec4 old=projectionMatrix*viewMatrix*vec4(samplePath(film-1./60.,priorAge),1.);
    vec2 delta=.5*resolution*(p.xy/max(.01,p.w)-old.xy/max(.01,old.w));
    float speed=length(delta);
    vec2 axis=speed>.001 ? delta/speed : vec2(1.,0.);
    float flash=step(0.,dt)*aMeta.y*exp(-max(dt,0.)/.18);
    float size=mix(2.2,4.,aMeta.z)*(aKind==2.?.64:1.);
    size=min(9.,size*dpr*(1.+flash)) * mix(fade,1.,aMeta.y);
    // 起爆时压短高速粒子的曝光，防止重叠的尾迹淹没星心。
    float shutter=smoothstep(.03,.14,age);
    size*=mix(.45,1.,shutter);
    float span=clamp(speed*mix(.12,1.,shutter),size,resolution.y*.06);
    p.xy+=2.*p.w/resolution*(axis*(position.x*span-.5*(span-size))+vec2(-axis.y,axis.x)*position.y*size);
    gl_Position=p;
    point=position.xy*2.;
    vec3 white=vec3(1.8+.4*smoothstep(.06,.1,age)+.8*smoothstep(.1,.33,age));
    vec3 gold=mix(white,vec3(2.6,1.7,.6),smoothstep(.33,.55,age));
    tint=mix(gold,vec3(2.,.7,.15),smoothstep(.33,2.4,age));
    if(aKind>2.5) tint=vec3(1.6,2.2,3.)*(.94+.06*sin(clock*12.+aMeta.z*40.));
    else if(age>.22 && aMeta.z<.3) tint*=.44+1.35*step(.82,fract(aMeta.z*17.+clock*9.));
    if(aKind==1.) tint*=1.-.55*smoothstep(11.,11.4,film)*(1.-smoothstep(12.98,13.3,film));
    fade*=smoothstep(0.,.06,age);
    float flight=smoothstep(0.,.22,film-max(13.,aMeta.x-1.1));
    tint*=mix(aKind==2.?.25:.72,1.65,flight);
    tint=mix(tint,vec3(4.),flash)*fade*(1.+.8*chargeUp);
  }
`;

export function createCrownCascade(bulbs) {
  const group=new THREE.Group();
  const uniforms={film:{value:0},age:{value:0},priorAge:{value:0},clock:{value:0},dpr:{value:1},resolution:{value:new THREE.Vector2()}};
  const additive={transparent:true,depthWrite:false,blending:THREE.AdditiveBlending};
  let compact=isCompact(innerWidth,innerHeight);
  const initial=geometry(bulbs,compact?720:1400);
  const rain={value:initial.rain};
  const sparks=new THREE.Mesh(initial.geo,new THREE.ShaderMaterial({
    ...additive, uniforms,vertexShader,
    fragmentShader:`varying vec2 point; varying vec3 tint;
      void main(){ gl_FragColor=vec4(tint,1.-smoothstep(.02,1.,dot(point,point))); }`
  }));
  sparks.frustumCulled=false;
  const shell=new THREE.Mesh(new THREE.SphereGeometry(1,56,32),new THREE.ShaderMaterial({
    ...additive,side:THREE.BackSide,uniforms:{film:uniforms.film},
    vertexShader:`varying vec3 n,v;
      void main(){ vec4 p=modelViewMatrix*vec4(position,1.); n=normalMatrix*normal; v=-p.xyz; gl_Position=projectionMatrix*p; }`,
    fragmentShader:`uniform float film; varying vec3 n,v;
      void main(){float f=1.-abs(dot(normalize(n),normalize(v)));float k=1.-(film-13.)/.45;
        gl_FragColor=vec4(1.2,.95,.6,.18*pow(max(f,0.),6.)*k*k);}`
  }));
  shell.position.y=TREE.starY;
  group.add(sparks,shell);
  function update(t,sceneTime,age,aspect,h,dpr) {
    sparks.visible=t>=starBurst && t<17.85;
    shell.visible=t>release && t<release+.45;
    if(!sparks.visible)return;
    if(compact!==isCompact(h*aspect,h)){
      compact=!compact;
      const next=geometry(bulbs,compact?720:1400);
      sparks.geometry.dispose();
      rain.value.dispose();
      sparks.geometry=next.geo;
      rain.value=next.rain;
    }
    shell.scale.setScalar(shellRadius(t-release));
    uniforms.film.value=t;
    uniforms.age.value=age;
    uniforms.priorAge.value=Math.max(0,worldTime(t-1/60)-starBurst);
    uniforms.clock.value=sceneTime;
    uniforms.resolution.value.set(h*aspect*dpr,h*dpr);
    uniforms.dpr.value=dpr;
  }
  return {group,update,rain};
}
