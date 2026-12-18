import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { XREstimatedLight } from 'three/examples/jsm/webxr/XREstimatedLight.js';
import {
  REAL_LVM3_HEIGHT_M,
  applyStageInspection,
  buildProceduralLVM3,
  disposeObject3D,
  loadRocketFromGLB,
} from './LVM3Model.js';

export const PREVIEW_BASE_SCALE = 0.095; // ~4.13 scene units tall in 3D preview

/**
 * Checks device WebXR AR capabilities, HTTPS context, and camera permission state.
 */
export async function checkARCapabilities() {
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isSecureContext = Boolean(window.isSecureContext);
  const hasWebXR = Boolean(typeof navigator !== 'undefined' && navigator.xr);

  let cameraPermission = 'unknown';
  try {
    if (navigator.permissions?.query) {
      const res = await navigator.permissions.query({ name: 'camera' });
      cameraPermission = res.state; // 'granted' | 'prompt' | 'denied'
    }
  } catch {
    // Some browsers (e.g. Safari/Firefox) do not support querying 'camera'
    cameraPermission = 'unknown';
  }

  let immersiveArSupported = false;
  if (hasWebXR && navigator.xr.isSessionSupported) {
    try {
      immersiveArSupported = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      immersiveArSupported = false;
    }
  }

  return {
    isIOS,
    isAndroid,
    isSecureContext,
    hasWebXR,
    immersiveArSupported,
    cameraPermission,
  };
}

/**
 * Creates a sleek futuristic cyan WebXR hit-test reticle ring.
 */
function createARReticle() {
  const reticle = new THREE.Group();
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;

  const outerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 48),
    new THREE.MeshBasicMaterial({
      color: 0x38d9ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    })
  );
  outerRing.rotation.x = -Math.PI / 2;
  reticle.add(outerRing);

  const innerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.06, 0.08, 36),
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  innerRing.rotation.x = -Math.PI / 2;
  innerRing.position.y = 0.002;
  reticle.add(innerRing);

  // 4 cardinal alignment ticks
  for (let i = 0; i < 4; i++) {
    const tick = new THREE.Mesh(
      new THREE.PlaneGeometry(0.018, 0.065),
      new THREE.MeshBasicMaterial({ color: 0x6ce5ff, side: THREE.DoubleSide })
    );
    const angle = (i * Math.PI) / 2;
    tick.rotation.x = -Math.PI / 2;
    tick.rotation.z = angle;
    tick.position.set(Math.sin(angle) * 0.23, 0.003, Math.cos(angle) * 0.23);
    reticle.add(tick);
  }

  return reticle;
}

export class ARSceneManager {
  constructor(mountEl, overlayEl, callbacks = {}) {
    this.mountEl = mountEl;
    this.overlayEl = overlayEl;
    this.callbacks = callbacks;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x061222);

    const width = Math.max(mountEl.clientWidth, 1);
    const height = Math.max(mountEl.clientHeight, 1);

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.02, 220);
    this.camera.position.set(4.6, 2.7, 6.8);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.xr.enabled = true;

    this.mountEl.appendChild(this.renderer.domElement);

    // Environment map for metallic PBR reflections (nozzles, struts, foil)
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    // Studio & AR lighting
    this.hemiLight = new THREE.HemisphereLight(0xdceeff, 0x1b2d42, 1.45);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
    this.keyLight.position.set(5, 11, 6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 30;
    const d = 4.5;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);

    this.rimLight = new THREE.DirectionalLight(0x52c7ff, 0.9);
    this.rimLight.position.set(-6, 4, -5);
    this.scene.add(this.rimLight);

    // OrbitControls for desktop / mobile 3D preview
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 2.05, 0);
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 14.0;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.65;

    // Preview studio launchpad deck (hidden during AR)
    this.previewStage = new THREE.Group();
    this._buildPreviewStage();
    this.scene.add(this.previewStage);

    // AR ground shadow catcher (visible only in AR after placement)
    this.arShadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.ShadowMaterial({ opacity: 0.42 })
    );
    this.arShadowPlane.rotation.x = -Math.PI / 2;
    this.arShadowPlane.receiveShadow = true;
    this.arShadowPlane.visible = false;
    this.scene.add(this.arShadowPlane);

    // Rocket container (pivot at bottom center y=0)
    this.rocketContainer = new THREE.Group();
    this.rocketContainer.scale.setScalar(PREVIEW_BASE_SCALE);
    this.scene.add(this.rocketContainer);

    this.rocketModel = buildProceduralLVM3();
    this.rocketContainer.add(this.rocketModel);

    // WebXR Reticle & Session state
    this.reticle = createARReticle();
    this.scene.add(this.reticle);

    this.xrSession = null;
    this.hitTestSource = null;
    this.referenceSpace = null;
    this.xrLight = null;
    this.isARActive = false;
    this.isRocketPlaced = false;
    this.surfaceDetected = false;
    this.arScale = 1 / 25; // Default 1:25 scale = 1.74m tall on floor
    this.arRotationY = 0;

    // Gesture state for AR touch pinch-to-scale & drag-to-rotate
    this._gesture = {
      activePointers: new Map(),
      lastPinchDist: null,
      lastDragX: null,
    };

    this.controller = this.renderer.xr.getController(0);
    this.scene.add(this.controller);
    this._onSelect = () => this.placeRocketAtReticle();
    this.controller.addEventListener('select', this._onSelect);

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this._bindARGestures();
    this._startRenderLoop();
  }

  _buildPreviewStage() {
    const grid = new THREE.GridHelper(12, 24, 0x265278, 0x10273e);
    grid.position.y = -0.005;
    this.previewStage.add(grid);

    const pad = new THREE.Mesh(
      new THREE.CircleGeometry(1.15, 64),
      new THREE.MeshStandardMaterial({
        color: 0x0b2239,
        roughness: 0.72,
        metalness: 0.25,
      })
    );
    pad.rotation.x = -Math.PI / 2;
    pad.receiveShadow = true;
    this.previewStage.add(pad);

    const glowRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.16, 0.015, 10, 80),
      new THREE.MeshBasicMaterial({ color: 0x38d9ff })
    );
    glowRing.rotation.x = Math.PI / 2;
    glowRing.position.y = 0.012;
    this.previewStage.add(glowRing);

    const outerTickRing = new THREE.Mesh(
      new THREE.RingGeometry(1.42, 1.44, 72),
      new THREE.MeshBasicMaterial({
        color: 0x2674a6,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.55,
      })
    );
    outerTickRing.rotation.x = -Math.PI / 2;
    outerTickRing.position.y = 0.004;
    this.previewStage.add(outerTickRing);
  }

  _bindARGestures() {
    const el = this.overlayEl;
    if (!el) return;

    this._onBeforeXRSelect = (e) => {
      // Prevent taps on HUD buttons from triggering WebXR placement 'select'
      if (e.target && e.target.closest?.('[data-hud-interactive="true"]')) {
        e.preventDefault();
      }
    };
    el.addEventListener('beforexrselect', this._onBeforeXRSelect);

    this._onTouchStart = (e) => {
      if (!this.isARActive || !this.isRocketPlaced) return;
      if (e.target?.closest?.('[data-hud-interactive="true"]')) return;

      if (e.touches.length === 1) {
        this._gesture.lastDragX = e.touches[0].clientX;
        this._gesture.lastPinchDist = null;
      } else if (e.touches.length === 2) {
        this._gesture.lastDragX = null;
        this._gesture.lastPinchDist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
      }
    };

    this._onTouchMove = (e) => {
      if (!this.isARActive || !this.isRocketPlaced) return;
      if (e.target?.closest?.('[data-hud-interactive="true"]')) return;

      if (e.touches.length === 1 && this._gesture.lastDragX !== null) {
        const dx = e.touches[0].clientX - this._gesture.lastDragX;
        this._gesture.lastDragX = e.touches[0].clientX;
        this.setARRotation(this.arRotationY + dx * 0.01);
      } else if (e.touches.length === 2 && this._gesture.lastPinchDist) {
        const dist = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        const factor = dist / this._gesture.lastPinchDist;
        this._gesture.lastPinchDist = dist;
        this.setARScale(this.arScale * factor);
      }
    };

    this._onTouchEnd = () => {
      this._gesture.lastDragX = null;
      this._gesture.lastPinchDist = null;
    };

    el.addEventListener('touchstart', this._onTouchStart, { passive: true });
    el.addEventListener('touchmove', this._onTouchMove, { passive: true });
    el.addEventListener('touchend', this._onTouchEnd, { passive: true });
  }

  _startRenderLoop() {
    this.renderer.setAnimationLoop((time, xrFrame) => {
      if (this.isARActive && xrFrame && this.hitTestSource && this.referenceSpace) {
        this._processHitTest(xrFrame);
      } else if (!this.isARActive) {
        this.controls.update();
      }
      this.renderer.render(this.scene, this.camera);
    });
  }

  _processHitTest(xrFrame) {
    const hits = xrFrame.getHitTestResults(this.hitTestSource);
    let foundHorizontal = false;

    for (let i = 0; i < hits.length; i++) {
      const pose = hits[i].getPose(this.referenceSpace);
      if (!pose) continue;

      // Verify hit surface is horizontal (floors, tables, flat ground)
      const q = pose.transform.orientation;
      const quat = new THREE.Quaternion(q.x, q.y, q.z, q.w);
      const normal = new THREE.Vector3(0, 1, 0).applyQuaternion(quat);

      if (normal.y >= 0.78) {
        foundHorizontal = true;
        if (!this.isRocketPlaced) {
          this.reticle.visible = true;
          this.reticle.matrix.fromArray(pose.transform.matrix);
        } else {
          this.reticle.visible = false;
        }
        break;
      }
    }

    if (!foundHorizontal) {
      this.reticle.visible = false;
    }

    if (foundHorizontal !== this.surfaceDetected) {
      this.surfaceDetected = foundHorizontal;
      this.callbacks.onSurfaceDetected?.(foundHorizontal);
    }
  }

  placeRocketAtReticle() {
    if (!this.isARActive || !this.reticle.visible) return;
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    this.reticle.matrix.decompose(pos, quat, scl);

    this.rocketContainer.position.copy(pos);
    this.rocketContainer.rotation.set(0, this.arRotationY, 0);
    this.rocketContainer.scale.setScalar(this.arScale);
    this.rocketContainer.visible = true;

    this.arShadowPlane.position.set(pos.x, pos.y, pos.z);
    this.arShadowPlane.visible = true;

    // Position key shadow light above the placed rocket
    this.keyLight.position.set(pos.x + 3, pos.y + 8, pos.z + 4);
    this.keyLight.target.position.copy(pos);
    this.keyLight.target.updateMatrixWorld();

    this.reticle.visible = false;
    this.isRocketPlaced = true;
    this.callbacks.onPlacedChange?.(true);
  }

  repositionRocket() {
    if (!this.isARActive) return;
    this.isRocketPlaced = false;
    this.rocketContainer.visible = false;
    this.arShadowPlane.visible = false;
    this.callbacks.onPlacedChange?.(false);
  }

  resetARTransform(defaultScale = 1 / 25) {
    this.setARScale(defaultScale);
    this.setARRotation(0);
  }

  setARScale(nextScale) {
    const clamped = THREE.MathUtils.clamp(nextScale, 1 / 120, 1.0);
    this.arScale = clamped;
    if (this.isARActive) {
      this.rocketContainer.scale.setScalar(clamped);
    }
    this.callbacks.onScaleChange?.(clamped);
  }

  setARRotation(radians) {
    this.arRotationY = radians;
    if (this.isARActive) {
      this.rocketContainer.rotation.y = radians;
    }
    this.callbacks.onRotationChange?.(radians);
  }

  setPreviewAutoRotate(enabled) {
    this.controls.autoRotate = enabled;
  }

  setStageInspection(stageId, exploded) {
    applyStageInspection(this.rocketModel, stageId, exploded);
  }

  resetPreviewCamera() {
    this.camera.position.set(4.6, 2.7, 6.8);
    this.controls.target.set(0, 2.05, 0);
    this.controls.update();
  }

  async replaceRocketWithGLB(fileOrUrl, onProgress) {
    const loaded = await loadRocketFromGLB(fileOrUrl, onProgress);
    this.rocketContainer.remove(this.rocketModel);
    disposeObject3D(this.rocketModel);
    this.rocketModel = loaded;
    this.rocketContainer.add(this.rocketModel);
    return loaded.userData;
  }

  restoreProceduralRocket() {
    if (this.rocketModel?.userData?.isProcedural) return;
    this.rocketContainer.remove(this.rocketModel);
    disposeObject3D(this.rocketModel);
    this.rocketModel = buildProceduralLVM3();
    this.rocketContainer.add(this.rocketModel);
    return this.rocketModel.userData;
  }

  async startAR() {
    if (!window.isSecureContext) {
      throw new Error('WebXR requires HTTPS. Deploy on Vercel or open over HTTPS.');
    }
    if (!navigator.xr) {
      throw new Error('WebXR is not available in this browser. Use Chrome on an ARCore Android phone.');
    }

    const supported = await navigator.xr.isSessionSupported('immersive-ar');
    if (!supported) {
      throw new Error('This device or browser does not support WebXR immersive AR.');
    }

    const sessionInit = {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'local-floor', 'light-estimation'],
    };
    if (this.overlayEl) {
      sessionInit.domOverlay = { root: this.overlayEl };
    }

    const session = await navigator.xr.requestSession('immersive-ar', sessionInit);
    this.xrSession = session;
    this.isARActive = true;
    this.isRocketPlaced = false;
    this.surfaceDetected = false;

    // Crucial: Clear opaque background so phone camera feed passes through
    this.scene.background = null;
    this.previewStage.visible = false;
    this.controls.enabled = false;
    this.rocketContainer.visible = false;
    this.arShadowPlane.visible = false;
    applyStageInspection(this.rocketModel, null, false);

    // Attach WebXR light estimation only when explicitly enabled on the session
    const hasLightEst =
      typeof session.enabledFeatures?.has === 'function'
        ? session.enabledFeatures.has('light-estimation')
        : Array.isArray(session.enabledFeatures)
        ? session.enabledFeatures.includes('light-estimation')
        : false;

    if (hasLightEst && !this.xrLight) {
      try {
        this.xrLight = new XREstimatedLight(this.renderer, false);
        this.xrLight.addEventListener('estimationstart', () => {
          if (this.isARActive && this.xrLight) {
            this.scene.add(this.xrLight);
            this.hemiLight.intensity = 0.5;
          }
        });
        this.xrLight.addEventListener('estimationend', () => {
          if (this.xrLight) {
            this.scene.remove(this.xrLight);
          }
          this.hemiLight.intensity = 1.45;
        });
      } catch {
        this.xrLight = null;
      }
    }

    this.renderer.xr.setReferenceSpaceType('local-floor');
    await this.renderer.xr.setSession(session);

    try {
      this.referenceSpace = await session.requestReferenceSpace('local-floor');
    } catch {
      this.referenceSpace = await session.requestReferenceSpace('local');
    }

    const viewerSpace = await session.requestReferenceSpace('viewer');
    this.hitTestSource = await session.requestHitTestSource({ space: viewerSpace });

    session.addEventListener('end', () => this._cleanupARSession());
    this.callbacks.onARStateChange?.(true);
  }

  async stopAR() {
    if (this.xrSession) {
      await this.xrSession.end();
    }
  }

  _cleanupARSession() {
    this.xrSession = null;
    this.hitTestSource = null;
    this.referenceSpace = null;
    this.isARActive = false;
    this.isRocketPlaced = false;
    this.surfaceDetected = false;

    if (this.xrLight) {
      this.scene.remove(this.xrLight);
    }

    this.reticle.visible = false;
    this.arShadowPlane.visible = false;
    this.scene.background = new THREE.Color(0x061222);
    this.previewStage.visible = true;
    this.hemiLight.intensity = 1.45;
    this.keyLight.position.set(5, 11, 6);
    this.keyLight.target.position.set(0, 0, 0);

    this.rocketContainer.visible = true;
    this.rocketContainer.position.set(0, 0, 0);
    this.rocketContainer.rotation.set(0, 0, 0);
    this.rocketContainer.scale.setScalar(PREVIEW_BASE_SCALE);

    this.controls.enabled = true;
    this.resetPreviewCamera();

    this.callbacks.onPlacedChange?.(false);
    this.callbacks.onSurfaceDetected?.(false);
    this.callbacks.onARStateChange?.(false);
  }

  resize() {
    if (!this.mountEl || this.isARActive) return;
    const width = Math.max(this.mountEl.clientWidth, 1);
    const height = Math.max(this.mountEl.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.controller.removeEventListener('select', this._onSelect);

    if (this.overlayEl) {
      this.overlayEl.removeEventListener('beforexrselect', this._onBeforeXRSelect);
      this.overlayEl.removeEventListener('touchstart', this._onTouchStart);
      this.overlayEl.removeEventListener('touchmove', this._onTouchMove);
      this.overlayEl.removeEventListener('touchend', this._onTouchEnd);
    }

    if (this.xrSession) {
      this.xrSession.end().catch(() => {});
    }
    if (this.xrLight) {
      this.scene.remove(this.xrLight);
      this.xrLight.dispose?.();
      this.xrLight = null;
    }

    this.renderer.setAnimationLoop(null);
    this.controls.dispose();
    disposeObject3D(this.rocketModel);
    this.envRT.dispose();
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.mountEl) {
      this.mountEl.removeChild(this.renderer.domElement);
    }
  }
}

export { REAL_LVM3_HEIGHT_M };
