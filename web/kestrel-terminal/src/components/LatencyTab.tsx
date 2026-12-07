import React, { startTransition, useDeferredValue, useMemo, useState } from "react";
import { analyzeTickToTrade, type ArchitectureLatencyProfile } from "../engine/latencyEngine";
import type { TranslationBundle } from "../i18n/translations";

interface LatencyTabProps {
  t: TranslationBundle;
}

function fmtLatency(ns: number): string {
  if (ns >= 1000) {
    return `${(ns / 1000).toFixed(2)} us`;
  }
  return `${ns.toFixed(0)} ns`;
}

const LatencyTab: React.FC<LatencyTabProps> = ({ t }) => {
  const [loadFactor, setLoadFactor] = useState(0.65);
  const [ringSize, setRingSize] = useState(65536);
  const [zeroAllocPool, setZeroAllocPool] = useState(true);
  const [payloadBytes, setPayloadBytes] = useState(128);
  const [selectedProfileId, setSelectedProfileId] = useState<ArchitectureLatencyProfile["profileId"]>("SOLARFLARE_BYPASS");

  const dLoadFactor = useDeferredValue(loadFactor);
  const dRingSize = useDeferredValue(ringSize);
  const dZeroAllocPool = useDeferredValue(zeroAllocPool);
  const dPayloadBytes = useDeferredValue(payloadBytes);

  const analysis = useMemo(
    () =>
      analyzeTickToTrade({
        loadFactor: dLoadFactor,
        ringBufferSize: dRingSize,
        zeroAllocPool: dZeroAllocPool,
        payloadBytes: dPayloadBytes,
      }),
    [dLoadFactor, dRingSize, dZeroAllocPool, dPayloadBytes]
  );

  const selectedProfile =
    analysis.profiles.find((p) => p.profileId === selectedProfileId) ?? analysis.profiles[1];

  // SVG Log-Scale Latency CDF Geometry
  const w = 680;
  const h = 260;
  const padL = 54;
  const padR = 24;
  const padT = 20;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const minLog = Math.log10(200); // 200 ns
  const maxLog = Math.log10(Math.max(300000, analysis.profiles[0].p9999Ns * 1.15));

  const toX = (ns: number) => {
    const clamped = Math.max(200, ns);
    const ratio = (Math.log10(clamped) - minLog) / (maxLog - minLog);
    return padL + Math.min(1, Math.max(0, ratio)) * plotW;
  };
  const toY = (pct: number) => padT + plotH - (pct / 100) * plotH;

  const buildCurve = (accessor: (pt: typeof analysis.cdfCurve[number]) => number) =>
    analysis.cdfCurve
      .map((pt, i) => `${i === 0 ? "M" : "L"} ${toX(accessor(pt)).toFixed(1)} ${toY(pt.percentile).toFixed(1)}`)
      .join(" ");

  const xGridNs = [250, 500, 1000, 2000, 5000, 10000, 25000, 50000, 100000, 250000];
  const yGridPct = [0, 25, 50, 75, 90, 100];

  const profileColor = (id: ArchitectureLatencyProfile["profileId"]): string => {
    if (id === "FPGA_HARDWARE") return "#06B6D4";
    if (id === "SOLARFLARE_BYPASS") return "#10B981";
    return "#F43F5E";
  };

  return (
    <section className="tab-section">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t.tab02.title}</h2>
          <p className="section-sub">{t.tab02.subtitle}</p>
        </div>
        <div className="pill-row">
          <span className="tag-pill cyan">FPGA {analysis.fpgaVsKernelSpeedup}x FASTER</span>
          <span className="tag-pill emerald">BYPASS {analysis.bypassVsKernelSpeedup}x FASTER</span>
        </div>
      </div>

      <div className="controls-grid">
        <div className="control-card">
          <div className="control-label-row">
            <label htmlFor="kestrel-load">{t.tab02.loadFactor}</label>
            <span className="mono cyan">{Math.round(loadFactor * 100)}%</span>
          </div>
          <input
            id="kestrel-load"
            type="range"
            min="0.15"
            max="0.98"
            step="0.01"
            value={loadFactor}
            onChange={(e) => setLoadFactor(Number(e.target.value))}
          />
        </div>

        <div className="control-card">
          <div className="control-label-row">
            <label htmlFor="kestrel-ring">{t.tab02.ringSize}</label>
            <span className="mono">{analysis.disruptor.ringSizeSlots.toLocaleString("en-US")}</span>
          </div>
          <select id="kestrel-ring" value={ringSize} onChange={(e) => setRingSize(Number(e.target.value))}>
            <option value={4096}>4,096 slots (512 KB)</option>
            <option value={16384}>16,384 slots (2 MB)</option>
            <option value={65536}>65,536 slots (8 MB L3 Cache)</option>
            <option value={262144}>262,144 slots (32 MB)</option>
          </select>
        </div>

        <div className="control-card">
          <div className="control-label-row">
            <span>{t.tab02.allocMode}</span>
            <span className={`mono ${zeroAllocPool ? "emerald" : "crimson"}`}>
              {zeroAllocPool ? "0 ns GC" : "+42 us GC"}
            </span>
          </div>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${zeroAllocPool ? "active" : ""}`}
              onClick={() => startTransition(() => setZeroAllocPool(true))}
            >
              {t.tab02.zeroAlloc}
            </button>
            <button
              type="button"
              className={`seg-btn ${!zeroAllocPool ? "active crimson" : ""}`}
              onClick={() => startTransition(() => setZeroAllocPool(false))}
            >
              {t.tab02.managedGc}
            </button>
          </div>
        </div>

        <div className="control-card">
          <div className="control-label-row">
            <label htmlFor="kestrel-payload">{t.tab02.payloadBytes}</label>
            <span className="mono">{payloadBytes} B</span>
          </div>
          <input
            id="kestrel-payload"
            type="range"
            min="64"
            max="1400"
            step="32"
            value={payloadBytes}
            onChange={(e) => setPayloadBytes(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="profile-cards-grid">
        {analysis.profiles.map((prof) => {
          const isSelected = prof.profileId === selectedProfile.profileId;
          const accent = profileColor(prof.profileId);
          return (
            <button
              key={prof.profileId}
              type="button"
              className={`profile-card ${isSelected ? "selected" : ""}`}
              onClick={() => setSelectedProfileId(prof.profileId)}
              style={{ borderTopColor: accent }}
            >
              <div className="profile-card-head">
                <span className="profile-id">{prof.profileId}</span>
                <span className="mono" style={{ color: accent }}>
                  {prof.speedupVsKernel}x
                </span>
              </div>
              <div className="profile-name">{prof.label}</div>
              <div className="profile-hero-val mono" style={{ color: accent }}>
                {fmtLatency(prof.p50Ns)} <span className="profile-unit">P50</span>
              </div>
              <div className="profile-sub-metrics mono">
                <span>P99: {fmtLatency(prof.p99Ns)}</span>
                <span>P99.9: {fmtLatency(prof.p999Ns)}</span>
                <span>{t.tab02.throughputLabel}: {(prof.maxThroughputOpsPerSec / 1000).toFixed(0)}k/s</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="two-col-grid">
        <div className="panel">
          <div className="panel-head">
            <h3>{t.tab02.cdfTitle}</h3>
            <div className="legend-row">
              <span className="legend-item"><i className="dot cyan" /> FPGA</span>
              <span className="legend-item"><i className="dot emerald" /> Solarflare</span>
              <span className="legend-item"><i className="dot crimson" /> Kernel TCP</span>
            </div>
          </div>
          <svg viewBox={`0 0 ${w} ${h}`} className="chart-svg" role="img" aria-label="Log-scale latency CDF comparison">
            {yGridPct.map((pct) => {
              const y = toY(pct);
              return (
                <g key={pct}>
                  <line
                    x1={padL}
                    y1={y}
                    x2={w - padR}
                    y2={y}
                    stroke="rgba(148,163,184,0.12)"
                  />
                  <text x={padL - 8} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                    P{pct}
                  </text>
                </g>
              );
            })}
            <line
              x1={padL}
              y1={toY(99)}
              x2={w - padR}
              y2={toY(99)}
              stroke="rgba(245,158,11,0.55)"
              strokeDasharray="4 3"
            />
            <text x={w - padR - 4} y={toY(99) + 12} textAnchor="end" fill="#F59E0B" fontSize="9" fontFamily="JetBrains Mono, monospace">
              P99 SLA
            </text>
            {xGridNs
              .filter((ns) => Math.log10(ns) <= maxLog)
              .map((ns) => {
                const x = toX(ns);
                const lbl = ns >= 1000 ? `${ns / 1000}us` : `${ns}ns`;
                return (
                  <g key={ns}>
                    <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="rgba(148,163,184,0.1)" />
                    <text x={x} y={h - 10} textAnchor="middle" fill="#64748B" fontSize="9" fontFamily="JetBrains Mono, monospace">
                      {lbl}
                    </text>
                  </g>
                );
              })}

            <path d={buildCurve((p) => p.kernelTcpNs)} fill="none" stroke="#F43F5E" strokeWidth="2.4" />
            <path d={buildCurve((p) => p.solarflareBypassNs)} fill="none" stroke="#10B981" strokeWidth="2.4" />
            <path d={buildCurve((p) => p.fpgaHardwareNs)} fill="none" stroke="#06B6D4" strokeWidth="2.6" />
          </svg>

          <div className="disruptor-strip">
            <div className="disruptor-item">
              <span className="meta-label">{t.tab02.falseSharing}</span>
              <span className="mono emerald">{t.tab02.eliminated} ({analysis.disruptor.slotStrideBytes}B stride)</span>
            </div>
            <div className="disruptor-item">
              <span className="meta-label">{t.tab02.gcPauseP999}</span>
              <span className={`mono ${analysis.disruptor.estimatedGcPauseP999Ns === 0 ? "cyan" : "crimson"}`}>
                {fmtLatency(analysis.disruptor.estimatedGcPauseP999Ns)}
              </span>
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>{t.tab02.stagesTitle}</h3>
            <span className="tag-pill" style={{ borderColor: profileColor(selectedProfile.profileId), color: profileColor(selectedProfile.profileId) }}>
              {selectedProfile.profileId}
            </span>
          </div>
          <div className="stage-list">
            {selectedProfile.stages.map((st) => (
              <div key={st.stageName} className="stage-row">
                <div className="stage-meta">
                  <span className="stage-name">{st.stageName}</span>
                  <span className="mono stage-nums">
                    {fmtLatency(st.p50Ns)} <small className="muted">(P99 {fmtLatency(st.p99Ns)})</small>
                  </span>
                </div>
                <div className="stage-bar-track">
                  <div
                    className="stage-bar-fill"
                    style={{
                      width: `${Math.min(100, Math.max(3, st.sharePct))}%`,
                      backgroundColor: profileColor(selectedProfile.profileId),
                    }}
                  />
                </div>
                <div className="stage-foot mono">
                  <span>{st.layer}</span>
                  <span>{st.sharePct.toFixed(1)}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default LatencyTab;
