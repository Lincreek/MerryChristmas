import * as THREE from 'three';

export const ASSET_CONFIG = {
  externalTreeGLB: null,
  externalGiftsGLB: null,
  externalHDRI: null,

  balloonFontTTF: './assets/fonts/LilitaOne-Regular.ttf',
  scriptFontTTF: './assets/fonts/GreatVibes-Regular.ttf',
  fallbackTypefaceJSON: './assets/fonts/helvetiker_bold.typeface.json',
};

export const SCENE_ANCHORS = {
  textFocusTarget: new THREE.Vector3(0, 2.05, 1.65),
  treeCenter: new THREE.Vector3(0, -1.85, 0.0),
  groundY: -1.85,
};

/** 树体共享几何常量（场景、彗星、运镜、烟花统一基准） */
export const TREE = {
  baseY: -1.85,
  height: 7.55,
  starYaw: THREE.MathUtils.degToRad(96),
  starY: -1.85 + 7.55 + 0.34, // +6.04
};

// 让树顶星和火花共用同一个平面。只在镜头离开树顶时调整朝向。
export function topperYaw(t) {
  const { smootherstep } = THREE.MathUtils;
  return TREE.starYaw * smootherstep(t, 3.4, 6.8) * (1 - smootherstep(t, 15.1, 20.1));
}

/** 影片秒数。轨迹、运镜、点灯和音效共享这些节拍。 */
export const FILM = {
  duration: 36.0,
  bulletScale: 0.06,
  cues: {
    meteorAppear: 0,
    meteorStart: 0.45,
    spiralStart: 3.8,
    spiralTop: 10.0,
    starBurst: 10.0,       // 彗核撞击星冠，晶屑与星芒散开
    inhale: [9.86, 10],
    bulletIn: [10.10, 10.30],
    holdView: 12.55,
    charge: [12.55, 13],
    bulletOut: [12.98, 13.12],
    release: 13,
    cascade: [13, 17.4],
    plazaRing: [17.4, 21],
    auroraBloom: 21,
    heroArrive: 27.4,
    ribbonUnwind: [26.8, 28.8],
    stardustFormStart: 27.2,
    letterSolidStart: 29.45,
    letterSolidStep: 0.125,
    neonWrite: [31.85, 34.35],
    fireworksStart: 24.40,
    finale: 34.6,
  },
};

// 以树为轴，+Z 朝向终幕镜头。弯道的外侧给镜头留出空间。
const lowY = TREE.baseY + 1.16;
export const COMET_PATH = {
  turns: 1.32,
  endAngle: THREE.MathUtils.degToRad(58),
  baseRadius: 3.18,
  topRadius: 0.86,
  y0: lowY,
  rise: TREE.starY - lowY,
  entryRate: 0.86,
  trail: 0.21,
};

export function cometHeight(u) {
  const t = THREE.MathUtils.clamp(u, 0, 1);
  // 在树腰加速，靠近星冠前收住，再冲过最后一段。
  return t * THREE.MathUtils.lerp(COMET_PATH.entryRate, 1, t)
    - 0.032 * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t)
    - 0.010 * THREE.MathUtils.smootherstep(t, 0.74, 0.91) * (1 - THREE.MathUtils.smootherstep(t, 0.91, 1));
}

export function cometAngle(h) {
  return COMET_PATH.endAngle - (1.0 - h) * COMET_PATH.turns * Math.PI * 2.0;
}

export function cometRadius(h) {
  const crown = 1 - THREE.MathUtils.smootherstep(h, 0.87, 1);
  return (1 - Math.min(h, 1)) * COMET_PATH.baseRadius + COMET_PATH.topRadius * crown;
}

export function cometPosition(h, out = new THREE.Vector3()) {
  const hc = THREE.MathUtils.clamp(h, 0, 1);
  const a = cometAngle(hc);
  const r = cometRadius(hc);
  // 绕树速度独立于升高速度。弧底先横掠，再逐渐向上抬起。
  const lift = hc * (1 - Math.max(0, 1 - hc / 0.105) ** 2);
  return out.set(Math.sin(a) * r, COMET_PATH.y0 + lift * COMET_PATH.rise, Math.cos(a) * r);
}

const { meteorStart, spiralStart, spiralTop } = FILM.cues;
const bendStart = 2.65;
const glideTime = bendStart - meteorStart;
const bendTime = spiralStart - bendStart;
const lowPoint = cometPosition(0);
const radial = new THREE.Vector3(Math.sin(cometAngle(0)), 0, Math.cos(cometAngle(0)));
const tangent = new THREE.Vector3(radial.z, 0, -radial.x);
function localVector(outward, up, along) {
  return radial.clone().multiplyScalar(outward).addScaledVector(tangent, along).setY(up);
}

// 两段贝塞尔的控制柄按真实秒数换算，入弯和出弯都与下一段共享速度向量。
const bend = lowPoint.clone().add(localVector(-1.3, 2.85, 4.1));
const glideVelocity = localVector(0.30, -3.2, -2.3);
const phaseRate = COMET_PATH.entryRate / (spiralTop - spiralStart);
export const orbitRate = COMET_PATH.turns * Math.PI * 2 * phaseRate;
const exitVelocity = localVector(-COMET_PATH.baseRadius * phaseRate, 0, cometRadius(0) * orbitRate);
const glide = new THREE.CubicBezierCurve3(
  lowPoint.clone().add(localVector(-10, 24, -15)),
  lowPoint.clone().add(localVector(-6.5, 15, -8.8)),
  bend.clone().addScaledVector(glideVelocity, -glideTime / 3),
  bend
);
const swoop = new THREE.CubicBezierCurve3(
  bend,
  bend.clone().addScaledVector(glideVelocity, bendTime / 3),
  lowPoint.clone().addScaledVector(exitVelocity, -bendTime / 3),
  lowPoint
);

// 用滑翔起点的速度和加速度向前延伸，保持交接处的二阶连续性。
const entryVelocity = glide.v1.clone().sub(glide.v0).multiplyScalar(3 / glideTime);
const entryAcceleration = glide.v0.clone().addScaledVector(glide.v1, -2)
  .add(glide.v2).multiplyScalar(6 / glideTime ** 2);
// 镜头下摇比外推段的降落更快。抬高并左移入场弧线，光核、尾迹和星尘共用。
const entryArc = new THREE.Vector3(-3.7, 6.8, 0.3);

export function getMeteorPosition(t, out) {
  if (t < meteorStart) {
    const dt = t - meteorStart;
    const u = (t - FILM.cues.meteorAppear) / (meteorStart - FILM.cues.meteorAppear);
    // 三重零点让额外偏移、速度和加速度在滑翔起点一起归零。
    const weight = (1 - u) ** 3 * (1 + 2 * u + 2 * u * u);
    return out.copy(glide.v0).addScaledVector(entryVelocity, dt)
      .addScaledVector(entryAcceleration, 0.5 * dt * dt)
      .addScaledVector(entryArc, weight);
  }
  if (t < bendStart) return glide.getPoint((t - meteorStart) / glideTime, out);
  if (t < spiralStart) return swoop.getPoint((t - bendStart) / bendTime, out);
  return cometPosition(cometHeight((t - spiralStart) / (spiralTop - spiralStart)), out);
}

export const HERO_GIFT = { x: 0.48, z: 2.66, height: 0.38, width: 0.44 };
export const giftBaseOffset = 0.095;
export const bowScaleFor = width => Math.min(1.15, width * 1.7);
export const knotHeight = 0.068;
// 对平滑速度曲线积分。加速、制动时长可独立调整，中段保持匀速。
export function orbitProgress(t, start, end, rampIn, rampOut) {
  const elapsed = THREE.MathUtils.clamp(t - start, 0, end - start);
  const distance = end - start - 0.5 * (rampIn + rampOut);
  const remaining = end - start - elapsed;
  if (elapsed < rampIn) {
    const u = elapsed / rampIn;
    return rampIn * u ** 3 * (1 - 0.5 * u) / distance;
  }
  if (remaining < rampOut) {
    const u = remaining / rampOut;
    return 1 - rampOut * u ** 3 * (1 - 0.5 * u) / distance;
  }
  return (elapsed - rampIn * 0.5) / distance;
}

const { clamp } = THREE.MathUtils;
const { cues, bulletScale } = FILM;
// smoothstep 的积分。自动播放、倒拖和直接跳转使用同一时刻的火花位置。
function easedSeconds(t, [a, b]) {
  const u = clamp((t - a) / (b - a), 0, 1);
  return (b - a) * u ** 3 * (1 - 0.5 * u) + Math.max(0, t - b);
}

export function worldTime(t) {
  return t - (1 - bulletScale) * (easedSeconds(t, cues.bulletIn) - easedSeconds(t, cues.bulletOut));
}

export const isCompact = (w,h) => w < 720 || (h < 600 && window.matchMedia('(pointer: coarse)').matches);
export function cascadeY(t) {
  const [start,end] = cues.cascade;
  return THREE.MathUtils.lerp(TREE.baseY + 0.25, TREE.starY, (1-clamp((t-start)/(end-start),0,1)) ** 1.7);
}
export function cascadeTime(y) {
  const [start,end] = cues.cascade;
  return end - (end-start)*clamp((y-TREE.baseY-0.25)/(TREE.starY-TREE.baseY-0.25),0,1) ** (1/1.7);
}
export function hash(i) {
  let x = Math.imul(i + 1, 0x9e3779b1);
  x = Math.imul(x ^ (x >>> 16), 0x21f0aaad);
  x = Math.imul(x ^ (x >>> 15), 0x735a2d97);
  return ((x ^ (x >>> 15)) >>> 0) / 4294967296;
}

export function plazaRadius(t) {
  const [start,end]=cues.plazaRing;
  return t<start ? -10 : 44.5-42*Math.max(0,(end-t)/(end-start))**2.2;
}
// 绽放时刻、相机右向偏移、高度、树后距离
export const fireworks = [
  [24.4,0,9.45,20],[24.9,-9,7.8,18],[25.3,9,8.5,17],[25.6,-7.4,6.65,12],[26,7.6,6.85,12]
];

export const CAMERA_CONFIG = {
  near: 0.065,
  far: 165,
  heroFov: 40,
  heroPosZ: 14.55,
  heroTarget: new THREE.Vector3(0, 2.12, 0.5),
};

// 按星冠与树身取景，窄屏可以裁掉外围礼物。文字根据同一距离单独适配。
export function heroDistance(aspect) {
  const halfTan = Math.tan(THREE.MathUtils.degToRad(CAMERA_CONFIG.heroFov * 0.5));
  const portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.45, 0.95);
  return Math.max(CAMERA_CONFIG.heroPosZ + 3.15 * portrait, 1.1 + 2.65 / (Math.max(aspect, 0.36) * halfTan));
}

export const BALLOON_PBR_CONFIG = {
  color: 0xd51b32,
  metalness: 0.36,
  roughness: 0.37,
  clearcoat: 0.24,
  clearcoatRoughness: 0.38,
  ior: 1.46,
  reflectivity: 0.47,
  envMapIntensity: 0.75,
  iridescence: 0.02,
  iridescenceIOR: 1.34,
};

export const POST_CONFIG = {
  bloom: {
    baseStrength: 0.50,
    blastStrength: 1.50,
    textStrength: 0.32,
    radius: 0.52,
    threshold: 0.92,
  },
};
