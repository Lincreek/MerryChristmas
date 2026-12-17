import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FILM, POST_CONFIG, TREE, isCompact } from '../config.js?v=31';

/**
 * 单 Pass 电影后期特效合一着色器：
 * 1. 动态径向色差 + 速度径向模糊（仅在 FPV 追光与俯冲段显现，出字期完全纯净）
 * 2. 精准追踪树顶五角星真实屏幕坐标 (uStarUv) 的冲击波扭曲光环与丁达尔星芒射线 (God Rays)
 * 3. 13.0s 冲击波释放瞬间：从北欧冷蓝夜色平滑过渡为奢华暖金圣诞色调
 * 4. 柔和光学暗角 + 防 8-bit 夜空断层微胶片颗粒
 */
const CinemaMasterFXShader = {
  uniforms: {
    uFlash: { value: new THREE.Vector3() }, uStreak: { value: null }, uStrength: { value: 0 },
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uFilmTime: { value: 0 },
    uImpact: { value: 0 },
    uWaveAge: { value: -1 },
    uVelocity: { value: 0 },
    uStarUv: { value: new THREE.Vector2(0.5, 0.5) },
    uAspect: { value: 1.7778 },
    uGodRayStrength: { value: 0 },
    uMobile: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uFlash; uniform float uStrength; uniform sampler2D uStreak;
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uFilmTime;
    uniform float uImpact;
    uniform float uWaveAge;
    uniform float uVelocity;
    uniform vec2 uStarUv;
    uniform float uAspect;
    uniform float uGodRayStrength;
    uniform float uMobile;
    varying vec2 vUv;

    float filmNoise(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;
      // 宽高比校正后的星心径向微空气热浪折射（彻底废除廉价的 2D 扁椭圆蓝圈线框！）
      vec2 fromStar = uv - uStarUv;
      vec2 fromStarAspect = vec2(fromStar.x * uAspect, fromStar.y);
      float starDist = length(fromStarAspect);
      vec2 starDir = fromStar / max(length(fromStar), 0.0005);

      float waveActive = smoothstep(0.0, 0.08, uWaveAge) * (1.0 - smoothstep(0.65, 1.05, uWaveAge));
      float waveRadius = uWaveAge * 1.15;
      float ring = (starDist - waveRadius) * 14.0;
      float airRipple = exp(-ring * ring) * waveActive;
      uv -= starDir * airRipple * 0.018;

      // 2) 径向色差（平时极微弱，追光/冲击波瞬间放大营造电影镜头感）
      vec2 radial = uv - vec2(0.5, 0.5);
      float dist = length(radial);
      vec2 dir = radial / max(dist, 0.0005);
      float chroma = (min(.0006, .00025 + uVelocity*.0005 + uImpact*.0008)) * smoothstep(0.08, 0.65, dist);

      vec2 fringe = starDir * airRipple * .004;
      vec3 color;
      color.r = texture2D(tDiffuse, uv + fringe + dir * chroma).r;
      color.g = texture2D(tDiffuse, uv).g;
      color.b = texture2D(tDiffuse, uv - fringe - dir * chroma).b;

      // 3) FPV / 俯冲期间的边缘径向速度感模糊（移动端自动省去多余采样）
      if (uVelocity > 0.32 && uMobile < 0.5) {
        vec2 blurStep = dir * (uVelocity * 0.0052) * smoothstep(0.14, 0.72, dist);
        vec3 rb = color * 0.40;
        rb += texture2D(tDiffuse, uv - blurStep * 0.5).rgb * 0.28;
        rb += texture2D(tDiffuse, uv - blurStep * 1.1).rgb * 0.20;
        rb += texture2D(tDiffuse, uv - blurStep * 1.8).rgb * 0.12;
        color = mix(color, rb, clamp(uVelocity * 0.58, 0.0, 0.48));
      }

      // 4) 克制柔和的丁达尔星芒微晕（保护五角星十棱立体切面绝不过曝发白）
      if (uGodRayStrength > 0.01 && uMobile < 0.5) {
        vec3 rays = vec3(0.0);
        for (int i = 1; i <= 4; i++) {
          float s = float(i) / 5.0;
          vec2 sampleUv = mix(uv, uStarUv, s * 0.48);
          vec3 sampleCol = texture2D(tDiffuse, sampleUv).rgb;
          float bright = clamp(max(sampleCol.r, max(sampleCol.g, sampleCol.b)) - 0.78, 0.0, 0.85);
          rays += min(sampleCol, vec3(1.15)) * bright * (1.0 - s) * 0.16;
        }
        color += rays * uGodRayStrength * 0.28;
      }

      color += texture2D(uStreak,uv).rgb*uStrength;
      // 全树揭示时保护暖灯的颜色，临撞星前收暗，闪白帧恢复正常曝光。
      float reveal=smoothstep(7.9,8.9,uFilmTime)*(1.-step(10.,uFilmTime));
      color*=1.-reveal*(.14+(.13+.10*uMobile)*smoothstep(9.4,9.86,uFilmTime));
      float brightness=dot(color,vec3(.2126,.7152,.0722));
      vec3 warm=mix(vec3(.92,1.,1.06),vec3(1.1,1.,.86),smoothstep(.12,.75,brightness));
      color *= mix(vec3(.82,.95,1.18),warm,smoothstep(13.,13.8,uFilmTime));

      // 柔和电影 S 曲线对比度与微饱和度提升，让红箔气球、翠绿松针与金灯呈珠宝般通透层次
      float luma = dot(color, vec3(0.2126, 0.7152, 0.0722));
      color = mix(vec3(luma), color, 1.14);
      color = mix(color, color * color * (3.0 - 2.0 * clamp(color, 0.0, 1.0)), 0.14);
      // 暗部注入一丝丝绒午夜蓝，提升大片胶片纵深
      color += vec3(0.004, 0.008, 0.018) * (1.0 - smoothstep(0.0, 0.25, luma));

      // 6) 柔和电影暗角 + 防暗夜色带微颗粒
      float vignette = 1.0 - dot(radial, radial) * (0.58 + .25*uImpact);
      color *= clamp(vignette, 0.60, 1.0);
      float grain = (filmNoise(vUv * 512.0 + fract(uTime)) - 0.5) * 0.009;
      color = max(color + grain, 0.0);

      gl_FragColor = vec4(color + uFlash, 1.0);
    }
  `,
};

/**
 * 电影级轻量化后期合成管线（去掉高开销双遍 BokehPass，改用动态门控 Bloom + 单 Pass 电影特效 + 自适应 DPR）
 */
export function createCinemaPostPipeline(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const dprLimit = (w, h) => Math.min(window.devicePixelRatio || 1, isCompact(w, h) ? 1.35 : 1.75);
  let qualityDpr = dprLimit(size.x, size.y);

  renderer.setPixelRatio(qualityDpr);

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(size.x)),
    Math.max(1, Math.floor(size.y)),
    {
      type: THREE.HalfFloatType,
      samples: 0,
    }
  );

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(qualityDpr);
  composer.setSize(size.x, size.y);

  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);

  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(size.x, size.y),
    POST_CONFIG.bloom.baseStrength,
    POST_CONFIG.bloom.radius,
    POST_CONFIG.bloom.threshold
  );

  // 重新归一化高斯卷积核，减轻高光边缘的方形截断。
  const kernelRadii = [3, 5, 7, 9, 11];
  bloomPass.separableBlurMaterials.forEach((blurMat, idx) => {
    const R = kernelRadii[idx] || (3 + idx * 2);
    const sigma = Math.max(0.85, R * 0.36);
    const coeffs = [];
    for (let i = 0; i < R; i++) {
      coeffs.push(Math.exp((-0.5 * i * i) / (sigma * sigma)));
    }
    blurMat.uniforms.gaussianCoefficients.value = coeffs;
  });
  bloomPass.materialHighPassFilter.fragmentShader = bloomPass.materialHighPassFilter.fragmentShader.replace(
    'gl_FragColor = mix(outputColor, texel, alpha);',
    'vec4 hpOut = mix(outputColor, texel, alpha); hpOut.rgb /= (1.0 + dot(hpOut.rgb, vec3(.2126,.7152,.0722)) * 0.08); gl_FragColor = hpOut;'
  );
  bloomPass.materialHighPassFilter.needsUpdate = true;
  const mipWeights = [1.12, 1.0, 0.78, 0.45, 0.18];
  bloomPass.bloomTintColors.forEach((v, i) => v.setScalar(mipWeights[i] ?? 0.25));

  // 四次双线性采样覆盖完整的 4×4 像素块。先提取高光，再在低分辨率上连续扩散。
  const makeTarget = () => new THREE.WebGLRenderTarget(1,1,{
    type: THREE.HalfFloatType, depthBuffer: false,
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  });
  const ping = makeTarget(), pong = makeTarget();
  const streak = new ShaderPass({
    uniforms: {tDiffuse:{value:null}, texel:{value:new THREE.Vector2()}},
    vertexShader: CinemaMasterFXShader.vertexShader,
    fragmentShader: `uniform sampler2D tDiffuse;
      uniform vec2 texel;
      varying vec2 vUv;
      vec3 highlight(vec2 offset) {
        vec3 c=texture2D(tDiffuse,vUv+offset).rgb;
        return min(c,vec3(4.))*smoothstep(1.2,1.8,dot(c,vec3(.2126,.7152,.0722)));
      }
      void main() {
        vec2 other=vec2(texel.x,-texel.y);
        vec3 sum=highlight(texel)+highlight(-texel)+highlight(other)+highlight(-other);
        gl_FragColor=vec4(.25*sum*vec3(.6,.8,1.2),1.);
      }`
  });
  const blur = new ShaderPass({
    uniforms:{tDiffuse:{value:null},stride:{value:0}},
    vertexShader:CinemaMasterFXShader.vertexShader,
    fragmentShader:`uniform sampler2D tDiffuse;
      uniform float stride;
      varying vec2 vUv;
      void main(){
        vec3 sum=vec3(0.);
        for(int i=-4;i<=4;i++){
          float x=float(i);
          sum+=texture2D(tDiffuse,vUv+vec2(x*stride,0.)).rgb*exp(-x*x/8.);
        }
        gl_FragColor=vec4(sum/4.89803,1.);
      }`
  });
  streak.needsSwap=false;
  streak.setSize=(w,h)=>{
    streak.uniforms.texel.value.set(1/w,1/h);
    ping.setSize(Math.ceil(w/4),Math.ceil(h/4));
    pong.setSize(ping.width,ping.height);
  };
  const extract=streak.render.bind(streak);
  streak.render=(renderer,write,read)=>{
    extract(renderer,ping,read);
    let src=ping,dst=pong;
    for(let step=1;step<=4;step*=2){
      blur.uniforms.stride.value=step/ping.width;
      blur.render(renderer,dst,src);
      const previous=src;
      src=dst;
      dst=previous;
    }
  };
  composer.addPass(streak);
  // 高像素比下只对光晕降采样，保留主场景的像素密度。
  const resizeBloom=bloomPass.setSize.bind(bloomPass);
  bloomPass.setSize=(w,h)=>resizeBloom(Math.round(w*.68),Math.round(h*.68));
  composer.addPass(bloomPass);

  const outputPass = new OutputPass();
  composer.addPass(outputPass);

  const cinemaFxPass = new ShaderPass(CinemaMasterFXShader);
  cinemaFxPass.uniforms.uMobile.value = isCompact(size.x, size.y) ? 1 : 0;
  cinemaFxPass.uniforms.uAspect.value = size.x / Math.max(1, size.y);
  cinemaFxPass.uniforms.uStreak.value=pong.texture;
  composer.addPass(cinemaFxPass);

  const starWorld = new THREE.Vector3(0, TREE.starY, 0);
  const starNdc = new THREE.Vector3();

  const update = ({ elapsed, filmTime = 0, blastImpact = 0, velocityFx = 0 }) => {
    // 实时投影树顶五角星的世界坐标到屏幕 UV，确保冲击波和丁达尔星芒严格从五角星中心放射！
    starNdc.copy(starWorld).project(camera);
    if (starNdc.z < 1.0) {
      cinemaFxPass.uniforms.uStarUv.value.set(starNdc.x * 0.5 + 0.5, starNdc.y * 0.5 + 0.5);
    }

    cinemaFxPass.uniforms.uTime.value = elapsed;
    cinemaFxPass.uniforms.uFilmTime.value = filmTime;
    cinemaFxPass.uniforms.uImpact.value = blastImpact;
    cinemaFxPass.uniforms.uWaveAge.value = (filmTime - FILM.cues.release) / .12;
    cinemaFxPass.uniforms.uVelocity.value = velocityFx;

    // 丁达尔星芒在 10.0s 撞星爆点与 13.0s 冲击波峰值绽放，其余时段隐去
    const burstRay = Math.exp(-Math.pow((filmTime - FILM.cues.starBurst) / 0.65, 2.0)) * 0.85;
    const waveRay = Math.exp(-Math.pow((filmTime - FILM.cues.release) / 0.72, 2.0)) * 1.15;
    cinemaFxPass.uniforms.uGodRayStrength.value = Math.max(burstRay, waveRay)*.42;

    const pulse=(t,sigma)=>Math.exp(-.5*((filmTime-t)/sigma)**2);
    const peakHit=Math.max(pulse(10.03,.05),pulse(13.02,.12));
    const flyby=pulse(6.6,.13);
    const flash=t=>filmTime<t?0:Math.exp(-(filmTime-t)/.06);
    const white=.55*flash(10), gold=.35*flash(13);
    const fx=cinemaFxPass.uniforms;
    fx.uImpact.value=Math.max(peakHit,flyby);
    fx.uFlash.value.set(white+gold,white+.84*gold,white+.55*gold);
    fx.uStrength.value=.12+.48*Math.max(peakHit,flyby);
    const fireworkGlow = Math.exp(-Math.pow((filmTime - FILM.cues.fireworksStart) / 1.5, 2.0)) * 0.25;
    const textCalm = THREE.MathUtils.smoothstep(filmTime, FILM.cues.letterSolidStart - 0.5, FILM.cues.letterSolidStart + 1.5);

    const baseStr = THREE.MathUtils.lerp(POST_CONFIG.bloom.baseStrength, POST_CONFIG.bloom.textStrength, textCalm);
    bloomPass.strength = THREE.MathUtils.lerp(baseStr, POST_CONFIG.bloom.blastStrength, Math.max(peakHit, fireworkGlow));
    bloomPass.threshold = THREE.MathUtils.lerp(POST_CONFIG.bloom.threshold-.12*peakHit, 1.18, textCalm);
  };

  const setSize = (width, height) => {
    qualityDpr = Math.min(qualityDpr, dprLimit(width, height));
    renderer.setPixelRatio(qualityDpr);
    composer.setPixelRatio(qualityDpr);
    composer.setSize(width, height);
    cinemaFxPass.uniforms.uMobile.value = isCompact(width, height) ? 1 : 0;
    cinemaFxPass.uniforms.uAspect.value = width / Math.max(1, height);
  };

  // 自适应画质分档：若连续掉帧低于 48fps 自动微降 DPR 保流畅，稳定高帧率时温和回升
  let perfTimer = 0;
  let slowFrames = 0;
  let fastFrames = 0;
  const updateAdaptiveQuality = (delta) => {
    if (!delta || delta > 0.15) return;
    perfTimer += delta;
    if (delta > 1 / 48) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (delta < 1 / 58) fastFrames++;
    else fastFrames = 0;

    if (perfTimer < 2.0) return;
    perfTimer = 0;

    const cap = dprLimit(window.innerWidth, window.innerHeight);
    if (slowFrames > 45 && qualityDpr > 1.0) {
      qualityDpr = Math.max(1.0, qualityDpr - 0.15);
      slowFrames = 0;
      setSize(window.innerWidth, window.innerHeight);
    } else if (fastFrames > 110 && qualityDpr < cap) {
      qualityDpr = Math.min(cap, qualityDpr + 0.1);
      fastFrames = 0;
      setSize(window.innerWidth, window.innerHeight);
    }
  };

  return {
    composer,
    bloomPass,
    update,
    updateAdaptiveQuality,
    setSize,
  };
}
