import * as THREE from 'three';

function createSmokePuffTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  // Overlapping soft cloud lobes for volumetric smoke look
  const lobes = [
    { x: 64, y: 64, r: 52, a: 0.42 },
    { x: 50, y: 56, r: 38, a: 0.32 },
    { x: 78, y: 58, r: 36, a: 0.32 },
    { x: 56, y: 78, r: 34, a: 0.28 },
    { x: 74, y: 76, r: 34, a: 0.28 },
  ];

  lobes.forEach((l) => {
    const grad = ctx.createRadialGradient(l.x, l.y, 2, l.x, l.y, l.r);
    grad.addColorStop(0, `rgba(255, 255, 255, ${l.a})`);
    grad.addColorStop(0.55, `rgba(235, 240, 246, ${l.a * 0.55})`);
    grad.addColorStop(1, 'rgba(220, 228, 238, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(l.x, l.y, l.r, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFireGlowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 60);
  grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
  grad.addColorStop(0.28, 'rgba(255, 200, 95, 0.92)');
  grad.addColorStop(0.6, 'rgba(255, 102, 24, 0.45)');
  grad.addColorStop(1, 'rgba(255, 60, 0, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPointCloudPool(maxCount, texture, blending) {
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(maxCount * 3);
  const colors = new Float32Array(maxCount * 3);
  const sizes = new Float32Array(maxCount);
  const alphas = new Float32Array(maxCount);

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: texture },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
    },
    vertexShader: `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      varying float vAlpha;
      varying vec3 vColor;
      uniform float uPixelRatio;

      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        float dist = max(-mvPosition.z, 0.15);
        gl_PointSize = aSize * uPixelRatio * (340.0 / dist);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying vec3 vColor;

      void main() {
        if (vAlpha <= 0.005) discard;
        vec4 texColor = texture2D(uMap, gl_PointCoord);
        float alpha = texColor.a * vAlpha;
        if (alpha <= 0.005) discard;
        gl_FragColor = vec4(texColor.rgb * vColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  const pool = Array.from({ length: maxCount }, () => ({
    active: false,
    age: 0,
    life: 1,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    startSize: 1,
    endSize: 2,
    startColor: new THREE.Color(1, 1, 1),
    endColor: new THREE.Color(1, 1, 1),
    baseAlpha: 1,
  }));

  return {
    points,
    geometry,
    material,
    positions,
    colors,
    sizes,
    alphas,
    pool,
    cursor: 0,
  };
}

/**
 * Manages real-time rocket engine flame cones, Mach shock rings, dynamic engine light,
 * and world-space fire + volumetric ground/contrail smoke particles.
 */
export class LaunchEffects {
  constructor(scene, rocketContainer) {
    this.scene = scene;
    this.rocketContainer = rocketContainer;

    this.smokeTex = createSmokePuffTexture();
    this.fireTex = createFireGlowTexture();

    // Local-space engine plumes attached to rocketContainer (1 unit = 1 rocket meter)
    this.plumeGroup = new THREE.Group();
    this.plumeGroup.visible = false;
    this.rocketContainer.add(this.plumeGroup);

    this.outerPlumes = [];
    this.innerPlumes = [];
    this.machRings = [];
    this._buildEnginePlumes();

    // Dynamic warm engine illumination
    this.engineLight = new THREE.PointLight(0xff8f2b, 0, 18, 1.5);
    this.engineLight.position.set(0, -1.6, 0);
    this.plumeGroup.add(this.engineLight);

    // World-space particle pools (so smoke stays anchored in the real world!)
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.smokePool = createPointCloudPool(220, this.smokeTex, THREE.NormalBlending);
    this.firePool = createPointCloudPool(140, this.fireTex, THREE.AdditiveBlending);

    this.worldGroup.add(this.smokePool.points);
    this.worldGroup.add(this.firePool.points);

    // Nozzle local coordinates in rocket meters
    this.nozzlePointsLocal = [
      new THREE.Vector3(-3.85, -0.05, 0), // S200 Left
      new THREE.Vector3(3.85, -0.05, 0),  // S200 Right
      new THREE.Vector3(-0.86, 0.35, 0),  // L110 Vikas Left
      new THREE.Vector3(0.86, 0.35, 0),   // L110 Vikas Right
    ];
    this._tmpWorld = new THREE.Vector3();
    this._spawnAccFire = 0;
    this._spawnAccSmoke = 0;
  }

  _buildEnginePlumes() {
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0xff7b1f,
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xfff6d1,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd28a,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Two S200 solid plumes + two L110 core plumes
    const configs = [
      { x: -3.85, y: 0.0, rOuter: 1.35, hOuter: 11.5, rInner: 0.72, hInner: 6.2, cant: 0.065 },
      { x: 3.85, y: 0.0, rOuter: 1.35, hOuter: 11.5, rInner: 0.72, hInner: 6.2, cant: -0.065 },
      { x: -0.86, y: 0.42, rOuter: 0.78, hOuter: 8.5, rInner: 0.4, hInner: 4.5, cant: 0 },
      { x: 0.86, y: 0.42, rOuter: 0.78, hOuter: 8.5, rInner: 0.4, hInner: 4.5, cant: 0 },
    ];

    configs.forEach((cfg) => {
      const holder = new THREE.Group();
      holder.position.set(cfg.x, cfg.y, 0);
      holder.rotation.z = cfg.cant;

      // Cone pointing downward (-Y)
      const outerGeo = new THREE.ConeGeometry(cfg.rOuter, cfg.hOuter, 20, 1, true);
      outerGeo.translate(0, -cfg.hOuter / 2, 0);
      outerGeo.rotateX(Math.PI);
      const outer = new THREE.Mesh(outerGeo, outerMat.clone());
      holder.add(outer);
      this.outerPlumes.push(outer);

      const innerGeo = new THREE.ConeGeometry(cfg.rInner, cfg.hInner, 16, 1, true);
      innerGeo.translate(0, -cfg.hInner / 2, 0);
      innerGeo.rotateX(Math.PI);
      const inner = new THREE.Mesh(innerGeo, innerMat.clone());
      holder.add(inner);
      this.innerPlumes.push(inner);

      // Mach shock rings inside S200 exhaust
      for (let m = 1; m <= 2; m++) {
        const ring = new THREE.Mesh(
          new THREE.SphereGeometry(cfg.rInner * (0.75 - m * 0.16), 12, 10),
          ringMat.clone()
        );
        ring.scale.set(1, 1.8, 1);
        ring.position.y = -m * (cfg.hInner * 0.36);
        holder.add(ring);
        this.machRings.push({ mesh: ring, baseY: ring.position.y, phase: m * 2.1 });
      }

      this.plumeGroup.add(holder);
    });
  }

  _spawnParticle(poolObj, opts) {
    const p = poolObj.pool[poolObj.cursor];
    poolObj.cursor = (poolObj.cursor + 1) % poolObj.pool.length;

    p.active = true;
    p.age = 0;
    p.life = opts.life;
    p.pos.copy(opts.pos);
    p.vel.copy(opts.vel);
    p.startSize = opts.startSize;
    p.endSize = opts.endSize;
    p.startColor.copy(opts.startColor);
    p.endColor.copy(opts.endColor);
    p.baseAlpha = opts.alpha;
    p.groundY = opts.groundY;
  }

  _updatePool(poolObj, dt, isSmoke, worldScale) {
    const { pool, positions, colors, sizes, alphas, geometry } = poolObj;
    const tempColor = new THREE.Color();

    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      const i3 = i * 3;

      if (!p.active) {
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        alphas[i] = 0;
        sizes[i] = 0;
        continue;
      }

      const t = p.age / p.life;

      // Integrate velocity with aerodynamic drag
      const drag = isSmoke ? Math.pow(0.28, dt) : Math.pow(0.12, dt);
      p.vel.multiplyScalar(drag);
      if (isSmoke) {
        // Gentle thermal buoyancy after initial blast
        p.vel.y += 0.32 * worldScale * dt;
      }

      p.pos.addScaledVector(p.vel, dt);

      // Deflect exhaust horizontally across the real ground / table surface
      const floorClearance = p.groundY + p.startSize * 0.22;
      if (p.pos.y < floorClearance) {
        p.pos.y = floorClearance;
        if (p.vel.y < 0) {
          const splash = Math.abs(p.vel.y) * 0.65;
          p.vel.y = splash * 0.14;
          const angle = Math.atan2(p.vel.z, p.vel.x) || Math.random() * Math.PI * 2;
          p.vel.x += Math.cos(angle) * splash;
          p.vel.z += Math.sin(angle) * splash;
        }
      }

      positions[i3] = p.pos.x;
      positions[i3 + 1] = p.pos.y;
      positions[i3 + 2] = p.pos.z;

      const easeOut = 1 - Math.pow(1 - t, 2);
      sizes[i] = THREE.MathUtils.lerp(p.startSize, p.endSize, easeOut);

      // Fade in quickly then dissipate smoothly
      const fadeIn = Math.min(t * 7, 1);
      const fadeOut = isSmoke ? Math.pow(1 - t, 1.35) : Math.pow(1 - t, 1.8);
      alphas[i] = p.baseAlpha * fadeIn * fadeOut;

      tempColor.copy(p.startColor).lerp(p.endColor, t);
      colors[i3] = tempColor.r;
      colors[i3 + 1] = tempColor.g;
      colors[i3 + 2] = tempColor.b;
    }

    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aColor.needsUpdate = true;
    geometry.attributes.aSize.needsUpdate = true;
    geometry.attributes.aAlpha.needsUpdate = true;
  }

  /**
   * Updates ignition plumes and spawns world-space fire & smoke particles.
   * @param {number} dt Frame delta seconds
   * @param {object} state { active, throttle (0..1), groundY, worldScale, atmosphericFade }
   */
  update(dt, { active, throttle, groundY, worldScale, atmosphericFade }) {
    const safeDt = Math.min(dt, 0.05);
    const flicker = 0.88 + Math.sin(performance.now() * 0.048) * 0.08 + Math.random() * 0.1;

    if (active && throttle > 0.02 && atmosphericFade > 0.02) {
      this.plumeGroup.visible = true;
      const intensity = throttle * atmosphericFade;

      this.outerPlumes.forEach((mesh) => {
        mesh.scale.set(0.95 + flicker * 0.12, throttle * flicker, 0.95 + flicker * 0.12);
        mesh.material.opacity = 0.78 * intensity;
      });
      this.innerPlumes.forEach((mesh) => {
        mesh.scale.set(0.9 + flicker * 0.1, throttle * (0.9 + flicker * 0.15), 0.9 + flicker * 0.1);
        mesh.material.opacity = 0.94 * intensity;
      });
      this.machRings.forEach((r) => {
        r.mesh.position.y = r.baseY * throttle + Math.sin(performance.now() * 0.04 + r.phase) * 0.18;
        r.mesh.material.opacity = 0.58 * intensity;
      });

      this.engineLight.intensity = 16 * intensity * flicker * Math.max(worldScale * 18, 0.4);
      this.engineLight.distance = Math.max(10, 42 * worldScale);

      // Spawn fire & smoke particles at nozzle world coordinates
      this.rocketContainer.updateMatrixWorld(true);
      this._spawnAccFire += safeDt * 95 * throttle;
      this._spawnAccSmoke += safeDt * 75 * throttle;

      const fireCount = Math.floor(this._spawnAccFire);
      this._spawnAccFire -= fireCount;

      const smokeCount = Math.floor(this._spawnAccSmoke);
      this._spawnAccSmoke -= smokeCount;

      for (let i = 0; i < fireCount; i++) {
        const localNozzle = this.nozzlePointsLocal[i % this.nozzlePointsLocal.length];
        this._tmpWorld.copy(localNozzle).applyMatrix4(this.rocketContainer.matrixWorld);

        const spread = 1.6 * worldScale;
        this._spawnParticle(this.firePool, {
          pos: this._tmpWorld.clone(),
          vel: new THREE.Vector3(
            (Math.random() - 0.5) * spread * 2.4,
            -(9 + Math.random() * 8) * worldScale * throttle,
            (Math.random() - 0.5) * spread * 2.4
          ),
          life: 0.24 + Math.random() * 0.2,
          startSize: 2.8 * worldScale,
          endSize: 5.5 * worldScale,
          startColor: new THREE.Color(0xfff4c2),
          endColor: new THREE.Color(0xff5208),
          alpha: 0.85 * atmosphericFade,
          groundY,
        });
      }

      for (let i = 0; i < smokeCount; i++) {
        const localNozzle = this.nozzlePointsLocal[i % this.nozzlePointsLocal.length];
        this._tmpWorld.copy(localNozzle).applyMatrix4(this.rocketContainer.matrixWorld);

        const heightAboveGround = this._tmpWorld.y - groundY;
        const nearGround = heightAboveGround < 14 * worldScale;
        const lateralBoost = nearGround ? 9.5 : 3.2;
        const angle = Math.random() * Math.PI * 2;
        const radial = (0.35 + Math.random() * 0.9) * lateralBoost * worldScale;

        this._spawnParticle(this.smokePool, {
          pos: this._tmpWorld.clone().add(
            new THREE.Vector3(
              (Math.random() - 0.5) * 0.9 * worldScale,
              -0.6 * worldScale,
              (Math.random() - 0.5) * 0.9 * worldScale
            )
          ),
          vel: new THREE.Vector3(
            Math.cos(angle) * radial,
            -(4.5 + Math.random() * 5.0) * worldScale * throttle,
            Math.sin(angle) * radial
          ),
          life: nearGround ? 2.6 + Math.random() * 1.4 : 3.4 + Math.random() * 1.8,
          startSize: 3.4 * worldScale,
          endSize: (nearGround ? 15.0 : 19.0) * worldScale,
          startColor: new THREE.Color(nearGround ? 0xffcf99 : 0xeef3f8),
          endColor: new THREE.Color(0xd2dde8),
          alpha: (nearGround ? 0.55 : 0.42) * atmosphericFade,
          groundY,
        });
      }
    } else {
      this.plumeGroup.visible = false;
      this.engineLight.intensity = 0;
    }

    this._updatePool(this.firePool, safeDt, false, worldScale);
    this._updatePool(this.smokePool, safeDt, true, worldScale);
  }

  reset() {
    this.plumeGroup.visible = false;
    this.engineLight.intensity = 0;
    this._spawnAccFire = 0;
    this._spawnAccSmoke = 0;

    [this.smokePool, this.firePool].forEach((poolObj) => {
      for (let i = 0; i < poolObj.pool.length; i++) {
        poolObj.pool[i].active = false;
        poolObj.alphas[i] = 0;
        poolObj.sizes[i] = 0;
      }
      poolObj.geometry.attributes.aAlpha.needsUpdate = true;
      poolObj.geometry.attributes.aSize.needsUpdate = true;
    });
  }

  dispose() {
    this.reset();
    this.smokeTex.dispose();
    this.fireTex.dispose();

    this.smokePool.geometry.dispose();
    this.smokePool.material.dispose();
    this.firePool.geometry.dispose();
    this.firePool.material.dispose();

    this.plumeGroup.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose();
      if (obj.material) obj.material.dispose();
    });

    this.rocketContainer.remove(this.plumeGroup);
    this.scene.remove(this.worldGroup);
  }
}
