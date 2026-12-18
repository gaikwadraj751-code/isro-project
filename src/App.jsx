import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ARSceneManager,
  PREVIEW_BASE_SCALE,
  REAL_LVM3_HEIGHT_M,
  checkARCapabilities,
} from './ar/ARSceneManager.js';
import { AROverlayHUD } from './components/AROverlayHUD.jsx';
import { StageExplorer } from './components/StageExplorer.jsx';

const DEFAULT_AR_SCALE = 1 / 25; // 1.74 m tall standing on a floor

export default function App() {
  const mountRef = useRef(null);
  const arOverlayRef = useRef(null);
  const managerRef = useRef(null);
  const fileInputRef = useRef(null);

  const [capabilities, setCapabilities] = useState({
    checked: false,
    isIOS: false,
    isAndroid: false,
    isSecureContext: true,
    hasWebXR: false,
    immersiveArSupported: false,
    cameraPermission: 'unknown',
  });

  const [sceneReady, setSceneReady] = useState(false);
  const [arLaunching, setArLaunching] = useState(false);
  const [arActive, setArActive] = useState(false);
  const [surfaceDetected, setSurfaceDetected] = useState(false);
  const [placed, setPlaced] = useState(false);

  const [arScale, setArScale] = useState(DEFAULT_AR_SCALE);
  const [arRotationDeg, setArRotationDeg] = useState(0);

  const [autoRotate, setAutoRotate] = useState(true);
  const [activeStage, setActiveStage] = useState(null);
  const [exploded, setExploded] = useState(false);

  const [modelMeta, setModelMeta] = useState({
    isProcedural: true,
    label: 'LVM3-M4 • Chandrayaan-3 (Procedural 3D Assembly)',
  });
  const [modelLoading, setModelLoading] = useState(false);

  const [statusMessage, setStatusMessage] = useState(
    '3D preview ready. Drag to inspect 360° or launch AR on a supported smartphone.'
  );
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    let cancelled = false;
    checkARCapabilities().then((caps) => {
      if (!cancelled) {
        setCapabilities({ checked: true, ...caps });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const mount = mountRef.current;
    const overlay = arOverlayRef.current;
    if (!mount) return;

    const manager = new ARSceneManager(mount, overlay, {
      onARStateChange: (active) => {
        setArActive(active);
        setArLaunching(false);
        if (!active) {
          setStatusMessage('AR session ended. Returned to 3D studio preview.');
        } else {
          setStatusMessage('AR active — scan a flat floor or table to place LVM3-M4.');
        }
      },
      onSurfaceDetected: (detected) => {
        setSurfaceDetected(detected);
      },
      onPlacedChange: (isPlaced) => {
        setPlaced(isPlaced);
        if (isPlaced) {
          setStatusMessage('Rocket anchored in AR — walk 360°, pinch to scale, or swipe to rotate.');
        }
      },
      onScaleChange: (nextScale) => {
        setArScale(nextScale);
      },
      onRotationChange: (radians) => {
        const deg = (((radians * 180) / Math.PI) % 360 + 360) % 360;
        setArRotationDeg(deg);
      },
    });

    managerRef.current = manager;
    setSceneReady(true);

    return () => {
      manager.dispose();
      managerRef.current = null;
      setSceneReady(false);
    };
  }, []);

  useEffect(() => {
    managerRef.current?.setPreviewAutoRotate(autoRotate);
  }, [autoRotate]);

  useEffect(() => {
    managerRef.current?.setStageInspection(activeStage, exploded);
    if (activeStage) {
      setAutoRotate(false);
    }
  }, [activeStage, exploded]);

  const handleLaunchAR = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) return;

    setErrorInfo(null);
    setArLaunching(true);
    setStatusMessage('Requesting WebXR AR session & camera access...');

    try {
      await manager.startAR();
      // Re-check camera permission state after successful grant
      checkARCapabilities().then((caps) => setCapabilities({ checked: true, ...caps }));
    } catch (err) {
      setArLaunching(false);
      const name = err?.name || '';
      const msg = err?.message || 'Unable to start WebXR AR session.';

      if (name === 'NotAllowedError' || /permission|denied|camera/i.test(msg)) {
        setCapabilities((prev) => ({ ...prev, cameraPermission: 'denied' }));
        setErrorInfo({
          title: 'Camera Permission Required',
          detail:
            'Camera access was blocked. In Chrome on Android, tap the lock/settings icon in the address bar → Permissions → Camera → Allow, then tap Launch AR Experience again.',
        });
        setStatusMessage('Camera permission denied.');
      } else if (capabilities.isIOS) {
        setErrorInfo({
          title: 'iOS Safari WebXR Notice',
          detail:
            'Apple iOS Safari does not currently support WebXR immersive-ar surface tracking. You can explore the full 360° 3D LVM3-M4 model below, or open this site in Google Chrome on an ARCore-supported Android device for live camera AR.',
        });
        setStatusMessage('WebXR AR unavailable on iOS Safari — 3D Studio mode active.');
      } else {
        setErrorInfo({
          title: 'WebXR AR Unavailable on This Device',
          detail: msg,
        });
        setStatusMessage(msg);
      }
    }
  }, [capabilities.isIOS]);

  const handleScaleChange = useCallback((nextScale) => {
    setArScale(nextScale);
    managerRef.current?.setARScale(nextScale);
    if (!managerRef.current?.isARActive && managerRef.current?.rocketContainer) {
      // Subtle preview scale comparison relative to default preview scale
      const ratio = nextScale / DEFAULT_AR_SCALE;
      const clampedPreview = Math.min(Math.max(PREVIEW_BASE_SCALE * Math.pow(ratio, 0.25), 0.055), 0.14);
      managerRef.current.rocketContainer.scale.setScalar(clampedPreview);
    }
  }, []);

  const handleRotateStep = useCallback((deltaDeg) => {
    const manager = managerRef.current;
    if (!manager) return;
    const nextRad = manager.arRotationY + (deltaDeg * Math.PI) / 180;
    manager.setARRotation(nextRad);
  }, []);

  const handleUploadGLB = useCallback(async (event) => {
    const file = event.target.files?.[0];
    if (!file || !managerRef.current) return;

    setModelLoading(true);
    setErrorInfo(null);
    setStatusMessage(`Loading ${file.name}...`);

    try {
      const meta = await managerRef.current.replaceRocketWithGLB(file);
      setModelMeta(meta);
      setActiveStage(null);
      setExploded(false);
      setStatusMessage(`Loaded custom 3D model: ${file.name} (normalized to 43.5 m proportions).`);
    } catch (err) {
      setErrorInfo({
        title: 'GLB/GLTF Import Error',
        detail: err?.message || 'Could not parse the selected .glb/.gltf file.',
      });
      setStatusMessage('Failed to load custom GLB model.');
    } finally {
      setModelLoading(false);
      event.target.value = '';
    }
  }, []);

  const handleRestoreProcedural = useCallback(() => {
    if (!managerRef.current) return;
    const meta = managerRef.current.restoreProceduralRocket();
    if (meta) {
      setModelMeta(meta);
      setStatusMessage('Restored built-in procedural LVM3-M4 Chandrayaan-3 model.');
    }
  }, []);

  const physicalHeightM = REAL_LVM3_HEIGHT_M * arScale;
  const formattedHeight =
    physicalHeightM >= 10 ? `${physicalHeightM.toFixed(1)} m` : `${physicalHeightM.toFixed(2)} m`;
  const scaleRatioText = `1:${Math.max(1, Math.round(1 / arScale))}`;

  return (
    <div className="page-shell">
      <div className="app-container">
        <header className="top-header">
          <div className="brand">
            <div className="brand-emblem" aria-hidden="true">
              <span className="orbit-ring" />
              <span className="orbit-core" />
            </div>
            <div>
              <strong className="brand-title">ISRO AR EXPLORER</strong>
              <span className="brand-subtitle">LVM3-M4 • CHANDRAYAAN-3 MISSION</span>
            </div>
          </div>

          <div className="header-badges">
            <span className={`status-badge ${capabilities.immersiveArSupported ? 'is-ok' : 'is-warn'}`}>
              <span className="dot" />
              {!capabilities.checked
                ? 'Checking WebXR...'
                : capabilities.immersiveArSupported
                ? 'WebXR AR Ready'
                : '3D Studio Mode'}
            </span>
          </div>
        </header>

        <section className="hero-section">
          <div className="hero-copy">
            <span className="eyebrow">SRIHARIKOTA • SATISH DHAWAN SPACE CENTRE</span>
            <h1>
              Experience <em>Chandrayaan-3&apos;s</em>
              <br />
              LVM3-M4 in Augmented Reality.
            </h1>
            <p className="hero-desc">
              Point your smartphone camera at any floor or table to place an accurately proportioned
              3D LVM3-M4 launch vehicle in your real environment with surface tracking, real-world
              shadows, pinch-to-scale, and 360° walkaround viewing.
            </p>
          </div>

          <div className="hero-cta-box">
            <button
              type="button"
              className="launch-ar-btn"
              onClick={handleLaunchAR}
              disabled={arLaunching || !sceneReady}
            >
              {arLaunching ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Initializing Camera &amp; WebXR...
                </>
              ) : (
                <>
                  <span className="ar-icon" aria-hidden="true">◎</span>
                  Launch AR Experience
                </>
              )}
            </button>

            <div className="capability-strip" aria-label="Device AR diagnostics">
              <span className={capabilities.isSecureContext ? 'cap-ok' : 'cap-bad'}>
                {capabilities.isSecureContext ? '✓ HTTPS' : '✕ HTTPS Req.'}
              </span>
              <span className={capabilities.immersiveArSupported ? 'cap-ok' : 'cap-muted'}>
                {capabilities.immersiveArSupported ? '✓ ARCore WebXR' : '• Preview Only'}
              </span>
              <span
                className={
                  capabilities.cameraPermission === 'denied'
                    ? 'cap-bad'
                    : capabilities.cameraPermission === 'granted'
                    ? 'cap-ok'
                    : 'cap-muted'
                }
              >
                {capabilities.cameraPermission === 'denied'
                  ? '✕ Camera Blocked'
                  : capabilities.cameraPermission === 'granted'
                  ? '✓ Camera Ready'
                  : '• Camera On Prompt'}
              </span>
            </div>
          </div>
        </section>

        {errorInfo && (
          <div className="alert-banner" role="alert">
            <div className="alert-content">
              <strong>{errorInfo.title}</strong>
              <p>{errorInfo.detail}</p>
            </div>
            <button
              type="button"
              className="alert-close"
              onClick={() => setErrorInfo(null)}
              aria-label="Dismiss notice"
            >
              ✕
            </button>
          </div>
        )}

        {capabilities.checked && !capabilities.immersiveArSupported && !errorInfo && (
          <div className="compat-banner">
            <strong>
              {capabilities.isIOS
                ? 'iOS Browser Detected — Interactive 3D Mode Active'
                : 'Desktop / Non-ARCore Browser — Interactive 3D Preview Active'}
            </strong>
            <p>
              {capabilities.isIOS
                ? 'Safari on iOS does not support WebXR immersive-ar. Open this link in Google Chrome on an ARCore-compatible Android phone over HTTPS for live camera surface AR, or inspect the rocket in 360° below.'
                : 'WebXR immersive AR requires an ARCore-compatible Android smartphone running Chrome over HTTPS. Use mouse drag or touch below to inspect all LVM3-M4 stages in 360°.'}
            </p>
          </div>
        )}

        <div className="main-grid">
          <section className="card viewer-card" aria-label="3D LVM3-M4 Interactive Viewport">
            <div className="viewer-header">
              <div className="viewer-title-group">
                <span className="eyebrow-sm">360° INTERACTIVE VIEWPORT</span>
                <span className="model-provenance">
                  {modelMeta.isProcedural
                    ? 'Procedural 3D Assembly • 43.5 m Proportions'
                    : `Custom GLB • ${modelMeta.label}`}
                </span>
              </div>

              <div className="viewer-actions">
                <button
                  type="button"
                  className={`mini-btn ${autoRotate ? 'is-active' : ''}`}
                  onClick={() => setAutoRotate((v) => !v)}
                >
                  {autoRotate ? '⟳ Auto-Spin On' : '⟳ Auto-Spin Off'}
                </button>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => managerRef.current?.resetPreviewCamera()}
                >
                  ⌖ Reset View
                </button>
              </div>
            </div>

            <div className="canvas-wrapper">
              <div className="three-mount" ref={mountRef} />

              {(!sceneReady || modelLoading) && (
                <div className="loading-overlay">
                  <span className="spinner large" />
                  <span>{modelLoading ? 'Parsing GLB 3D Asset...' : 'Loading LVM3-M4 Scene...'}</span>
                </div>
              )}

              <div className="viewport-hud-corner">
                <span>HEIGHT: 43.5 m</span>
                <span>CORE: 4.0 m • PLF: 5.0 m</span>
                <span>S200 × 2 • L110 • C25</span>
              </div>
            </div>

            <div className="viewer-footer">
              <span>Drag to orbit 360° • Scroll / pinch to zoom</span>
              <span className="status-text" aria-live="polite">
                {statusMessage}
              </span>
            </div>
          </section>

          <div className="side-column">
            <section className="card control-card" aria-label="AR Scale and Asset Controls">
              <div className="card-header">
                <div>
                  <span className="eyebrow-sm">AR DEPLOYMENT SETTINGS</span>
                  <h2>Scale &amp; 3D Asset</h2>
                </div>
                <span className="scale-pill">
                  {formattedHeight} ({scaleRatioText})
                </span>
              </div>

              <div className="preset-grid">
                {[
                  { label: 'Tabletop', sub: '0.87 m (1:50)', val: 1 / 50 },
                  { label: 'Floor AR', sub: '1.74 m (1:25)', val: 1 / 25 },
                  { label: 'Monument', sub: '4.35 m (1:10)', val: 1 / 10 },
                  { label: 'True 1:1', sub: '43.5 m Real', val: 1 },
                ].map((item) => {
                  const selected = Math.abs(arScale - item.val) < item.val * 0.08;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      className={`preset-btn ${selected ? 'is-selected' : ''}`}
                      onClick={() => handleScaleChange(item.val)}
                    >
                      <strong>{item.label}</strong>
                      <small>{item.sub}</small>
                    </button>
                  );
                })}
              </div>

              <div className="slider-box">
                <label htmlFor="ar-scale-slider">DEFAULT AR HEIGHT</label>
                <input
                  id="ar-scale-slider"
                  type="range"
                  min={1 / 100}
                  max={1}
                  step={0.005}
                  value={arScale}
                  onChange={(e) => handleScaleChange(Number(e.target.value))}
                />
                <strong>{formattedHeight}</strong>
              </div>

              <div className="glb-loader-row">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  onChange={handleUploadGLB}
                  className="sr-only"
                  id="glb-file-input"
                />
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={modelLoading}
                >
                  ↑ Load Licensed .GLB / .GLTF Model
                </button>
                {!modelMeta.isProcedural && (
                  <button
                    type="button"
                    className="secondary-btn ghost"
                    onClick={handleRestoreProcedural}
                  >
                    Restore Procedural LVM3-M4
                  </button>
                )}
              </div>
              <p className="honesty-note">
                Built-in rocket is a dimensionally-proportioned procedural Three.js assembly
                (two S200 boosters, L110 core, C25 cryogenic stage, and 5 m payload fairing)—not
                an official ISRO CAD export. You can load any licensed <code>.glb</code> asset above.
              </p>
            </section>

            <StageExplorer
              activeStage={activeStage}
              onSelectStage={setActiveStage}
              exploded={exploded}
              onToggleExploded={() => setExploded((v) => !v)}
              isProcedural={modelMeta.isProcedural}
            />
          </div>
        </div>

        <footer className="app-footer">
          <span>ISRO AR Explorer • Chandrayaan-3 Mission Visualization</span>
          <span>Powered by React, Three.js &amp; WebXR Device API</span>
        </footer>
      </div>

      <AROverlayHUD
        overlayRef={arOverlayRef}
        arActive={arActive}
        surfaceDetected={surfaceDetected}
        placed={placed}
        arScale={arScale}
        arRotationDeg={arRotationDeg}
        onPlaceHere={() => managerRef.current?.placeRocketAtReticle()}
        onReposition={() => managerRef.current?.repositionRocket()}
        onReset={() => managerRef.current?.resetARTransform(DEFAULT_AR_SCALE)}
        onScaleChange={handleScaleChange}
        onRotateStep={handleRotateStep}
        onExitAR={() => managerRef.current?.stopAR()}
      />
    </div>
  );
}
