import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ARSceneManager,
  PREVIEW_BASE_SCALE,
  REAL_LVM3_HEIGHT_M,
  checkXRCapabilities,
} from './ar/ARSceneManager.js';
import { AROverlayHUD } from './components/AROverlayHUD.jsx';
import { StageExplorer } from './components/StageExplorer.jsx';

const DEFAULT_AR_SCALE = 1 / 25; // 1.74 m tall standing on a floor

const LAUNCH_STATUS_TEXT = {
  idle: 'Ready on launchpad. Tap LAUNCH or enter AR/VR.',
  igniting: 'Main S200 & L110 ignition — thrust building...',
  ascending: 'Liftoff! LVM3-M4 accelerating into the sky...',
  departed: 'Chandrayaan-3 vehicle ascended into upper atmosphere.',
};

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
    immersiveVrSupported: false,
    cameraPermission: 'unknown',
  });

  const [sceneReady, setSceneReady] = useState(false);
  const [xrLaunching, setXrLaunching] = useState(null); // 'ar' | 'vr' | null
  const [arActive, setArActive] = useState(false);
  const [vrActive, setVrActive] = useState(false);
  const [surfaceDetected, setSurfaceDetected] = useState(false);
  const [placed, setPlaced] = useState(false);

  const [launchState, setLaunchState] = useState('idle');
  const [telemetry, setTelemetry] = useState({
    state: 'idle',
    altitudeM: 0,
    velocityMps: 0,
    tracker: null,
  });

  const [arScale, setArScale] = useState(DEFAULT_AR_SCALE);
  const [autoRotate, setAutoRotate] = useState(true);
  const [followCamera, setFollowCamera] = useState(true);
  const [activeStage, setActiveStage] = useState(null);
  const [exploded, setExploded] = useState(false);
  const [showDetails, setShowDetails] = useState(false);

  const [modelMeta, setModelMeta] = useState({
    isProcedural: true,
    label: 'LVM3-M4 • Chandrayaan-3 (Procedural 3D Assembly)',
  });
  const [modelLoading, setModelLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState(LAUNCH_STATUS_TEXT.idle);
  const [errorInfo, setErrorInfo] = useState(null);

  useEffect(() => {
    let cancelled = false;
    checkXRCapabilities().then((caps) => {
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
      onXRModeChange: (mode) => {
        setArActive(mode === 'ar');
        setVrActive(mode === 'vr');
        setXrLaunching(null);
        if (mode === 'ar') {
          setStatusMessage('AR active — point camera at ground to place LVM3-M4.');
        } else if (mode === 'vr') {
          setStatusMessage('VR session active — pull controller trigger to LAUNCH.');
        } else {
          setStatusMessage(LAUNCH_STATUS_TEXT.idle);
        }
      },
      onSurfaceDetected: (detected) => {
        setSurfaceDetected(detected);
      },
      onPlacedChange: (isPlaced) => {
        setPlaced(isPlaced);
        if (isPlaced) {
          setStatusMessage('Rocket anchored on surface — tap LAUNCH to ignite!');
        }
      },
      onLaunchStateChange: (nextState) => {
        setLaunchState(nextState);
        setStatusMessage(LAUNCH_STATUS_TEXT[nextState] || '');
      },
      onTelemetry: (data) => {
        setTelemetry(data);
      },
      onScaleChange: (nextScale) => {
        setArScale(nextScale);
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
    managerRef.current?.setFollowRocket(followCamera);
  }, [followCamera]);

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
    setXrLaunching('ar');
    setStatusMessage('Opening camera & WebXR AR session...');

    try {
      await manager.startAR();
      checkXRCapabilities().then((caps) => setCapabilities({ checked: true, ...caps }));
    } catch (err) {
      setXrLaunching(null);
      const name = err?.name || '';
      const msg = err?.message || 'Unable to start WebXR AR session.';

      if (name === 'NotAllowedError' || /permission|denied|camera/i.test(msg)) {
        setCapabilities((prev) => ({ ...prev, cameraPermission: 'denied' }));
        setErrorInfo({
          title: 'Camera Permission Required',
          detail:
            'Camera access was blocked. In Android Chrome, tap the settings/lock icon in the address bar → Permissions → Camera → Allow, then retry.',
        });
      } else if (capabilities.isIOS) {
        setErrorInfo({
          title: 'iOS Safari WebXR Notice',
          detail:
            'iOS Safari does not currently support WebXR immersive-ar. Use the real-time 3D launch below, or open this site in Google Chrome on an ARCore Android phone.',
        });
      } else {
        setErrorInfo({
          title: 'WebXR AR Unavailable on This Device',
          detail: msg,
        });
      }
      setStatusMessage(msg);
    }
  }, [capabilities.isIOS]);

  const handleLaunchVR = useCallback(async () => {
    const manager = managerRef.current;
    if (!manager) return;

    setErrorInfo(null);
    setXrLaunching('vr');
    setStatusMessage('Connecting to WebXR VR headset...');

    try {
      await manager.startVR();
    } catch (err) {
      setXrLaunching(null);
      setErrorInfo({
        title: 'WebXR VR Unavailable',
        detail:
          err?.message ||
          'Open this page in a WebXR-capable VR headset browser (e.g., Meta Quest Browser) over HTTPS.',
      });
      setStatusMessage('VR headset not detected.');
    }
  }, []);

  const handleScaleChange = useCallback((nextScale) => {
    setArScale(nextScale);
    managerRef.current?.setARScale(nextScale);
    if (!managerRef.current?.isARActive && managerRef.current?.rocketContainer) {
      const ratio = nextScale / DEFAULT_AR_SCALE;
      const clampedPreview = Math.min(
        Math.max(PREVIEW_BASE_SCALE * Math.pow(ratio, 0.25), 0.055),
        0.14
      );
      managerRef.current.rocketContainer.scale.setScalar(clampedPreview);
    }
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
      setStatusMessage(`Loaded ${file.name} (normalized to 43.5 m).`);
    } catch (err) {
      setErrorInfo({
        title: 'GLB/GLTF Import Error',
        detail: err?.message || 'Could not parse the selected .glb/.gltf file.',
      });
    } finally {
      setModelLoading(false);
      event.target.value = '';
    }
  }, []);

  const handleRestoreProcedural = useCallback(() => {
    const meta = managerRef.current?.restoreProceduralRocket();
    if (meta) {
      setModelMeta(meta);
      setStatusMessage('Restored built-in LVM3-M4 Chandrayaan-3 model.');
    }
  }, []);

  const altText =
    telemetry.altitudeM >= 1000
      ? `${(telemetry.altitudeM / 1000).toFixed(2)} km`
      : `${Math.round(telemetry.altitudeM)} m`;
  const velText = `${Math.round(telemetry.velocityMps)} m/s`;
  const physicalHeightM = REAL_LVM3_HEIGHT_M * arScale;
  const formattedHeight =
    physicalHeightM >= 10 ? `${physicalHeightM.toFixed(1)} m` : `${physicalHeightM.toFixed(2)} m`;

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
              <strong className="brand-title">ISRO AR / VR EXPLORER</strong>
              <span className="brand-subtitle">LVM3-M4 • CHANDRAYAAN-3</span>
            </div>
          </div>

          <div className="header-badges">
            <span className={`status-badge ${capabilities.immersiveArSupported ? 'is-ok' : 'is-warn'}`}>
              <span className="dot" />
              {!capabilities.checked
                ? 'Checking XR...'
                : capabilities.immersiveArSupported
                ? 'AR Ready'
                : '3D Active'}
            </span>
            {capabilities.immersiveVrSupported && (
              <span className="status-badge is-ok">
                <span className="dot" />
                VR Ready
              </span>
            )}
          </div>
        </header>

        <section className="hero-minimal">
          <div className="hero-copy">
            <span className="eyebrow">CHANDRAYAAN-3 • REAL-WORLD LIFTOFF</span>
            <h1>
              Launch <em>LVM3-M4</em> from your ground into the sky.
            </h1>
            <p className="hero-desc">
              Place India&apos;s Chandrayaan-3 rocket on any real floor via WebXR camera AR or enter
              VR, ignite the boosters, and watch it accelerate upward into the atmosphere.
            </p>
          </div>

          <div className="xr-cta-stack">
            <button
              type="button"
              className="launch-ar-btn"
              onClick={handleLaunchAR}
              disabled={xrLaunching !== null || !sceneReady}
            >
              {xrLaunching === 'ar' ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  Opening AR Camera...
                </>
              ) : (
                <>
                  <span className="ar-icon" aria-hidden="true">◎</span>
                  Open AR Camera
                </>
              )}
            </button>

            <button
              type="button"
              className="launch-vr-btn"
              onClick={handleLaunchVR}
              disabled={xrLaunching !== null || !sceneReady}
              title={
                capabilities.immersiveVrSupported
                  ? 'Launch WebXR immersive VR experience'
                  : 'Requires a WebXR-compatible VR headset'
              }
            >
              {xrLaunching === 'vr' ? 'Starting VR...' : '🥽 Enter VR Mode'}
            </button>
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

        <section className="card viewer-card" aria-label="3D LVM3-M4 Live Launch Viewport">
          <div className="viewer-header">
            <div className="viewer-title-group">
              <span className="eyebrow-sm">REAL-TIME 3D ENGINE</span>
              <span className="model-provenance">
                {modelMeta.isProcedural
                  ? 'LVM3-M4 Procedural 3D Assembly • 43.5 m Proportions'
                  : modelMeta.label}
              </span>
            </div>

            <div className="viewer-actions">
              <button
                type="button"
                className={`mini-btn ${followCamera ? 'is-active' : ''}`}
                onClick={() => setFollowCamera((v) => !v)}
              >
                {followCamera ? '🎥 Follow On' : '🎥 Follow Off'}
              </button>
              <button
                type="button"
                className={`mini-btn ${autoRotate ? 'is-active' : ''}`}
                onClick={() => setAutoRotate((v) => !v)}
                disabled={launchState !== 'idle'}
              >
                ⟳ Spin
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
                <span>{modelLoading ? 'Parsing GLB 3D Asset...' : 'Loading LVM3-M4...'}</span>
              </div>
            )}

            <div className="viewport-telemetry-strip">
              <span>
                ALT <b>{altText}</b>
              </span>
              <span>
                VEL <b>{velText}</b>
              </span>
              <span>
                HEIGHT <b>43.5 m</b>
              </span>
            </div>

            <div className="viewport-launch-dock">
              {launchState === 'idle' ? (
                <button
                  type="button"
                  className="hero-launch-btn"
                  onClick={() => managerRef.current?.triggerLaunch()}
                  disabled={!sceneReady}
                >
                  <span className="launch-flame-dot" aria-hidden="true" />
                  LAUNCH
                </button>
              ) : (
                <button
                  type="button"
                  className="hero-reset-btn"
                  onClick={() => managerRef.current?.resetLaunch()}
                >
                  ⟲ RESET TO LAUNCHPAD
                </button>
              )}
            </div>
          </div>

          <div className="viewer-footer">
            <span className="status-text" aria-live="polite">
              {vrActive ? 'VR Session Active' : statusMessage}
            </span>
            <button
              type="button"
              className="mini-btn"
              onClick={() => setShowDetails((v) => !v)}
            >
              {showDetails ? 'Hide Mission Specs ▲' : 'Mission Specs & Settings ▼'}
            </button>
          </div>
        </section>

        {showDetails && (
          <div className="details-grid">
            <section className="card control-card" aria-label="AR Scale and Asset Controls">
              <div className="card-header">
                <div>
                  <span className="eyebrow-sm">AR SURFACE SCALE</span>
                  <h2>Size &amp; Custom GLB</h2>
                </div>
                <span className="scale-pill">{formattedHeight}</span>
              </div>

              <div className="preset-grid">
                {[
                  { label: 'Tabletop', sub: '1:50', val: 1 / 50 },
                  { label: 'Floor AR', sub: '1:25', val: 1 / 25 },
                  { label: 'Tall', sub: '1:10', val: 1 / 10 },
                  { label: 'Real 1:1', sub: '43.5 m', val: 1 },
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
                  ↑ Load Licensed .GLB / .GLTF
                </button>
                {!modelMeta.isProcedural && (
                  <button
                    type="button"
                    className="secondary-btn ghost"
                    onClick={handleRestoreProcedural}
                  >
                    Restore Built-in LVM3-M4
                  </button>
                )}
              </div>
              <p className="honesty-note">
                Built-in model is a dimensionally-proportioned procedural Three.js assembly (S200 × 2,
                L110, C25, 5 m fairing)—not an official ISRO CAD export.
              </p>
            </section>

            <StageExplorer
              activeStage={activeStage}
              onSelectStage={setActiveStage}
              exploded={exploded}
              onToggleExploded={() => setExploded((v) => !v)}
              isProcedural={modelMeta.isProcedural && launchState === 'idle'}
            />
          </div>
        )}

        <footer className="app-footer">
          <span>ISRO AR / VR Explorer • Chandrayaan-3 (LVM3-M4)</span>
          <span>WebXR Surface AR • WebXR VR • Three.js Real-Time Particles</span>
        </footer>
      </div>

      <AROverlayHUD
        overlayRef={arOverlayRef}
        arActive={arActive}
        surfaceDetected={surfaceDetected}
        placed={placed}
        launchState={launchState}
        telemetry={telemetry}
        arScale={arScale}
        onPlaceHere={() => managerRef.current?.placeRocketAtReticle()}
        onLaunch={() => managerRef.current?.triggerLaunch()}
        onResetLaunch={() => managerRef.current?.resetLaunch()}
        onReposition={() => managerRef.current?.repositionRocket()}
        onScaleChange={handleScaleChange}
        onExitAR={() => managerRef.current?.stopXR()}
      />
    </div>
  );
}
