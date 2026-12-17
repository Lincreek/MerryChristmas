import * as THREE from 'three';
import { CAMERA_CONFIG, FILM, TREE } from './config.js?v=31';
import { AssetManager } from './loaders/assetLoader.js?v=31';
import { setupPolarNightEnvironment } from './scene/environment.js?v=31';
import { createChristmasPlazaScene } from './scene/christmasScene.js?v=31';
import { createBalloonTypography } from './scene/balloonText.js?v=31';
import { createNeonSubtitle } from './scene/neonScript.js?v=31';
import { createAntiGravityParticles } from './scene/particles.js?v=31';
import { createScrollCameraRig } from './camera/cameraRig.js?v=31';
import { createCinemaPostPipeline } from './postprocessing/composer.js?v=31';
import { HolidaySoundEngine } from './audio/soundEngine.js?v=31';

/**
 * 圣诞节 36 秒互动动画渲染入口
 * 支持 URL 查询参数：
 * - ?t=11.0  : 直接跳转至指定秒数审镜（自动隐藏开场帷幕）
 */
async function bootstrap() {
  const urlParams = new URLSearchParams(window.location.search);
  const jumpTimeParam = urlParams.has('t') ? parseFloat(urlParams.get('t')) : null;

  const canvas = document.getElementById('webgl-canvas');
  const loaderOverlay = document.getElementById('loader-overlay');
  const entranceGate = document.getElementById('cinema-entrance');
  const enterSoundBtn = document.getElementById('enter-sound-btn');
  const enterMuteBtn = document.getElementById('enter-mute-btn');
  const hud = document.getElementById('cinema-hud');
  const actIndicator = document.getElementById('act-indicator');
  const scrollHint = document.getElementById('scroll-hint');
  const wishHint = document.getElementById('wish-hint');
  const lensTelemetry = document.getElementById('lens-telemetry');
  const progressBar = document.getElementById('scroll-progress-bar');
  const autoTourBtn = document.getElementById('auto-tour-btn');
  const soundToggleBtn = document.getElementById('sound-toggle-btn');


  // 1. 初始化渲染器（开启静态阴影烘焙：shadowMap.autoUpdate = false，节省每帧 1/3 GPU 重绘！）
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });

  if ('physicallyCorrectLights' in renderer) {
    renderer.physicallyCorrectLights = true;
  }

  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;

  const soundEngine = new HolidaySoundEngine();

  // 2. 初始化三维场景与透视摄影机
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(
    52,
    window.innerWidth / window.innerHeight,
    CAMERA_CONFIG.near,
    CAMERA_CONFIG.far
  );

  const envRig = setupPolarNightEnvironment(renderer, scene);

  const assetManager = new AssetManager(renderer);
  await assetManager.loadOptionalHDRI(scene);
  const { balloonFont } = await assetManager.loadFonts();

  const plazaScene = createChristmasPlazaScene(scene);

  await assetManager.loadOptionalGLTFScene({
    scene,
    proceduralTreeGroup: plazaScene.proceduralTreeGroup,
    proceduralGiftsGroup: plazaScene.proceduralGiftsGroup,
  });

  const balloonText = createBalloonTypography(balloonFont);
  balloonText.setAspect(camera.aspect);
  scene.add(balloonText.group);

  const neonSubtitle = createNeonSubtitle();
  neonSubtitle.setAspect(camera.aspect);
  scene.add(neonSubtitle.group);

  const particleSystem = createAntiGravityParticles(scene);
  const postPipeline = createCinemaPostPipeline(renderer, scene, camera);

  // 六幕电影章节实时标题
  const resolveActLabel = (t) => {
    if (t < FILM.cues.spiralStart) return '序 · 星引';
    if (t < FILM.cues.spiralTop) return 'I · 追光';
    if (t < FILM.cues.release) return 'II · 星芒';
    if (t < FILM.cues.cascade[1]) return 'III · 金瀑';
    if (t < FILM.cues.auroraBloom) return 'IV · 光环';
    if (t < FILM.cues.heroArrive) return 'V · 极光';
    return 'VI · 星尘成字';
  };

  // 短暂露出章节名称，暂停时保留播放控制，触屏轻点与键盘聚焦均可唤醒。
  let experienceStarted = false;
  let controlsPinned = false;
  let hideControlsAt = 0;
  let hideChapterAt = 0;
  let allowSceneTap = false;
  const updateHintCopy = () => {
    scrollHint.textContent = window.matchMedia('(pointer: coarse), (max-width: 720px)').matches
      ? '上下滑动调整进度 · 轻触画面显示按钮'
      : '上下滚动调整进度';
  };
  updateHintCopy();

  const wakeControls = (duration = 2600) => {
    if (!experienceStarted) return;
    hideControlsAt = performance.now() + duration;
    hud.classList.add('is-awake');
  };
  hud.addEventListener('focusin', () => wakeControls());
  hud.addEventListener('pointerdown', () => wakeControls());

  const setControl = (button, icon, label) => {
    button.dataset.icon = icon;
    button.setAttribute('aria-label', label);
    button.title = label;
  };
  const updateSoundBtnLabel = (muted) => {
    setControl(soundToggleBtn, muted ? 'muted' : 'sound', muted ? '开启声音' : '静音');
  };
  const enterScene = () => {
    experienceStarted = true;
    entranceGate.inert = true;
    entranceGate.classList.add('is-hidden');
    hud.classList.add('is-ready');
  };
  const setHint = (element, visible) => {
    if (element.classList.contains('is-visible') === visible) return;
    element.classList.toggle('is-visible', visible);
    element.setAttribute('aria-hidden', String(!visible));
  };

  // 3. 构建主时钟电影导演控制器
  let rollAt = 0;
  const cameraRig = createScrollCameraRig(camera, {
    onManualStart: () => {
      rollAt = 0;
      allowSceneTap = false;
      if (!experienceStarted) {
        enterScene();
        controlsPinned = true;
        updateSoundBtnLabel(true);
      }
      wakeControls();
    },
    onTelemetry: ({ progress, time, fov }) => {
      if (!experienceStarted) return;
      const now = performance.now();
      const label = resolveActLabel(time);
      if (actIndicator.textContent !== label) {
        actIndicator.textContent = label;
        hideChapterAt = now + 1600;
        hud.classList.add('is-chapter');
      }
      if (hideChapterAt && now >= hideChapterAt) {
        hud.classList.remove('is-chapter');
        hideChapterAt = 0;
      }
      if (!controlsPinned && hideControlsAt && now >= hideControlsAt) {
        const focused = hud.contains(document.activeElement) && document.activeElement.matches(':focus-visible');
        const hovering = window.matchMedia('(hover: hover)').matches && hud.matches(':hover');
        if (focused || hovering) hideControlsAt = now + 1200;
        else {
          hud.classList.remove('is-awake');
          hideControlsAt = 0;
        }
      }
      if (hideControlsAt) {
        progressBar.style.transform = `scaleX(${progress.toFixed(4)})`;
        const equivMM = Math.round(12 / Math.tan(THREE.MathUtils.degToRad(fov * 0.5)));
        const info = `${equivMM}mm · ${time.toFixed(1)}s · ${Math.round(progress * 100)}%`;
        if (lensTelemetry.textContent !== info) lensTelemetry.textContent = info;
      }
      setHint(scrollHint, time > FILM.cues.release + 0.8 && time < FILM.cues.cascade[1]);
      setHint(wishHint, time > FILM.cues.neonWrite[1] && (time < FILM.duration || !!hideControlsAt));
    },
    onTourStateChange: ({ isTouring, isAtEnd }) => {
      controlsPinned = !isTouring && !isAtEnd;
      if (isTouring) setControl(autoTourBtn, 'pause', '暂停播放');
      else if (isAtEnd) setControl(autoTourBtn, 'replay', '重新播放');
      else setControl(autoTourBtn, 'play', '继续播放');
      wakeControls(isAtEnd ? 5200 : 2200);
    },
    onFinaleReached: () => {
      particleSystem.emitBurst(new THREE.Vector3(0.0, TREE.starY + 0.35, 0.0), 26);
      particleSystem.emitBurst(new THREE.Vector3(-1.3, TREE.starY - 0.55, -0.2), 18);
      particleSystem.emitBurst(new THREE.Vector3(1.3, TREE.starY - 0.55, -0.2), 18);
      soundEngine.playFinaleShimmer();
    },
  });

  // 4. 开场仪式入口与双联控制按钮
  const launchExperience = (startMuted = false) => {
    if (experienceStarted) return;
    enterScene();
    updateSoundBtnLabel(startMuted);
    rollAt = performance.now() + 600;
    if (!startMuted) enableSound();
  };

  const enableSound = async () => {
    soundToggleBtn.disabled = true;
    try {
      await soundEngine.unlockAndStart(false);
    } catch (err) {
      console.warn('无法开启声音', err);
    } finally {
      updateSoundBtnLabel(!soundEngine.isStarted);
      soundToggleBtn.disabled = false;
    }
  };
  enterSoundBtn.addEventListener('click', () => launchExperience(false));
  enterMuteBtn.addEventListener('click', () => launchExperience(true));
  autoTourBtn.addEventListener('click', () => {
    rollAt = 0;
    cameraRig.toggleAutoTour(() => soundEngine.playOpeningAudioScore());
  });
  soundToggleBtn.addEventListener('click', () => {
    wakeControls();
    if (soundEngine.isStarted) updateSoundBtnLabel(soundEngine.toggleMute());
    else enableSound();
  });

  // 5. 红箔气球指针交互
  const pointerNDC = new THREE.Vector2();
  const updatePointerNDC = (e) => {
    pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
  };

  const tapStart = new THREE.Vector2();
  canvas.addEventListener('pointerdown', (e) => {
    allowSceneTap = e.isPrimary && e.button === 0;
    tapStart.set(e.clientX, e.clientY);
  });
  canvas.addEventListener('pointercancel', () => { allowSceneTap = false; });
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (allowSceneTap && Math.hypot(e.clientX - tapStart.x, e.clientY - tapStart.y) >= 10) {
        allowSceneTap = false;
      }
      if (!experienceStarted || e.pointerType === 'touch' || e.buttons) return;
      wakeControls();
      updatePointerNDC(e);
      if (cameraRig.rigState.time > FILM.cues.letterSolidStart) {
        balloonText.handlePointer(pointerNDC, camera, false, (pt, count) => {
          particleSystem.emitBurst(pt, count);
          soundEngine.playBalloonChime(Math.round((pt.x + 4) * 3), false);
        });
      } else if (document.body.style.cursor) {
        document.body.style.cursor = '';
      }
    },
    { passive: true }
  );

  const skyRaycaster = new THREE.Raycaster();
  const skyPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 20.5);
  const skyHit = new THREE.Vector3();

  canvas.addEventListener('click', (e) => {
    if (!experienceStarted || !allowSceneTap) return;
    allowSceneTap = false;
    wakeControls();
    if (cameraRig.rigState.time < FILM.cues.heroArrive) return;
    updatePointerNDC(e);
    const hitBalloon = balloonText.handlePointer(pointerNDC, camera, true, (pt, count) => {
      particleSystem.emitBurst(pt, count);
      soundEngine.playBalloonChime(Math.round((pt.x + 4) * 5), true);
    });

    // 未点中气球时，点击夜空即可放飞一发专属双阶段 GPU 烟花（升空拖尾 + 垂柳爆裂）！
    if (!hitBalloon && pointerNDC.y > 0) {
      skyRaycaster.setFromCamera(pointerNDC, camera);
      if (skyRaycaster.ray.intersectPlane(skyPlane, skyHit)) {
        const fx = THREE.MathUtils.clamp(skyHit.x, -15.5, 15.5);
        const fy = THREE.MathUtils.clamp(skyHit.y, 4.8, 13.2);
        plazaScene.launchFireworkAt?.(fx, fy, -20.5);
        soundEngine.playBalloonChime(Math.round(Math.abs(fx) * 2 + fy), true);
      }
    }
  });

  const onResize = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    balloonText.setAspect(camera.aspect);
    neonSubtitle.setAspect(camera.aspect);
    updateHintCopy();
    renderer.setSize(w, h);
    postPipeline.setSize(w, h);
  };
  window.addEventListener('resize', onResize);

  // 首帧着色器全量预热 + 烘焙静态阴影贴图（消除起播与星尘/气球首次出现的掉帧）
  renderer.compile(scene, camera);
  renderer.shadowMap.needsUpdate = true;

  if (jumpTimeParam !== null && !Number.isNaN(jumpTimeParam)) {
    enterScene();
    cameraRig.jumpToTime(jumpTimeParam);
  } else {
    entranceGate.inert = false;
    balloonText.update(0, 0);
  }

  if (loaderOverlay) {
    loaderOverlay.classList.add('is-hidden');
  }

  const clock = new THREE.Clock();

  function animate() {
    requestAnimationFrame(animate);
    if (document.hidden) {
      clock.getDelta();
      return;
    }

    const delta = clock.getDelta();
    const elapsed = clock.elapsedTime;

    if (rollAt && performance.now() >= rollAt) {
      rollAt = 0;
      cameraRig.startFullCinemaShow();
    }
    const frame = cameraRig.update(delta);
    const {
      progress,
      time: filmTime,
      sceneTime,
      focusDistance,
      igniteProgress,
      velocityFx,
      blastImpact,
      burstAge,
    } = frame;

    soundEngine.syncFilmTime(filmTime,frame.playing);

    const textClearance = THREE.MathUtils.smoothstep(
      filmTime,
      FILM.cues.letterSolidStart - 0.6,
      FILM.cues.letterSolidStart + 0.4
    );

    envRig.update(sceneTime, igniteProgress, filmTime);
    const balloonsGrowing = balloonText.update(sceneTime, filmTime);
    if (balloonsGrowing) {
      renderer.shadowMap.needsUpdate = true;
    }
    neonSubtitle.update(sceneTime, filmTime);
    plazaScene.update({
      camera,
      pixelRatio: renderer.getPixelRatio(),
      viewportHeight: window.innerHeight,
      sceneTime,
      filmTime,
      igniteProgress,
      scrollProgress: progress,
      blastImpact,
      burstAge,
    });
    particleSystem.update(sceneTime, delta * frame.timeScale, focusDistance, velocityFx, textClearance);

    postPipeline.update({ elapsed, filmTime, blastImpact, velocityFx });
    postPipeline.composer.render(delta);
    postPipeline.updateAdaptiveQuality(delta);

  }

  animate();
}

bootstrap().catch((err) => {
  console.error('[MerryChristmas 3D] 初始化异常:', err);
});
