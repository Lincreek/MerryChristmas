import { createCrownCascade, shellRadius } from './crownCascade.js?v=31';
import { orbitAz } from '../camera/shotDirector.js?v=31';
import * as THREE from 'three';
import {
  hash, plazaRadius, fireworks, CAMERA_CONFIG, COMET_PATH, FILM, SCENE_ANCHORS, TREE,
  cometHeight, cometPosition, getMeteorPosition, heroDistance, HERO_GIFT, cascadeY, topperYaw, giftBaseOffset, bowScaleFor, knotHeight,
} from '../config.js?v=31';

/**
 * 程序化绘制 1024x1024 超精细“分叉云杉松针簇”与“颗粒绒雪簇”透明贴图
 * 彻底取代低模几何圆锥，让近景特写呈现数十万根根分明的自然松针毛刺与蓬松积雪边缘。
 */
function createPineAndSnowTextures() {
  // 1. 高清分叉松针枝簇贴图
  const pineCanvas = document.createElement('canvas');
  pineCanvas.width = 512;
  pineCanvas.height = 512;
  const pCtx = pineCanvas.getContext('2d');
  pCtx.clearRect(0, 0, 512, 512);

  // 绘制单根带松针的分叉小枝 (起点 sx,sy -> 角度 angle, 长度 len)
  const drawNeedleTwig = (sx, sy, angle, len, needleLen, density) => {
    const ex = sx + Math.cos(angle) * len;
    const ey = sy + Math.sin(angle) * len;

    // 深墨绿细枝干（彻底消除未亮灯近景时的黑棕色横木板条纹）
    pCtx.strokeStyle = '#051d10';
    pCtx.lineWidth = 2.1;
    pCtx.lineCap = 'round';
    pCtx.beginPath();
    pCtx.moveTo(sx, sy);
    pCtx.lineTo(ex, ey);
    pCtx.stroke();

    // 两侧密集放射状细松针
    for (let i = 0; i < density; i++) {
      const t = i / (density - 1);
      const bx = sx + (ex - sx) * t;
      const by = sy + (ey - sy) * t;
      const taper = (1.0 - t * 0.48) * (0.78 + 0.35 * Math.sin(i * 7.3));

      for (const side of [-1, 1]) {
        const spread = side * (0.42 + 0.24 * Math.sin(i * 3.7 + side));
        const nAngle = angle + spread;
        const nLen = needleLen * taper;

        const nx = bx + Math.cos(nAngle) * nLen;
        const ny = by + Math.sin(nAngle) * nLen;

        const grad = pCtx.createLinearGradient(bx, by, nx, ny);
        grad.addColorStop(0.0, '#021209');
        grad.addColorStop(0.55, i % 2 === 0 ? '#09321b' : '#0d3f23');
        grad.addColorStop(1.0, i % 3 === 0 ? '#1e643c' : '#144c2c');

        pCtx.strokeStyle = grad;
        pCtx.lineWidth = 2.6;
        pCtx.beginPath();
        pCtx.moveTo(bx, by);
        pCtx.lineTo(nx, ny);
        pCtx.stroke();
      }
    }
  };

  // 从底部中心 (256, 490) 向上方扇形分叉出 5 簇加密主副松枝，形成饱满细腻的羽状针叶簇
  drawNeedleTwig(256, 488, -Math.PI * 0.5 - 0.56, 295, 64, 58);
  drawNeedleTwig(256, 488, -Math.PI * 0.5 + 0.56, 295, 64, 58);
  drawNeedleTwig(256, 475, -Math.PI * 0.5 - 0.29, 365, 70, 68);
  drawNeedleTwig(256, 475, -Math.PI * 0.5 + 0.29, 365, 70, 68);
  drawNeedleTwig(256, 492, -Math.PI * 0.5, 425, 74, 78);

  const pineTex = new THREE.CanvasTexture(pineCanvas);
  pineTex.colorSpace = THREE.SRGBColorSpace;
  pineTex.anisotropy = 4;

  // 2. 蓬松颗粒感绒雪贴图（堆积在松针外梢）
  const snowCanvas = document.createElement('canvas');
  snowCanvas.width = 256;
  snowCanvas.height = 256;
  const sCtx = snowCanvas.getContext('2d');
  sCtx.clearRect(0, 0, 256, 256);

  // 随机团簇状绒雪颗粒，边缘带有松针缝隙感而非死板几何边
  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 145; i++) {
    const t = rand();
    const spreadX = (rand() - 0.5) * (55 + t * 145);
    const cx = 128 + spreadX;
    const cy = 205 - t * 155 + (rand() - 0.5) * 22;
    const rad = 8 + rand() * 20 * (1.0 - Math.abs(spreadX) / 120);

    const g = sCtx.createRadialGradient(cx, cy - rad * 0.2, rad * 0.1, cx, cy, rad);
    g.addColorStop(0.0, 'rgba(242, 248, 255, 0.98)');
    g.addColorStop(0.68, 'rgba(205, 220, 242, 0.92)');
    g.addColorStop(1.0, 'rgba(180, 200, 230, 0.0)');
    sCtx.fillStyle = g;
    sCtx.beginPath();
    sCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    sCtx.fill();
  }

  const snowTex = new THREE.CanvasTexture(snowCanvas);
  snowTex.colorSpace = THREE.SRGBColorSpace;
  snowTex.anisotropy = 4;

  return { pineTex, snowTex };
}

/**
 * 构造立体交叉微拱松枝簇几何体（双曲面交叉仅 8 三角面，任何角度观看均立体蓬松不扁平）
 */
function createCrossedBoughGeometry() {
  const makeWing = (tiltZ, bendY) => {
    const g = new THREE.PlaneGeometry(0.86, 1.05, 2, 3);
    // 将根部锚定在原点 (0,0,0)，枝叶沿 +Z 朝树外自然伸展并微垂
    g.rotateX(-Math.PI * 0.5);
    g.translate(0, 0, 0.525);

    const pos = g.attributes.position;
    const norm = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);

      const zRatio = z / 1.05;
      // 随向外延伸自然重力微垂弧度 + 横向拱起体积感
      y -= zRatio * zRatio * bendY - Math.cos((x / 0.43) * Math.PI * 0.5) * 0.06;

      // 绕 Z 轴交叉旋转，消除单平面侧视纸片感
      const cosT = Math.cos(tiltZ);
      const sinT = Math.sin(tiltZ);
      const rx = x * cosT - y * sinT;
      const ry = x * sinT + y * cosT;
      pos.setXYZ(i, rx, ry, z);

      // 球面化植被法线 (Foliage Spherical Normals)：让光线柔和包裹整簇松针，杜绝硬切面黑块
      const nx = rx * 0.55;
      const ny = 0.78;
      const nz = 0.35 + zRatio * 0.45;
      const len = Math.hypot(nx, ny, nz);
      norm.setXYZ(i, nx / len, ny / len, nz / len);
    }
    return g;
  };

  const w1 = makeWing(0.42, 0.22);
  const w2 = makeWing(-0.42, 0.20);

  // 合并双翼为单一超轻量 BufferGeometry
  const merged = new THREE.BufferGeometry();
  const count1 = w1.attributes.position.count;
  const count2 = w2.attributes.position.count;

  const mergeAttr = (name, itemSize) => {
    const a1 = w1.attributes[name].array;
    const a2 = w2.attributes[name].array;
    const out = new Float32Array(a1.length + a2.length);
    out.set(a1, 0);
    out.set(a2, a1.length);
    merged.setAttribute(name, new THREE.BufferAttribute(out, itemSize));
  };

  mergeAttr('position', 3);
  mergeAttr('normal', 3);
  mergeAttr('uv', 2);

  const idx1 = w1.index.array;
  const idx2 = w2.index.array;
  const indices = new Uint16Array(idx1.length + idx2.length);
  indices.set(idx1, 0);
  for (let i = 0; i < idx2.length; i++) {
    indices[idx1.length + i] = idx2[i] + count1;
  }
  merged.setIndex(new THREE.BufferAttribute(indices, 1));

  w1.dispose();
  w2.dispose();
  return merged;
}

/**
 * 构建高精度覆雪松针圣诞树 + 开场螺旋点灯流光 + 双螺旋星尘金丝带 + 树顶宽银幕拉丝炫光
 */
export function createChristmasPlazaScene(scene) {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'ChristmasPlazaRoot';
  scene.add(rootGroup);

  const groundY = SCENE_ANCHORS.groundY;

  // ==========================================
  // 1. 夜景层次感积雪广场地形 + 冰晶微闪 + 远端无痕极夜消融着色器
  // ==========================================
  const radialGroundGeo = new THREE.RingGeometry(0.01, 82, 120, 72);
  radialGroundGeo.rotateX(-Math.PI * 0.5);

  const gPos = radialGroundGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const x = gPos.getX(i);
    const z = gPos.getZ(i);
    const r = Math.hypot(x, z);
    const angle = Math.atan2(z, x);

    const giftDrift =
      Math.exp(-Math.pow((r - 2.5) / 1.18, 2.0)) *
      (0.16 + 0.07 * Math.sin(angle * 7.0 + r * 2.2));
    const ripples =
      Math.sin(x * 0.72 + z * 0.52) * 0.042 +
      Math.cos(x * 1.5 - z * 1.2) * 0.022 * smoothstepJS(1.8, 6.5, r);
    const horizonBank = Math.exp(-Math.pow((r - 21.0) / 4.5, 2.0)) * 0.48;

    gPos.setY(i, groundY + giftDrift + ripples + horizonBank);
  }
  radialGroundGeo.computeVertexNormals();

  const snowMat = new THREE.MeshStandardMaterial({
    color: 0x62738c,
    roughness: 0.62,
    metalness: 0.08,
    envMapIntensity: 0.55,
  });

  const groundUniforms = {
    uTime: { value: 0 },
    uIgnite: { value: 0 },
    uMeteorPos: { value: new THREE.Vector3() },
    uRingR: { value: -1 },
    uBlastAge: { value: -1.0 },
    uHorizonSkyCol: { value: new THREE.Color(0x0b162c) },
  };

  snowMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = groundUniforms.uTime;
    shader.uniforms.uIgnite = groundUniforms.uIgnite;
    shader.uniforms.uMeteorPos=groundUniforms.uMeteorPos;
    shader.uniforms.uRingR = groundUniforms.uRingR;
    shader.uniforms.uRain = crown.rain;
    shader.uniforms.uBlastAge = groundUniforms.uBlastAge;
    shader.uniforms.uHorizonSkyCol = groundUniforms.uHorizonSkyCol;

    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSnowWorldPos;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvSnowWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         varying vec3 vSnowWorldPos;
         uniform float uTime;
         uniform float uIgnite;
         uniform vec3 uMeteorPos;
         uniform float uBlastAge,uRingR;
         uniform sampler2D uRain;
         uniform vec3 uHorizonSkyCol;
         float snowHash(vec2 p) {
           return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
         }`
      )
      .replace(
        '#include <dithering_fragment>',
        `
         float rDist = length(vSnowWorldPos.xz);
         gl_FragColor.rgb *= mix(1.04, 0.28, smoothstep(3.4, 24.0, rDist));

         // 树底暖金反射光池 + 远景 360° 街灯暖光雪地光晕
         float treeWarmPool = exp(-rDist * rDist * 0.055) * (0.15 + 0.85 * uIgnite);
         gl_FragColor.rgb += vec3(0.28, 0.19, 0.08) * treeWarmPool * 0.42;
         float lampRingDistance = (rDist - 24.2) / 3.2;
         float diff=rDist-uRingR;
         float band=exp(-diff*diff/.3025);
         float edge=exp(-(diff-.25)*(diff-.25)/.0144);
         float afterglow=.25*(1.-smoothstep(-6.,0.,diff))*exp(-max(0.,uBlastAge-5.)*.24);
         gl_FragColor.rgb+=vec3(2.4,1.6,.7)*band+vec3(3.,2.8,2.4)*edge+vec3(.72,.36,.11)*afterglow;
         float lampRingPool = exp(-lampRingDistance * lampRingDistance) * (1.-smoothstep(-.5,.5,diff));
         gl_FragColor.rgb += vec3(0.26, 0.18, 0.08) * lampRingPool * 0.30;

         if(uBlastAge>1.2 && uBlastAge<4.8 && rDist<6.25){
           vec4 hit=texture2D(uRain,vSnowWorldPos.xz/16.+.5);
           float dt=uBlastAge+13.-hit.z;
           vec2 d=vSnowWorldPos.xz-hit.xy;
           gl_FragColor.rgb+=vec3(3.,1.8,.55)*hit.w*step(0.,dt)*exp(-max(dt,0.)*12.-dot(d,d)*180.);
         }
         // 微晶只在格点中心反光，避免低机位看到整块方格。远处按像素覆盖率淡出。
         vec3 viewDirW = normalize(cameraPosition - vSnowWorldPos);
         vec2 crystal = vSnowWorldPos.xz * 20.0;
         vec2 cell = floor(crystal);
         float seed = snowHash(cell);
         vec2 local = fract(crystal) - 0.5;
         float sparkle = exp(-dot(local, local) * 58.0) * smoothstep(0.90, 0.99, seed);
         float proximity=length(vSnowWorldPos-uMeteorPos);
         sparkle*=1.+8.*exp(-proximity*proximity*.18);
         float twinkle = smoothstep(0.28, 1.0, sin(uTime * 1.6 + 171.0 * seed + dot(viewDirW.xz, vec2(9.0, 13.0))));
         float coverage = 1.0 - smoothstep(0.35, 1.5, length(fwidth(crystal)));
         gl_FragColor.rgb += mix(vec3(0.42, 0.59, 0.85), vec3(0.9, 0.58, 0.26), treeWarmPool)
           * sparkle * twinkle * coverage * (1.+3.*band);

         // 远端地平线无痕消融 (Horizon Melt)：平滑融入冬夜暮蓝天际底色 (0x0b162c)，彻底消除明暗黑带与硬切线！
         float horizonMelt = smoothstep(20.0, 58.0, rDist);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizonSkyCol, horizonMelt);
         #include <dithering_fragment>`
      );
  };

  const snowGround = new THREE.Mesh(radialGroundGeo, snowMat);
  snowGround.receiveShadow = true;
  rootGroup.add(snowGround);

  // 远景冬夜地面低空薄雾环（彻底柔化地平线硬切边，让 360° 街灯与迷你树浮现于梦幻冬雾之中）
  const mistRing = createWinterGroundMist(groundY);
  rootGroup.add(mistRing.mesh);

  // ==========================================
  // 2. 高精度万级真实松针枝簇覆雪圣诞树
  // ==========================================
  const proceduralTreeGroup = new THREE.Group();
  proceduralTreeGroup.name = 'ProceduralChristmasTree';
  rootGroup.add(proceduralTreeGroup);

  const treeBaseY = groundY;
  const treeHeight = 7.55;

  // 2.1 深棕色写实树干
  const trunkMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.10, 0.42, treeHeight * 0.92, 12),
    new THREE.MeshStandardMaterial({ color: 0x22140d, roughness: 0.95 })
  );
  trunkMesh.position.y = treeBaseY + treeHeight * 0.46;
  trunkMesh.castShadow = true;
  proceduralTreeGroup.add(trunkMesh);

  // 树芯次表面暖光点光源（随开场点灯渐亮）
  const innerLightLow = new THREE.PointLight(0xffad48, 0.0, 8.2, 1.7);
  innerLightLow.position.set(0, treeBaseY + 1.9, 0.65);
  proceduralTreeGroup.add(innerLightLow);

  const innerLightHigh = new THREE.PointLight(0xffc76b, 0.0, 7.2, 1.7);
  innerLightHigh.position.set(0, treeBaseY + 4.4, 0.45);
  proceduralTreeGroup.add(innerLightHigh);

  // 2.2 构建 4800 簇交叉分叉松针枝条 + 2400 簇颗粒绒雪（等效数十万根细密松针，仅 2 次 DrawCall）
  const { pineTex, snowTex } = createPineAndSnowTextures();
  const boughGeo = createCrossedBoughGeometry();

  const snowFlockGeo = new THREE.PlaneGeometry(0.76, 0.78, 2, 2);
  snowFlockGeo.rotateX(-Math.PI * 0.5);
  snowFlockGeo.translate(0, 0.075, 0.56);

  const pineMat = new THREE.MeshStandardMaterial({
    map: pineTex,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.32,
  });

  // 注入松针边缘暖光透射 (Subsurface Warm Scatter)，让树内串灯透过细密针叶泛出温暖金绿光晕
  const treeShaderUniforms = {
    uShellRadius: { value: -1 },
    uIgniteHeight: { value: treeBaseY - 1.0 },
  };

  pineMat.onBeforeCompile = (shader) => {
    shader.uniforms.uShellRadius = treeShaderUniforms.uShellRadius;
    shader.uniforms.uIgniteHeight = treeShaderUniforms.uIgniteHeight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vPineWPos;`)
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>\nvPineWPos = worldPosition.xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vPineWPos;\nuniform float uIgniteHeight, uShellRadius;`
      )
      .replace(
        '#include <dithering_fragment>',
        `
         float litMask = 1.0 - smoothstep(uIgniteHeight - 0.5, uIgniteHeight + 0.35, vPineWPos.y);
         // 仅在树芯最深处散发克制的暖金透射微光，彻底保留外层北欧云杉丝绒深翠绿质感！
         float coreProx = exp(-length(vPineWPos.xz) * 1.48);
         gl_FragColor.rgb += vec3(0.085, 0.056, 0.014) * coreProx * litMask;
         float shell = abs(length(vPineWPos-vec3(0.,6.04,0.))-uShellRadius);
         gl_FragColor.rgb += vec3(2.4,1.65,.65)*(1.-smoothstep(.02,.4,shell))*step(0.,uShellRadius);
         #include <dithering_fragment>`
      );
  };

  const snowFlockMat = new THREE.MeshStandardMaterial({
    map: snowTex,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    color: 0xe6f0ff,
    roughness: 0.68,
    metalness: 0.04,
    envMapIntensity: 0.48,
  });

  const frondCount = 4800;
  const snowCount = 2200;
  const pineInst = new THREE.InstancedMesh(boughGeo, pineMat, frondCount);
  const snowInst = new THREE.InstancedMesh(snowFlockGeo, snowMatForBranches(snowFlockMat), snowCount);
  pineInst.castShadow = true;
  pineInst.receiveShadow = true;
  snowInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const lookPt = new THREE.Vector3();
  const branchTips = [];

  // 采用真实北欧云杉的“28 层自然轮生枝盘 (Natural Branch Whorls) + 随机参差外梢”分布，彻底消除机械螺旋纹
  let seed = 4201;
  const nextRand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  let snowIdx = 0;
  const pineColor = new THREE.Color();

  for (let i = 0; i < frondCount; i++) {
    // 偏向中下层更丰满茂密
    const u = Math.pow(i / (frondCount - 1), 0.76);
    // 吸附到 28 个自然树冠分枝层，同时保留层间参差感
    const whorl = Math.floor(u * 28.0);
    const whorlFrac = u * 28.0 - whorl;
    const y = treeBaseY + 0.28 + u * (treeHeight - 0.38) + (nextRand() - 0.5) * 0.14;

    // 真实云杉波浪裙摆外轮廓：每隔一层有长主枝伸出，形成自然锯齿松林轮廓
    const mainBoughReach = 0.84 + 0.24 * Math.cos(whorlFrac * Math.PI * 2.0);
    const irregularReach = 0.88 + 0.26 * nextRand();
    const maxRadius = ((1.0 - u) * 2.65 + 0.05) * mainBoughReach * irregularReach;

    // 从内层树芯填充到外层树梢
    const shell = 0.22 + 0.78 * Math.pow(nextRand(), 0.58);
    const r = maxRadius * shell;
    const theta = nextRand() * Math.PI * 2.0;

    const dirX = Math.cos(theta);
    const dirZ = Math.sin(theta);
    const px = dirX * r * 0.68;
    const pz = dirZ * r * 0.68;

    const boughScale = (1.0 - u * 0.68) * (0.72 + 0.48 * nextRand());
    const droop = (0.16 + (1.0 - u) * 0.28) * (0.6 + 0.6 * shell);
    const scaleZ = boughScale * (0.95 + shell * 0.42);

    dummy.position.set(px, y, pz);
    lookPt.set(px + dirX * 1.4, y - droop, pz + dirZ * 1.4);
    dummy.lookAt(lookPt);
    dummy.rotateZ((nextRand() - 0.5) * 0.48);
    dummy.scale.set(boughScale * 1.12, boughScale * 0.95, scaleZ);
    dummy.updateMatrix();
    pineInst.setMatrixAt(i, dummy.matrix);

    // 为每簇松针赋予深邃丝绒翠绿层次（深蓝松底色 + 鲜活新梢翠绿，彻底杜绝发黄发灰）
    const shade = 0.72 + 0.42 * shell * (0.82 + 0.36 * nextRand());
    pineColor.setRGB(0.62 * shade, 1.05 * shade, 0.78 * shade);
    pineInst.setColorAt(i, pineColor);

    // 在外圈松枝上方铺设蓬松颗粒积雪簇
    if (shell > 0.66 && snowIdx < snowCount && nextRand() > 0.22) {
      dummy.scale.set(
        boughScale * (0.85 + 0.3 * nextRand()),
        boughScale * 0.85,
        boughScale * (0.82 + 0.35 * shell)
      );
      dummy.updateMatrix();
      snowInst.setMatrixAt(snowIdx++, dummy.matrix);
    }

    // 锚定到真实可见松针尖端 (0.85 * scaleZ，避开画布边缘透明留白)，防止侧面轮廓挂饰悬空飘在空气里！
    if (shell > 0.82 && u > 0.04 && u < 0.95) {
      const dirNorm = Math.hypot(1.4, droop);
      const tipReach = 0.85 * scaleZ;
      branchTips.push({
        x: px + (dirX * 1.4 / dirNorm) * tipReach,
        y: y - (droop / dirNorm) * tipReach,
        z: pz + (dirZ * 1.4 / dirNorm) * tipReach,
        dirX,
        dirZ,
        u,
        theta,
      });
    }
  }

  // 隐藏未用满的雪簇槽位
  for (let k = snowIdx; k < snowCount; k++) {
    dummy.scale.setScalar(0.0001);
    dummy.updateMatrix();
    snowInst.setMatrixAt(k, dummy.matrix);
  }

  // 下行近景中树枝重叠最密，先只写可见针叶和积雪深度，让背面跳过 PBR 光照。
  const foliageDepth = [pineInst,snowInst].map(mesh => {
    const {map,alphaTest,side}=mesh.material;
    const material=new THREE.MeshDepthMaterial({map,alphaTest,side,colorWrite:false});
    const depth=new THREE.InstancedMesh(mesh.geometry,material,mesh.count);
    depth.instanceMatrix=mesh.instanceMatrix;
    depth.renderOrder=-5;
    proceduralTreeGroup.add(depth);
    return depth;
  });
  proceduralTreeGroup.add(pineInst);
  proceduralTreeGroup.add(snowInst);

  // 按树高划分 18 个分层桶，确保树顶 35% 区域与中下层同样匀称美观，且留出松枝呼吸间隙不显杂乱拥挤
  const tierCount = 18;
  const tierBuckets = Array.from({ length: tierCount }, () => []);
  for (const tip of branchTips) {
    const bIdx = Math.min(tierCount - 1, Math.floor(((tip.u - 0.04) / 0.91) * tierCount));
    tierBuckets[bIdx].push(tip);
  }

  const pickStratifiedTips = (targetCount, salt = 0) => {
    const picked = [];
    for (let b = 0; b < tierCount; b++) {
      const bucket = tierBuckets[b];
      if (!bucket.length) continue;
      // 底层略多、顶层保证保底挂饰数量，整体疏密有致
      const tierFrac = b / (tierCount - 1);
      const weight = 1.35 - tierFrac * 0.72;
      const quota = Math.max(3, Math.round((targetCount / tierCount) * weight));
      const step = Math.max(1, Math.floor(bucket.length / quota));
      for (let k = 0; k < quota && k < bucket.length; k++) {
        picked.push(bucket[(k * step + salt * 7 + b * 3) % bucket.length]);
      }
    }
    return picked;
  };

  // 树冠最顶端内芯承托（下沉隐藏进顶层真实松针簇内，近景绝不露出光滑几何圆锥尖！）
  const apexSpire = new THREE.Mesh(
    new THREE.ConeGeometry(0.18, 0.58, 12),
    new THREE.MeshStandardMaterial({ color: 0x092414, roughness: 0.92 })
  );
  apexSpire.position.set(0, treeBaseY + treeHeight - 0.30, 0);
  proceduralTreeGroup.add(apexSpire);

  // 2.3 分层疏密有致的圣诞装饰群（固定厘米级径向外移 +14cm，让顶部狭窄树冠的彩球同样清晰露出）
  const baubleTips = pickStratifiedTips(270, 1);
  const baubleGeo = new THREE.SphereGeometry(0.122, 16, 16);
  const baubleMat = new THREE.MeshPhysicalMaterial({
    metalness: 0.68,
    roughness: 0.18,
    clearcoat: 0.85,
    clearcoatRoughness: 0.08,
    envMapIntensity: 1.65,
    emissive: new THREE.Color(0x221208),
    emissiveIntensity: 0.48,
  });
  const baubleInst = new THREE.InstancedMesh(baubleGeo, baubleMat, baubleTips.length);
  const palette = [
    new THREE.Color(0xe00e24),
    new THREE.Color(0xf7c25c),
    new THREE.Color(0xe8eef8),
    new THREE.Color(0xc90c1e),
    new THREE.Color(0xffd584),
    new THREE.Color(0x288549),
  ];

  baubleTips.forEach((tip, i) => {
    const sizeVar = 0.78 + ((i * 0.37) % 0.45);
    const scale = (1.0 - tip.u * 0.30) * sizeVar;
    // 克制径向外移 (3.5~7cm) + 自然重力垂挂，既露出树冠又不脱离松枝悬空穿帮
    const radialPush = 0.035 + tip.u * 0.035;
    dummy.position.set(
      tip.x + tip.dirX * radialPush,
      tip.y - 0.072 * scale,
      tip.z + tip.dirZ * radialPush
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    baubleInst.setMatrixAt(i, dummy.matrix);
    baubleInst.setColorAt(i, palette[i % palette.length]);
  });
  proceduralTreeGroup.add(baubleInst);

  // 轻盈精致的银白毛绒拉花彩带与均匀分层的拐杖糖/金星坠饰
  proceduralTreeGroup.add(createSilverTinselGarlands(treeBaseY, treeHeight));
  proceduralTreeGroup.add(
    createCandyCanesAndGoldDrops(pickStratifiedTips(64, 5), pickStratifiedTips(64, 11))
  );

  // 2.4 480 颗暖金发光串灯（疏密得当，自下而上完整覆盖树冠表层）
  const fairyCount = 480;
  const fairyGeo = new THREE.PlaneGeometry(1, 1);
  const fairyHeights = new Float32Array(fairyCount);

  const fairyMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIgniteHeight: treeShaderUniforms.uIgniteHeight,
      uDim: { value: 1 },
      uAge: groundUniforms.uBlastAge,
      uWaterfallY: { value: 20.0 },
      uTextFade: { value: 0.0 },
      uScreenHeight: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aBulbY;
      attribute float aPhase;
      uniform float uTime;
      uniform float uIgniteHeight;
      uniform float uWaterfallY, uDim, uAge;
      uniform float uScreenHeight;
      uniform float uTextFade;
      varying vec2 vPoint;
      varying vec3 vGlow, vLampColor;

      void main() {
        float lit = 1.0 - smoothstep(uIgniteHeight - 0.35, uIgniteHeight + 0.07, aBulbY);
        float hitAge = uAge - 4.4 * (1. - pow(clamp((aBulbY + 1.6) / 7.64, 0., 1.),1./1.7));
        float swept = step(uWaterfallY,aBulbY);
        float wave = swept*exp(-max(hitAge,0.)/.18);
        vLampColor = mix(vec3(1.4,1.7,2.2)*.25,vec3(2.2,1.55,.7),swept);
        vLampColor = mix(vLampColor,vec3(4.),wave);
        float twinkle = 0.78 + 0.22 * sin(uTime * 2.3 + aPhase);
        float behindText = smoothstep(-0.1, 0.76, aBulbY) * (1.0 - smoothstep(3.36, 4.2, aBulbY));
        vec4 mv = modelViewMatrix * instanceMatrix[3];
        float depth = max(0.1, -mv.z);
        float distant = smoothstep(2.0, 9.0, depth);
        float pixel = 2.0 * depth / (projectionMatrix[1][1] * uScreenHeight);
        float span = clamp(0.24 * instanceMatrix[0].x / pixel, 14.0, 61.0);
        mv.xy += position.xy * pixel * span * (1.0 + wave * 0.36);
        vPoint = uv * 2.0 - 1.0;
        vGlow = vec3(lit * uDim * twinkle * (1.0 - uTextFade * behindText * 0.84), wave, distant);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vPoint;
      varying vec3 vGlow, vLampColor;
      void main() {
        float r2 = dot(vPoint, vPoint);
        if (vGlow.x < 0.01 || r2 > 1.0) discard;
        float heart = exp(-r2 * mix(103.0, 52.0, vGlow.z));
        float aura = exp(-r2 * 10.5) * 0.19 + exp(-r2 * 4.8) * 0.032;
        gl_FragColor = vec4(vLampColor * (heart + .5*aura) * (.78+.32*vGlow.z),vGlow.x);
      }
    `,
  });

  const aPhases = new Float32Array(fairyCount);
  const fairyInst = new THREE.InstancedMesh(fairyGeo, fairyMat, fairyCount);

  for (let i = 0; i < fairyCount; i++) {
    const u = i / (fairyCount - 1);
    const t = Math.pow(u, 0.82);
    const y = treeBaseY + 0.42 + t * (treeHeight - 0.62);
    // 匹配新松针簇真实外轮廓半径 (~3.05m)，让暖金灯串铺在松枝外梢表面而非深埋树心
    const maxR = (1.0 - t) * 3.02 + 0.12;
    const spiralTheta = u * Math.PI * 30.0 + Math.sin(i * 1.9) * 0.35;
    const depthJitter = 0.88 + 0.16 * ((i * 0.47) % 1.0);

    dummy.position.set(
      Math.cos(spiralTheta) * maxR * depthJitter,
      y,
      Math.sin(spiralTheta) * maxR * depthJitter
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1.05 + 0.52 * ((i * 0.73) % 1.0));
    dummy.updateMatrix();
    fairyInst.setMatrixAt(i, dummy.matrix);

    fairyHeights[i] = y;
    aPhases[i] = i * 1.37;
  }
  fairyGeo.setAttribute('aBulbY', new THREE.InstancedBufferAttribute(fairyHeights, 1));
  fairyGeo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(aPhases, 1));
  proceduralTreeGroup.add(fairyInst);

  // 2.5 真粒子流星 + 同步坐标系星河彗星漩涡 + 双螺旋丝带 + 先爆再冻树顶星火花 + 树后 GPU 烟花
  const ribbonSystem = createSpiralingAuroraRibbons(treeBaseY, treeHeight);
  proceduralTreeGroup.add(ribbonSystem.group);
  const cometFlight = createCometFlight();
  proceduralTreeGroup.add(cometFlight.group);

  const starY = TREE.starY;
  const crown = createCrownCascade(fairyInst);
  proceduralTreeGroup.add(crown.group);

  const gpuFireworks = createGPUFireworks(groundY);
  rootGroup.add(gpuFireworks.points);

  // 2.6 树顶十棱立体切面香槟钻星 —— 克制平涂自发光、凸显棱面菲涅尔与金属明暗折角，绝不烧成惨白光斑！
  const starGeo = createFacetedStarGeometry(0.58, 0.235, 0.23);
  const starMat = new THREE.MeshPhysicalMaterial({
    color: 0xffd97d,
    emissive: new THREE.Color(0xffb845),
    emissiveIntensity: 0.12,
    roughness: 0.30,
    metalness: 0.68,
    clearcoat: 0.46,
    clearcoatRoughness: 0.23,
    flatShading: true,
    envMapIntensity: 1.25,
  });
  const topperStar = new THREE.Mesh(starGeo, starMat);
  topperStar.position.set(0, starY, 0);
  proceduralTreeGroup.add(topperStar);

  // 专属斜前微侧雕塑光，任何环绕角度都让五角星十个切面明暗分明如切割黄钻
  const starSculptLight = new THREE.PointLight(0xfff1d6, 2.2, 3.2, 1.5);
  starSculptLight.position.set(0.85, starY + 0.55, 1.15);
  proceduralTreeGroup.add(starSculptLight);

  const starStem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.028, 0.052, 0.54, 10),
    new THREE.MeshStandardMaterial({ color: 0xd9b25f, metalness: 0.88, roughness: 0.22 })
  );
  starStem.position.set(0, starY - 0.42, 0);
  proceduralTreeGroup.add(starStem);

  const anamorphicFlare = createAnamorphicFlareMesh();
  anamorphicFlare.position.set(0, starY, 0);
  proceduralTreeGroup.add(anamorphicFlare);

  const starCrownHalo = createStarCrownHaloMesh();
  starCrownHalo.position.set(0, starY, 0);
  proceduralTreeGroup.add(starCrownHalo);

  const starPointLight = new THREE.PointLight(0xffe2a1, 0.0, 9.0, 1.7);
  starPointLight.position.set(0, starY, 0.25);
  proceduralTreeGroup.add(starPointLight);

  // ==========================================
  // 3. InstancedMesh 360° 礼盒群 + 远景 360° 欧式街灯小树（零对象丢失，DrawCall 降低 95%）
  // ==========================================
  const proceduralGiftsGroup = createWrappedGiftCluster(groundY);
  rootGroup.add(proceduralGiftsGroup);

  const horizonGroup = createHorizonPlazaBackdrop(groundY, groundUniforms);
  rootGroup.add(horizonGroup);

  /**
   * 逐帧更新：统一由主电影时钟 filmTime 与子弹时间缩放后的 sceneTime 驱动全场景特效
   */
  const lightFront = new THREE.Vector3();
  const update = ({
    sceneTime = 0, filmTime = 0, igniteProgress = 1.0, scrollProgress = 0.0,
    blastImpact = 0.0, burstAge = 0.0, camera, pixelRatio = 1, viewportHeight = window.innerHeight,
  }) => {
    for (const mesh of foliageDepth) mesh.visible=filmTime>=13.4 && filmTime<17.4;
    const hComet = cometHeight(igniteProgress);
    // 串灯沿光核经过的高度点亮，避免一排亮灯抢在彗星前面。
    cometPosition(hComet, lightFront);
    const warmUp = smoothstepJS(3.8,4.14,filmTime);
    if(filmTime>=.45 && filmTime<10)getMeteorPosition(filmTime,groundUniforms.uMeteorPos.value);
    else groundUniforms.uMeteorPos.value.setScalar(-100);
    treeShaderUniforms.uIgniteHeight.value = THREE.MathUtils.lerp(treeBaseY - 0.5, lightFront.y - 0.08, warmUp);
    fairyMat.uniforms.uTime.value = sceneTime;
    fairyMat.uniforms.uScreenHeight.value = viewportHeight;
    const textFade = smoothstepJS(FILM.cues.stardustFormStart - 0.25, FILM.cues.stardustFormStart + 1.3, filmTime);
    fairyMat.uniforms.uTextFade.value = textFade;
    const { release, charge, inhale, starBurst } = FILM.cues;
    const breath = filmTime >= inhale[0] && filmTime < inhale[1] ? 1 : 0;
    treeShaderUniforms.uShellRadius.value = filmTime > release ? shellRadius(filmTime-release) : -1;
    const energy = smoothstepJS(...charge, filmTime) * (1 - smoothstepJS(release, release + 0.3, filmTime));
    groundUniforms.uRingR.value = plazaRadius(filmTime);
    groundUniforms.uTime.value = sceneTime;
    groundUniforms.uIgnite.value = smoothstepJS(0.05, 0.92, igniteProgress);
    groundUniforms.uBlastAge.value = filmTime - release;
    mistRing.update(sceneTime, smoothstepJS(0.15, 0.95, igniteProgress));
    fairyMat.uniforms.uDim.value = 1 - breath * .35;
    fairyMat.uniforms.uWaterfallY.value = cascadeY(filmTime);

    // 树芯暖光适度克制，令树冠保持深邃翠绿与金灯高对比珠宝质感
    const coreFactor = smoothstepJS(0.08, 0.85, igniteProgress);
    const warmBoost = 1.0 + smoothstepJS(FILM.cues.release - 0.2, FILM.cues.release + 0.8, filmTime) * 0.22;
    innerLightLow.intensity = 2.25 * coreFactor * warmBoost;
    innerLightHigh.intensity = 1.85 * coreFactor * warmBoost;

    // 10.0s 彗星撞星瞬间焕亮但严格封顶防烧穿（保住五角星十棱钻石立体切面，绝不糊成惨白菱形！）
    const starWake = smoothstepJS(FILM.cues.starBurst - 0.08, FILM.cues.starBurst + 0.16, filmTime);
    const hitFlash = filmTime<starBurst ? 0 : .46*Math.exp(-((filmTime-starBurst)**2)/.053);
    const textCalm = smoothstepJS(FILM.cues.letterSolidStart, FILM.cues.letterSolidStart + 1.8, filmTime);
    const steadyStar = THREE.MathUtils.lerp(0.46, 0.36, textCalm);
    starMat.emissiveIntensity = (steadyStar + Math.sin(sceneTime * 2.4) * 0.04) * starWake + hitFlash + blastImpact * 0.10;
    starPointLight.intensity = (2.2 * starWake + hitFlash * 1.8 + blastImpact * .55) * (1.0 - textCalm * 0.25);
    starSculptLight.intensity = 0.45 + 1.1 * starWake;
    starMat.emissiveIntensity *= 1 + 0.8 * energy;
    starPointLight.intensity *= 1 - 0.6 * breath;
    starSculptLight.intensity *= 1 - 0.6 * breath;
    topperStar.rotation.y = topperYaw(filmTime);
    starSculptLight.position.set(0.85, starY + 0.55, 1.15).applyAxisAngle(THREE.Object3D.DEFAULT_UP, topperStar.rotation.y);

    anamorphicFlare.material.uniforms.uIntensity.value =
      (0.24 + 0.04 * Math.sin(sceneTime * 3.1) + hitFlash * 0.36 + blastImpact * 0.45) * starWake * (1.0 - textCalm * 0.30);
    starCrownHalo.material.uniforms.uTime.value = sceneTime;
    starCrownHalo.material.uniforms.uIntensity.value =
      (0.32 + hitFlash * 0.38 + blastImpact * 0.42) * starWake * (1.0 - textCalm * 0.22);

    ribbonSystem.update(sceneTime, hComet, scrollProgress, filmTime, pixelRatio);
    cometFlight.update(sceneTime, filmTime, camera, pixelRatio, viewportHeight);
    crown.update(filmTime, sceneTime, burstAge, camera.aspect, viewportHeight, pixelRatio);
    gpuFireworks.update(filmTime, sceneTime, camera.aspect, pixelRatio);
  };

  return {
    rootGroup,
    proceduralTreeGroup,
    proceduralGiftsGroup,
    topperStar,
    launchFireworkAt: gpuFireworks.launchCustom,
    update,
  };
}

function snowMatForBranches(mat) {
  return mat;
}

/**
 * 构建细密蓬松三交叉银丝绒拉花彩带 (Feathered 3-Crossed Silver Foil Tinsel Garlands)
 * 彻底告别粗糙低模大块灰色八面体，近景俯冲同样呈现轻盈璀璨的银丝流苏质感（仅 1 次 DrawCall）。
 */
function createFluffyTinselTuftGeo() {
  const positions = [];
  const normals = [];
  for (let k = 0; k < 4; k++) {
    const yaw = (k * Math.PI) / 4;
    const pitch = (k % 2 === 0 ? 1 : -1) * 0.36;
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);

    const len = 0.052;
    const wid = 0.011;
    const pts = [
      [-len, 0, 0],
      [0, wid, 0],
      [len, 0, 0],
      [0, -wid, 0],
    ].map(([x, y, z]) => {
      const y1 = y * cp - z * sp;
      const z1 = y * sp + z * cp;
      return [x * cy + z1 * sy, y1, -x * sy + z1 * cy];
    });
    const n = [sy * cp, sp, cy * cp];
    positions.push(...pts[0], ...pts[1], ...pts[2], ...pts[0], ...pts[2], ...pts[3]);
    for (let v = 0; v < 6; v++) normals.push(...n);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  return geo;
}

function createSilverTinselGarlands(treeBaseY, treeHeight) {
  const count = 2800;
  const tuftGeo = createFluffyTinselTuftGeo();
  const tuftMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4f8ff,
    side: THREE.DoubleSide,
    metalness: 0.78,
    roughness: 0.22,
    clearcoat: 0.75,
    envMapIntensity: 1.65,
    emissive: new THREE.Color(0x283448),
    emissiveIntensity: 0.28,
  });

  const inst = new THREE.InstancedMesh(tuftGeo, tuftMat, count);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < count; i++) {
    const u = 0.06 + (i / (count - 1)) * 0.85;
    const turns = 6.0 * Math.PI * 2.0;
    const theta = u * turns;

    const swag = Math.abs(Math.sin(theta * 3.5)) * 0.17 * (1.0 - u * 0.5);
    const jitterA = Math.sin(i * 19.3) * 0.028;
    const jitterB = Math.cos(i * 13.7) * 0.028;
    const y = treeBaseY + 0.42 + u * (treeHeight - 0.72) - swag + jitterA;
    const baseR = (1.0 - u) * 2.94 + 0.21;
    const r = baseR * (0.98 + 0.025 * Math.cos(theta * 3.5)) + jitterB;

    dummy.position.set(Math.cos(theta) * r, y, Math.sin(theta) * r);
    dummy.rotation.set(i * 0.9, i * 1.3, i * 0.7);
    const s = (1.0 - u * 0.30) * (0.85 + (i % 5) * 0.11);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  return inst;
}

/**
 * 构建红白条纹圣诞拐杖糖 (Candy Canes) 与金色立体菱形挂饰（按树高分层均匀分布并固定外移）
 */
function createCandyCanesAndGoldDrops(caneTips, dropTips) {
  const group = new THREE.Group();
  if (!caneTips.length && !dropTips.length) return group;

  const stripeCanvas = document.createElement('canvas');
  stripeCanvas.width = 128;
  stripeCanvas.height = 128;
  const ctx = stripeCanvas.getContext('2d');
  ctx.fillStyle = '#f6f8fc';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#cf0c1d';
  ctx.lineWidth = 22;
  for (let offset = -128; offset < 256; offset += 48) {
    ctx.beginPath();
    ctx.moveTo(offset, 0);
    ctx.lineTo(offset + 128, 128);
    ctx.stroke();
  }
  const stripeTex = new THREE.CanvasTexture(stripeCanvas);
  stripeTex.wrapS = THREE.RepeatWrapping;
  stripeTex.wrapT = THREE.RepeatWrapping;
  stripeTex.repeat.set(3, 1);
  stripeTex.colorSpace = THREE.SRGBColorSpace;

  const caneCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.16, 0),
    new THREE.Vector3(0, 0.08, 0),
    new THREE.Vector3(0.03, 0.14, 0),
    new THREE.Vector3(0.09, 0.14, 0),
    new THREE.Vector3(0.11, 0.08, 0),
  ]);
  const caneGeo = new THREE.TubeGeometry(caneCurve, 16, 0.022, 8, false);
  const caneMat = new THREE.MeshPhysicalMaterial({
    map: stripeTex,
    roughness: 0.25,
    metalness: 0.06,
    clearcoat: 0.7,
  });

  const dummy = new THREE.Object3D();
  if (caneTips.length) {
    const caneInst = new THREE.InstancedMesh(caneGeo, caneMat, caneTips.length);
    caneTips.forEach((tip, i) => {
      const s = (1.0 - tip.u * 0.25) * 1.22;
      const push = 0.04 + tip.u * 0.035;
      dummy.position.set(tip.x + tip.dirX * push, tip.y - 0.065, tip.z + tip.dirZ * push);
      dummy.rotation.set(0.12, -tip.theta + Math.PI * 0.5, (i % 2 === 0 ? 1 : -1) * 0.22);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      caneInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(caneInst);
  }

  const dropGeo = new THREE.OctahedronGeometry(0.088, 0);
  dropGeo.scale(0.75, 1.48, 0.75);
  const dropMat = new THREE.MeshPhysicalMaterial({
    color: 0xf7c96b,
    metalness: 0.76,
    roughness: 0.18,
    clearcoat: 0.85,
    envMapIntensity: 1.75,
    emissive: new THREE.Color(0x301d06),
    emissiveIntensity: 0.42,
  });
  if (dropTips.length) {
    const dropInst = new THREE.InstancedMesh(dropGeo, dropMat, dropTips.length);
    dropTips.forEach((tip, i) => {
      const s = (1.0 - tip.u * 0.28) * 1.0;
      const push = 0.035 + tip.u * 0.035;
      dummy.position.set(tip.x + tip.dirX * push, tip.y - 0.075, tip.z + tip.dirZ * push);
      dummy.rotation.set(0, i * 0.8, 0);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      dropInst.setMatrixAt(i, dummy.matrix);
    });
    group.add(dropInst);
  }

  return group;
}

/** 树身的双螺旋装饰与飞行中的彗星分开绘制，成字时逐渐解开。 */
function createSpiralingAuroraRibbons(treeBaseY, treeHeight) {
  const group = new THREE.Group();
  const count = 1600;
  const aSeed = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    aSeed[i * 3] = i / (count - 1);
    aSeed[i * 3 + 1] = i % 2 === 0 ? 0.0 : Math.PI;
    aSeed[i * 3 + 2] = 0.5 + hash(i) * 1.05;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(aSeed, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIgnite: { value: 0 },
      uScroll: { value: 0 },
      uUnwind: { value: 0 },
      uBaseY: { value: treeBaseY + 0.24 },
      uHeight: { value: treeHeight },
      uDpr: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aSeed;
      uniform float uTime;
      uniform float uIgnite;
      uniform float uScroll;
      uniform float uUnwind;
      uniform float uBaseY;
      uniform float uHeight;
      uniform float uDpr;
      varying float vAlpha;
      varying vec3 vCol;

      void main() {
        float param = aSeed.x;
        float randPhase = aSeed.y;
        float sizeMul = aSeed.z;
        float flowU = fract(param - uTime * 0.065 - uScroll * 0.42);
        float theta = flowU * 4.0 * 6.2831853 + randPhase + uTime * 0.52 + uUnwind * param * 3.4;

        float coneR = (1.0 - flowU) * 3.22 + 0.30 + sin(param * 90.0) * 0.14 + uUnwind * (0.9 + param * 1.9);
        vec3 pos = vec3(
          sin(theta) * coneR,
          uBaseY + flowU * uHeight + cos(param * 73.0) * 0.14 + uUnwind * sin(param * 12.0) * 0.55,
          cos(theta) * coneR
        );

        float revealMask = 1.0 - smoothstep(uIgnite - 0.03, uIgnite + 0.05, flowU);
        float scrollWave = exp(-pow(abs(fract(flowU - uTime * 0.14) - 0.5), 2.0) * 16.0);
        float endFade = smoothstep(0.0, 0.08, flowU) * (1.0 - smoothstep(0.90, 1.0, flowU));

        float textShow = smoothstep(0.74, 0.82, uScroll);
        float inTextZone = (1.0 - smoothstep(2.6, 3.6, abs(pos.x))) *
                           smoothstep(0.1, 0.6, pos.y) * (1.0 - smoothstep(3.3, 3.9, pos.y)) *
                           smoothstep(0.6, 1.3, pos.z);
        float clearTextMask = 1.0 - textShow * inTextZone * 0.96;

        vAlpha = endFade * revealMask * clearTextMask * (0.30 + 0.36 * scrollWave) * (1.0 - uUnwind);
        vCol = mix(vec3(1.45, 1.05, 0.45), vec3(2.2, 1.80, 1.10), scrollWave);
        float ptSize = (34.0 * sizeMul * (0.85 + scrollWave * 0.4)) * uDpr;

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        gl_PointSize = clamp(ptSize / max(1.2, -mvPos.z), 1.5, 17.0 * uDpr);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying vec3 vCol;
      void main() {
        if (vAlpha < 0.01) discard;
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        if (d > 1.0) discard;
        float edgeZero = pow(max(0.0, 1.0 - d), 2.6);
        float glow = exp(-d * d * 5.2) * edgeZero;
        gl_FragColor = vec4(vCol * glow * vAlpha, glow * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  group.add(points);

  const update = (sceneTime, hComet, scrollProgress, filmTime, pixelRatio) => {
    const [start, end] = FILM.cues.ribbonUnwind;
    points.visible = hComet > 0 && filmTime < end;
    mat.uniforms.uTime.value = sceneTime;
    mat.uniforms.uIgnite.value = hComet;
    mat.uniforms.uScroll.value = scrollProgress;
    mat.uniforms.uUnwind.value = smoothstepJS(start, end, filmTime);
    mat.uniforms.uDpr.value = pixelRatio;
  };
  return { group, update };
}

/** 回采光核经过的位置。拖动进度或重播时也能直接还原彗尾。 */
function createCometFlight() {
  const group = new THREE.Group();
  const { meteorAppear, meteorStart, spiralStart, spiralTop } = FILM.cues;
  const headMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uIntensity: { value: 0 }, uStarContact: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uStarContact;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        // 相交时把亮芯投到星冠前表面，屏幕坐标保持不变。
        p.xyz *= 1.0 - uStarContact * 0.33 / max(1.0, -p.z);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;

      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r2 = dot(p, p);
        float core = exp(-r2 * 72.0);
        float halo = exp(-r2 * 10.0) * 0.32;
        vec2 spikes = exp(-abs(p) * 42.0) * exp(-abs(p.yx) * 3.8);
        float energy = core + halo + dot(spikes, vec2(0.37, 0.56));
        vec3 color = mix(vec3(.56,1.16,1.85),vec3(2.6,2.85,3.1),core);
        gl_FragColor = vec4(color, min(1.0, energy * uIntensity) * (1.0 - smoothstep(0.6, 1.0, r2)));
      }
    `,
  });
  const head = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), headMat);
  head.frustumCulled = false;
  group.add(head);

  const ribbonSegs = 64;
  const ribbonPosArr = new Float32Array((ribbonSegs + 1) * 2 * 3);
  const ribbonUvArr = new Float32Array((ribbonSegs + 1) * 2 * 2);
  const ribbonIdxArr = [];
  for (let i = 0; i <= ribbonSegs; i++) {
    const u = i / ribbonSegs; // 0 = 头部, 1 = 尾梢
    ribbonUvArr[i * 4] = u;
    ribbonUvArr[i * 4 + 1] = 0.0;
    ribbonUvArr[i * 4 + 2] = u;
    ribbonUvArr[i * 4 + 3] = 1.0;
    if (i < ribbonSegs) {
      const a = i * 2;
      ribbonIdxArr.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPosArr, 3).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setAttribute('uv', new THREE.BufferAttribute(ribbonUvArr, 2).setUsage(THREE.DynamicDrawUsage));
  trailGeo.setIndex(ribbonIdxArr);

  const trailMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float along = clamp(vUv.x, 0.0, 1.0);
        float side = vUv.y * 2.0 - 1.0;
        float line = 0.76 * exp(-side * side * 28.0) + 0.24 * exp(-side * side * 4.5);
        vec3 ice = mix(vec3(1.4, 1.9, 2.5), vec3(0.16, 0.54, 1.3), along);
        float alpha = line * pow(1.0 - along, 1.26) * uOpacity;
        gl_FragColor = vec4(ice, alpha);
      }
    `,
  });
  trailMat.forceSinglePass = true;
  const trail = new THREE.Mesh(trailGeo, trailMat);
  trail.frustumCulled = false;
  group.add(trail);

  // 发射时刻决定初始位置。GPU 只根据年龄扩散，拖动时间轴无需回放发射器。
  const dustCount=6200;
  const dustGeo=new THREE.BufferGeometry();
  const origins=[],velocities=[],meta=[];
  const origin=new THREE.Vector3();
  const openingWindow = 0.95;
  function emitDust(start, stop, count, seed, expires = Infinity) {
    for (let i = 0; i < count; i++) {
      const key = seed + 8 * i;
      const t = start + (stop - start) * (i + hash(key)) / count;
      getMeteorPosition(t, origin);
      origins.push(origin.x, origin.y, origin.z);
      const speed = .08 + .56 * hash(key + 1) ** 2;
      for (let k = 2; k <= 4; k++) velocities.push((hash(key + k) - .5) * speed);
      meta.push(t, Math.min(.6 + .6 * hash(key + 5), expires - t), hash(key + 6));
    }
  }
  emitDust(meteorStart, spiralTop, dustCount, 0);
  // 独立种子保留原星尘分布，新增星尘随延长段一起消退。
  emitDust(meteorAppear, meteorStart, 300, 100000, meteorStart + openingWindow);
  dustGeo.setAttribute('position',new THREE.Float32BufferAttribute(origins,3));
  dustGeo.setAttribute('drift',new THREE.Float32BufferAttribute(velocities,3));
  dustGeo.setAttribute('birth',new THREE.Float32BufferAttribute(meta,3));
  const dustMat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    uniforms:{t:{value:0},dpr:{value:1}},
    vertexShader:`attribute vec3 drift,birth; uniform float t,dpr; varying float alpha;
      void main(){
        float age=t-birth.x;
        if(age<0.||age>birth.y){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=1.;return;}
        vec4 p=modelViewMatrix*vec4(position+age*drift-vec3(0.,.09*age*age,0.),1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=dpr*clamp((1.+birth.z*2.5)*6./max(.3,-p.z),1.3,12.);
        alpha=(.38+.4*birth.z)*(1.-smoothstep(0.,birth.y,age));
      }`,
    fragmentShader:`varying float alpha;void main(){
      vec2 q=gl_PointCoord-.5;
      gl_FragColor=vec4(.45,1.2,2.4,alpha*exp(-18.*dot(q,q)));
    }`
  });
  const dust=new THREE.Points(dustGeo,dustMat);
  dust.frustumCulled=false;
  group.add(dust);

  const sweepLight = new THREE.PointLight(0xffcf78, 0, 7, 1.5);
  group.add(sweepLight);
  const fallColor = new THREE.Color(0x99d8ff);
  const path = Array.from({ length: ribbonSegs + 1 }, () => new THREE.Vector3());
  const screen = Array.from({ length: ribbonSegs + 1 }, () => new THREE.Vector3());
  const arcLengths = new Float32Array(ribbonSegs + 1);
  const inverseView = new THREE.Quaternion();
  const side = new THREE.Vector3();
  const lastSide = new THREE.Vector3();

  const update = (sceneTime, filmTime, camera, pixelRatio, viewportHeight) => {
    const age = filmTime - meteorAppear;
    const afterHit = filmTime - spiralTop;
    const afterTurn = filmTime - spiralStart;
    const active = age >= 0 && afterHit < 0;
    head.visible = trail.visible = dust.visible = active;
    sweepLight.intensity = 0;
    if (!active) return;

    // 观察空间的坐标以 CSS 像素计量，近处限宽，远景和竖屏也保留清楚的轮廓。
    const focal = Math.max(1, viewportHeight) * 0.5 * camera.projectionMatrix.elements[5];
    const width = viewportHeight * camera.aspect;
    const shortEdge = Math.min(width, viewportHeight);
    const maxLength = Math.hypot(width,viewportHeight);
    const flightTime = THREE.MathUtils.clamp(filmTime, meteorAppear, spiralTop);
    const trailWindow = (spiralTop - spiralStart) * COMET_PATH.trail;
    const span = Math.min(
      THREE.MathUtils.lerp(openingWindow, trailWindow, smoothstepJS(0, 0.8, afterTurn)),
      flightTime - meteorAppear
    );
    inverseView.copy(camera.quaternion).invert();
    let end = ribbonSegs;
    for (let i = 0; i <= ribbonSegs; i++) {
      const sample = flightTime - span * i / ribbonSegs;
      getMeteorPosition(sample, path[i]);
      const p = screen[i].subVectors(path[i], camera.position).applyQuaternion(inverseView);
      if (i > 0 && -p.z <= camera.near) {
        end = i - 1;
        break;
      }
      p.z = Math.max(camera.near, -p.z);
      p.x *= focal / p.z;
      p.y *= focal / p.z;
      if (i > 0) {
        const prev = screen[i - 1];
        const segment = Math.hypot(p.x - prev.x, p.y - prev.y);
        arcLengths[i] = arcLengths[i - 1] + segment;
        if (arcLengths[i] >= maxLength) {
          // 按投影长度在最后一段内部收尾，消除采样段数改变时的星尘跳动。
          const f = (maxLength - arcLengths[i - 1]) / Math.max(1e-5, segment);
          const k = f * prev.z / ((1 - f) * p.z + f * prev.z);
          path[i].lerp(path[i - 1], 1 - k);
          p.x = THREE.MathUtils.lerp(prev.x, p.x, f);
          p.y = THREE.MathUtils.lerp(prev.y, p.y, f);
          p.z = THREE.MathUtils.lerp(prev.z, p.z, k);
          arcLengths[i] = maxLength;
          end = i;
          break;
        }
      }
    }
    const length = Math.max(0.01, arcLengths[end]);
    const trackFade = smoothstepJS(0, 0.10, age) * (1 - smoothstepJS(0.0, 0.32, afterHit));
    dustMat.uniforms.t.value=filmTime;
    dustMat.uniforms.dpr.value=pixelRatio;
    const flyby=Math.exp(-((filmTime-6.6)**2)/.04);
    const approach = 1 - smoothstepJS(2.6, 17, screen[0].z);
    const unitPx = screen[0].z / focal;
    const sizePx = THREE.MathUtils.clamp(shortEdge * 0.115, 53, 94) * (0.76 + 0.37 * approach);
    head.position.copy(path[0]);
    head.quaternion.copy(camera.quaternion);
    head.scale.setScalar(sizePx * (1+5.25*flyby) * unitPx * (1 + Math.sin(sceneTime * 12) * 0.035));
    headMat.uniforms.uIntensity.value = (1+2.8*flyby) * smoothstepJS(0,.12,age) *
      (1 - smoothstepJS(0, 0.16, afterHit));
    headMat.uniforms.uStarContact.value = smoothstepJS(-0.32, -0.04, afterHit);
    sweepLight.position.copy(path[0]);
    sweepLight.color.copy(fallColor);
    sweepLight.intensity = (2.8 - approach * 1.6) * trackFade *
      (1 - smoothstepJS(-0.52, 0.0, afterHit)) * (0.33 + 0.67 * smoothstepJS(0.1, 0.8, Math.abs(afterTurn)));
    if (age <= 0 || end === 0) {
      trail.visible = dust.visible = false;
      return;
    }

    // 沿屏幕切线的法向展开带面，避免从侧面看时缩成细线或翻面。
    const halfWidth = 7.5;
    trailMat.uniforms.uOpacity.value = trackFade * smoothstepJS(0, 18, length);
    lastSide.set(1, 0, 0).applyQuaternion(camera.quaternion);
    for (let i = 0; i <= end; i++) {
      const a = screen[Math.max(0, i - 1)];
      const b = screen[Math.min(end, i + 1)];
      const along = arcLengths[i] / length;
      side.set(a.y - b.y, b.x - a.x, 0).applyQuaternion(camera.quaternion);
      if (side.lengthSq() < 1e-8) side.copy(lastSide);
      else side.normalize();
      if (side.dot(lastSide) < 0) side.negate();
      lastSide.copy(side);
      side.multiplyScalar(halfWidth * (1 - 0.86 * along) * screen[i].z / focal);
      const p = path[i];
      trailGeo.attributes.position.setXYZ(i * 2, p.x + side.x, p.y + side.y, p.z + side.z);
      trailGeo.attributes.position.setXYZ(i * 2 + 1, p.x - side.x, p.y - side.y, p.z - side.z);
      ribbonUvArr[i * 4] = ribbonUvArr[i * 4 + 2] = along;
    }
    trailGeo.setDrawRange(0, end * 6);
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.attributes.uv.needsUpdate = true;

  };

  return { group, update };
}

function createGPUFireworks(groundY) {
  let visualSeed = 0;
  const autoShells = [
    ...fireworks.map(([start,side,y,d],i)=>{
      const az=THREE.MathUtils.degToRad(orbitAz(start));
      const color=[[3,2.1,.9],[1.2,2.4,3.2],[3,1.2,1.55],[1.3,2.8,2.1],[3,2.2,1]][i];
      return {start,x:side,y,z:-d,az,color,tip:[3.2,2.8,1.9]};
    }),
    { start: 27.9, x: -8.8, y: 9.6, z: -21.5, color: [1.35, 2.45, 3.10], tip: [2.6, 3.1, 3.3] },
    { start: 30.8, x: 9.2, y: 8.9, z: -19.5, color: [2.95, 2.20, 1.05], tip: [3.3, 2.9, 1.9] },
    { start: 34.35, x: -9.4, y: 8.8, z: -20.5, color: [2.85, 1.38, 1.42], tip: [3.2, 2.5, 2.3] },
    { start: 35.13, x: 9.6, y: 9.2, z: -20.0, color: [2.90, 2.30, 1.18], tip: [3.3, 2.95, 2.0] },
  ];
  const customSlotCount = 4;
  const totalShells = autoShells.length + customSlotCount;
  const strands = 92;
  const trailSteps = 6;
  const rocketSteps = 20;
  const perShell = strands * trailSteps + rocketSteps;
  const total = totalShells * perShell;

  const aOrigin = new Float32Array(total * 3);
  const aVel = new Float32Array(total * 3);
  const aColor = new Float32Array(total * 3);
  const aMeta = new Float32Array(total * 4); // (startTime, trailLagOrRocketU, size, phaseAndKind)
  const aKind = new Float32Array(total);     // 0 = 垂柳花瓣, 1 = 发射火箭拖尾, 2 = 交互自定义烟花

  const customPalette = [
    [2.95, 2.25, 1.10],
    [2.90, 1.42, 1.35],
    [1.30, 2.55, 3.15],
    [1.20, 2.85, 2.10],
  ];

  const writeShell = (shellIdx, sh, isCustom) => {
    let idx = shellIdx * perShell;
    // 1) 绽放垂柳花瓣粒子
    for (let s = 0; s < strands; s++) {
      const u = hash(visualSeed++);
      const v = hash(visualSeed++);
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      // 双层花心（外层大垂柳 + 内层小花蕊）
      const isInnerCore = s >= strands - 18;
      const speed = isInnerCore ? (1.3 + hash(visualSeed++) * 1.1) : (3.1 + hash(visualSeed++) * 2.9);
      const vx = Math.sin(phi) * Math.cos(theta) * speed;
      const vy = Math.sin(phi) * Math.sin(theta) * speed;
      const vz = Math.cos(phi) * speed;
      const baseSize = isInnerCore ? (0.85 + hash(visualSeed++) * 0.5) : (0.78 + hash(visualSeed++) * 0.72);
      const phase = hash(visualSeed++) * 6.28;

      for (let t = 0; t < trailSteps; t++) {
        const i3 = idx * 3;
        const i4 = idx * 4;
        aOrigin[i3] = sh.x;
        aOrigin[i3 + 1] = sh.y;
        aOrigin[i3 + 2] = sh.z;
        aVel[i3] = vx;
        aVel[i3 + 1] = vy;
        aVel[i3 + 2] = vz;
        aColor[i3] = isInnerCore ? sh.tip[0] : sh.color[0];
        aColor[i3 + 1] = isInnerCore ? sh.tip[1] : sh.color[1];
        aColor[i3 + 2] = isInnerCore ? sh.tip[2] : sh.color[2];
        aMeta[i4] = sh.start;
        aMeta[i4 + 1] = t * 0.062;
        aMeta[i4 + 2] = baseSize * (1.0 - t * 0.13);
        aMeta[i4 + 3] = phase;
        aKind[idx] = isCustom ? 2.0 : 0.0;
        idx++;
      }
    }
    // 2) 发射升空金色火箭尾迹（在绽放前 -0.82s -> 0.0s 从地平线直冲爆点！）
    for (let r = 0; r < rocketSteps; r++) {
      const i3 = idx * 3;
      const i4 = idx * 4;
      aOrigin[i3] = sh.x;
      aOrigin[i3 + 1] = sh.y;
      aOrigin[i3 + 2] = sh.z;
      aVel[i3] = (hash(visualSeed++) - 0.5) * 0.45;
      aVel[i3 + 1] = groundY + 0.5; // 存起始地面高度
      aVel[i3 + 2] = (hash(visualSeed++) - 0.5) * 0.45;
      aColor[i3] = 3.1;
      aColor[i3 + 1] = 2.45;
      aColor[i3 + 2] = 1.35;
      aMeta[i4] = sh.start;
      aMeta[i4 + 1] = (r / rocketSteps) * 0.24; // 火箭拖尾滞后
      aMeta[i4 + 2] = 1.05 - (r / rocketSteps) * 0.65;
      aMeta[i4 + 3] = r * 1.7;
      aKind[idx] = isCustom ? 3.0 : 1.0;
      idx++;
    }
  };

  autoShells.forEach((sh, sIdx) => writeShell(sIdx, sh, false));
  for (let c = 0; c < customSlotCount; c++) {
    writeShell(autoShells.length + c, { start: -999, x: 0, y: 10, z: -20, color: customPalette[c], tip: [3.2, 2.9, 2.2] }, true);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
  geo.setAttribute('aOrigin', new THREE.BufferAttribute(aOrigin, 3));
  geo.setAttribute('aVel', new THREE.BufferAttribute(aVel, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(aColor, 3));
  geo.setAttribute('aMeta', new THREE.BufferAttribute(aMeta, 4));
  geo.setAttribute('aKind', new THREE.BufferAttribute(aKind, 1));

  const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uFilmTime: { value: 0 },
      uSceneTime: { value: 0 },
      uAngles: { value: autoShells.slice(0,5).map(sh=>sh.az) },
      uAutoLayout: { value: new THREE.Vector3(1, 0, 1) },
      uDpr: { value: dpr },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aOrigin;
      attribute vec3 aVel;
      attribute vec3 aColor;
      attribute vec4 aMeta;
      attribute float aKind;
      uniform float uFilmTime;
      uniform float uSceneTime;
      uniform vec3 uAutoLayout;
      uniform float uAngles[5];
      uniform float uDpr;
      varying vec3 vCol;
      varying float vAlpha;

      void main() {
        float startT = aMeta.x;
        float lag = aMeta.y;
        float life = 3.6;

        bool isCustom = aKind > 1.5;
        bool isRocket = (aKind > 0.5 && aKind < 1.5) || (aKind > 2.5);

        float age;
        if (isCustom) {
          age = uSceneTime - startT;
        } else {
          float rawAge = uFilmTime - startT;
          age = rawAge > 8.0 ? mod(rawAge + 1.0, 15.0) - 1.0 : rawAge;
        }

        // 自动烟花的发射和绽放共用新锚点，手动点击的烟花始终以原世界坐标为准。
        vec3 origin = aOrigin;
        float spread = 1.0;
        if (!isCustom) {
          origin.x *= uAutoLayout.x;
          spread = uAutoLayout.z;
          if(startT<27.){
            int index=startT<24.8?0:startT<25.2?1:startT<25.5?2:startT<25.9?3:4;
            float a=uAngles[index];
            origin.xz=mat2(cos(a),-sin(a),sin(a),cos(a))*origin.xz;
            if(index==0)spread*=1.32;
          } else origin.y += uAutoLayout.y;
        }
        vec3 pos = origin;
        float alpha = 0.0;
        vec3 col = aColor;

        if (isRocket) {
          // 发射升空阶段：age ∈ [-0.82, 0.0]
          float launchDur = 0.82;
          float t = (age + launchDur - lag) / launchDur;
          float activeRocket = step(0.0, t) * step(t, 1.0) * step(-launchDur, age) * (1.0 - smoothstep(-0.04, 0.05, age));
          float easeUp = 1.0 - pow(1.0 - clamp(t, 0.0, 1.0), 2.1);
          float startY = aVel.y;
          pos = vec3(
            origin.x + aVel.x * (1.0 - easeUp),
            mix(startY, origin.y, easeUp),
            origin.z + aVel.z * (1.0 - easeUp)
          );
          float tailFade = 1.0 - lag / 0.24;
          alpha = activeRocket * tailFade * 0.95;
        } else {
          // 绽放垂柳 + 尾梢星闪爆裂阶段：age ∈ [0.0, life]
          float t = age - lag;
          float isActive = step(0.0, t) * (1.0 - smoothstep(life * 0.48, life, t));
          float drag = (1.0 - exp(-max(0.0, t) * 1.42)) * 0.95;
          pos = origin + aVel * drag * spread;
          pos.y -= 0.56 * max(0.0, t) * max(0.0, t) * spread;

          float tailFade = 1.0 - lag * 1.9;
          // 绽放后半段加入高频钻闪星爆 (Strobe Crackle)
          float crackleZone = smoothstep(1.1, 2.3, t);
          float strobe = mix(0.75 + 0.25 * sin(uSceneTime * 14.0 + aMeta.w), step(0.32, sin(uSceneTime * 34.0 + aMeta.w * 7.0)), crackleZone * 0.65);
          alpha = isActive * tailFade * strobe * 0.98;
          // 初爆中心偏亮白金，迅速显出高饱和香槟金/玫瑰红/极光蓝彩光，在深蓝夜空中绚丽耀眼
          col = mix(vec3(2.9, 2.5, 1.9), aColor * 1.18, smoothstep(0.0, 0.28, t));
        }

        vAlpha = alpha;
        vCol = col;
        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        float pxMul = isRocket ? 95.0 : 122.0;
        if(!isCustom && startT<27.)pxMul*=1.72;
        if (!isCustom && startT >= 27.9) pxMul *= 1.16;
        gl_PointSize = clamp((aMeta.z * pxMul * uDpr) / max(2.0, -mvPos.z), 2.0, 28.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      varying float vAlpha;
      void main() {
        if (vAlpha < 0.01) discard;
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        if (d > 1.0) discard;
        float edgeZero = pow(max(0.0, 1.0 - d), 2.6);
        float g = exp(-d * d * 5.4) * edgeZero;
        gl_FragColor = vec4(vCol * 1.15, g * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;

  let customCursor = 0;
  let lastSceneTime = 0;
  let hasCustomLaunched = false;

  const launchCustom = (x, y, z) => {
    const slot = autoShells.length + (customCursor % customSlotCount);
    const col = customPalette[customCursor % customPalette.length];
    customCursor++;
    hasCustomLaunched = true;

    // 0.65s 后在用户点击的夜空坐标炸开（先看到升空流星火箭再绽放！）
    const startT = lastSceneTime + 0.65;
    const baseIdx = slot * perShell;
    for (let k = 0; k < perShell; k++) {
      const idx = baseIdx + k;
      aOrigin[idx * 3] = x;
      aOrigin[idx * 3 + 1] = y;
      aOrigin[idx * 3 + 2] = z;
      aMeta[idx * 4] = startT;
      if (aKind[idx] < 2.5) {
        aColor[idx * 3] = col[0];
        aColor[idx * 3 + 1] = col[1];
        aColor[idx * 3 + 2] = col[2];
      }
    }
    geo.attributes.aOrigin.needsUpdate = true;
    geo.attributes.aMeta.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
  };

  let finaleClock = null;
  const update = (filmTime, sceneTime, aspect, pixelRatio) => {
    lastSceneTime = sceneTime;
    points.visible = filmTime >= FILM.cues.fireworksStart - 0.85 || hasCustomLaunched;
    // 以终幕机位和烟花所在的远景平面计算取景宽度，固定爆点，避免随镜头左右漂移。
    const halfWidth = (heroDistance(aspect) + 20) * Math.tan(THREE.MathUtils.degToRad(CAMERA_CONFIG.heroFov / 2)) * aspect;
    const portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.48, 1.05);
    mat.uniforms.uAutoLayout.value.set(
      Math.min(1, halfWidth * 0.65 / 9.8),
      1.65 * portrait,
      Math.min(1, halfWidth * 0.33 / 5.2)
    );
    mat.uniforms.uDpr.value = pixelRatio;
    if (filmTime < FILM.duration) finaleClock = null;
    else finaleClock ??= sceneTime;
    mat.uniforms.uFilmTime.value = filmTime + (finaleClock === null ? 0 : sceneTime - finaleClock);
    mat.uniforms.uSceneTime.value = sceneTime;
  };

  return { points, launchCustom, update };
}

/**
 * 远景冬夜低空薄雾环（柔化地平线硬边界，令 360° 欧式街灯与迷你树浮现于梦幻冰蓝冬雾中）
 */
function createWinterGroundMist(groundY) {
  const geo = new THREE.RingGeometry(11.0, 44.0, 72, 1);
  geo.rotateX(-Math.PI * 0.5);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWake: { value: 0.3 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uWake;
      varying vec3 vWPos;
      void main() {
        float r = length(vWPos.xz);
        float a = atan(vWPos.z, vWPos.x);
        float ring = smoothstep(14.0, 24.0, r) * (1.0 - smoothstep(26.0, 43.0, r));
        float drift = 0.65 + 0.35 * sin(a * 5.0 + uTime * 0.14 + r * 0.25) * cos(a * 3.0 - uTime * 0.10);
        vec3 col = mix(vec3(0.008, 0.018, 0.045), vec3(0.016, 0.032, 0.072), uWake);
        float alpha = ring * drift * (0.10 + 0.06 * uWake);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = groundY + 0.52;
  mesh.renderOrder = -2;
  const update = (t, wake) => {
    mat.uniforms.uTime.value = t;
    mat.uniforms.uWake.value = wake;
  };
  return { mesh, update };
}

/**
 * 树顶五角星教堂级体积星芒光冠 (Celestial Star Crown Halo)
 */
function createStarCrownHaloMesh() {
  const geo = new THREE.PlaneGeometry(3.4, 3.4);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += position.xy;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        if (uIntensity < 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float rays = pow(abs(cos(ang * 4.0 + uTime * 0.25)), 12.0) * 0.55 +
                     pow(abs(cos(ang * 4.0 - uTime * 0.18 + 0.785)), 18.0) * 0.35;
        float radial = exp(-r * 3.8) * (1.0 - smoothstep(0.65, 1.0, r));
        float softHalo = exp(-r * r * 5.5) * 0.34;
        // 中心留出充足净空 (0.24 -> 0.50)，绝不覆盖糊白五角星本体的十棱立体切面！
        float glow = (softHalo + rays * radial * 0.88) * smoothstep(0.24, 0.50, r);
        vec3 col = mix(vec3(1.15, 0.90, 0.48), vec3(0.85, 0.95, 1.2), r * 0.35);
        gl_FragColor = vec4(col * glow * uIntensity, glow * uIntensity);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.skipBokehDepth = true;
  return mesh;
}

/**
 * 构建电影级变形宽银幕镜头水平拉丝星芒 (Anamorphic Horizontal Lens Flare)
 */
function createAnamorphicFlareMesh() {
  const geo = new THREE.PlaneGeometry(4.8, 0.24);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uIntensity: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mvCenter = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        mvCenter.xy += position.xy;
        gl_Position = projectionMatrix * mvCenter;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        // 中心留空 (smoothstep) 绝不遮糊五角星本体，仅向左右两侧延伸纤细金蓝电影拉丝
        float centerHole = smoothstep(0.06, 0.24, abs(p.x));
        float horizStreak = exp(-abs(p.y) * 22.0) * exp(-abs(p.x) * 3.0) * centerHole;
        vec3 col = vec3(1.25, 1.08, 0.78) * horizStreak;
        float a = clamp(horizStreak * uIntensity, 0.0, 1.0);
        gl_FragColor = vec4(col * uIntensity, a);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.userData.skipBokehDepth = true;
  return mesh;
}

function createFacetedStarGeometry(outerR, innerR, thickness) {
  const vertices = [];
  const points = 5;
  const ring = [];

  for (let i = 0; i < points * 2; i++) {
    const angle = (i * Math.PI) / points + Math.PI * 0.5;
    const r = i % 2 === 0 ? outerR : innerR;
    ring.push([Math.cos(angle) * r, Math.sin(angle) * r, 0]);
  }

  const frontApex = [0, 0, thickness];
  const backApex = [0, 0, -thickness];

  for (let i = 0; i < ring.length; i++) {
    const curr = ring[i];
    const next = ring[(i + 1) % ring.length];
    vertices.push(...frontApex, ...curr, ...next);
    vertices.push(...backApex, ...next, ...curr);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 使用 4 个 InstancedMesh 高效绘制全部 32 个 360° 环绕礼盒（含盒身、盖沿、十字丝带、立体蝴蝶结）
 * 仅 4 次 DrawCall，全部 32 个礼盒 100% 完整可见，绝不出现 mergeGeometries 材质槽丢失 Bug！
 */
function createWrappedGiftCluster(groundY) {
  const group = new THREE.Group();
  group.name = 'ProceduralGiftCluster';

  const boxThemes = [
    { box: new THREE.Color(0xbd0d1e), ribbon: new THREE.Color(0xf0be5c) },
    { box: new THREE.Color(0xdbe2ee), ribbon: new THREE.Color(0xdea442) },
    { box: new THREE.Color(0xcfd6e4), ribbon: new THREE.Color(0xc70e20) },
    { box: new THREE.Color(0xc8963e), ribbon: new THREE.Color(0xfff1d2) },
  ];

  const specs = [
    { x: 0.05, z: 2.38, w: 0.68, h: 0.56, d: 0.58, rot: 0.08, theme: 1 },
    { x: -0.74, z: 2.28, w: 0.60, h: 0.50, d: 0.54, rot: -0.22, theme: 2 },
    { x: 0.82, z: 2.22, w: 0.62, h: 0.52, d: 0.56, rot: 0.25, theme: 2 },
    { x: -0.34, z: 2.68, w: 0.40, h: 0.34, d: 0.40, rot: 0.32, theme: 0 },
    { x: HERO_GIFT.x, z: HERO_GIFT.z, w: HERO_GIFT.width, h: HERO_GIFT.height, d: 0.42, rot: -0.18, theme: 0 },
    { x: -1.38, z: 1.98, w: 0.64, h: 0.64, d: 0.56, rot: 0.40, theme: 0 },
    { x: 1.44, z: 1.95, w: 0.58, h: 0.60, d: 0.52, rot: -0.35, theme: 0 },
    { x: -1.88, z: 1.56, w: 0.50, h: 0.48, d: 0.48, rot: 0.15, theme: 1 },
    { x: 1.92, z: 1.52, w: 0.54, h: 0.46, d: 0.50, rot: -0.28, theme: 2 },
    { x: -1.12, z: 2.42, w: 0.46, h: 0.40, d: 0.44, rot: -0.12, theme: 0 },
    { x: 1.22, z: 2.38, w: 0.48, h: 0.38, d: 0.44, rot: 0.19, theme: 3 },
    { x: -2.26, z: 1.05, w: 0.48, h: 0.54, d: 0.46, rot: 0.52, theme: 0 },
    { x: 2.28, z: 1.02, w: 0.50, h: 0.52, d: 0.46, rot: -0.46, theme: 0 },
    { x: -1.48, z: 1.42, w: 0.68, h: 0.84, d: 0.60, rot: 0.12, theme: 0 },
    { x: 1.52, z: 1.36, w: 0.66, h: 0.80, d: 0.58, rot: -0.16, theme: 1 },
    { x: -0.88, z: 1.72, w: 0.56, h: 0.74, d: 0.52, rot: -0.08, theme: 1 },
    { x: 0.92, z: 1.68, w: 0.58, h: 0.72, d: 0.54, rot: 0.14, theme: 0 },
    { x: -2.08, z: 1.88, w: 0.38, h: 0.36, d: 0.38, rot: 0.28, theme: 0 },
    { x: 2.12, z: 1.84, w: 0.40, h: 0.35, d: 0.40, rot: -0.22, theme: 0 },
    { x: 2.45, z: 0.18, w: 0.58, h: 0.54, d: 0.54, rot: 0.65, theme: 1 },
    { x: -2.42, z: 0.22, w: 0.60, h: 0.58, d: 0.52, rot: -0.58, theme: 2 },
    { x: 2.36, z: -0.68, w: 0.52, h: 0.46, d: 0.50, rot: 0.35, theme: 0 },
    { x: -2.34, z: -0.72, w: 0.54, h: 0.48, d: 0.52, rot: -0.42, theme: 3 },
    { x: 1.95, z: -1.48, w: 0.64, h: 0.68, d: 0.58, rot: 0.82, theme: 0 },
    { x: -1.92, z: -1.52, w: 0.62, h: 0.64, d: 0.56, rot: -0.76, theme: 1 },
    { x: 1.28, z: -2.08, w: 0.56, h: 0.52, d: 0.54, rot: 0.28, theme: 2 },
    { x: -1.25, z: -2.12, w: 0.58, h: 0.50, d: 0.52, rot: -0.32, theme: 0 },
    { x: 0.45, z: -2.38, w: 0.62, h: 0.58, d: 0.56, rot: 0.14, theme: 1 },
    { x: -0.48, z: -2.35, w: 0.60, h: 0.54, d: 0.54, rot: -0.19, theme: 3 },
    { x: 0.0, z: -2.62, w: 0.44, h: 0.38, d: 0.42, rot: 0.42, theme: 0 },
    { x: 1.65, z: -2.05, w: 0.42, h: 0.36, d: 0.40, rot: -0.25, theme: 1 },
    { x: -1.68, z: -2.02, w: 0.44, h: 0.38, d: 0.42, rot: 0.31, theme: 2 },
  ];

  // 将盒角投影到小圆弧上，让包装纸边缘接住掠过的光。
  const unitBox = new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
  const vertex = new THREE.Vector3(), inner = new THREE.Vector3();
  const { position, normal } = unitBox.attributes;
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i).multiplyScalar(1.91).clampScalar(-0.5, 0.5);
    inner.copy(vertex).clampScalar(-0.4775, 0.4775);
    vertex.sub(inner).normalize();
    normal.setXYZ(i, vertex.x, vertex.y, vertex.z);
    vertex.multiplyScalar(0.0225).add(inner);
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  const bowLoopGeo = new THREE.TorusGeometry(0.065, 0.012, 8, 24);

  const boxMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.40,
    metalness: 0.10,
    envMapIntensity: 0.72,
    emissive: new THREE.Color(0x140c08),
    emissiveIntensity: 0.35,
  });
  // 在盒身局部坐标绘制包装纸星纹。
  boxMat.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 vPaper;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vec2 face = abs(normal.z) > abs(normal.x) ? position.xy : position.zy;
      vPaper = vec3(face + 0.5, step(0.15, instanceMatrix[1].y));`
    );
    shader.fragmentShader = 'varying vec3 vPaper;\n' + shader.fragmentShader.replace(
      '#include <color_fragment>', `#include <color_fragment>
      vec2 grid = vPaper.xy * vec2(6., 5.);
      grid.x += mod(floor(grid.y), 2.) * 0.5;
      vec2 q = abs(fract(grid) - 0.5);
      float starDist = max(q.x, q.y) + min(q.x, q.y) * 3.5;
      float gold = (1.0 - smoothstep(0.085, 0.14, starDist)) *
                   (1.0 - smoothstep(0.04, 0.18, length(fwidth(grid))));
      float redWrap = smoothstep(0.18, 0.38, diffuseColor.r - diffuseColor.g);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.98, 0.52, 0.125), 0.8 * gold * redWrap * min(1.0, vPaper.z));`
    );
  };
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.49,
    clearcoat: 0.45,
    envMapIntensity: 1.45,
  });

  const count = specs.length;
  const bodyInst = new THREE.InstancedMesh(unitBox, boxMat, count);
  const lidInst = new THREE.InstancedMesh(unitBox, boxMat, count);
  const ribbonInst = new THREE.InstancedMesh(unitBox, ribbonMat, count * 3);
  const bowInst = new THREE.InstancedMesh(bowLoopGeo, ribbonMat, count * 2);

  bodyInst.castShadow = true;
  bodyInst.receiveShadow = true;
  lidInst.castShadow = true;

  const dummy = new THREE.Object3D();
  const parentObj = new THREE.Object3D();
  const childObj = new THREE.Object3D();
  parentObj.add(childObj);

  specs.forEach((s, idx) => {
    const theme = boxThemes[s.theme % boxThemes.length];
    const cy = groundY + s.h * 0.5 + giftBaseOffset;

    // 1. 盒身
    dummy.position.set(s.x, cy, s.z);
    dummy.rotation.set(0, s.rot, 0);
    dummy.scale.set(s.w, s.h, s.d);
    dummy.updateMatrix();
    bodyInst.setMatrixAt(idx, dummy.matrix);
    bodyInst.setColorAt(idx, theme.box);

    // 2. 盒盖
    const lidH = Math.min(0.075, s.h * 0.18);
    dummy.position.set(s.x, cy + s.h * 0.5 - lidH * 0.45, s.z);
    dummy.scale.set(s.w * 1.04, lidH, s.d * 1.04);
    dummy.updateMatrix();
    lidInst.setMatrixAt(idx, dummy.matrix);
    lidInst.setColorAt(idx, theme.box);

    // 3. 十字丝带
    const ribW = Math.max(0.055, Math.min(s.w, s.d) * 0.14);
    dummy.position.set(s.x, cy, s.z);
    dummy.scale.set(ribW, s.h * 1.02, s.d * 1.055);
    dummy.updateMatrix();
    ribbonInst.setMatrixAt(idx * 2, dummy.matrix);
    ribbonInst.setColorAt(idx * 2, theme.ribbon);

    dummy.scale.set(s.w * 1.055, s.h * 1.02, ribW);
    dummy.updateMatrix();
    ribbonInst.setMatrixAt(idx * 2 + 1, dummy.matrix);
    ribbonInst.setColorAt(idx * 2 + 1, theme.ribbon);

    // 4. 顶部双环立体蝴蝶结
    parentObj.position.set(s.x, cy, s.z);
    parentObj.rotation.set(0, s.rot, 0);
    parentObj.updateMatrixWorld(true);
    // 中心结复用丝带的实例批次，顶面和火花终点共用高度。
    const bowScale = bowScaleFor(s.w);
    dummy.position.set(s.x, cy + s.h * 0.5 + knotHeight * bowScale * 0.5, s.z);
    dummy.scale.set(0.073, knotHeight, 0.075).multiplyScalar(bowScale);
    dummy.updateMatrix();
    ribbonInst.setMatrixAt(2 * count + idx, dummy.matrix);
    ribbonInst.setColorAt(2 * count + idx, theme.ribbon);
    for (let b = 0; b < 2; b++) {
      const side = b === 0 ? -1 : 1;
      childObj.position.set(side * 0.081 * bowScale, s.h * 0.5 + 0.055 * bowScale, 0);
      childObj.rotation.set(0.08, 0, side * 0.36);
      childObj.scale.set(1.32, 0.55, 2.15).multiplyScalar(bowScale);
      childObj.updateMatrixWorld(true);
      bowInst.setMatrixAt(idx * 2 + b, childObj.matrixWorld);
      bowInst.setColorAt(idx * 2 + b, theme.ribbon);
    }
  });

  group.add(bodyInst, lidInst, ribbonInst, bowInst);
  return group;
}

/**
 * 使用 5 个 InstancedMesh 高效构建完整 360° 欧式三头暖光街灯环 + 10 棵迷你发光树 + 220 颗灌木灯
 * 仅 5 次 DrawCall，全部 16 盏街灯与 10 棵远景树 100% 完整保留，为眩晕变焦提供震撼背景参照！
 */
function createHorizonPlazaBackdrop(groundY, groundUniforms) {
  const group = new THREE.Group();
  group.name = 'HorizonBackdrop';

  // 追拍从广场西侧进入。沿入口把三层布景一起后移，避免近景穿过灯阵。
  const setback = angle => 20 * smoothstepJS(0.36, 0.82, -Math.cos(angle));

  const postMat = new THREE.MeshStandardMaterial({
    color: 0x161b24,
    metalness: 0.72,
    roughness: 0.42,
  });
  const globeMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.3, 1.85, 1.18),
  });
  const miniTreeMat = new THREE.MeshStandardMaterial({ color: 0x0f2418, roughness: 0.90 });
  const miniBulbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.2, 1.65, 0.85),
  });

  const lampCount = 16;
  const poleGeo = new THREE.CylinderGeometry(0.045, 0.085, 1.0, 8);
  const globeGeo = new THREE.SphereGeometry(1.0, 10, 10);
  const poleInst = new THREE.InstancedMesh(poleGeo, postMat, lampCount);
  const globeInst = new THREE.InstancedMesh(globeGeo, globeMat, lampCount * 3);

  const dummy = new THREE.Object3D();
  const lampParent = new THREE.Object3D();
  const lampChild = new THREE.Object3D();
  lampParent.add(lampChild);

  for (let i = 0; i < lampCount; i++) {
    const angle = (i / lampCount) * Math.PI * 2.0 + 0.18;
    const radius = 24.2 + Math.sin(i * 2.7) * 1.6 + setback(angle);
    const lx = Math.cos(angle) * radius;
    const lz = Math.sin(angle) * radius;
    const scale = 0.92 + (i % 3) * 0.08;
    const poleH = 3.25 * scale;

    dummy.position.set(lx, groundY + 0.25 + poleH * 0.5, lz);
    dummy.rotation.set(0, -angle, 0);
    dummy.scale.set(scale, poleH, scale);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);

    lampParent.position.set(lx, groundY + 0.25, lz);
    lampParent.rotation.set(0, -angle, 0);
    lampParent.updateMatrixWorld(true);

    const offsets = [
      [0, poleH + 0.16 * scale, 0, 0.14 * scale],
      [-0.28 * scale, poleH - 0.04 * scale, 0.06, 0.115 * scale],
      [0.28 * scale, poleH - 0.04 * scale, -0.06, 0.115 * scale],
    ];
    offsets.forEach(([ox, oy, oz, r], gIdx) => {
      lampChild.position.set(ox, oy, oz);
      lampChild.rotation.set(0, 0, 0);
      lampChild.scale.setScalar(r);
      lampChild.updateMatrixWorld(true);
      globeInst.setMatrixAt(i * 3 + gIdx, lampChild.matrixWorld);
    });
  }
  group.add(poleInst, globeInst);

  // 10 棵远景发光迷你圣诞树 (2 次 DrawCall)
  const miniTreeCount = 10;
  const bulbsPerTree = 28;
  // 各层枝裙沿同一剖面旋转，保留实例绘制，打破纯圆锥的直边。
  const pineProfile = [
    [0, -0.5], [0.42, -0.5], [0.27, -0.35], [0.22, -0.27],
    [0.36, -0.29], [0.22, -0.14], [0.17, -0.06],
    [0.29, -0.08], [0.16, 0.07], [0.12, 0.14],
    [0.21, 0.12], [0.10, 0.27], [0.15, 0.25], [0, 0.53],
  ];
  const miniPineGeo = new THREE.LatheGeometry(pineProfile.map(([r, y]) => new THREE.Vector2(r, y)), 12);
  const bulbGeo = new THREE.SphereGeometry(0.052, 6, 6);
  const miniPineInst = new THREE.InstancedMesh(miniPineGeo, miniTreeMat, miniTreeCount);
  const miniBulbInst = new THREE.InstancedMesh(bulbGeo, miniBulbMat, miniTreeCount * bulbsPerTree);

  let bulbCursor = 0;
  for (let m = 0; m < miniTreeCount; m++) {
    const angle = (m / miniTreeCount) * Math.PI * 2.0 + 0.42;
    const rad = 23.0 + (m % 2) * 2.4 + setback(angle);
    const x = Math.cos(angle) * rad;
    const z = Math.sin(angle) * rad;
    const h = 2.25 + (m % 3) * 0.35;

    dummy.position.set(x, groundY + 0.22 + h * 0.5, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(h, h, h);
    dummy.updateMatrix();
    miniPineInst.setMatrixAt(m, dummy.matrix);

    for (let k = 0; k < bulbsPerTree; k++) {
      const kt = (k + 0.5) / bulbsPerTree;
      const kr = (1.0 - kt) * h * 0.41 + 0.04;
      const ka = k * 2.4;
      dummy.position.set(x + Math.cos(ka) * kr, groundY + 0.22 + kt * h * 0.92 + 0.12, z + Math.sin(ka) * kr);
      dummy.scale.setScalar(1.0);
      dummy.updateMatrix();
      miniBulbInst.setMatrixAt(bulbCursor++, dummy.matrix);
    }
  }
  group.add(miniPineInst, miniBulbInst);

  // 220 颗 360° 灌木暖光串带 (1 次 DrawCall)
  const shrubLightCount = 220;
  const shrubInst = new THREE.InstancedMesh(bulbGeo.clone(), miniBulbMat, shrubLightCount);
  for (let i = 0; i < shrubLightCount; i++) {
    const angle = (i / shrubLightCount) * Math.PI * 2.0;
    const rad = 25.5 + Math.sin(i * 1.9) * 1.5 + setback(angle);
    dummy.position.set(
      Math.cos(angle) * rad,
      groundY + 0.42 + Math.abs(Math.sin(i * 2.3)) * 0.28,
      Math.sin(angle) * rad
    );
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(0.85 + (i % 3) * 0.35);
    dummy.updateMatrix();
    shrubInst.setMatrixAt(i, dummy.matrix);
  }
  group.add(shrubInst);

  for (const mesh of [globeInst,miniBulbInst,shrubInst]) {
    const distances=new Float32Array(mesh.count);
    const m=mesh.instanceMatrix.array;
    for(let i=0;i<mesh.count;i++) distances[i]=Math.hypot(m[i*16+12],m[i*16+14]);
    mesh.geometry.setAttribute('aRingDist',new THREE.InstancedBufferAttribute(distances,1));
    mesh.material.onBeforeCompile=shader=>{
      shader.uniforms.uRingR=groundUniforms.uRingR;
      shader.uniforms.uBlastAge=groundUniforms.uBlastAge;
      shader.vertexShader='attribute float aRingDist; varying float vPower; uniform float uRingR,uBlastAge;\n'+shader.vertexShader.replace(
        '#include <begin_vertex>',`#include <begin_vertex>
        float r=min(44.5,aRingDist);
        float arrival=4.4+3.6*(1.-pow(max(0.,(44.5-r)/42.),1./2.2));
        // 暗灯的 6% 显示亮度换算到线性空间，避免色调映射把轮廓抬成常亮灯。
        vPower=mix(.0049,1.+1.5*exp(-max(0.,uBlastAge-arrival)/.3),smoothstep(r-.5,r,uRingR));`);
      shader.fragmentShader='varying float vPower;\n'+shader.fragmentShader.replace(
        '#include <opaque_fragment>','outgoingLight*=vPower;\n#include <opaque_fragment>');
    };
  }

  return group;
}

function smoothstepJS(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
