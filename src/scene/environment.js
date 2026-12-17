import * as THREE from 'three';
import { FILM } from '../config.js?v=31';

/**
 * 电影级北欧极夜苍穹 + 丝绸多层流动北极光 + 银河星海 + 冬夜柔月光晕 + 360° 珠宝棚拍 HDR 环境光
 *
 * 视觉调校核心：
 * - 深蓝宝石极夜天幕与冷月主光衬托深翠绿云杉与纯白积雪，彻底根除前代偏黄浑浊观感；
 * - 3 层有机褶皱极光帷幕（翡翠绿底缘 → 冰青过渡 → 极光紫顶梢）在 13.18s 冲击波后璀璨舒展；
 * - 360° 环形 6 盏柔光箱 HDR + 均衡三点布光，令彩球、银拉花、礼盒与丝缎红箔气球从任何角度都珠宝般通透。
 */
export function setupPolarNightEnvironment(renderer, scene) {
  scene.fog = new THREE.FogExp2(0x0b162c, 0.0145);

  const skyGeo = new THREE.SphereGeometry(105, 64, 40);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color(0x010308) },
      uMidColor: { value: new THREE.Color(0x050c1d) },
      uHorizonColor: { value: new THREE.Color(0x0b162c) },
      uTime: { value: 0 },
      uAuroraWave: { value: 0 },
      uAuroraStrength: { value: 0.22 },
      uMoonStrength: { value: 0.35 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform float uTime;
      uniform float uAuroraStrength, uAuroraWave;
      uniform float uMoonStrength;
      varying vec3 vWorldPos;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2D(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise2D(p);
          p = p * 2.06 + vec2(17.3, 9.2);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

        // 深蓝宝石极夜平滑渐变（移除人工地平线亮蓝细横条 horizonGlow，令远端雪原与极夜深空 100% 无痕融为一体！）
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.46, 0.68, h));
        col = mix(col, uTopColor, smoothstep(0.64, 0.92, h));

        // 1) 斜贯天顶的梦幻银河星尘带 (Milky Way) + 双尺度彩色闪烁星海
        if (dir.y > 0.02) {
          float mwAxis = dir.x * 0.62 + dir.z * 0.52 + dir.y * 0.58;
          float mwBand = exp(-mwAxis * mwAxis * 7.5) * smoothstep(0.04, 0.35, dir.y);
          float mwCloud = fbm(dir.xz / (dir.y + 0.55) * 2.8 + vec2(3.1, 1.4));
          col += vec3(0.055, 0.085, 0.16) * mwBand * mwCloud * 0.85;

          // 主亮星层（含冰蓝、纯白、香槟金恒星色温差异）
          vec2 uvA = dir.xz / (dir.y + 0.32);
          vec2 cellA = floor(uvA * 185.0);
          vec2 fA = fract(uvA * 185.0) - 0.5;
          float sA = hash21(cellA);
          if (sA > 0.992) {
            float d = length(fA);
            float starDisc = exp(-d * d * 42.0);
            float twinkle = 0.68 + (0.32 + .16*uAuroraWave) * sin(uTime * (2.4 + fract(sA * 37.0) * 3.0) + sA * 120.0);
            float bright = (sA - 0.992) / 0.008;
            vec3 starTint = mix(vec3(0.76, 0.86, 1.05), vec3(1.08, 0.94, 0.74), fract(sA * 91.7));
            col += starTint * starDisc * twinkle * (0.45 + bright * 0.95) * smoothstep(0.02, 0.24, dir.y);
          }

          // 细密微星背景层
          vec2 cellB = floor(uvA * 360.0);
          float sB = hash21(cellB + 19.7);
          if (sB > 0.9945) {
            float tw = 0.75 + 0.25 * sin(uTime * 1.9 + sB * 90.0);
            col += vec3(0.62, 0.74, 0.94) * ((sB - 0.9945) / 0.0055) * tw * smoothstep(0.05, 0.32, dir.y) * 0.42;
          }
        }

        // 月牙比流星暗一档，窄晕保留周围夜空的对比度。
        vec3 moonDir = normalize(vec3(-0.46, 0.48, -0.75));
        float mDot = max(dot(dir, moonDir), 0.0);
        float moonHalo = pow(mDot, 36.0) * 0.055 + pow(mDot, 220.0) * 0.12;
        float moonDisc = smoothstep(0.99968, 0.99979, mDot);
        float shadowDisc = smoothstep(0.99965, 0.99976,
          dot(dir, normalize(moonDir + vec3(0.014, 0.006, 0.0))));
        float crescent = moonDisc * (1.0 - shadowDisc * 0.91);
        col += (vec3(0.45, 0.64, 0.94) * moonHalo + vec3(0.77, 0.86, 1.0) * crescent) * uMoonStrength;

        // 3) 深空高反差丝绸北极光帷幕（深邃墨蓝夜空 + 锐利翡翠绿底缘 → 极光紫顶梢，彻底衬托绚丽彩光烟花！）
        if (uAuroraStrength > 0.005 && dir.y > 0.05 && dir.y < 0.74) {
          float az = atan(dir.x, -dir.z);
          // 环绕到树背后时，方位角在 ±π 处跳变。用圆周坐标采样连续的极光。
          vec2 arc = normalize(dir.xz);
          float warp1 = fbm(vec2(arc.x * 1.85 + uTime * 0.055, dir.y * 2.2 + (arc.y + 1.0) - uTime * 0.035));
          float warp2 = fbm(vec2(arc.x * 3.20 - uTime * 0.075, dir.y * 3.4 - (arc.y + 1.0) + uTime * 0.04));

          // 第一层锐利翡翠丝绸帷幕（收窄丝带带宽，留出深邃墨蓝星空底色！）
          float dy1 = (dir.y - (0.22 + (warp1 - 0.5) * 0.16)) * 12.5;
          float ribbon1 = exp(-dy1 * dy1);
          float rays1 = pow(clamp(0.5 + 0.5 * sin(az * 20.0 + warp1 * 10.5 + uTime * 0.44), 0.0, 1.0), 2.4);
          float streak1 = 0.28 + 0.72 * fbm(vec2(arc.x * 8.5 + warp1 * 3.2, dir.y * 1.5 - uTime * 0.18));

          // 第二层高空极光紫-青副帷幕
          float dy2 = (dir.y - (0.37 + (warp2 - 0.5) * 0.17)) * 10.2;
          float ribbon2 = exp(-dy2 * dy2);
          float rays2 = pow(clamp(0.5 + 0.5 * sin(az * 14.0 - warp2 * 8.5 - uTime * 0.34), 0.0, 1.0), 2.6);

          float frontBias = 0.48 + 0.52 * (0.5 + 0.5 * cos(az * 2.0 - 0.15));
          float altFade = smoothstep(0.06, 0.16, dir.y) * (1.0 - smoothstep(0.44, 0.72, dir.y));

          vec3 colEmerald = vec3(0.04, 0.88, 0.54);
          vec3 colCyan = vec3(0.06, 0.56, 0.78);
          vec3 colViolet = vec3(0.54, 0.16, 0.88);

          vec3 c1 = mix(colEmerald, colCyan, smoothstep(0.16, 0.32, dir.y));
          vec3 c2 = mix(colCyan, colViolet, smoothstep(0.26, 0.50, dir.y));

          float mask1 = ribbon1 * (0.22 + 0.78 * rays1) * streak1;
          float mask2 = ribbon2 * (0.20 + 0.80 * rays2);

          vec3 auroraTotal = (c1 * mask1 * 0.64 + c2 * mask2 * 0.52) * altFade * frontBias;
          // 波头从地平线向天顶移动，已扫过的区域继续发亮。
          float lit=1.-smoothstep(uAuroraWave-.08,uAuroraWave,dir.y);
          col += auroraTotal * mix(.22,uAuroraStrength,lit)*(1.+.84*smoothstep(.7,1.3,uAuroraStrength));
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  skyDome.renderOrder = -100;
  skyDome.userData.skipBokehDepth = true;
  scene.add(skyDome);

  // 360° 珠宝级影棚 HDR 环境贴图（高反差冷月 + 柔和香槟金柔光箱，令红箔气球与玻璃彩球流光溢彩）
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();

  const envScene = new THREE.Scene();
  envScene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(30, 32, 24),
      new THREE.MeshBasicMaterial({ color: 0x040814, side: THREE.BackSide })
    )
  );

  const addHDRStrip = (w, h, colorHex, intensity, pos, lookTarget = new THREE.Vector3(0, 0, 0)) => {
    const c = new THREE.Color(colorHex).multiplyScalar(intensity);
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })
    );
    mesh.position.copy(pos);
    mesh.lookAt(lookTarget);
    envScene.add(mesh);
  };

  // 顶部环形 6 盏冷暖交替柔光箱：确保 360° 每一面彩球、银拉花、红箔气球都有丝缎流动高光
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2.0 + 0.35;
    const isFrontHalf = Math.sin(a) > -0.2;
    addHDRStrip(
      9.2,
      2.1,
      i % 2 === 0 ? 0xeef5ff : 0xfff3e0,
      isFrontHalf ? 5.6 : 4.8,
      new THREE.Vector3(Math.cos(a) * 14.5, 10.8, Math.sin(a) * 14.5)
    );
  }

  // 下缘 360° 柔和暖金街灯倒影光点
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2.0;
    addHDRStrip(
      1.6,
      1.1,
      0xffbe6e,
      3.0,
      new THREE.Vector3(Math.cos(a) * 16.5, -3.2, Math.sin(a) * 16.5)
    );
  }

  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  pmrem.dispose();

  // 360° 层次感冬夜影棚布光：清冷月光凸显深翠绿松针与白雪，柔和轮廓光塑造电影立体感
  const ambientHemi = new THREE.HemisphereLight(0x84aef0, 0x161d2e, 0.50);
  scene.add(ambientHemi);

  const moonKeyLight = new THREE.DirectionalLight(0xd6e8ff, 1.05);
  moonKeyLight.position.set(7.5, 14.2, 10.5);
  moonKeyLight.castShadow = true;
  moonKeyLight.shadow.mapSize.set(2048, 2048);
  moonKeyLight.shadow.camera.near = 2;
  moonKeyLight.shadow.camera.far = 36;
  const d = 8.8;
  moonKeyLight.shadow.camera.left = -d;
  moonKeyLight.shadow.camera.right = d;
  moonKeyLight.shadow.camera.top = d;
  moonKeyLight.shadow.camera.bottom = -d;
  moonKeyLight.shadow.bias = -0.0005;
  moonKeyLight.shadow.radius = 3.2;
  scene.add(moonKeyLight);

  // 背面冰蓝轮廓光 + 侧翼暖金补光，360° 环绕时背面同样深邃通透、绝不发黑
  const backMoonFill = new THREE.DirectionalLight(0xaacdff, 0.82);
  backMoonFill.position.set(-8.5, 12.0, -10.5);
  scene.add(backMoonFill);

  const sideWarmFill = new THREE.DirectionalLight(0xffe0b8, 0.36);
  sideWarmFill.position.set(11.0, 7.2, -5.5);
  scene.add(sideWarmFill);

  // 宽角柔光只在祝福出现时抬起，让红箔表面保持暗红到亮红的过渡。
  const balloonKeySpot = new THREE.SpotLight(0xfff3e0, 0, 22, Math.PI * 0.32, 0.92, 1.5);
  balloonKeySpot.position.set(-3.2, 5.4, 11.4);
  balloonKeySpot.target.position.set(0, 2.2, 2.1);
  scene.add(balloonKeySpot);
  scene.add(balloonKeySpot.target);

  const update = (sceneTime, igniteProgress, filmTime = 0) => {
    skyMat.uniforms.uTime.value = sceneTime;
    skyMat.uniforms.uMoonStrength.value = THREE.MathUtils.lerp(
      0.35, 0.68, THREE.MathUtils.smoothstep(filmTime, FILM.cues.spiralStart, FILM.cues.spiralTop)
    );
    const { auroraBloom,stardustFormStart,letterSolidStart }=FILM.cues;
    const ease=THREE.MathUtils.smoothstep;
    const finale=ease(filmTime,stardustFormStart,letterSolidStart);
    skyMat.uniforms.uAuroraWave.value=ease(filmTime,auroraBloom,auroraBloom+1.2);
    skyMat.uniforms.uAuroraStrength.value=.22+1.08*ease(filmTime,21,21.8)-.3*ease(filmTime,21.8,27)-.3*finale;

    const stageWake = THREE.MathUtils.lerp(0.32, 1.0, THREE.MathUtils.smoothstep(igniteProgress, 0.10, 0.92));
    ambientHemi.intensity = 0.52 * stageWake;
    moonKeyLight.intensity = 1.05 * stageWake;
    backMoonFill.intensity = 0.82 * stageWake;
    sideWarmFill.intensity = 0.36 * stageWake;
    balloonKeySpot.intensity = 5.8 * THREE.MathUtils.smoothstep(
      filmTime, FILM.cues.stardustFormStart, FILM.cues.letterSolidStart
    );
    scene.environmentIntensity = THREE.MathUtils.lerp(0.42, 1.05, stageWake) * (1 - 0.16 * finale);
  };

  return { envRT, moonKeyLight, balloonKeySpot, update };
}
