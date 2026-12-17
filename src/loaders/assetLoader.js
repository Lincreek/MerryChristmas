import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';
import { FontLoader } from 'three/addons/loaders/FontLoader.js';
import { TTFLoader } from 'three/addons/loaders/TTFLoader.js';
import { ASSET_CONFIG, SCENE_ANCHORS } from '../config.js?v=31';

/**
 * 统一资产加载器
 * 1. 加载本地气球字体（含 JSON Typeface 兜底）
 * 2. 完整预留 GLTFLoader 主圣诞树、礼物盒与外部 HDRI 环境贴图异步加载流水线
 */
export class AssetManager {
  constructor(renderer) {
    this.renderer = renderer;
    this.loadingManager = new THREE.LoadingManager();
    this.gltfLoader = new GLTFLoader(this.loadingManager);
    this.rgbeLoader = new RGBELoader(this.loadingManager);
    this.ttfLoader = new TTFLoader(this.loadingManager);
    this.fontLoader = new FontLoader(this.loadingManager);
  }

  /**
   * 只解析立体字的轮廓，手写副标题由 Canvas 直接加载字体。
   */
  async loadFonts() {
    let balloonFont = null;

    try {
      const balloonTTFJson = await this.ttfLoader.loadAsync(ASSET_CONFIG.balloonFontTTF);
      balloonFont = this.fontLoader.parse(balloonTTFJson);
    } catch (err) {
      console.warn('[AssetManager] TTF balloon font fallback to typeface.json:', err);
      balloonFont = await this.fontLoader.loadAsync(ASSET_CONFIG.fallbackTypefaceJSON);
    }

    return { balloonFont };
  }

  /**
   * 预留外部高精度 HDRI 极夜贴图加载接口（若配置了 ASSET_CONFIG.externalHDRI 则自动启用）
   */
  async loadOptionalHDRI(scene) {
    if (!ASSET_CONFIG.externalHDRI) return null;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const hdrTexture = await this.rgbeLoader.loadAsync(ASSET_CONFIG.externalHDRI);
    const envRT = pmrem.fromEquirectangular(hdrTexture);
    scene.environment = envRT.texture;

    hdrTexture.dispose();
    pmrem.dispose();
    return envRT.texture;
  }

  /**
   * 预留 GLTFLoader 加载外部主圣诞树与礼物盒模型
   * 当 ASSET_CONFIG 中配置了 .glb 路径时：
   * - 自动校准包围盒尺寸与底部接地高度 (SCENE_ANCHORS.groundY)
   * - 开启阴影投射/接收并强化 PBR 环境反射与自发光灯串节点
   * - 平滑卸载默认程序化占位网格
   */
  async loadOptionalGLTFScene({ scene, proceduralTreeGroup, proceduralGiftsGroup }) {
    const results = { customTree: null, customGifts: null };

    if (ASSET_CONFIG.externalTreeGLB) {
      try {
        const gltf = await this.gltfLoader.loadAsync(ASSET_CONFIG.externalTreeGLB);
        const treeRoot = gltf.scene;
        this._normalizeAndEnhanceGLTF(treeRoot, {
          targetHeight: 7.4,
          anchorPosition: SCENE_ANCHORS.treeCenter,
        });

        if (proceduralTreeGroup) {
          proceduralTreeGroup.visible = false;
        }
        scene.add(treeRoot);
        results.customTree = treeRoot;
      } catch (err) {
        console.error('[AssetManager] 主圣诞树 GLB 加载失败，继续使用内置覆雪松树实景:', err);
      }
    }

    if (ASSET_CONFIG.externalGiftsGLB) {
      try {
        const gltf = await this.gltfLoader.loadAsync(ASSET_CONFIG.externalGiftsGLB);
        const giftsRoot = gltf.scene;
        this._normalizeAndEnhanceGLTF(giftsRoot, {
          targetHeight: 1.35,
          anchorPosition: new THREE.Vector3(0, SCENE_ANCHORS.groundY, 1.4),
        });

        if (proceduralGiftsGroup) {
          proceduralGiftsGroup.visible = false;
        }
        scene.add(giftsRoot);
        results.customGifts = giftsRoot;
      } catch (err) {
        console.error('[AssetManager] 礼物盒 GLB 加载失败，继续使用内置丝带礼盒群:', err);
      }
    }

    return results;
  }

  _normalizeAndEnhanceGLTF(root, { targetHeight, anchorPosition }) {
    const box = new THREE.Box3().setFromObject(root);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    if (size.y > 0.0001) {
      const scale = targetHeight / size.y;
      root.scale.setScalar(scale);
    }

    // 重新计算缩放后的包围盒，确保模型底部严丝合缝贴合雪地
    const scaledBox = new THREE.Box3().setFromObject(root);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);

    root.position.set(
      anchorPosition.x - scaledCenter.x,
      anchorPosition.y - scaledBox.min.y,
      anchorPosition.z - scaledCenter.z
    );

    root.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;

      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const mat of mats) {
        if (!mat) continue;
        if ('envMapIntensity' in mat) mat.envMapIntensity = 1.45;
        // 自动识别模型内灯串/星顶材质并赋予 HDR 泛光亮度
        if (mat.emissive && (mat.emissive.r + mat.emissive.g + mat.emissive.b > 0.2)) {
          mat.emissiveIntensity = Math.max(mat.emissiveIntensity || 1.0, 2.8);
        }
      }
    });
  }
}
