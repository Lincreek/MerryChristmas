import * as THREE from 'three';
import { ASSET_CONFIG, CAMERA_CONFIG, FILM, heroDistance } from '../config.js?v=31';

/** 手写祝福使用本地字体，只有移动的笔尖短暂提亮。 */
export function createNeonSubtitle() {
  const group = new THREE.Group();
  group.name = 'NeonSubtitleGroup';

  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  const text = 'Happy New Year';
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;

  const drawText = (family) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '256px ' + family;
    const sample = ctx.measureText(text);
    const fit = Math.min(
      canvas.width * 0.84 / sample.width,
      canvas.height * 0.76 / (sample.actualBoundingBoxAscent + sample.actualBoundingBoxDescent || 256)
    );
    ctx.font = Math.floor(256 * fit) + 'px ' + family;
    const metrics = ctx.measureText(text);
    const x = (canvas.width - metrics.width) * 0.5;
    const baseline = (canvas.height + (metrics.actualBoundingBoxAscent || 180) -
      (metrics.actualBoundingBoxDescent || 54)) * 0.5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // 窄暗边隔开积雪和灯珠；发光集中在笔画，不照亮整片树枝。
    ctx.save();
    ctx.shadowColor = 'rgba(10, 8, 15, 0.9)';
    ctx.shadowBlur = 13;
    ctx.shadowOffsetY = 5;
    ctx.strokeStyle = 'rgba(42, 23, 15, 0.68)';
    ctx.lineWidth = 18;
    ctx.strokeText(text, x, baseline);
    ctx.restore();
    ctx.strokeStyle = '#f8c989';
    ctx.lineWidth = 4;
    ctx.strokeText(text, x, baseline);
    const ink = ctx.createLinearGradient(0, 98, 0, 408);
    ink.addColorStop(0, '#fff9dd');
    ink.addColorStop(0.58, '#ffe6ac');
    ink.addColorStop(1, '#efb763');
    ctx.fillStyle = ink;
    ctx.fillText(text, x, baseline);
    texture.needsUpdate = true;
  };

  drawText('"Snell Roundhand", "Apple Chancery", "Brush Script MT", cursive');
  if (window.FontFace && document.fonts && ASSET_CONFIG.scriptFontTTF) {
    const face = new FontFace('HolidayScript', 'url("' + ASSET_CONFIG.scriptFontTTF + '")');
    face.load().then((loaded) => {
      document.fonts.add(loaded);
      drawText('HolidayScript');
    }).catch(() => {
      // 已有系统手写体可用，字体缺失时不影响其他场景加载。
    });
  }

  const radius = 6.2;
  const arcAngle = 0.62;
  const height = 1.07;
  const arcGeo = new THREE.CylinderGeometry(
    radius,
    radius,
    height,
    64,
    1,
    true,
    -arcAngle * 0.5,
    arcAngle
  );
  arcGeo.translate(0, 0, -radius);

  const neonMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: texture },
      uWriteProgress: { value: 0.0 },
      uIntensity: { value: 0.88 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uWriteProgress;
      uniform float uIntensity;
      varying vec2 vUv;

      void main() {
        vec4 tex = texture2D(uMap, vUv);
        if (tex.a < 0.02) discard;

        // 有效字迹集中在横向 UV [0.08, 0.92] 区间，映射从左向右流光书写
        float normX = (vUv.x - 0.08 - 0.045 * (vUv.y - 0.5)) / 0.84;
        float reveal = 1.0 - smoothstep(uWriteProgress - 0.05, uWriteProgress + 0.03, normX);
        if (reveal < 0.01) discard;

        // 克制书写笔尖亮光与整体亮度，避免叠加全局 Bloom 产生刺眼过曝白雾
        float tipDistance = (normX - uWriteProgress) * 30.0;
        float penTip = exp(-tipDistance * tipDistance) *
                       step(0.02, uWriteProgress) * (1.0 - step(0.99, uWriteProgress));

        vec3 hdrCol = tex.rgb * (uIntensity + 1.18 * penTip);
        gl_FragColor = vec4(hdrCol, tex.a * reveal);
      }
    `,
  });

  const neonMesh = new THREE.Mesh(arcGeo, neonMat);
  neonMesh.renderOrder = 2;
  group.add(neonMesh);

  const halfFovTan = Math.tan(THREE.MathUtils.degToRad(CAMERA_CONFIG.heroFov * 0.5));
  const setAspect = (aspect) => {
    const portrait = 1 - THREE.MathUtils.smoothstep(aspect, 0.58, 0.96);
    const frontZ = 2.83 + portrait * 0.1;
    const viewWidth = 2 * (heroDistance(aspect) - frontZ) * halfFovTan * aspect;
    const scale = Math.min(1.12 + 0.02 * portrait, 0.76 * viewWidth / (radius * arcAngle));
    neonMesh.scale.set(scale, scale * (1 + 0.06 * portrait), 1);
    neonMesh.position.set(0, 0.81 + 0.12 * portrait, frontZ);
  };

  const update = (sceneTime, filmTime = 0) => {
    const pulse = 1.0 + Math.sin(sceneTime * 1.4) * 0.014;
    const writeU = THREE.MathUtils.smoothstep(filmTime, FILM.cues.neonWrite[0], FILM.cues.neonWrite[1]);
    neonMesh.visible = writeU > 0.002;
    // 两端越过字迹边界，避免书写结束时末笔仍然半透明。
    neonMat.uniforms.uWriteProgress.value = THREE.MathUtils.lerp(-0.07, 1.08, writeU);
    neonMat.uniforms.uIntensity.value = 1.12 * pulse;
  };

  return { group, mesh: neonMesh, setAspect, update };
}
