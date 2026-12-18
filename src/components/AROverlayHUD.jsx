import React from 'react';
import { REAL_LVM3_HEIGHT_M } from '../ar/LVM3Model.js';

const SCALE_PRESETS = [
  { label: '1:50', scale: 1 / 50 },
  { label: '1:25', scale: 1 / 25 },
  { label: '1:10', scale: 1 / 10 },
  { label: '1:1', scale: 1 },
];

const PHASE_LABELS = {
  idle: 'ON SURFACE • READY',
  igniting: 'ENGINE IGNITION',
  ascending: 'LIFTOFF • ASCENDING',
  departed: 'ASCENDED INTO SKY',
};

export function AROverlayHUD({
  overlayRef,
  arActive,
  surfaceDetected,
  placed,
  launchState,
  telemetry,
  arScale,
  onPlaceHere,
  onLaunch,
  onResetLaunch,
  onReposition,
  onScaleChange,
  onExitAR,
}) {
  const physicalHeightM = REAL_LVM3_HEIGHT_M * arScale;
  const heightLabel =
    physicalHeightM >= 10
      ? `${physicalHeightM.toFixed(1)} m`
      : `${physicalHeightM.toFixed(2)} m`;

  const altText =
    telemetry.altitudeM >= 1000
      ? `${(telemetry.altitudeM / 1000).toFixed(2)} km`
      : `${Math.round(telemetry.altitudeM)} m`;
  const velText = `${Math.round(telemetry.velocityMps)} m/s`;

  const showSkyTracker =
    (launchState === 'igniting' || launchState === 'ascending') &&
    telemetry.tracker &&
    !telemetry.tracker.inView;

  return (
    <div
      ref={overlayRef}
      className={`ar-overlay ${arActive ? 'is-active' : ''}`}
      aria-hidden={!arActive}
    >
      {arActive && (
        <>
          <div className="ar-top-bar" data-hud-interactive="true">
            <div className="ar-telemetry-pill">
              <span
                className={`ar-dot ${
                  launchState === 'igniting' || launchState === 'ascending'
                    ? 'is-launch'
                    : placed
                    ? 'is-placed'
                    : surfaceDetected
                    ? 'is-ready'
                    : 'is-scanning'
                }`}
              />
              <div>
                <strong>
                  {placed
                    ? PHASE_LABELS[launchState] || 'LVM3-M4 READY'
                    : surfaceDetected
                    ? 'SURFACE LOCKED'
                    : 'SCANNING GROUND'}
                </strong>
                <small>
                  {launchState === 'idle'
                    ? `LVM3-M4 • ${heightLabel}`
                    : `ALT ${altText} • VEL ${velText}`}
                </small>
              </div>
            </div>

            <button
              type="button"
              className="ar-exit-btn"
              onClick={onExitAR}
              aria-label="Exit AR"
            >
              ✕ Exit
            </button>
          </div>

          {!placed && (
            <div className="ar-center-prompt">
              <div className={`ar-scan-badge ${surfaceDetected ? 'is-locked' : ''}`}>
                {surfaceDetected
                  ? 'Ground locked — tap the cyan ring to place LVM3-M4'
                  : 'Point camera at ground or floor & move slowly'}
              </div>
              {surfaceDetected && (
                <button
                  type="button"
                  className="ar-place-btn"
                  data-hud-interactive="true"
                  onClick={onPlaceHere}
                >
                  ◎ Place Rocket Here
                </button>
              )}
            </div>
          )}

          {showSkyTracker && (
            <div
              className="ar-sky-tracker"
              style={{
                left: `${telemetry.tracker.screenX}%`,
                top: `${telemetry.tracker.aboveView ? 14 : telemetry.tracker.screenY}%`,
              }}
            >
              <span>↑ TILT UP TO FOLLOW • {altText}</span>
            </div>
          )}

          <div className="ar-bottom-panel" data-hud-interactive="true">
            {placed && launchState === 'idle' && (
              <>
                <button
                  type="button"
                  className="ar-launch-hero-btn"
                  onClick={onLaunch}
                >
                  <span className="launch-flame-dot" aria-hidden="true" />
                  LAUNCH
                </button>

                <div className="ar-compact-row">
                  <div className="ar-presets-inline">
                    {SCALE_PRESETS.map((preset) => {
                      const active = Math.abs(arScale - preset.scale) < preset.scale * 0.08;
                      return (
                        <button
                          key={preset.label}
                          type="button"
                          className={`ar-chip ${active ? 'is-selected' : ''}`}
                          onClick={() => onScaleChange(preset.scale)}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={onReposition}
                  >
                    ⌖ Reposition
                  </button>
                </div>
              </>
            )}

            {placed && launchState !== 'idle' && (
              <div className="ar-flight-footer">
                <div className="ar-flight-metrics">
                  <span>
                    ALTITUDE <b>{altText}</b>
                  </span>
                  <span>
                    VELOCITY <b>{velText}</b>
                  </span>
                </div>
                <div className="ar-flight-actions">
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={onResetLaunch}
                  >
                    ⟲ Reset to Pad
                  </button>
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={onReposition}
                  >
                    ⌖ Move Pad
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
