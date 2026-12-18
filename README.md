# ISRO AR Explorer — Chandrayaan-3 (LVM3-M4)

An interactive WebXR Augmented Reality and 3D inspection web application built with **React**, **Vite**, and **Three.js** for India's **Chandrayaan-3** launch vehicle (**LVM3-M4**).

## Key Features
- **WebXR `immersive-ar` Surface Placement**: Uses WebXR Hit-Test (`hit-test` + `local-floor` + `dom-overlay`) to detect real-world horizontal surfaces (floors, tables, ground) with a live cyan targeting reticle and real-time ground shadow catching.
- **360° Walkaround, Pinch-to-Scale & Rotation**: Walk around the anchored rocket in real space, pinch with two fingers to resize from tabletop (`1:50`) up to full `1:1` real scale (`43.5 m`), swipe horizontally to rotate, or tap **Reposition** / **Reset**.
- **Detailed LVM3-M4 3D Assembly**:
  - **2 × S200 Solid Strap-On Boosters** (`3.2 m` diameter, 3-segment joints, canted nozzles, slanted black-tipped aerodynamic nose cones, forward/aft thrust struts).
  - **L110 Liquid Core Stage** (`4.0 m` diameter, twin Vikas nozzles, cork thermal bands, external cable raceways).
  - **C25 Cryogenic Upper Stage** (`4.0 m` diameter, cryogenic foam insulation, LH₂ feedlines).
  - **5.0 m Payload Fairing** (tangent-ogive nose cone, Indian Tricolor, ISRO emblem, and `LVM3-M4 / CHANDRAYAAN-3` markings).
- **Custom `.GLB` / `.GLTF` Support**: Built-in procedural model is honestly labeled as a dimensionally-proportioned procedural Three.js assembly. You can also load any licensed `.glb` / `.gltf` asset directly from the UI via `GLTFLoader`.
- **Graceful Fallback & Diagnostics**: Automatically checks HTTPS context, WebXR support, and camera permissions; desktop and iOS Safari users get the full 360° interactive 3D studio and stage explorer without fake camera overlays.

## Local Development
```bash
npm install
npm run dev
```

## Production Build & Vercel Deployment
```bash
npm run build
npm run preview
```
Deploy directly to **Vercel** (preset: Vite, output directory: `dist`). `vercel.json` configures `Permissions-Policy` for `camera` and `xr-spatial-tracking` over HTTPS.

## Testing AR on Android Chrome
1. Open the HTTPS Vercel URL in **Google Chrome** on an ARCore-supported Android smartphone.
2. Tap **Launch AR Experience** and grant camera permission when prompted.
3. Point your phone at a well-lit horizontal floor or table and move slowly until the cyan ring locks onto the surface.
4. Tap the ring (or **Place Rocket Here**) to anchor the LVM3-M4 rocket.
