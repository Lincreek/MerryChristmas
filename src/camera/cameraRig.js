import * as THREE from 'three';
import { FILM, worldTime } from '../config.js?v=31';
import { createShotDirector } from './shotDirector.js?v=31';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const { duration, cues, bulletScale } = FILM;
const clampTime = t => clamp(t, 0, duration);
const pulse = (t, center, width) => Math.exp(-Math.pow((t - center) / width, 2));

function speedEffect(t) {
  const stretch = (a, b, c, d) => smoothstep(t, a, b) * (1 - smoothstep(t, c, d));
  return Math.max(
    0.48 * stretch(1.35, 2.75, 3.04, cues.spiralStart),
    0.63 * stretch(3.95, 6.45, 7.65, 9.3),
    0.22 * stretch(cues.release, 13.5, 15, cues.cascade[1]),
    0.32 * stretch(17.4, 18, 19, 21)
  );
}

export function createScrollCameraRig(camera, {
  onTelemetry, onTourStateChange, onManualStart, onFinaleReached,
} = {}) {
  const direct = createShotDirector(camera);
  const pointer = new THREE.Vector2();
  const pointerTarget = new THREE.Vector2();
  const rigState = { time: 0, progress: 0, sceneTime: 0, timeScale: 1 };
  let playing = false;
  let targetTime = 0;
  let touch = null;
  const notify = () => onTourStateChange?.({ isTouring: playing, isAtEnd: rigState.time >= duration });

  function locate(seconds, autoplay) {
    playing = autoplay;
    rigState.time = targetTime = clampTime(seconds);
    rigState.progress = targetTime / duration;
    rigState.sceneTime = worldTime(targetTime);
    notify();
  }

  const startFullCinemaShow = () => locate(0, true);
  const jumpToTime = seconds => locate(seconds, false);

  function toggleAutoTour(onReplay) {
    if (!playing && rigState.time >= duration) {
      onReplay?.();
      startFullCinemaShow();
      return;
    }
    playing = !playing;
    targetTime = rigState.time;
    notify();
  }

  // 原生网页滚动与电影时钟分离。轻触、双指缩放、水平滑动都不接管播放。
  const isControl = e => e.target.closest?.('button, a, input, select, textarea, [contenteditable], .hud-controls');
  const pixelsToTime = pixels => pixels * duration / (7 * Math.max(480, window.innerHeight));
  function seek(time) {
    if (playing) {
      playing = false;
      notify();
    }
    onManualStart?.();
    targetTime = clampTime(time);
  }
  function onWheel(e) {
    if (isControl(e) || e.ctrlKey || e.metaKey || !e.deltaY || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    seek((playing ? rigState.time : targetTime) + pixelsToTime(e.deltaY * unit));
  }
  function onKeyDown(e) {
    if (isControl(e) || e.altKey || e.metaKey || e.ctrlKey) return;
    const t = playing ? rigState.time : targetTime;
    const times = {
      ArrowDown: t + 0.65, ArrowUp: t - 0.65,
      PageDown: t + 4, PageUp: t - 4, ' ': t + (e.shiftKey ? -4 : 4),
      Home: 0, End: duration,
    };
    if (!Object.hasOwn(times, e.key)) return;
    e.preventDefault();
    seek(times[e.key]);
  }
  function onTouchStart(e) {
    touch = null;
    if (isControl(e) || e.touches.length !== 1) return;
    const { clientX, clientY } = e.touches[0];
    touch = { x: clientX, y: clientY, active: false };
  }
  function onTouchMove(e) {
    if (!touch || e.touches.length !== 1) return;
    const { clientX, clientY } = e.touches[0];
    const dy = touch.y - clientY;
    if (!touch.active) {
      if (Math.hypot(clientX - touch.x, dy) < 10) return;
      if (Math.abs(dy) < Math.abs(clientX - touch.x)) {
        touch = null;
        return;
      }
      touch.active = true;
    }
    if (e.cancelable) e.preventDefault();
    seek((playing ? rigState.time : targetTime) + pixelsToTime(dy));
    touch.y = clientY;
  }
  function clearTouch() { touch = null; }
  function onPointerMove(e) {
    if (e.pointerType === 'touch' || isControl(e)) return;
    pointerTarget.set(2 * e.clientX / window.innerWidth - 1, 1 - 2 * e.clientY / window.innerHeight);
  }
  const listeners = [
    ['wheel', onWheel, false], ['keydown', onKeyDown, false], ['pointermove', onPointerMove, true],
    ['touchstart', onTouchStart, true], ['touchmove', onTouchMove, false],
    ['touchend', clearTouch, true], ['touchcancel', clearTouch, true],
  ];
  for (const [type, fn, passive] of listeners) window.addEventListener(type, fn, { passive });

  function update(delta) {
    const dt = clamp(delta, 0, 0.12);
    const prev = rigState.time;
    let t = playing ? clampTime(prev + dt) : lerp(prev, targetTime, 1 - Math.exp(-dt * 11));
    if (!playing && Math.abs(targetTime - t) < 0.001) t = targetTime;
    rigState.time = t;
    rigState.progress = t / duration;
    if ((prev >= duration) !== (t >= duration)) {
      playing = false;
      targetTime = t >= duration ? duration : targetTime;
      notify();
    }
    const slow = smoothstep(t, ...cues.bulletIn) - smoothstep(t, ...cues.bulletOut);
    rigState.timeScale = lerp(1, bulletScale, slow);
    // 暂停或停留在贺卡时，雪花、极光与交互烟花仍然流动。
    rigState.sceneTime += dt * rigState.timeScale;
    const blastImpact = pulse(t, cues.release, 0.36);
    pointer.lerp(pointerTarget, 1 - Math.exp(-dt * 4));
    const focusDistance = direct(t, rigState.sceneTime, pointer);
    if (prev < cues.finale && t >= cues.finale) onFinaleReached?.();
    onTelemetry?.({ ...rigState, fov: camera.fov, focusDistance });
    return {
      ...rigState, playing, focusDistance, blastImpact,
      igniteProgress: clamp((t - cues.spiralStart) / (cues.spiralTop - cues.spiralStart), 0, 1),
      velocityFx: speedEffect(t),
      burstAge: Math.max(0, worldTime(t) - cues.starBurst),
    };
  }

  direct(0, 0, pointer);
  return {
    rigState, startFullCinemaShow, jumpToTime, toggleAutoTour, update,
    dispose() {
      for (const [type, fn] of listeners) window.removeEventListener(type, fn);
    },
  };
}
