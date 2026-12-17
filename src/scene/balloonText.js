import * as THREE from 'three';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import gsap from 'gsap';
import { hash, BALLOON_PBR_CONFIG, CAMERA_CONFIG, FILM, heroDistance } from '../config.js?v=31';

let visualSeed = 0;

function createFoilWrinkleNormalMap() {
  const size = 256;
  const data = new Uint8Array(size * size * 4);

  const heightAt = (u, v) => {
    const w1 = Math.sin(u * Math.PI * 18.0 + Math.cos(v * Math.PI * 6.0) * 1.4) * 0.35;
    const w2 = Math.sin(v * Math.PI * 22.0 - Math.sin(u * Math.PI * 8.0) * 1.2) * 0.30;
    const w3 = Math.sin((u + v) * Math.PI * 34.0) * 0.15;
    return (w1 + w2 + w3) * 0.5;
  };

  const eps = 1 / size;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const hL = heightAt(u - eps, v);
      const hR = heightAt(u + eps, v);
      const hD = heightAt(u, v - eps);
      const hU = heightAt(u, v + eps);

      const dx = (hL - hR) * 1.6;
      const dy = (hD - hU) * 1.6;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);

      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((dx * invLen) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((dy * invLen) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1.35, 1.35);
  tex.needsUpdate = true;
  return tex;
}

function inflateLetterGeometry(rawGeo, fontSize) {
  rawGeo.center();
  const geo = mergeVertices(rawGeo, 1e-4);
  rawGeo.dispose();

  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const halfW = Math.max((box.max.x - box.min.x) * 0.5, 0.01);
  const halfH = Math.max((box.max.y - box.min.y) * 0.5, 0.01);
  const halfD = Math.max((box.max.z - box.min.z) * 0.5, 0.01);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / halfW;
    const ny = y / halfH;
    const nz = z / halfD;

    const radial = Math.min(1.0, Math.hypot(nx * 0.75, ny * 0.75));
    const dome = Math.cos(radial * Math.PI * 0.5);
    const puffZ = Math.sign(z) * Math.pow(Math.abs(nz), 0.72) * dome * (fontSize * 0.095);

    const seamMask = Math.exp(-Math.pow(nz * 2.6, 2.0));
    const angle = Math.atan2(y, x);
    const pinch = Math.sin(angle * 16.0 + y * 9.0) * 0.0085 * fontSize * seamMask;

    z += puffZ;
    x += Math.cos(angle) * pinch;
    y += Math.sin(angle) * pinch;

    pos.setXYZ(i, x, y, z);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function gentleBloomOut(t) {
  const s = Math.sin(t * Math.PI * 0.5);
  return s + Math.sin(t * Math.PI) * 0.055;
}

/** 星尘从树周汇聚到正面字形，再逐个凝结成红箔气球。 */
export function createBalloonTypography(font) {
  const group = new THREE.Group();
  group.name = 'BalloonTypographyGroup';
  const letters = new THREE.Group();
  group.add(letters);

  const foilNormalMap = createFoilWrinkleNormalMap();

  const balloonMaterial = new THREE.MeshPhysicalMaterial({
    color: BALLOON_PBR_CONFIG.color,
    emissive: 0x92071c,
    emissiveIntensity: 0.38,
    metalness: BALLOON_PBR_CONFIG.metalness,
    roughness: BALLOON_PBR_CONFIG.roughness,
    clearcoat: BALLOON_PBR_CONFIG.clearcoat,
    clearcoatRoughness: BALLOON_PBR_CONFIG.clearcoatRoughness,
    ior: BALLOON_PBR_CONFIG.ior,
    reflectivity: BALLOON_PBR_CONFIG.reflectivity,
    envMapIntensity: BALLOON_PBR_CONFIG.envMapIntensity,
    iridescence: BALLOON_PBR_CONFIG.iridescence,
    iridescenceIOR: BALLOON_PBR_CONFIG.iridescenceIOR,
    normalMap: foilNormalMap,
    normalScale: new THREE.Vector2(0.017, 0.017),
  });
  // 保留红箔的明暗起伏，压住光源在字面反射出的金白亮带。
  balloonMaterial.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 highlight = max(outgoingLight - vec3(0.57, 0.085, 0.085), 0.0);
      outgoingLight -= highlight * (1.0 - 1.0 / (1.0 + highlight * vec3(1.5, 6.8, 5.8)));
      // 顶边柔光和侧缘的暖反射随字面转动，正面保留深红底色。
      float rim = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
      float softbox = pow(max(0.0, dot(normal, normalize(vec3(-0.32, 0.65, 0.70)))), 16.0);
      outgoingLight += vec3(0.48, 0.12, 0.048) * rim + vec3(0.38, 0.14, 0.105) * softbox;
      #include <opaque_fragment>
    `);
  };

  const interactiveMeshes = [];

  const buildBalloonRow = ({
    text,
    fontSize,
    letterSpacing,
    baseY,
    archHeight,
    cylinderRadius,
    cylinderCenterZ,
    tiltX,
    orderOffset,
  }) => {
    const chars = [...text];
    const geoCache = new Map();
    const letterData = chars.map((ch) => {
      let cached = geoCache.get(ch);
      if (!cached) {
        const raw = new TextGeometry(ch, {
          font,
          size: fontSize,
          depth: fontSize * 0.09,
          curveSegments: 12,
          bevelEnabled: true,
          bevelThickness: fontSize * 0.21,
          bevelSize: fontSize * 0.075,
          bevelOffset: 0.0,
          bevelSegments: 8,
        });
        const geo = inflateLetterGeometry(raw, fontSize);
        geo.computeBoundingBox();
        const width = geo.boundingBox.max.x - geo.boundingBox.min.x;
        cached = { geo, width };
        geoCache.set(ch, cached);
      }
      return { ch, geo: cached.geo, width: cached.width };
    });

    const totalWidth =
      letterData.reduce((acc, item) => acc + item.width, 0) +
      letterSpacing * (letterData.length - 1);

    let cursorX = -totalWidth * 0.5;

    letterData.forEach((item, idx) => {
      const centerX = cursorX + item.width * 0.5;
      cursorX += item.width + letterSpacing;

      const u = totalWidth > 0 ? centerX / (totalWidth * 0.5) : 0;
      const theta = centerX / cylinderRadius;

      const worldX = Math.sin(theta) * cylinderRadius;
      const worldZ = cylinderCenterZ + Math.cos(theta) * cylinderRadius;
      const worldY = baseY + Math.cos(u * Math.PI * 0.5) * archHeight;

      const mesh = new THREE.Mesh(item.geo, balloonMaterial);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      mesh.position.set(worldX, worldY, worldZ);
      mesh.rotation.set(tiltX, theta * 0.46, -u * 0.085);
      mesh.updateMatrix();

      mesh.userData = {
        char: item.ch,
        orderIdx: orderOffset + idx,
        basePos: mesh.position.clone(),
        baseRot: mesh.rotation.clone(),
        bounceScale: { x: 1, y: 1, z: 1 },
        floatPhase: idx * 0.85 + (baseY > 2.4 ? 0.0 : 2.1),
        lastHoverTime: 0,
      };

      letters.add(mesh);
      interactiveMeshes.push(mesh);
    });
  };

  buildBalloonRow({
    text: 'MERRY',
    fontSize: 0.72,
    letterSpacing: 0.13,
    baseY: 3.00,
    archHeight: 0.22,
    cylinderRadius: 7.4,
    cylinderCenterZ: -5.42,
    tiltX: -0.04,
    orderOffset: 0,
  });

  buildBalloonRow({
    text: 'CHRISTMAS',
    fontSize: 0.56,
    letterSpacing: 0.117,
    baseY: 1.82,
    archHeight: 0.18,
    cylinderRadius: 9.4,
    cylinderCenterZ: -7.22,
    tiltX: -0.03,
    orderOffset: 5,
  });

  // 以未充气前的标准字形计算视角，避免横竖屏切换时将弹跳或悬浮偏移算入字宽。
  const bounds = interactiveMeshes.map((mesh) =>
    mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrix)
  );
  const pivotY = 2.42;
  const halfFovTan = Math.tan(THREE.MathUtils.degToRad(CAMERA_CONFIG.heroFov * 0.5));
  let layoutDirty = false;
  const setAspect = (aspect) => {
    const portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.58, 0.96);
    const frontOffset = 0.24 + 0.18 * portrait;
    const camZ = heroDistance(aspect);
    let halfWidth = 0;
    for (const box of bounds) {
      const edge = Math.max(-box.min.x, box.max.x);
      halfWidth = Math.max(halfWidth, edge / (camZ - frontOffset - box.max.z));
    }
    // 控制最宽一行在手机上的投影宽度。保留原有纵深，避免中间几个字陷入松枝。
    const scale = Math.min(1.04, (0.85 * aspect * halfFovTan) / halfWidth);
    const heightScale = THREE.MathUtils.lerp(scale, 1, 0.32 * portrait);
    letters.scale.set(scale, heightScale, 1);
    letters.position.set(0, pivotY * (1 - heightScale), frontOffset);
    letters.updateMatrix();
    layoutDirty = true;
  };

  // 星尘的采样坐标保留在字组局部空间，飞行起点保持在树周。
  const pointsPerLetter = 400;
  const dustFadeEnd = 0.43;
  const totalFormPts = interactiveMeshes.length * pointsPerLetter;
  const startPositions = new Float32Array(totalFormPts * 3);
  const ctrlPositions = new Float32Array(totalFormPts * 3);
  const targetPositions = new Float32Array(totalFormPts * 3);
  const metaAttr = new Float32Array(totalFormPts * 4); // (launchTime, arriveTime, size, phase)

  let seed = 8842;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const tempV = new THREE.Vector3();
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const triN = new THREE.Vector3();

  interactiveMeshes.forEach((mesh) => {
    const posAttr = mesh.geometry.attributes.position;
    const indexAttr = mesh.geometry.index;
    const triCount = indexAttr ? Math.floor(indexAttr.count / 3) : Math.floor(posAttr.count / 3);

    // 收集所有朝正前方的字母表面三角形并按面积累计分布采样（彻底杜绝圆角堆积、竖笔缺漏！）
    const frontTris = [];
    let totalArea = 0;
    for (let t = 0; t < triCount; t++) {
      const i0 = indexAttr ? indexAttr.getX(t * 3) : t * 3;
      const i1 = indexAttr ? indexAttr.getX(t * 3 + 1) : t * 3 + 1;
      const i2 = indexAttr ? indexAttr.getX(t * 3 + 2) : t * 3 + 2;
      vA.fromBufferAttribute(posAttr, i0);
      vB.fromBufferAttribute(posAttr, i1);
      vC.fromBufferAttribute(posAttr, i2);
      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      triN.crossVectors(e1, e2);
      const doubleArea = triN.length();
      if (doubleArea < 1e-6) continue;
      // 仅取正面 (normal.z > 0.55 且 z > 0) 三角面，形成极度清晰锐利的星尘字母正面！
      if (triN.z / doubleArea > 0.55 && (vA.z + vB.z + vC.z) > 0.0) {
        totalArea += doubleArea * 0.5;
        frontTris.push({ i0, i1, i2, cumArea: totalArea });
      }
    }

    const ord = mesh.userData.orderIdx;
    const solidStart = FILM.cues.letterSolidStart + ord * FILM.cues.letterSolidStep;
    const launchStart = FILM.cues.stardustFormStart + ord * 0.032;

    for (let j = 0; j < pointsPerLetter; j++) {
      const idx = ord * pointsPerLetter + j;
      const i3 = idx * 3;
      const i4 = idx * 4;

      if (frontTris.length > 0) {
        // 二分查找按面积等概率选取三角面 + 重心均匀采样
        const rArea = ((j + rand()) / pointsPerLetter) * totalArea;
        let lo = 0;
        let hi = frontTris.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (frontTris[mid].cumArea < rArea) lo = mid + 1;
          else hi = mid;
        }
        const tri = frontTris[lo];
        vA.fromBufferAttribute(posAttr, tri.i0);
        vB.fromBufferAttribute(posAttr, tri.i1);
        vC.fromBufferAttribute(posAttr, tri.i2);
        let u = rand();
        let v = rand();
        if (u + v > 1.0) {
          u = 1.0 - u;
          v = 1.0 - v;
        }
        const w = 1.0 - u - v;
        tempV.set(
          vA.x * w + vB.x * u + vC.x * v,
          vA.y * w + vB.y * u + vC.y * v,
          vA.z * w + vB.z * u + vC.z * v + 0.03
        ).applyMatrix4(mesh.matrix);
      } else {
        const vIdx = Math.floor(rand() * posAttr.count);
        tempV.fromBufferAttribute(posAttr, vIdx).applyMatrix4(mesh.matrix);
      }

      // 起点：从树周双螺旋光带位置脱离起飞
      const a = rand() * Math.PI * 2.0;
      const rad = 2.6 + rand() * 1.45;
      const sx = Math.sin(a) * rad;
      const sy = -0.8 + rand() * 6.4;
      const sz = Math.cos(a) * rad;

      startPositions[i3] = sx;
      startPositions[i3 + 1] = sy;
      startPositions[i3 + 2] = sz;

      // 贝塞尔中段控制点：营造飘逸优雅的星尘旋涡飞线弧度
      const swirlA = a + 1.15;
      ctrlPositions[i3] = (sx + tempV.x) * 0.5 + Math.sin(swirlA) * 1.65;
      ctrlPositions[i3 + 1] = (sy + tempV.y) * 0.5 + (rand() - 0.35) * 1.2;
      ctrlPositions[i3 + 2] = Math.max(sz, tempV.z) + 0.85 + rand() * 0.95;

      targetPositions[i3] = tempV.x;
      targetPositions[i3 + 1] = tempV.y;
      targetPositions[i3 + 2] = tempV.z;

      metaAttr[i4] = launchStart + rand() * 0.14;
      metaAttr[i4 + 1] = solidStart + dustFadeEnd;   // 红箔接管字形后，星尘消失
      metaAttr[i4 + 2] = 0.78 + rand() * 0.88;        // 尺寸倍率
      metaAttr[i4 + 3] = rand() * Math.PI * 2.0;      // 闪烁相位
    }
  });

  const formGeo = new THREE.BufferGeometry();
  formGeo.setAttribute('position', new THREE.BufferAttribute(startPositions, 3));
  formGeo.setAttribute('aCtrl', new THREE.BufferAttribute(ctrlPositions, 3));
  formGeo.setAttribute('aTarget', new THREE.BufferAttribute(targetPositions, 3));
  formGeo.setAttribute('aMeta', new THREE.BufferAttribute(metaAttr, 4));

  const formMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uFilmTime: { value: 0 },
      uSceneTime: { value: 0 },
      uDpr: { value: 1 },
      uLetterTransform: { value: letters.matrix },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aCtrl;
      attribute vec3 aTarget;
      attribute vec4 aMeta;

      uniform float uFilmTime;
      uniform float uSceneTime;
      uniform float uDpr;
      uniform mat4 uLetterTransform;

      varying float vAlpha;
      varying float vLocked;

      void main() {
        float tLaunch = aMeta.x;
        float tFadeEnd = aMeta.y;
        float sizeMul = aMeta.z;
        float phase = aMeta.w;

        // 星尘先勾出完整字形，随后依次凝成红箔。
        float flyDur = 1.28;
        float flyU = clamp((uFilmTime - tLaunch) / flyDur, 0.0, 1.0);
        // 三次平滑缓动，落地利落清晰
        float e = smoothstep(0.0, 1.0, flyU);

        // 二次贝塞尔旋飞轨迹：树周丝带 -> 空中优雅弧线 -> 精确字母顶点
        float invE = 1.0 - e;
        vec3 target = (uLetterTransform * vec4(aTarget, 1.0)).xyz;
        vec3 control = aCtrl + 0.5 * (target - aTarget);
        vec3 pos = invE * invE * position + 2.0 * invE * e * control + e * e * target;

        float fadeIn = smoothstep(tLaunch, tLaunch + 0.20, uFilmTime);
        float fadeOut = 1.0 - smoothstep(tFadeEnd - 0.35, tFadeEnd, uFilmTime);
        float twinkle = 0.78 + 0.22 * sin(uSceneTime * 10.0 + phase);

        vLocked = smoothstep(0.82, 1.0, flyU);
        vAlpha = fadeIn * fadeOut * twinkle * mix(0.92, 1.0, vLocked);

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        float basePx = mix(58.0, 46.0, vLocked) * sizeMul * uDpr;
        gl_PointSize = clamp(basePx / max(1.5, -mvPos.z), 2.7 * uDpr, 12.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vLocked;
      void main() {
        if (vAlpha < 0.01) discard;
        vec2 p = gl_PointCoord - 0.5;
        float r = length(p) * 2.0;
        if (r > 1.0) discard;
        float edgeZero = pow(max(0.0, 1.0 - r), mix(2.6, 1.85, vLocked));
        float core = exp(-r * r * 6.0) * edgeZero;
        // 飞行途中为香槟金星尘，落地凝字瞬间转为炽烈红金玫瑰辉光，与暖金树灯拉开强烈色彩对比并无缝凝结为红箔气球！
        vec3 col = mix(vec3(1.85, 1.42, 0.62), vec3(2.45, 0.72, 0.56), vLocked * 0.85);
        // AdditiveBlending 会再乘源透明度，只在 alpha 通道衰减，保留小屏细笔画。
        gl_FragColor = vec4(col * 0.78, core * vAlpha);
      }
    `,
  });

  const formationPoints = new THREE.Points(formGeo, formMat);
  formationPoints.frustumCulled = false;
  formationPoints.onBeforeRender = (renderer) => {
    formMat.uniforms.uDpr.value = renderer.getPixelRatio();
  };
  group.add(formationPoints);

  const raycaster = new THREE.Raycaster();
  let hoveredMesh = null;

  const triggerBalloonBounce = (mesh, strength = 1.0) => {
    const bs = mesh.userData.bounceScale;
    gsap.killTweensOf(bs);
    gsap.fromTo(
      bs,
      {
        x: 1 + 0.22 * strength,
        y: 1 - 0.16 * strength,
        z: 1 + 0.24 * strength,
      },
      {
        x: 1,
        y: 1,
        z: 1,
        duration: 1.05,
        ease: 'elastic.out(1.2, 0.28)',
      }
    );

    gsap.fromTo(
      mesh.rotation,
      {
        z: mesh.userData.baseRot.z + (hash(visualSeed++) - 0.5) * 0.22 * strength,
        x: mesh.userData.baseRot.x - 0.14 * strength,
      },
      {
        z: mesh.userData.baseRot.z,
        x: mesh.userData.baseRot.x,
        duration: 1.1,
        ease: 'elastic.out(1.1, 0.32)',
      }
    );
  };

  const handlePointer = (ndc, camera, isClick, onBurst) => {
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(interactiveMeshes, false).filter(hit => hit.object.visible);

    if (hits.length > 0) {
      const hitMesh = hits[0].object;
      const hitPoint = hits[0].point;
      document.body.style.cursor = 'pointer';

      if (isClick) {
        triggerBalloonBounce(hitMesh, 1.15);
        if (onBurst) onBurst(hitPoint, 26);
        return true;
      }

      if (hoveredMesh !== hitMesh) {
        hoveredMesh = hitMesh;
        const now = performance.now();
        if (now - hitMesh.userData.lastHoverTime > 260) {
          hitMesh.userData.lastHoverTime = now;
          triggerBalloonBounce(hitMesh, 0.45);
          if (onBurst) onBurst(hitPoint, 8);
        }
      }
      return true;
    }

    hoveredMesh = null;
    document.body.style.cursor = '';
    return false;
  };

  const totalLetters = interactiveMeshes.length;
  const formEnd = FILM.cues.letterSolidStart + (totalLetters - 1) * FILM.cues.letterSolidStep + dustFadeEnd;

  const update = (sceneTime, filmTime = 0) => {
    formationPoints.visible = filmTime >= FILM.cues.stardustFormStart && filmTime < formEnd;
    formMat.uniforms.uFilmTime.value = filmTime;
    formMat.uniforms.uSceneTime.value = sceneTime;

    let anyChanged = layoutDirty;
    layoutDirty = false;
    for (let i = 0; i < totalLetters; i++) {
      const m = interactiveMeshes[i];
      const idx = m.userData.orderIdx;
      const startTime = FILM.cues.letterSolidStart + idx * FILM.cues.letterSolidStep;
      const localT = THREE.MathUtils.clamp((filmTime - startTime) / 0.55, 0.0, 1.0);

      if (localT <= 0.002) {
        if (m.visible) anyChanged = true;
        m.visible = false;
        continue;
      }

      if (!m.visible || localT < 0.99) anyChanged = true;
      m.visible = true;
      const popScale = Math.max(0.001, gentleBloomOut(localT));
      const bs = m.userData.bounceScale;
      m.scale.set(bs.x * popScale, bs.y * popScale, bs.z * popScale);

      const phase = m.userData.floatPhase;
      const drift = THREE.MathUtils.smoothstep(localT, 0.75, 1);
      m.position.y = m.userData.basePos.y + Math.sin(sceneTime * 1.15 + phase) * 0.022 * drift;
      m.position.x = m.userData.basePos.x + Math.cos(sceneTime * 0.85 + phase) * 0.010 * drift;
    }
    return anyChanged;
  };

  return {
    group,
    material: balloonMaterial,
    interactiveMeshes,
    handlePointer,
    setAspect,
    update,
  };
}
