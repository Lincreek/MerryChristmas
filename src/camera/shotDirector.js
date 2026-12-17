import * as THREE from 'three';
import {
  CAMERA_CONFIG, FILM, TREE, cascadeY, heroDistance, hash, orbitProgress,
} from '../config.js?v=31';

const { lerp, clamp, degToRad, radToDeg, smootherstep } = THREE.MathUtils;
const cue = FILM.cues;
const star = new THREE.Vector3(0, TREE.starY, 0);
const forward = new THREE.Vector3(0, 0, -1);
const push = 0.52;

// 用真实秒数拟合每个通道的 Hermite 切线。只在该通道换向时归零，防止穿过雪面或越过终点。
function track(keys, entry={}, exit={}) {
  const slopes = keys.map((key, i) => key.map((v, k) => {
    if (i === 0) return entry[k] ?? 0;
    if (i === keys.length - 1) return exit[k] ?? 0;
    const prev = keys[i - 1], next = keys[i + 1];
    const a = (v - prev[k]) / (key[0] - prev[0]);
    const b = (next[k] - v) / (next[0] - key[0]);
    return a * b <= 0 ? 0 : 2 * a * b / (a + b);
  }));
  const values = new Float64Array(keys[0].length - 1);
  return (t) => {
    let i = 0;
    while (i < keys.length - 2 && t > keys[i + 1][0]) i++;
    const a = keys[i], b = keys[i + 1];
    const span = b[0] - a[0];
    const u = clamp((t - a[0]) / span, 0, 1);
    for (let k = 1; k < a.length; k++) {
      values[k - 1] = lerp(a[k], b[k], u * u * (3 - 2 * u)) +
        span * u * (1 - u) * ((1 - u) * slopes[i][k] - u * slopes[i + 1][k]);
    }
    return values;
  };
}

function around(out, angle, radius, y) {
  return out.set(Math.sin(angle) * radius, y, Math.cos(angle) * radius);
}

// 秒、方位角、半径、机位高度、相对偏航、俯仰、垂直视场角。
// 偏航朝彗核的切线方向转，擦镜时从松枝与彗轨之间穿过。
const opening=track([
  [-.5,-419,18,6.65,0,46,53],
  [0,-418,17.6,6,0,35,53],
  [1.2,-416,16.5,4.5,0,8,53],
  [2.6,-413,13.5,1.75,3,1,54],
  [3.25,-426,10,-.2,1,0,55],
  [3.8,-410,8.04,-.97,-1,5,54],
  [4.7,-363,7.67,-.22,2,6,53],
  [5.6,-314,6.75,.6,3,6,54],
  [6.05,-289,4.73,1.08,19,8,61],
  [6.36,-263,2.99,1.58,39,13,68],
  [6.6,-238,2.22,1.94,48,9,72],
  [6.86,-211,3.14,2.16,7,9,68],
  [7.25,-175,5.3,2.46,-6,6,62],
  [7.8,-126,7.85,3.1,1,-2,57],
  [8.56,-67,9.6,3.92,0,-12,84],
  [9.02,-39,9.04,4.25,0,-13,84],
  [9.5,0,6,5.38,0,-7,60],
  [10,36,3.2,6.34,0,-5.36,56]
],{},{1:75,2:0,3:0});
// 撞星两侧共享角速度。短制动段避免长跨度 Hermite 插值在慢动作中反向。
const crown = track([
  [10,3.2,.30,56,36], [10.32,3.30,.31,54.3,49],
  [11.4,4.6,.40,48,66], [12.55,7.2,.45,40,96], [13,6.9,.45,39,96]
],{4:75});
const retreat = track([[13,6.9],[14.2,9],[17.4,6]]);
const plaza = track([
  // 时间、方位、半径、高度、视线偏角、俯仰、视角、目标高度
  [17.4,200,6,0,65,-4,50,0],
  [19.2,228,8.5,-1.2,35,0,55,.5],
  [21,250,13,.4,0,3,52,1.5],
  [22.6,290,16,4.8,0,0,52,2.6],
  [24.4,330,19,8.5,0,0,52,3.4],
  [26.2,354,16.7,3.25,0,0,43,2.44],
  [27.4,360,CAMERA_CONFIG.heroPosZ+push,1.98,0,0,40,2.12],
],{1:104/4.1});
function noise(x) {
  const i=Math.floor(x);
  return 2*lerp(hash(i),hash(i+1),THREE.MathUtils.smoothstep(x-i,0,1))-1;
}

// 对临界阻尼弹簧的脉冲响应采样。预读补偿群延迟，直接跳转和连续播放同帧同构图。
function kernel(omega) {
  const weights=Array.from({length:18},(_,i)=>{
    const x=(i+.5)*.4;
    return {dt:(2-x)/omega,w:x*Math.exp(-x)};
  });
  const sum=weights.reduce((s,a)=>s+a.w,0);
  for(const a of weights)a.w/=sum;
  return weights;
}
const motion=kernel(12), bank=kernel(6);
export function orbitAz(t) {
  if(t<10)return opening(t)[0];
  if(t<=13)return crown(t)[3];
  if(t<17.4)return 96+104*orbitProgress(t,13,17.4,.6,0);
  return plaza(t)[0];
}

export function createShotDirector(camera) {
  const position = new THREE.Vector3();
  const target = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const correction = new THREE.Quaternion();
  // 旋转相机使光核落在指定的屏幕坐标。先应用侧倾，再按实际画幅修正，
  // 这样竖屏不需要拉远整台相机来换取横向空间。
  function frameSubject(x, y) {
    const half = Math.tan(degToRad(camera.fov / 2));
    ray.set(x * half * camera.aspect, y * half, -1).normalize();
    camera.quaternion.multiply(correction.setFromUnitVectors(ray, forward));
  }

  function pose(t) {
    const portrait = 1 - smootherstep(camera.aspect, 0.5, 1.15);
    const finishZ = heroDistance(camera.aspect);
    let fov,x=0,y=0;
    if(t<10){
      const [az,r0,h,yaw,pitch,lens]=opening(t);
      const wide=portrait*smootherstep(t,6.85,8.55)*(1-smootherstep(t,8.55,10));
      const r=r0+.65*wide;
      around(position,degToRad(az),r,h);
      const pan=yaw+portrait*lerp(-20,10,smootherstep(t,.48,2.5))*(1-smootherstep(t,2.6,3.65));
      around(target,degToRad(az-pan),-r,0).add(position);
      target.y=h+r*Math.tan(degToRad(pitch));
      fov=lens+portrait*14*(1-smootherstep(t,3.15,3.8))+17*wide;
    } else if (t < cue.release) {
      const [r,dy,lens,az]=crown(t);
      const reveal=THREE.MathUtils.smoothstep(t,10.4,12.55);
      around(position,degToRad(az),r+portraitPull*reveal,TREE.starY+dy);
      target.copy(star);
      fov=lens;
    } else if (t < cue.cascade[1]) {
      const u=(t-13)/4.4, az=degToRad(orbitAz(t)), front=cascadeY(t);
      const drop=smootherstep(t,13,13.65), turn=smootherstep(t,16.96,17.82);
      const r=retreat(t)[0]+portraitPull*(1-smootherstep(t,13,15.7));
      const high=Math.max(front+1.6,TREE.starY+.2);
      const h=lerp(TREE.starY+.45,lerp(high,front+1.6,smootherstep(t,14.2,15.5)),drop);
      around(position,az,r,h);
      fov=lerp(39,42+8*u,drop);
      const distance=r-.4*drop;
      const subjectY=lerp(TREE.starY,front-.2,drop);
      // 为星尖保留上边距，直到瀑布前沿成为唯一主体。
      const subjectPitch=Math.atan2(subjectY-h,distance);
      const safePitch=Math.atan2(TREE.starY+.68-h,r)-degToRad(fov*.44);
      const pitch=lerp(Math.max(subjectPitch,safePitch),subjectPitch,smootherstep(t,14.5,15.4));
      around(target,az+degToRad(65*turn),-distance,0).add(position);
      target.y=h+distance*Math.tan(lerp(pitch,degToRad(-4),turn));
      x=.06*drop*(1-turn);
      y=-.04*drop*(1-turn);
    } else if(t<cue.heroArrive) {
      const [az,r0,h,yaw,pitch,lens,ty]=plaza(t);
      const settle=smootherstep(t,24.4,27.4);
      const r=r0+(finishZ-CAMERA_CONFIG.heroPosZ)*settle;
      around(position,degToRad(az),r,h);
      around(target,degToRad(az+yaw*smootherstep(t,16.96,17.82)),-r,0).add(position);
      target.y=lerp(h+r*Math.tan(degToRad(pitch)),ty,smootherstep(t,20.3,21));
      target.z+=.5*settle;
      const zoomFov=radToDeg(2*Math.atan(15.25*Math.tan(degToRad(26))/Math.hypot(r,h-ty)));
      fov=lerp(lens,zoomFov,smootherstep(t,22.2,22.65)*(1-settle));
      y=-.16*smootherstep(t,21,22.6)*(1-settle);
    } else {
      const u=smootherstep(t,cue.heroArrive,FILM.duration);
      position.set(0,lerp(1.98,1.85,u),finishZ+push*(1-u));
      target.copy(CAMERA_CONFIG.heroTarget);
      fov=CAMERA_CONFIG.heroFov;
    }
    return [fov,x,y];
  }

  // 对快速转弯预先做加速度限制。投影到等时距二阶差分约束后，
  // 三次 B 样条的加速度是相邻差分的凸组合，不会在关键帧处产生尖峰。
  let aspect=0,rail=[],portraitPull=0;
  function buildRail(){
    aspect=camera.aspect;
    portraitPull=Math.max(0,2.62/(aspect*Math.tan(degToRad(20)))-7.2);
    // 每秒五个控制点，首尾各留四个点供弹簧和样条采样。
    rail=Array.from({length:5*FILM.duration+9},(_,i)=>{
      pose((i-4)/5);
      return position.clone();
    });
    const delta=new THREE.Vector3();
    for(let pass=0;pass<1400;pass++){
      let excess=0;
      for(let i=1;i<rail.length-1;i++){
        delta.addVectors(rail[i-1],rail[i+1]).addScaledVector(rail[i],-2);
        const len=delta.length();
        const limit=i>=41 && i<=56 ? .88 : i>=57 && i<=86 ? .62 : .26;
        if(len<=limit)continue;
        excess=Math.max(excess,len-limit);
        delta.multiplyScalar((1-limit/len)/6);
        rail[i-1].sub(delta);
        rail[i].addScaledVector(delta,2);
        rail[i+1].sub(delta);
      }
      // 固定擦镜和撞星锚点，预留样条平滑引起的少量半径损失。
      around(rail[37],degToRad(-231),3.42,1.92);
      around(rail[54],degToRad(40),3.08,TREE.starY+.34);
      around(rail[91],degToRad(200),6,0);
      if(excess<.0001)break;
    }
  }
  function sampleRail(t,out){
    const i=Math.floor(t*5)+4,u=t*5+4-i,v=1-u;
    out.copy(rail[i-1]).multiplyScalar(v**3/6)
      .addScaledVector(rail[i],(4-6*u*u+3*u**3)/6)
      .addScaledVector(rail[i+1],(4-6*v*v+3*v**3)/6)
      .addScaledVector(rail[i+2],u**3/6);
  }
  const eye=new THREE.Vector3(), aim=new THREE.Vector3();
  return (t,clock,pointer)=>{
    if(aspect!==camera.aspect)buildRail();
    eye.setScalar(0); aim.setScalar(0);
    let fov=0,x=0,y=0,roll=0;
    for(const {dt,w} of motion){
      const a=pose(clamp(t+dt,-.5,FILM.duration));
      sampleRail(t+dt,position);
      eye.addScaledVector(position,w);
      aim.addScaledVector(target,w);
      fov+=a[0]*w; x+=a[1]*w; y+=a[2]*w;
    }
    for(const {dt,w} of bank){
      const rate=(orbitAz(t+dt+.01)-orbitAz(t+dt-.01))*50;
      roll+=w*clamp(-.09*rate,-4,4);
    }
    const settle = smootherstep(t,cue.heroArrive,cue.heroArrive+1);
    const trauma = (start,amount)=> t<start ? 0 : Math.max(0,amount-1.6*(t-start));
    const shake=Math.max(trauma(10,.45)*smootherstep(t,10,10.04),trauma(13,.75)*smootherstep(t,13,13.04))**2;
    const jitter=i=>shake*(noise(7.3*t+i)+.55*noise(11.1*t+i+52));
    camera.position.copy(eye);
    camera.position.y+=pointer.y*.08*settle+.004*jitter(1);
    camera.position.x+=pointer.x*.15*settle;
    aim.x+=pointer.x*.065*settle;
    camera.lookAt(aim);
    camera.rotateZ(degToRad(roll+1.35*jitter(5)));
    camera.rotateY(.015*jitter(12));
    camera.fov=fov+(t>=13?7*Math.exp(-(t-13)/.25):0);
    camera.updateProjectionMatrix();
    if (x || y) frameSubject(x, y);
    camera.updateMatrixWorld();
    return eye.distanceTo(aim);
  };
}
