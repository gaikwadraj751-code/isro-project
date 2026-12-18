import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  createCoreDecalTexture,
  createFairingDecalTexture,
  createHullDetailTexture,
} from './LVM3Textures.js';

export const REAL_LVM3_HEIGHT_M = 43.5;

export const LVM3_STAGES = [
  {
    id: 'fairing',
    name: 'Payload Fairing & Chandrayaan-3',
    shortName: 'Payload Fairing (5.0 m)',
    heightRange: '32.2 m – 43.5 m',
    diameter: '5.0 m',
    summary:
      'Composite ogive heat shield enclosing the Chandrayaan-3 Propulsion Module, Vikram Lander, and Pragyan Rover (~3,900 kg launch mass).',
    specs: [
      { label: 'Fairing Diameter', value: '5.0 m' },
      { label: 'Payload Volume', value: '110 m³' },
      { label: 'Spacecraft', value: 'Chandrayaan-3' },
    ],
  },
  {
    id: 'c25',
    name: 'C25 Cryogenic Upper Stage',
    shortName: 'C25 Cryogenic Stage',
    heightRange: '23.2 m – 32.2 m',
    diameter: '4.0 m',
    summary:
      'High-efficiency cryogenic upper stage powered by the indigenous CE-20 engine burning Liquid Oxygen (LOX) and Liquid Hydrogen (LH₂).',
    specs: [
      { label: 'Engine', value: '1 × CE-20 (200 kN)' },
      { label: 'Propellant', value: '28 t LOX + LH₂' },
      { label: 'Burn Time', value: '~640 s' },
    ],
  },
  {
    id: 'l110',
    name: 'L110 Liquid Core Stage',
    shortName: 'L110 Liquid Core',
    heightRange: '0.45 m – 23.2 m',
    diameter: '4.0 m',
    summary:
      'Twin-engine core liquid stage ignited mid-flight (~113 s after liftoff) using dual Vikas high-thrust hypergolic engines.',
    specs: [
      { label: 'Engines', value: '2 × Vikas (1,598 kN)' },
      { label: 'Propellant', value: '115 t UH25 + N₂O₄' },
      { label: 'Burn Time', value: '~203 s' },
    ],
  },
  {
    id: 's200',
    name: 'Twin S200 Solid Strap-On Boosters',
    shortName: '2 × S200 Solid Boosters',
    heightRange: '0.0 m – 26.2 m',
    diameter: '3.2 m each',
    summary:
      'Two massive three-segment solid rocket boosters providing primary liftoff thrust, each with a canted flex-seal nozzle and slanted aerodynamic nose cap.',
    specs: [
      { label: 'Propellant', value: '2 × 205 t HTPB' },
      { label: 'Peak Thrust', value: '2 × 5,150 kN' },
      { label: 'Burn Time', value: '~130 s' },
    ],
  },
];

function createBellNozzle(throatR, exitR, length, material) {
  // Ordered so inner wall goes top-to-bottom (dy < 0, inward normals)
  // and outer bell goes bottom-to-top (dy > 0, outward normals).
  const points = [
    new THREE.Vector2(throatR * 0.76, length * 0.78),
    new THREE.Vector2(exitR * 0.93, 0),
    new THREE.Vector2(exitR, 0),
    new THREE.Vector2(THREE.MathUtils.lerp(throatR, exitR, 0.72), length * 0.34),
    new THREE.Vector2(throatR * 1.18, length * 0.65),
    new THREE.Vector2(throatR, length * 0.84),
    new THREE.Vector2(throatR * 0.85, length),
  ];
  const geo = new THREE.LatheGeometry(points, 36);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function createTangentOgiveFairing(baseRadius, tipRadius, barrelH, ogiveH, whiteMat, tipMat) {
  const group = new THREE.Group();

  // Cylindrical fairing barrel
  const barrel = new THREE.Mesh(
    new THREE.CylinderGeometry(baseRadius, baseRadius, barrelH, 56),
    whiteMat
  );
  barrel.position.y = barrelH / 2;
  barrel.castShadow = true;
  barrel.receiveShadow = true;
  group.add(barrel);

  // Tangent ogive profile from y=0 to y=ogiveH
  const steps = 28;
  const pts = [];
  const rho = (baseRadius * baseRadius + ogiveH * ogiveH) / (2 * baseRadius);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const y = t * ogiveH;
    let r = Math.sqrt(Math.max(0, rho * rho - y * y)) + baseRadius - rho;
    r = Math.max(tipRadius, r);
    pts.push(new THREE.Vector2(r, y));
  }
  const ogiveGeo = new THREE.LatheGeometry(pts, 56);
  const ogive = new THREE.Mesh(ogiveGeo, whiteMat);
  ogive.position.y = barrelH;
  ogive.castShadow = true;
  ogive.receiveShadow = true;
  group.add(ogive);

  // Rounded nose cap
  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(tipRadius, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2),
    tipMat
  );
  cap.position.y = barrelH + ogiveH - 0.02;
  cap.castShadow = true;
  group.add(cap);

  return group;
}

function createCylindricalDecal(radius, height, texture, arc = Math.PI * 0.65, yOffset = 0) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    map: texture,
    transparent: true,
    roughness: 0.52,
    metalness: 0.05,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });

  // Front (+Z) and Back (-Z) curved decal sleeves
  [0, Math.PI].forEach((rotY) => {
    const geo = new THREE.CylinderGeometry(
      radius + 0.014,
      radius + 0.014,
      height,
      40,
      1,
      true,
      -arc / 2,
      arc
    );
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.y = rotY;
    mesh.position.y = yOffset;
    group.add(mesh);
  });

  return group;
}

/**
 * Builds a high-detail, dimensionally-proportioned procedural LVM3-M4 Chandrayaan-3 model
 * in real-world meters (1 unit = 1 meter, total height = 43.5 m, base at y = 0).
 */
export function buildProceduralLVM3() {
  const root = new THREE.Group();
  root.name = 'ISRO_LVM3_M4_Procedural';
  root.userData = {
    isProcedural: true,
    realHeightMeters: REAL_LVM3_HEIGHT_M,
    label: 'LVM3-M4 • Chandrayaan-3 (Procedural 3D Assembly)',
  };

  const hullBump = createHullDetailTexture();
  const fairingDecalTex = createFairingDecalTexture();
  const coreDecalTex = createCoreDecalTexture('LVM3-M4', 'INDIA • ISRO');

  const materials = {
    hullWhite: new THREE.MeshStandardMaterial({
      color: 0xeef2f6,
      roughness: 0.48,
      metalness: 0.08,
      bumpMap: hullBump,
      bumpScale: 0.015,
    }),
    cryoCream: new THREE.MeshStandardMaterial({
      color: 0xe4e8ec,
      roughness: 0.58,
      metalness: 0.05,
      bumpMap: hullBump,
      bumpScale: 0.02,
    }),
    corkOrange: new THREE.MeshStandardMaterial({
      color: 0xd96624,
      roughness: 0.68,
      metalness: 0.06,
      bumpMap: hullBump,
      bumpScale: 0.018,
    }),
    graphite: new THREE.MeshStandardMaterial({
      color: 0x1e2b3a,
      roughness: 0.42,
      metalness: 0.52,
    }),
    matteBlack: new THREE.MeshStandardMaterial({
      color: 0x111720,
      roughness: 0.72,
      metalness: 0.18,
    }),
    nozzleMetal: new THREE.MeshStandardMaterial({
      color: 0x2c3644,
      roughness: 0.34,
      metalness: 0.78,
    }),
    titaniumStrut: new THREE.MeshStandardMaterial({
      color: 0x8d9aa8,
      roughness: 0.32,
      metalness: 0.8,
    }),
    goldFoil: new THREE.MeshStandardMaterial({
      color: 0xd19f3e,
      roughness: 0.28,
      metalness: 0.85,
    }),
  };

  const addCyl = (parent, rt, rb, h, mat, y, radial = 48) => {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, radial), mat);
    mesh.position.y = y;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };

  // =========================================================
  // 1. L110 LIQUID CORE STAGE (Diameter 4.0 m -> R = 2.0 m)
  // =========================================================
  const l110Group = new THREE.Group();
  l110Group.name = 'stage_l110';
  l110Group.userData.stageId = 'l110';

  // Twin Vikas Engines (bottom at y = 0.45 m)
  [-0.86, 0.86].forEach((xOffset) => {
    const nozzle = createBellNozzle(0.36, 0.68, 1.32, materials.nozzleMetal);
    nozzle.position.set(xOffset, 0.45, 0);
    l110Group.add(nozzle);

    // Nozzle stiffening ring & gimbal collar
    const collar = new THREE.Mesh(
      new THREE.TorusGeometry(0.56, 0.045, 12, 32),
      materials.titaniumStrut
    );
    collar.rotation.x = Math.PI / 2;
    collar.position.set(xOffset, 0.82, 0);
    l110Group.add(collar);
  });

  // L110 Aft Boat-tail & Thrust Frame (y = 1.65 to 3.4)
  addCyl(l110Group, 2.0, 1.72, 1.75, materials.graphite, 2.525);
  // Gold MLI thermal blanket ring inside thrust bay
  addCyl(l110Group, 1.74, 1.68, 0.3, materials.goldFoil, 1.72);
  // Cork thermal band at aft skirt
  addCyl(l110Group, 2.025, 2.025, 0.45, materials.corkOrange, 3.62);

  // Main L110 Core Tank Barrel (y = 3.85 to 21.6)
  addCyl(l110Group, 2.0, 2.0, 17.75, materials.hullWhite, 12.725, 56);

  // Iconic mid-tank orange cork thermal band & inter-tank ring
  addCyl(l110Group, 2.03, 2.03, 0.72, materials.corkOrange, 11.4);
  addCyl(l110Group, 2.04, 2.04, 0.24, materials.graphite, 15.8);
  addCyl(l110Group, 2.03, 2.03, 0.5, materials.corkOrange, 19.6);

  // External cable raceways & propellant feedlines along ±Z
  [-2.04, 2.04].forEach((zPos) => {
    const raceway = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 17.4, 0.16),
      materials.hullWhite
    );
    raceway.position.set(0, 12.7, zPos);
    raceway.castShadow = true;
    l110Group.add(raceway);
  });

  // L110 -> C25 Interstage Skirt (y = 21.6 to 23.2)
  addCyl(l110Group, 2.01, 2.01, 1.6, materials.graphite, 22.4, 56);
  // Ullage / retro-rocket pods on interstage
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const pod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.16, 0.9, 16),
      materials.titaniumStrut
    );
    pod.position.set(Math.cos(ang) * 2.05, 22.35, Math.sin(ang) * 2.05);
    l110Group.add(pod);
  }

  // L110 Cylindrical Livery Decal
  l110Group.add(createCylindricalDecal(2.0, 4.6, coreDecalTex, Math.PI * 0.62, 15.1));
  root.add(l110Group);

  // =========================================================
  // 2. TWO S200 SOLID STRAP-ON BOOSTERS (Diameter 3.2 m -> R = 1.6 m)
  // =========================================================
  const s200Group = new THREE.Group();
  s200Group.name = 'stage_s200';
  s200Group.userData.stageId = 's200';

  const boosterOffset = 3.85; // 2.0 core + 0.25 clearance + 1.6 booster
  [-1, 1].forEach((side) => {
    const booster = new THREE.Group();
    booster.position.set(side * boosterOffset, 0, 0);

    // S200 Canted Flex-Seal Nozzle (exit plane at y = 0.0)
    const nozzle = createBellNozzle(0.68, 1.18, 2.15, materials.nozzleMetal);
    nozzle.position.y = 0.04;
    nozzle.rotation.z = -side * 0.065; // ~3.7° outward cant
    booster.add(nozzle);

    // Nozzle base thrust skirt
    addCyl(booster, 1.6, 1.46, 1.2, materials.graphite, 2.55, 44);
    addCyl(booster, 1.62, 1.62, 0.35, materials.corkOrange, 3.25, 44);

    // 3-segment S200 solid motor cylinder (y = 3.4 to 22.8)
    addCyl(booster, 1.6, 1.6, 19.4, materials.hullWhite, 13.1, 48);

    // Segment joint collars (between lower, middle, and upper S200 segments)
    [8.8, 15.6, 22.6].forEach((jointY) => {
      addCyl(booster, 1.635, 1.635, 0.22, materials.graphite, jointY, 44);
      addCyl(booster, 1.625, 1.625, 0.34, materials.corkOrange, jointY + 0.28, 44);
    });

    // External avionics tunnel on outer flank
    const tunnel = new THREE.Mesh(
      new THREE.BoxGeometry(0.2, 18.8, 0.26),
      materials.hullWhite
    );
    tunnel.position.set(side * 1.63, 13.1, 0);
    tunnel.castShadow = true;
    booster.add(tunnel);

    // Slanted aerodynamic S200 nose cone (y = 22.8 to 26.2)
    // Lower white aerodynamic fairing
    const noseLower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.86, 1.6, 2.0, 44),
      materials.hullWhite
    );
    noseLower.position.set(-side * 0.22, 23.8, 0);
    noseLower.rotation.z = side * 0.14;
    noseLower.castShadow = true;
    booster.add(noseLower);

    // Matte black aerodynamic nose tip (iconic LVM3 feature)
    const noseTip = new THREE.Mesh(
      new THREE.ConeGeometry(0.86, 1.65, 44),
      materials.matteBlack
    );
    noseTip.position.set(-side * 0.45, 25.55, 0);
    noseTip.rotation.z = side * 0.14;
    noseTip.castShadow = true;
    booster.add(noseTip);

    // Separation band at nose base
    addCyl(booster, 1.63, 1.63, 0.24, materials.matteBlack, 22.9, 44);

    // Forward & Aft Thrust Attachment Struts connecting S200 to L110 core
    [3.5, 21.8].forEach((strutY) => {
      const collar = new THREE.Mesh(
        new THREE.CylinderGeometry(1.65, 1.65, 0.52, 40),
        materials.titaniumStrut
      );
      collar.position.y = strutY;
      booster.add(collar);

      // Horizontal main thrust link into core
      const mainLink = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.45, 0.72),
        materials.titaniumStrut
      );
      mainLink.position.set(-side * 1.85, strutY, 0);
      mainLink.castShadow = true;
      booster.add(mainLink);

      // Diagonal upper/lower stabilizer struts
      [-0.48, 0.48].forEach((zOff) => {
        const diag = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.11, 1.5, 12),
          materials.graphite
        );
        diag.position.set(-side * 1.85, strutY + 0.5, zOff);
        diag.rotation.z = side * 0.85;
        booster.add(diag);
      });
    });

    s200Group.add(booster);
  });
  root.add(s200Group);

  // =========================================================
  // 3. C25 CRYOGENIC UPPER STAGE (Diameter 4.0 m -> R = 2.0 m)
  // =========================================================
  const c25Group = new THREE.Group();
  c25Group.name = 'stage_c25';
  c25Group.userData.stageId = 'c25';

  // Cryogenic main LOX/LH2 tankage (y = 23.2 to 31.2)
  addCyl(c25Group, 2.0, 2.0, 0.65, materials.corkOrange, 23.525, 56);
  addCyl(c25Group, 2.0, 2.0, 6.4, materials.cryoCream, 27.05, 56);
  addCyl(c25Group, 2.02, 2.02, 0.55, materials.corkOrange, 30.525, 56);
  addCyl(c25Group, 2.0, 2.0, 1.4, materials.graphite, 31.5, 56);

  // External LH2 cryogenic feedline tunnel
  [-2.04, 2.04].forEach((zPos) => {
    const cryoDuct = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 7.6, 16),
      materials.cryoCream
    );
    cryoDuct.position.set(0.35, 27.4, zPos);
    cryoDuct.castShadow = true;
    c25Group.add(cryoDuct);
  });

  // C25 Stage Marking Ring
  const c25DecalTex = createCoreDecalTexture('C25 CRYO', 'CHANDRAYAAN-3');
  c25Group.add(createCylindricalDecal(2.0, 3.6, c25DecalTex, Math.PI * 0.58, 27.1));
  root.add(c25Group);

  // =========================================================
  // 4. PAYLOAD FAIRING & NOSE CONE (Diameter 5.0 m -> R = 2.5 m)
  // =========================================================
  const fairingGroup = new THREE.Group();
  fairingGroup.name = 'stage_fairing';
  fairingGroup.userData.stageId = 'fairing';

  // Boat-tail flare expanding 2.0 m -> 2.5 m (y = 32.2 to 33.4)
  addCyl(fairingGroup, 2.5, 2.0, 1.2, materials.hullWhite, 32.8, 56);
  addCyl(fairingGroup, 2.51, 2.51, 0.22, materials.graphite, 33.42, 56);

  // Cylindrical fairing barrel + tangent ogive nose cone (y = 33.5 to 43.5)
  const ogiveAssembly = createTangentOgiveFairing(
    2.5,
    0.16,
    4.3,
    5.7,
    materials.hullWhite,
    materials.graphite
  );
  ogiveAssembly.position.y = 33.5;
  fairingGroup.add(ogiveAssembly);

  // Fairing livery (Indian Tricolor + ISRO + LVM3-M4 + CHANDRAYAAN-3)
  fairingGroup.add(createCylindricalDecal(2.5, 3.8, fairingDecalTex, Math.PI * 0.7, 35.65));

  root.add(fairingGroup);

  return root;
}

/**
 * Loads a user-provided or hosted .glb/.gltf rocket model, centers it horizontally,
 * grounds its lowest vertex at y = 0, and normalizes its height to 43.5 m.
 */
export async function loadRocketFromGLB(source, onProgress) {
  const loader = new GLTFLoader();
  let gltf;

  if (source instanceof File) {
    const buffer = await source.arrayBuffer();
    gltf = await loader.parseAsync(buffer, '');
  } else {
    gltf = await loader.loadAsync(source, (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    });
  }

  const wrapper = new THREE.Group();
  wrapper.name = 'ISRO_LVM3_GLB';
  const model = gltf.scene;

  model.traverse((obj) => {
    if (obj.isMesh) {
      obj.castShadow = true;
      obj.receiveShadow = true;
    }
  });

  // Measure bounds and normalize to REAL_LVM3_HEIGHT_M (43.5 m) with base at y = 0
  const box = new THREE.Box3().setFromObject(model);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.y, 0.001);
  const normalizeScale = REAL_LVM3_HEIGHT_M / maxDim;

  model.scale.multiplyScalar(normalizeScale);
  model.position.set(
    -center.x * normalizeScale,
    -box.min.y * normalizeScale,
    -center.z * normalizeScale
  );

  wrapper.add(model);
  wrapper.userData = {
    isProcedural: false,
    realHeightMeters: REAL_LVM3_HEIGHT_M,
    label: source instanceof File ? source.name : 'Custom GLB/GLTF Model',
  };

  return wrapper;
}

/**
 * Applies optional stage highlight & exploded inspection offset (used in 3D preview mode).
 */
export function applyStageInspection(rocketRoot, activeStageId, exploded = false) {
  if (!rocketRoot || !rocketRoot.userData?.isProcedural) return;

  const explodeOffsets = {
    s200: new THREE.Vector3(0, 0, 0),
    l110: new THREE.Vector3(0, 0, 0),
    c25: new THREE.Vector3(0, 3.2, 0),
    fairing: new THREE.Vector3(0, 6.8, 0),
  };

  rocketRoot.traverse((child) => {
    if (child.userData?.stageId) {
      const id = child.userData.stageId;
      if (exploded && explodeOffsets[id]) {
        child.position.copy(explodeOffsets[id]);
      } else {
        child.position.set(0, 0, 0);
      }

      // Highlight selected stage subtly using emissive tint
      child.traverse((mesh) => {
        if (mesh.isMesh && mesh.material && !Array.isArray(mesh.material)) {
          if (!mesh.userData._clonedMat) {
            mesh.material = mesh.material.clone();
            mesh.userData._clonedMat = true;
          }
          if (activeStageId) {
            if (id === activeStageId) {
              mesh.material.emissive.setHex(0x0b4f7a);
              mesh.material.emissiveIntensity = 0.45;
            } else {
              mesh.material.emissive.setHex(0x000000);
              mesh.material.emissiveIntensity = 0;
            }
          } else {
            mesh.material.emissive.setHex(0x000000);
            mesh.material.emissiveIntensity = 0;
          }
        }
      });
    }
  });
}

/**
 * Recursively disposes geometries, materials, and textures on a Three.js Object3D.
 */
export function disposeObject3D(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) {
      obj.geometry.dispose();
    }
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (m.map) m.map.dispose();
        if (m.bumpMap) m.bumpMap.dispose();
        if (m.normalMap) m.normalMap.dispose();
        m.dispose();
      });
    }
  });
}
