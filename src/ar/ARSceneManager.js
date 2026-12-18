import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { XREstimatedLight } from 'three/examples/jsm/webxr/XREstimatedLight.js';
import { LaunchEffects } from './LaunchEffects.js';
import {
  REAL_LVM3_HEIGHT_M,
  applyStageInspection,
  buildProceduralLVM3,
  disposeObject3D,
  loadRocketFromGLB,
} from './LVM3Model.js';

export const PREVIEW_BASE_SCALE = 0.095; // ~4.13 m scene units in 3D preview
export const VR_BASE_SCALE = 1 / 10;     // 4.35 m tall standing 5.5 m away on VR launchpad

/**
 * Checks device WebXR AR & VR capabilities, HTTPS context, and camera permission state.
 */
export async function checkXRCapabilities() {
  const ua = navigator.userAgent || '';
  const isIOS =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const isSecureContext = Boolean(window.isSecureContext);
  const hasWebXR = Boolean(typeof navigator !== 'undefined' && navigator.xr);

  let cameraPermission = 'unknown';
  try {
    if (navigator.permissions?.query) {
      const res = await navigator.permissions.query({ name: 'camera' });
      cameraPermission = res.state;
    }
  } catch {
    cameraPermission = 'unknown';
  }

  let immersiveArSupported = false;
  let immersiveVrSupported = false;
  if (hasWebXR && navigator.xr.isSessionSupported) {
    try {
      immersiveArSupported = await navigator.xr.isSessionSupported('immersive-ar');
    } catch {
      immersiveArSupported = false;
    }
    try {
      immersiveVrSupported = await navigator.xr.isSessionSupported('immersive-vr');
    } catch {
      immersiveVrSupported = false;
    }
  }

  return {
    isIOS,
    isAndroid,
    isSecureContext,
    hasWebXR,
    immersiveArSupported,
    immersiveVrSupported,
    cameraPermission,
  };
}

export const checkARCapabilities = checkXRCapabilities;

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

function createVRSkyAndPad() {
  const group = new THREE.Group();
  group.visible = false;

  // Atmospheric gradient sky dome for immersive VR
  const skyGeo = new THREE.SphereGeometry(520, 32, 24);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(0x030c1c) },
      uMid: { value: new THREE.Color(0x0e3360) },
      uHorizon: { value: new THREE.Color(0x3b7fb3) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.28, h));
        col = mix(col, uTop, smoothstep(0.25, 0.85, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // Coastal ground plane around Sriharikota pad
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(420, 64),
    new THREE.MeshStandardMaterial({
      color: 0x101e30,
      roughness: 0.92,
      metalness: 0.08,
    })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // Launchpad concrete apron & steel flame trench ring at rocket anchor (0, 0, -5.5)
  const padGroup = new THREE.Group();
  padGroup.position.set(0, 0, -5.5);

  const apron = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 2.7, 0.08, 48),
    new THREE.MeshStandardMaterial({ color: 0x223347, roughness: 0.8, metalness: 0.2 })
  );
  apron.position.y = 0.04;
  apron.receiveShadow = true;
  padGroup.add(apron);

  const padRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.85, 0.04, 10, 64),
    new THREE.MeshBasicMaterial({ color: 0x38d9ff })
  );
  padRing.rotation.x = Math.PI / 2;
  padRing.position.y = 0.09;
  padGroup.add(padRing);

  // Umbilical launch tower beside the rocket
  const towerMat = new THREE.MeshStandardMaterial({
    color: 0x3b4d63,
    roughness: 0.5,
    metalness: 0.65,
  });
  const tower = new THREE.Mesh(new THREE.BoxGeometry(0.45, 4.6, 0.45), towerMat);
  tower.position.set(-1.35, 2.3, -0.3);
  tower.castShadow = true;
  padGroup.add(tower);

  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.08, 0.14), towerMat);
  arm.position.set(-0.75, 3.1, -0.15);
  padGroup.add(arm);

  group.add(padGroup);
  return group;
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

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.02, 1600);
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

    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = this.pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;

    this.hemiLight = new THREE.HemisphereLight(0xdceeff, 0x1b2d42, 1.45);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
    this.keyLight.position.set(5, 11, 6);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    this.keyLight.shadow.camera.near = 0.5;
    this.keyLight.shadow.camera.far = 40;
    const d = 5.5;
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

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 2.05, 0);
    this.controls.minDistance = 2.0;
    this.controls.maxDistance = 140.0;
    this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.6;

    // Preview launchpad deck
    this.previewStage = new THREE.Group();
    this._buildPreviewStage();
    this.scene.add(this.previewStage);

    // VR launchpad & sky dome
    this.vrEnvironment = createVRSkyAndPad();
    this.scene.add(this.vrEnvironment);

    // AR ground shadow catcher
    this.arShadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.ShadowMaterial({ opacity: 0.44 })
    );
    this.arShadowPlane.rotation.x = -Math.PI / 2;
    this.arShadowPlane.receiveShadow = true;
    this.arShadowPlane.visible = false;
    this.scene.add(this.arShadowPlane);

    // Rocket container (pivot at bottom center y = 0)
    this.rocketContainer = new THREE.Group();
    this.rocketContainer.scale.setScalar(PREVIEW_BASE_SCALE);
    this.scene.add(this.rocketContainer);

    this.rocketModel = buildProceduralLVM3();
    this.rocketContainer.add(this.rocketModel);
    this._cacheOriginalMaterials();

    // Real-time fire & smoke particle system
    this.launchEffects = new LaunchEffects(this.scene, this.rocketContainer);

    // WebXR session & state
    this.reticle = createARReticle();
    this.scene.add(this.reticle);

    this.xrSession = null;
    this.xrMode = null; // 'ar' | 'vr' | null
    this.hitTestSource = null;
    this.referenceSpace = null;
    this.xrLight = null;
    this.isARActive = false;
    this.isVRActive = false;
    this.isRocketPlaced = false;
    this.surfaceDetected = false;

    this.arScale = 1 / 25;
    this.arRotationY = 0;

    // Launch physics state
    this.anchorPos = new THREE.Vector3(0, 0, 0);
    this.launchState = 'idle'; // 'idle' | 'igniting' | 'ascending' | 'departed'
    this.launchElapsed = 0;
    this.altitude = 0; // World-space meters climbed above anchorPos.y
    this.velocity = 0; // World-space m/s
    this.followRocket = true;

    this._lastFrameTime = performance.now();
    this._telemetryTimer = 0;
    this._projVec = new THREE.Vector3();

    this._gesture = {
      lastPinchDist: null,
      lastDragX: null,
    };

    this.controller0 = this.renderer.xr.getController(0);
    this.controller1 = this.renderer.xr.getController(1);
    this.scene.add(this.controller0);
    this.scene.add(this.controller1);
    this._onSelect = () => this._handleXRSelect();
    this.controller0.addEventListener('select', this._onSelect);
    this.controller1.addEventListener('select', this._onSelect);

    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this._bindARGestures();
    this._startRenderLoop();
  }

  _buildPreviewStage() {
    const grid = new THREE.GridHelper(16, 32, 0x265278, 0x10273e);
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
  }

  _cacheOriginalMaterials() {
    this.rocketModel.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          if (!m.userData._origState) {
            m.userData._origState = {
              transparent: m.transparent,
              opacity: m.opacity,
              emissiveHex: m.emissive ? m.emissive.getHex() : 0,
              emissiveIntensity: m.emissiveIntensity ?? 0,
            };
          }
        });
      }
    });
  }

  _applyAtmosphericPerspective(fadeAmount) {
    // fadeAmount: 1 = fully solid close-up, 0 = faded into high sky
    const hazeFactor = 1 - fadeAmount;
    const skyTint = new THREE.Color(0x8ec4f5);

    this.rocketModel.traverse((obj) => {
      if (obj.isMesh && obj.material) {
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach((m) => {
          const orig = m.userData._origState;
          if (!orig) return;

          if (fadeAmount < 0.999) {
            m.transparent = true;
            m.opacity = orig.opacity * fadeAmount;
            if (m.emissive) {
              m.emissive.copy(skyTint);
              m.emissiveIntensity = hazeFactor * 0.35;
            }
          } else {
            m.transparent = orig.transparent;
            m.opacity = orig.opacity;
            if (m.emissive) {
              m.emissive.setHex(orig.emissiveHex);
              m.emissiveIntensity = orig.emissiveIntensity;
            }
          }
        });
      }
    });
  }

  _bindARGestures() {
    const el = this.overlayEl;
    if (!el) return;

    this._onBeforeXRSelect = (e) => {
      if (e.target && e.target.closest?.('[data-hud-interactive="true"]')) {
        e.preventDefault();
      }
    };
    el.addEventListener('beforexrselect', this._onBeforeXRSelect);

    this._onTouchStart = (e) => {
      if (!this.isARActive || !this.isRocketPlaced || this.launchState !== 'idle') return;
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
      if (!this.isARActive || !this.isRocketPlaced || this.launchState !== 'idle') return;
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

  _handleXRSelect() {
    if (this.isARActive) {
      if (!this.isRocketPlaced) {
        this.placeRocketAtReticle();
      }
      return;
    }

    if (this.isVRActive) {
      if (this.launchState === 'idle') {
        this.triggerLaunch();
      } else if (this.launchState === 'departed') {
        this.resetLaunch();
      }
    }
  }

  _startRenderLoop() {
    this.renderer.setAnimationLoop((now, xrFrame) => {
      const dt = Math.min(Math.max((now - this._lastFrameTime) / 1000, 0.001), 0.05);
      this._lastFrameTime = now;

      if (this.isARActive && xrFrame && this.hitTestSource && this.referenceSpace) {
        this._processHitTest(xrFrame);
      }

      this._updateLaunchPhysics(dt);

      if (!this.isARActive && !this.isVRActive) {
        this._updatePreviewCameraFollow(dt);
        this.controls.update();
      }

      this.renderer.render(this.scene, this.camera);
    });
  }

  _updateLaunchPhysics(dt) {
    const worldScale = this.rocketContainer.scale.y;
    const visualHeight = REAL_LVM3_HEIGHT_M * worldScale;

    if (this.launchState === 'idle') {
      this.launchEffects.update(dt, {
        active: false,
        throttle: 0,
        groundY: this.anchorPos.y,
        worldScale,
        atmosphericFade: 1,
      });
      return;
    }

    if (this.launchState === 'departed') {
      this.launchEffects.update(dt, {
        active: false,
        throttle: 0,
        groundY: this.anchorPos.y,
        worldScale,
        atmosphericFade: 0,
      });
      return;
    }

    this.launchElapsed += dt;

    // 1. Engine Ignition Phase (0s - 1.15s): thrust ramps up on launch clamps with vibration
    if (this.launchElapsed < 1.15) {
      this.launchState = 'igniting';
      const throttle = THREE.MathUtils.clamp(0.18 + (this.launchElapsed / 1.15) * 0.82, 0, 1);

      const vibAmp = 0.022 * visualHeight * throttle;
      this.rocketContainer.position.set(
        this.anchorPos.x + (Math.random() - 0.5) * vibAmp,
        this.anchorPos.y + Math.random() * vibAmp * 0.25,
        this.anchorPos.z + (Math.random() - 0.5) * vibAmp
      );

      this.launchEffects.update(dt, {
        active: true,
        throttle,
        groundY: this.anchorPos.y,
        worldScale,
        atmosphericFade: 1,
      });
    } else {
      // 2. Liftoff & Accelerating Ascent into the sky
      if (this.launchState !== 'ascending') {
        this.launchState = 'ascending';
        this.callbacks.onLaunchStateChange?.('ascending');
      }

      const flightT = this.launchElapsed - 1.15;
      // Progressive acceleration scaled by rocket visual height so ascent feels lifelike at any scale
      const accelL = 0.42 + Math.min(flightT * 0.24, 2.2); // rocket-heights / s^2
      const worldAccel = accelL * visualHeight;

      this.velocity += worldAccel * dt;
      this.altitude += this.velocity * dt;

      this.rocketContainer.position.set(
        this.anchorPos.x,
        this.anchorPos.y + this.altitude,
        this.anchorPos.z
      );

      const heightsClimbed = this.altitude / Math.max(visualHeight, 0.05);

      // Realistic atmospheric perspective fade high in the sky (32..95 rocket-heights up)
      const atmosphericFade =
        heightsClimbed < 32
          ? 1
          : THREE.MathUtils.clamp(1 - (heightsClimbed - 32) / 63, 0, 1);

      this._applyAtmosphericPerspective(atmosphericFade);

      this.launchEffects.update(dt, {
        active: true,
        throttle: 1,
        groundY: this.anchorPos.y,
        worldScale,
        atmosphericFade,
      });

      if (atmosphericFade <= 0.01) {
        this.launchState = 'departed';
        this.rocketContainer.visible = false;
        this.callbacks.onLaunchStateChange?.('departed');
      }
    }

    // Emit telemetry & screen-space sky tracker (~15 Hz)
    this._telemetryTimer += dt;
    if (this._telemetryTimer >= 0.065) {
      this._telemetryTimer = 0;

      // Scaled real-world mission telemetry (in authentic LVM3 meters & m/s)
      const missionAltM = this.altitude / Math.max(worldScale, 0.001);
      const missionVelMps = this.velocity / Math.max(worldScale, 0.001);

      let tracker = null;
      if (this.isARActive && this.renderer.xr.isPresenting) {
        const xrCam = this.renderer.xr.getCamera();
        this._projVec
          .set(
            this.rocketContainer.position.x,
            this.rocketContainer.position.y + visualHeight * 0.5,
            this.rocketContainer.position.z
          )
          .project(xrCam);

        const inFront = this._projVec.z >= -1 && this._projVec.z <= 1;
        const inView =
          inFront && Math.abs(this._projVec.x) <= 0.92 && Math.abs(this._projVec.y) <= 0.92;

        tracker = {
          screenX: THREE.MathUtils.clamp((this._projVec.x * 0.5 + 0.5) * 100, 8, 92),
          screenY: THREE.MathUtils.clamp((-this._projVec.y * 0.5 + 0.5) * 100, 10, 88),
          inView,
          aboveView: this._projVec.y > 0.85 || !inFront,
        };
      }

      this.callbacks.onTelemetry?.({
        state: this.launchState,
        altitudeM: missionAltM,
        velocityMps: missionVelMps,
        tracker,
      });
    }
  }

  _updatePreviewCameraFollow(dt) {
    if (!this.followRocket) return;
    if (this.launchState === 'igniting' || this.launchState === 'ascending') {
      const visualHeight = REAL_LVM3_HEIGHT_M * this.rocketContainer.scale.y;
      const desiredTargetY = this.rocketContainer.position.y + visualHeight * 0.48;
      this.controls.target.y = THREE.MathUtils.lerp(
        this.controls.target.y,
        desiredTargetY,
        Math.min(dt * 4.5, 1)
      );
      // Keep camera near ground level looking up as rocket ascends into the sky
      const desiredCamY = Math.max(2.4, Math.min(desiredTargetY * 0.28 + 1.8, 22));
      this.camera.position.y = THREE.MathUtils.lerp(
        this.camera.position.y,
        desiredCamY,
        Math.min(dt * 2.5, 1)
      );
    }
  }

  _processHitTest(xrFrame) {
    const hits = xrFrame.getHitTestResults(this.hitTestSource);
    let foundHorizontal = false;

    for (let i = 0; i < hits.length; i++) {
      const pose = hits[i].getPose(this.referenceSpace);
      if (!pose) continue;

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

    this.anchorPos.copy(pos);
    this.resetLaunch();

    this.rocketContainer.position.copy(this.anchorPos);
    this.rocketContainer.rotation.set(0, this.arRotationY, 0);
    this.rocketContainer.scale.setScalar(this.arScale);
    this.rocketContainer.visible = true;

    this.arShadowPlane.position.set(pos.x, pos.y, pos.z);
    this.arShadowPlane.visible = true;

    this.keyLight.position.set(pos.x + 3, pos.y + 8, pos.z + 4);
    this.keyLight.target.position.copy(pos);
    this.keyLight.target.updateMatrixWorld();

    this.reticle.visible = false;
    this.isRocketPlaced = true;
    this.callbacks.onPlacedChange?.(true);
  }

  repositionRocket() {
    if (!this.isARActive) return;
    this.resetLaunch();
    this.isRocketPlaced = false;
    this.rocketContainer.visible = false;
    this.arShadowPlane.visible = false;
    this.callbacks.onPlacedChange?.(false);
  }

  triggerLaunch() {
    if (this.isARActive && !this.isRocketPlaced) return;
    if (this.launchState === 'igniting' || this.launchState === 'ascending') return;

    if (this.launchState === 'departed') {
      this.resetLaunch();
    }

    this.controls.autoRotate = false;
    applyStageInspection(this.rocketModel, null, false);
    this.launchState = 'igniting';
    this.launchElapsed = 0;
    this.altitude = 0;
    this.velocity = 0;
    this.rocketContainer.visible = true;
    this.callbacks.onLaunchStateChange?.('igniting');
  }

  resetLaunch() {
    this.launchState = 'idle';
    this.launchElapsed = 0;
    this.altitude = 0;
    this.velocity = 0;
    this.launchEffects.reset();
    this._applyAtmosphericPerspective(1);

    this.rocketContainer.position.copy(this.anchorPos);
    if (!this.isARActive || this.isRocketPlaced) {
      this.rocketContainer.visible = true;
    }

    if (!this.isARActive && !this.isVRActive) {
      this.resetPreviewCamera();
    }

    this.callbacks.onLaunchStateChange?.('idle');
    this.callbacks.onTelemetry?.({
      state: 'idle',
      altitudeM: 0,
      velocityMps: 0,
      tracker: null,
    });
  }

  resetARTransform(defaultScale = 1 / 25) {
    this.resetLaunch();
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
    if (this.launchState === 'idle') {
      this.controls.autoRotate = enabled;
    }
  }

  setFollowRocket(enabled) {
    this.followRocket = enabled;
  }

  setStageInspection(stageId, exploded) {
    if (this.launchState !== 'idle') return;
    applyStageInspection(this.rocketModel, stageId, exploded);
  }

  resetPreviewCamera() {
    this.camera.position.set(4.6, 2.7, 6.8);
    this.controls.target.set(0, 2.05, 0);
    this.controls.update();
  }

  async replaceRocketWithGLB(fileOrUrl, onProgress) {
    this.resetLaunch();
    const loaded = await loadRocketFromGLB(fileOrUrl, onProgress);
    this.rocketContainer.remove(this.rocketModel);
    disposeObject3D(this.rocketModel);
    this.rocketModel = loaded;
    this.rocketContainer.add(this.rocketModel);
    this._cacheOriginalMaterials();
    return loaded.userData;
  }

  restoreProceduralRocket() {
    if (this.rocketModel?.userData?.isProcedural) return;
    this.resetLaunch();
    this.rocketContainer.remove(this.rocketModel);
    disposeObject3D(this.rocketModel);
    this.rocketModel = buildProceduralLVM3();
    this.rocketContainer.add(this.rocketModel);
    this._cacheOriginalMaterials();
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

    this.resetLaunch();

    const sessionInit = {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay', 'local-floor', 'light-estimation'],
    };
    if (this.overlayEl) {
      sessionInit.domOverlay = { root: this.overlayEl };
    }

    const session = await navigator.xr.requestSession('immersive-ar', sessionInit);
    this.xrSession = session;
    this.xrMode = 'ar';
    this.isARActive = true;
    this.isVRActive = false;
    this.isRocketPlaced = false;
    this.surfaceDetected = false;

    try {
      session.updateRenderState({ depthNear: 0.02, depthFar: 1600 });
    } catch {
      // Ignore if device enforces fixed depth bounds
    }

    // Preserve real camera feed by clearing background and fog
    this.scene.background = null;
    this.scene.fog = null;
    this.previewStage.visible = false;
    this.vrEnvironment.visible = false;
    this.controls.enabled = false;
    this.rocketContainer.visible = false;
    this.arShadowPlane.visible = false;
    applyStageInspection(this.rocketModel, null, false);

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

    session.addEventListener('end', () => this._cleanupXRSession());
    this.callbacks.onXRModeChange?.('ar');
    this.callbacks.onARStateChange?.(true);
  }

  async startVR() {
    if (!window.isSecureContext) {
      throw new Error('WebXR VR requires HTTPS.');
    }
    if (!navigator.xr) {
      throw new Error('WebXR is not available in this browser.');
    }

    const supported = await navigator.xr.isSessionSupported('immersive-vr');
    if (!supported) {
      throw new Error(
        'No compatible WebXR VR headset detected. Open on Meta Quest Browser or a PC VR headset.'
      );
    }

    this.resetLaunch();

    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'],
    });
    this.xrSession = session;
    this.xrMode = 'vr';
    this.isVRActive = true;
    this.isARActive = false;
    this.isRocketPlaced = true;

    try {
      session.updateRenderState({ depthNear: 0.02, depthFar: 1600 });
    } catch {
      // Ignore if fixed by runtime
    }

    this.scene.background = new THREE.Color(0x091d38);
    this.scene.fog = new THREE.FogExp2(0x285b8a, 0.0038);
    this.previewStage.visible = false;
    this.arShadowPlane.visible = false;
    this.reticle.visible = false;
    this.vrEnvironment.visible = true;
    this.controls.enabled = false;
    applyStageInspection(this.rocketModel, null, false);

    // Position the LVM3 rocket on the VR Sriharikota pad 5.5 m in front of the viewer
    this.anchorPos.set(0, 0.08, -5.5);
    this.rocketContainer.position.copy(this.anchorPos);
    this.rocketContainer.rotation.set(0, 0, 0);
    this.rocketContainer.scale.setScalar(VR_BASE_SCALE);
    this.rocketContainer.visible = true;

    this.keyLight.position.set(8, 16, 4);
    this.keyLight.target.position.copy(this.anchorPos);
    this.keyLight.target.updateMatrixWorld();

    this.renderer.xr.setReferenceSpaceType('local-floor');
    await this.renderer.xr.setSession(session);

    session.addEventListener('end', () => this._cleanupXRSession());
    this.callbacks.onXRModeChange?.('vr');
  }

  async stopXR() {
    if (this.xrSession) {
      await this.xrSession.end();
    }
  }

  async stopAR() {
    return this.stopXR();
  }

  _cleanupXRSession() {
    this.xrSession = null;
    this.xrMode = null;
    this.hitTestSource = null;
    this.referenceSpace = null;
    this.isARActive = false;
    this.isVRActive = false;
    this.isRocketPlaced = false;
    this.surfaceDetected = false;

    if (this.xrLight) {
      this.scene.remove(this.xrLight);
    }

    this.reticle.visible = false;
    this.arShadowPlane.visible = false;
    this.vrEnvironment.visible = false;
    this.scene.fog = null;
    this.scene.background = new THREE.Color(0x061222);
    this.previewStage.visible = true;

    this.hemiLight.intensity = 1.45;
    this.keyLight.position.set(5, 11, 6);
    this.keyLight.target.position.set(0, 0, 0);

    this.anchorPos.set(0, 0, 0);
    this.rocketContainer.scale.setScalar(PREVIEW_BASE_SCALE);
    this.rocketContainer.rotation.set(0, 0, 0);
    this.resetLaunch();

    this.controls.enabled = true;
    this.resetPreviewCamera();

    this.callbacks.onPlacedChange?.(false);
    this.callbacks.onSurfaceDetected?.(false);
    this.callbacks.onXRModeChange?.(null);
    this.callbacks.onARStateChange?.(false);
  }

  resize() {
    if (!this.mountEl || this.isARActive || this.isVRActive) return;
    const width = Math.max(this.mountEl.clientWidth, 1);
    const height = Math.max(this.mountEl.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  dispose() {
    window.removeEventListener('resize', this._onResize);
    this.controller0.removeEventListener('select', this._onSelect);
    this.controller1.removeEventListener('select', this._onSelect);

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

    this.launchEffects.dispose();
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
