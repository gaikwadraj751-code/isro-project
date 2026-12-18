# ISRO AR / VR Explorer — Chandrayaan-3 (LVM3-M4)

A real-time **WebXR Augmented Reality & Virtual Reality** experience built with **React**, **Vite**, and **Three.js** for India's **Chandrayaan-3** launch vehicle (**LVM3-M4**).

## Experience Highlights
- **WebXR `immersive-ar` Surface Launch**:
  - Opens the smartphone camera directly (`scene.background = null`) with WebXR Hit-Test (`hit-test`, `local-floor`, `dom-overlay`).
  - Places the 3D LVM3-M4 rocket onto real-world horizontal floors, tables, or ground with real-time `ShadowMaterial` ground shadows, pinch-to-scale, and swipe rotation.
  - Tap **LAUNCH** to ignite the S200 & L110 engines, generate GPU-friendly fire and billowing ground/contrail smoke particles, physically accelerate the rocket upward into the real sky, shrink naturally via 3D perspective + atmospheric haze, and follow it upward with the on-screen sky tracker.
- **WebXR `immersive-vr` Launchpad Mode**:
  - Supports compatible VR headsets (`immersive-vr` + `local-floor`) with a Sriharikota launchpad & atmospheric sky dome. Pull a VR controller trigger to ignite and launch the rocket from the pad.
- **3D LVM3-M4 Model & Custom `.GLB` Support**:
  - Dimensionally-proportioned procedural LVM3-M4 assembly (`43.5 m` height ratio, two S200 solid boosters, L110 twin-Vikas core, C25 cryogenic stage, 5.0 m tangent-ogive payload fairing, Indian Tricolor, and ISRO markings) plus optional `.glb`/`.gltf` import via `GLTFLoader`.

## Local Development & Build
```bash
npm install
npm run dev
npm run build
```

Deploy directly to **Vercel** (`vite` framework preset, output directory `dist`).
