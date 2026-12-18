import React from 'react';
import { REAL_LVM3_HEIGHT_M } from '../ar/LVM3Model.js';

const SCALE_PRESETS = [
  { label: 'Table 1:50', scale: 1 / 50 },
  { label: 'Floor 1:25', scale: 1 / 25 },
  { label: 'Tall 1:10', scale: 1 / 10 },
  { label: 'Real 1:1', scale: 1 },
];

export function AROverlayHUD({
  overlayRef,
  arActive,
  surfaceDetected,
  placed,
  arScale,
  arRotationDeg,
  onPlaceHere,
  onReposition,
  onReset,
  onScaleChange,
  onRotateStep,
  onExitAR,
}) {
  const physicalHeightM = REAL_LVM3_HEIGHT_M * arScale;
  const heightLabel =
    physicalHeightM >= 10
      ? `${physicalHeightM.toFixed(1)} m`
      : `${physicalHeightM.toFixed(2)} m`;
  const ratioLabel = `1:${Math.max(1, Math.round(1 / arScale))}`;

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
                  placed ? 'is-placed' : surfaceDetected ? 'is-ready' : 'is-scanning'
                }`}
              />
              <div>
                <strong>
                  {placed
                    ? 'LVM3-M4 DEPLOYED'
                    : surfaceDetected
                    ? 'SURFACE LOCKED'
                    : 'SCANNING HORIZONTAL SURFACE'}
                </strong>
                <small>
                  {heightLabel} ({ratioLabel}) • {Math.round(arRotationDeg)}°
                </small>
              </div>
            </div>

            <button
              type="button"
              className="ar-exit-btn"
              onClick={onExitAR}
              aria-label="Exit AR"
            >
              ✕ Exit AR
            </button>
          </div>

          {!placed && (
            <div className="ar-center-prompt">
              <div className={`ar-scan-badge ${surfaceDetected ? 'is-locked' : ''}`}>
                {surfaceDetected
                  ? 'Horizontal surface found — tap the cyan ring to place LVM3-M4'
                  : 'Move your phone slowly over a well-lit floor or table'}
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

          <div className="ar-bottom-panel" data-hud-interactive="true">
            {placed && (
              <>
                <div className="ar-gesture-hint">
                  Pinch to scale • Swipe to rotate • Walk around for 360° view
                </div>

                <div className="ar-presets">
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

                <div className="ar-slider-row">
                  <span>SIZE</span>
                  <input
                    type="range"
                    min={1 / 100}
                    max={1}
                    step={0.005}
                    value={arScale}
                    onChange={(e) => onScaleChange(Number(e.target.value))}
                    aria-label="AR Rocket Scale"
                  />
                  <b>{heightLabel}</b>
                </div>

                <div className="ar-action-row">
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={() => onRotateStep(-45)}
                  >
                    ↺ -45°
                  </button>
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={() => onRotateStep(45)}
                  >
                    ↻ +45°
                  </button>
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={onReposition}
                  >
                    ⌖ Reposition
                  </button>
                  <button
                    type="button"
                    className="ar-btn-secondary"
                    onClick={onReset}
                  >
                    ⟲ Reset
                  </button>
                </div>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}
