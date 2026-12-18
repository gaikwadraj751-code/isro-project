import React from 'react';
import { LVM3_STAGES } from '../ar/LVM3Model.js';

export function StageExplorer({
  activeStage,
  onSelectStage,
  exploded,
  onToggleExploded,
  isProcedural,
}) {
  const selected = LVM3_STAGES.find((s) => s.id === activeStage) || null;

  return (
    <section className="card stage-card" aria-label="Launch Vehicle Architecture">
      <div className="card-header">
        <div>
          <span className="eyebrow-sm">VEHICLE TELEMETRY</span>
          <h2>LVM3-M4 Architecture</h2>
        </div>
        {isProcedural && (
          <button
            type="button"
            className={`pill-toggle ${exploded ? 'is-active' : ''}`}
            onClick={onToggleExploded}
          >
            {exploded ? 'Assemble Stages' : 'Separate Stages'}
          </button>
        )}
      </div>

      <div className="stage-tabs" role="tablist" aria-label="LVM3 rocket stages">
        <button
          type="button"
          role="tab"
          aria-selected={activeStage === null}
          className={`stage-tab ${activeStage === null ? 'is-active' : ''}`}
          onClick={() => onSelectStage(null)}
        >
          Full Stack (43.5 m)
        </button>
        {LVM3_STAGES.map((stage) => (
          <button
            key={stage.id}
            type="button"
            role="tab"
            aria-selected={activeStage === stage.id}
            className={`stage-tab ${activeStage === stage.id ? 'is-active' : ''}`}
            onClick={() => onSelectStage(activeStage === stage.id ? null : stage.id)}
          >
            {stage.shortName}
          </button>
        ))}
      </div>

      {selected ? (
        <div className="stage-detail">
          <div className="stage-detail-top">
            <h3>{selected.name}</h3>
            <span className="stage-badge">{selected.heightRange}</span>
          </div>
          <p>{selected.summary}</p>
          <div className="spec-grid">
            {selected.specs.map((spec) => (
              <div key={spec.label} className="spec-cell">
                <span>{spec.label}</span>
                <strong>{spec.value}</strong>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="stage-detail">
          <div className="stage-detail-top">
            <h3>LVM3-M4 • Chandrayaan-3 Mission</h3>
            <span className="stage-badge">640 t Liftoff Mass</span>
          </div>
          <p>
            Launched on 14 July 2023 from Satish Dhawan Space Centre, Sriharikota, LVM3-M4
            placed the Chandrayaan-3 spacecraft into lunar transfer trajectory, leading to
            India&apos;s historic south-polar landing on 23 August 2023.
          </p>
          <div className="spec-grid">
            <div className="spec-cell">
              <span>Total Height</span>
              <strong>43.5 m</strong>
            </div>
            <div className="spec-cell">
              <span>Core / Fairing</span>
              <strong>4.0 m / 5.0 m</strong>
            </div>
            <div className="spec-cell">
              <span>Boosters</span>
              <strong>2 × S200 Solid</strong>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
