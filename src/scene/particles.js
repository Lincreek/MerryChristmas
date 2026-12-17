import { hash } from '../config.js?v=31';
import * as THREE from 'three';

let visualSeed = 0;

/**
 * 反重力雪花、边缘散景和高速运动时的星尘拉丝。
 */
export function createAntiGravityParticles(scene) {
  // 八片近焦雪花复用现有实例批次，不改变其他雪花的随机序列。
  const snowCount = 1520;
  const totalCount = snowCount + 8;

  const geo = new THREE.PlaneGeometry(1, 1);

  const aAnchor = new Float32Array(totalCount * 3);
  const aMeta = new Float32Array(totalCount * 4);
  const aColor = new Float32Array(totalCount * 3);

  // 保留画面边缘的散景，镜头正前方留给彗星和祝福语。
  const heroSpecs = [
    { x: -3.35, y: 3.86, z: 8.20, size: 0.16, gold: true },
    { x: 3.62, y: 0.25, z: 7.64, size: 0.18, gold: false },
    { x: 8.80, y: 2.40, z: 2.20, size: 0.35, gold: false },
    { x: 0.80, y: 2.45, z: -8.90, size: 0.34, gold: true },
    { x: -8.60, y: 2.25, z: 2.40, size: 0.34, gold: true },
    { x: -3.20, y: 2.10, z: 13.40, size: 0.32, gold: false },
  ];

  const heroGold = new THREE.Color(1.02, 0.80, 0.45);
  const heroSnow = new THREE.Color(0.78, 0.88, 1.05);

  for (let i = 0; i < totalCount; i++) {
    const i3 = i * 3;
    const i4 = i * 4;

    if (i >= snowCount) {
      const j = i - snowCount;
      aAnchor.set([(j % 2 ? 1 : -1) * (.53 + .37 * hash(j+41)),
        -.8 + .207 * ((j * 3) % 8) + .12 * hash(j+92), .68 + 1.1 * hash(j+60)], i3);
      aMeta.set([.029 + .058 * hash(j+20), .52 + .5 * hash(j+11), j * 2.4, 3], i4);
      aColor.set([.72,.86,1.08], i3);
      continue;
    }
    if (i < heroSpecs.length) {
      const h = heroSpecs[i];
      aAnchor[i3] = h.x;
      aAnchor[i3 + 1] = h.y;
      aAnchor[i3 + 2] = h.z;

      aMeta[i4] = h.size;
      aMeta[i4 + 1] = 0.08 + (i % 3) * 0.02;
      aMeta[i4 + 2] = i * 0.78;
      aMeta[i4 + 3] = 0.0;

      const c = h.gold ? heroGold : heroSnow;
      aColor[i3] = c.r;
      aColor[i3 + 1] = c.g;
      aColor[i3 + 2] = c.b;
      continue;
    }

    // 360° 全圆周均匀对称分布反重力雪花与金色光斑（内圈加密环绕走廊，外圈铺满整座雪夜广场）
    const inInnerRing = i < totalCount * 0.55;
    const randTheta = hash(visualSeed++) * Math.PI * 2.0;
    const randRad = inInnerRing
      ? 2.2 + Math.sqrt(hash(visualSeed++)) * 14.5
      : 4.0 + Math.sqrt(hash(visualSeed++)) * 19.5;
    const x = Math.cos(randTheta) * randRad;
    const z = Math.sin(randTheta) * randRad;
    const y = -1.6 + hash(visualSeed++) * 10.8;

    const isGoldBokeh = hash(visualSeed++) < 0.30;
    const size = isGoldBokeh
      ? 0.075 + Math.pow(hash(visualSeed++), 2.0) * 0.16
      : 0.038 + Math.pow(hash(visualSeed++), 1.8) * 0.09;

    aAnchor[i3] = x;
    aAnchor[i3 + 1] = y;
    aAnchor[i3 + 2] = z;

    aMeta[i4] = size;
    aMeta[i4 + 1] = 0.085 + hash(visualSeed++) * 0.15;
    aMeta[i4 + 2] = hash(visualSeed++) * 100.0;
    aMeta[i4 + 3] = isGoldBokeh ? 1.0 : 2.0;

    if (isGoldBokeh) {
      const boost = 1.08 + hash(visualSeed++) * 0.45;
      aColor[i3] = 1.0 * boost;
      aColor[i3 + 1] = (0.76 + hash(visualSeed++) * 0.1) * boost;
      aColor[i3 + 2] = 0.38 * boost;
    } else {
      const boost = 0.85 + hash(visualSeed++) * 0.35;
      aColor[i3] = 0.86 * boost;
      aColor[i3 + 1] = 0.92 * boost;
      aColor[i3 + 2] = 1.05 * boost;
    }
  }

  geo.setAttribute('aAnchor', new THREE.InstancedBufferAttribute(aAnchor, 3));
  geo.setAttribute('aMeta', new THREE.InstancedBufferAttribute(aMeta, 4));
  geo.setAttribute('aColor', new THREE.InstancedBufferAttribute(aColor, 3));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uFocusDistance: { value: 25.8 },
      uWarpStrength: { value: 0.0 },
      uTextClearance: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 aAnchor;
      attribute vec4 aMeta;
      attribute vec3 aColor;

      uniform float uTime;
      uniform float uFocusDistance;
      uniform float uWarpStrength;
      uniform float uTextClearance;

      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDefocus;
      varying float vAlphaFade;
      varying float vKind;
      varying float vWarp;

      void main() {
        vUv = uv;
        vColor = aColor;
        vKind = aMeta.w;

        float baseSize = aMeta.x;
        float upSpeed = aMeta.y;
        float phase = aMeta.z;

        // 在镜头空间保留景深和漂移，慢动作时随场景时钟减速。
        if (vKind > 2.5) {
          float t = uTime - 10.;
          float opacity = smoothstep(-.3,.08,t) * (1.-smoothstep(.32,.56,t));
          vec2 ndc = aAnchor.xy + vec2(.09*sin(phase+3.*t), t*upSpeed);
          vec2 lens = vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
          vec3 viewPos = vec3(ndc*aAnchor.z/lens + position.xy*baseSize,-aAnchor.z);
          gl_Position = projectionMatrix * vec4(viewPos,1.);
          vKind = 0.;
          vDefocus = 1.;
          vAlphaFade = opacity * (1.12 + .38 * sin(phase + 2. * t));
          vWarp = 0.;
          return;
        }
        vec3 worldPos = aAnchor;

        if (vKind < 0.5) {
          float cycle = fract(uTime * 0.052 + phase * 0.17);
          worldPos.y += (cycle - 0.35) * 0.92;
          worldPos.x += sin(uTime * 0.30 + phase) * 0.075;
          vAlphaFade = smoothstep(0.0, 0.18, cycle) * (1.0 - smoothstep(0.82, 1.0, cycle));
        } else {
          float span = 9.8;
          float localY = mod(aAnchor.y + 1.8 + uTime * upSpeed + phase, span) - 1.8;
          worldPos.y = localY;
          worldPos.x += sin(uTime * 0.36 + phase) * 0.13;
          worldPos.z += cos(uTime * 0.29 + phase * 1.3) * 0.11;

          float lifeNorm = (localY + 1.8) / span;
          vAlphaFade = smoothstep(0.0, 0.12, lifeNorm) * (1.0 - smoothstep(0.88, 1.0, lifeNorm));
        }

        vec4 mvPosition = viewMatrix * vec4(worldPos, 1.0);
        float camDist = -mvPosition.z;
        // 投影整个前景，避免离镜头更近的光斑盖住字面。横竖屏共用同一条视线。
        if (uTextClearance > 0.01 && camDist > 0.0) {
          vec2 ndc = vec2(projectionMatrix[0][0], projectionMatrix[1][1]) * mvPosition.xy / camDist;
          float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
          float halfWidth = min(0.88, 0.87 / aspect);
          float inX = 1.0 - smoothstep(halfWidth, halfWidth + 0.1, abs(ndc.x));
          float inY = 1.0 - smoothstep(0.36, 0.49, abs(ndc.y + 0.02));
          vAlphaFade *= 1.0 - uTextClearance * inX * inY * smoothstep(-0.1, 1.3, worldPos.z);
        }

        float focalDiff = abs(camDist - uFocusDistance);
        vDefocus = clamp(focalDiff / max(3.5, uFocusDistance * 0.55), 0.0, 1.0);

        float finalSize = min(baseSize * (1.0 + vDefocus * 0.28), max(0.0, camDist) * 0.045);

        vAlphaFade *= smoothstep(0.45, 1.65, camDist);

        // 滚轮速度星尘拉丝 (Radial Velocity Warp)：越远离画面消失点，径向拉丝越修长华丽
        float offCenter = clamp(length(mvPosition.xy) / max(1.2, camDist * 0.42), 0.0, 1.4);
        vWarp = (vKind > 0.5) ? (uWarpStrength * smoothstep(0.08, 0.85, offCenter)) : 0.0;

        if (vWarp > 0.01) {
          vec2 radDir = normalize(mvPosition.xy + vec2(1e-5));
          vec2 perpDir = vec2(-radDir.y, radDir.x);
          float stretch = 1.0 + vWarp * 5.2;
          float thin = mix(1.0, 0.44, clamp(vWarp, 0.0, 1.0));
          mvPosition.xy += radDir * (position.y * finalSize * stretch) +
                           perpDir * (position.x * finalSize * thin);
          vColor = mix(vColor, vec3(1.85, 1.52, 0.96), clamp(vWarp * 0.65, 0.0, 0.75));
        } else {
          mvPosition.xy += position.xy * finalSize;
        }

        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vColor;
      varying float vDefocus;
      varying float vAlphaFade;
      varying float vKind;
      varying float vWarp;

      void main() {
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;

        // 去除尖刺状六角蒲公英纹路，改用纯净柔美的高斯圆雪点与单反散景圆斑
        float sharpCore = exp(-r * r * 5.8);
        float softSnow = exp(-r * r * 4.4);

        float bokehDisc = 1.0 - smoothstep(0.70, 1.0, r);
        float opticalRim = smoothstep(0.55, 0.85, r) * (1.0 - smoothstep(0.85, 1.0, r)) * 0.30;
        float creamyBokeh = bokehDisc * 0.50 + opticalRim + exp(-r * r * 2.6) * 0.20;

        float streakCore = exp(-p.x * p.x * 7.5) * (1.0 - smoothstep(0.1, 1.0, abs(p.y)));

        float shape;
        if (vKind < 0.5) {
          shape = creamyBokeh * 0.45;
        } else if (vKind < 1.5) {
          shape = mix(sharpCore, creamyBokeh * 0.58, vDefocus);
          shape = mix(shape, streakCore * 0.95, clamp(vWarp, 0.0, 1.0));
        } else {
          shape = mix(softSnow, creamyBokeh * 0.54, vDefocus);
          shape = mix(shape, streakCore * 0.90, clamp(vWarp, 0.0, 1.0));
        }

        float energyConserve = mix(0.85, 0.38, vDefocus * (1.0 - clamp(vWarp, 0.0, 0.8)));
        float alpha = shape * vAlphaFade * energyConserve;

        gl_FragColor = vec4(vColor * alpha, alpha);
      }
    `,
  });

  const instancedMesh = new THREE.InstancedMesh(geo, material, totalCount);
  instancedMesh.frustumCulled = false;
  instancedMesh.userData.skipBokehDepth = true;
  scene.add(instancedMesh);

  const burstSystem = createStardustBurstPool(scene);

  const update = (elapsed, delta, focusDistance, warpStrength = 0.0, textClearance = 0.0) => {
    material.uniforms.uTime.value = elapsed;
    material.uniforms.uFocusDistance.value = focusDistance;
    material.uniforms.uWarpStrength.value = warpStrength;
    material.uniforms.uTextClearance.value = textClearance;
    burstSystem.update(delta);
  };

  return {
    mesh: instancedMesh,
    emitBurst: burstSystem.emit,
    update,
  };
}

function createStardustBurstPool(scene) {
  const maxSparks = 320;
  const positions = new Float32Array(maxSparks * 3);
  const colors = new Float32Array(maxSparks * 3);
  const velocities = new Array(maxSparks);
  const ages = new Float32Array(maxSparks);
  const lifetimes = new Float32Array(maxSparks);

  for (let i = 0; i < maxSparks; i++) {
    positions[i * 3 + 1] = -999;
    velocities[i] = new THREE.Vector3();
    ages[i] = 999;
    lifetimes[i] = 1.0;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.3, 'rgba(255, 232, 165, 0.85)');
  grad.addColorStop(1.0, 'rgba(255, 190, 80, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const sparkTex = new THREE.CanvasTexture(canvas);

  const mat = new THREE.PointsMaterial({
    size: 0.16,
    map: sparkTex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.userData.skipBokehDepth = true;
  scene.add(points);

  let cursor = 0;

  const emit = (origin, count = 36) => {
    for (let k = 0; k < count; k++) {
      const idx = cursor;
      cursor = (cursor + 1) % maxSparks;

      positions[idx * 3] = origin.x + (hash(visualSeed++) - 0.5) * 0.16;
      positions[idx * 3 + 1] = origin.y + (hash(visualSeed++) - 0.5) * 0.16;
      positions[idx * 3 + 2] = origin.z + 0.12 + hash(visualSeed++) * 0.14;

      const theta = hash(visualSeed++) * Math.PI * 2;
      const phi = Math.acos(2 * hash(visualSeed++) - 1);
      const speed = 0.9 + hash(visualSeed++) * 2.4;
      velocities[idx].set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.sin(phi) * Math.sin(theta) * speed + 0.35,
        Math.abs(Math.cos(phi)) * speed * 0.85 + 0.25
      );

      const isRuby = hash(visualSeed++) < 0.24;
      colors[idx * 3] = isRuby ? 2.2 : 2.4;
      colors[idx * 3 + 1] = isRuby ? 0.35 : 1.85;
      colors[idx * 3 + 2] = isRuby ? 0.45 : 0.90;

      ages[idx] = 0;
      lifetimes[idx] = 1.25 + hash(visualSeed++) * 0.95;
    }
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
  };

  const update = (delta) => {
    let anyAlive = false;
    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < maxSparks; i++) {
      if (ages[i] >= lifetimes[i]) continue;
      anyAlive = true;
      ages[i] += dt;

      if (ages[i] >= lifetimes[i]) {
        positions[i * 3 + 1] = -999;
        continue;
      }

      const v = velocities[i];
      v.multiplyScalar(Math.pow(0.18, dt));
      v.y += 0.55 * dt;

      positions[i * 3] += v.x * dt;
      positions[i * 3 + 1] += v.y * dt;
      positions[i * 3 + 2] += v.z * dt;

      const fade = 1.0 - ages[i] / lifetimes[i];
      colors[i * 3] *= 0.985 + 0.015 * fade;
      colors[i * 3 + 1] *= 0.985 + 0.015 * fade;
      colors[i * 3 + 2] *= 0.985 + 0.015 * fade;
    }

    if (anyAlive) {
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    }
  };

  return { emit, update };
}
