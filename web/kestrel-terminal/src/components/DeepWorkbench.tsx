import React, { startTransition, useDeferredValue, useMemo, useRef, useState } from "react";
import { ChaosSloStressEngine } from "../engine/chaosSloStressEngine";
import type { MatchSnapshot, OrderCommand } from "../engine/matchingEngine";
import type { TranslationBundle } from "../i18n/translations";
import LatencyTab from "./LatencyTab";
import ProtocolAuditTab from "./ProtocolAuditTab";
import StressLuldTab from "./StressLuldTab";

export type WorkbenchSubMode = "hdr" | "latency" | "stress" | "protocol";

interface DeepWorkbenchProps {
  symbol: string;
  snapshot: MatchSnapshot;
  t: TranslationBundle;
  activeSubMode: WorkbenchSubMode;
  onChangeSubMode: (mode: WorkbenchSubMode) => void;
  onInjectOrder: (cmd: OrderCommand) => void;
  onTriggerLiveBurstOnStage: (flashCrash: boolean) => void;
}

function fmtNs(ns: number): string {
  if (ns >= 1_000_000) return `${(ns / 1_000_000).toFixed(2)} ms`;
  if (ns >= 1_000) return `${(ns / 1_000).toFixed(2)} us`;
  return `${Math.round(ns)} ns`;
}

const DeepWorkbench: React.FC<DeepWorkbenchProps> = ({
  symbol,
  snapshot,
  t,
  activeSubMode,
  onChangeSubMode,
  onInjectOrder,
  onTriggerLiveBurstOnStage,
}) => {
  const [baseLatencyNs, setBaseLatencyNs] = useState(420);
  const [noisyNeighbor, setNoisyNeighbor] = useState(0.08);
  const [thermalThrottle, setThermalThrottle] = useState(0.0);
  const [partitionActive, setPartitionActive] = useState(false);
  const [sloBudgetNs, setSloBudgetNs] = useState(2500);
  const [extraBursts, setExtraBursts] = useState(0);
  const simClockRef = useRef(10_000);

  // Defer heavy 10k+ sample HDR histogram & chaos SLO batch computations so range sliders stay <16ms INP
  const dBaseLatencyNs = useDeferredValue(baseLatencyNs);
  const dNoisyNeighbor = useDeferredValue(noisyNeighbor);
  const dThermalThrottle = useDeferredValue(thermalThrottle);
  const dPartitionActive = useDeferredValue(partitionActive);
  const dSloBudgetNs = useDeferredValue(sloBudgetNs);
  const dExtraBursts = useDeferredValue(extraBursts);

  const hdrEval = useMemo(() => {
    const engine = new ChaosSloStressEngine(
      0x20261205,
      { sloTarget: 0.999, latencyBudgetUs: dSloBudgetNs, windowHours: 720 },
      {
        baseLatencyUs: dBaseLatencyNs,
        jitterUs: Math.max(25, Math.round(dBaseLatencyNs * 0.14)),
        packetLossRate: dPartitionActive ? 0.03 : 0.0,
        maxRetries: 2,
        retryTimeoutUs: 14_000,
        networkPartitionActive: dPartitionActive,
        partitionBlastPct: dPartitionActive ? 0.18 : 0,
        thermalThrottlePct: dThermalThrottle,
        noisyNeighborIntensity: dNoisyNeighbor,
      }
    );
    const totalSamples = 10_000 + dExtraBursts * 5_000;
    engine.simulateBatch(totalSamples, simClockRef.current);
    return {
      snap: engine.getSnapshot(),
      bins: engine.getDecadeBinsNs(),
    };
  }, [dBaseLatencyNs, dNoisyNeighbor, dThermalThrottle, dPartitionActive, dSloBudgetNs, dExtraBursts]);

  const applyPreset = (kind: "fpga" | "bypass" | "neighbor" | "partition") => {
    simClockRef.current += 2_500;
    startTransition(() => {
      if (kind === "fpga") {
        setBaseLatencyNs(420);
        setNoisyNeighbor(0.06);
        setThermalThrottle(0.0);
        setPartitionActive(false);
        setSloBudgetNs(2500);
      } else if (kind === "bypass") {
        setBaseLatencyNs(1900);
        setNoisyNeighbor(0.14);
        setThermalThrottle(0.05);
        setPartitionActive(false);
        setSloBudgetNs(5000);
      } else if (kind === "neighbor") {
        setBaseLatencyNs(1900);
        setNoisyNeighbor(0.76);
        setThermalThrottle(0.28);
        setPartitionActive(false);
        setSloBudgetNs(3500);
      } else {
        setBaseLatencyNs(4200);
        setNoisyNeighbor(0.65);
        setThermalThrottle(0.35);
        setPartitionActive(true);
        setSloBudgetNs(2500);
      }
    });
  };

  const maxBinPct = Math.max(10, ...hdrEval.bins.map((b) => b.sharePct));
  const sevClass =
    hdrEval.snap.alertSeverity === "OK"
      ? "emerald"
      : hdrEval.snap.alertSeverity === "TICKET_2X"
        ? "cyan"
        : hdrEval.snap.alertSeverity === "PAGE_6X"
          ? "amber"
          : "crimson";

  return (
    <section
      id="deep-workbench-section"
      className="deep-workbench-shell"
      aria-label="Institutional HFT Deep Telemetry Workbench"
    >
      <nav className="workbench-subnav" aria-label="Deep workbench modules">
        <button
          type="button"
          className={`wb-tab-btn mono ${activeSubMode === "hdr" ? "active" : ""}`}
          onClick={() => onChangeSubMode("hdr")}
        >
          01 // {t.tabs.t01}
        </button>
        <button
          type="button"
          className={`wb-tab-btn mono ${activeSubMode === "latency" ? "active" : ""}`}
          onClick={() => onChangeSubMode("latency")}
        >
          02 // {t.tabs.t02}
        </button>
        <button
          type="button"
          className={`wb-tab-btn mono ${activeSubMode === "stress" ? "active" : ""}`}
          onClick={() => onChangeSubMode("stress")}
        >
          03 // {t.tabs.t03}
        </button>
        <button
          type="button"
          className={`wb-tab-btn mono ${activeSubMode === "protocol" ? "active" : ""}`}
          onClick={() => onChangeSubMode("protocol")}
        >
          04 // {t.tabs.t04}
        </button>
      </nav>

      {activeSubMode === "hdr" && (
        <div className="tab-section">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t.hdrChaos.sectionTitle}</h2>
              <p className="section-sub">{t.hdrChaos.sectionSub}</p>
            </div>
            <div className="pill-row">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => applyPreset("fpga")}
              >
                {t.hdrChaos.presetFpga}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => applyPreset("bypass")}
              >
                {t.hdrChaos.presetBypass}
              </button>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => applyPreset("neighbor")}
              >
                {t.hdrChaos.presetNeighbor}
              </button>
              <button
                type="button"
                className="btn-ghost danger-text"
                onClick={() => applyPreset("partition")}
              >
                {t.hdrChaos.presetPartition}
              </button>
              <button
                type="button"
                className="btn-primary"
                onClick={() => {
                  simClockRef.current += 1_000;
                  startTransition(() => setExtraBursts((n) => n + 1));
                }}
              >
                {t.hdrChaos.btnSimulateBurst}
              </button>
              {extraBursts > 0 && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => startTransition(() => setExtraBursts(0))}
                >
                  {t.hdrChaos.btnResetHist}
                </button>
              )}
            </div>
          </div>

          <div className="controls-grid">
            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="hdr-base-ns">{t.hdrChaos.baseLatency}</label>
                <span className="mono cyan">{fmtNs(baseLatencyNs)}</span>
              </div>
              <input
                id="hdr-base-ns"
                type="range"
                min={250}
                max={20000}
                step={50}
                value={baseLatencyNs}
                onChange={(e) => setBaseLatencyNs(Number(e.target.value))}
              />
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="hdr-neighbor">{t.hdrChaos.noisyNeighbor}</label>
                <span className="mono amber">{Math.round(noisyNeighbor * 100)}%</span>
              </div>
              <input
                id="hdr-neighbor"
                type="range"
                min={0}
                max={0.92}
                step={0.02}
                value={noisyNeighbor}
                onChange={(e) => setNoisyNeighbor(Number(e.target.value))}
              />
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="hdr-thermal">{t.hdrChaos.thermalThrottle}</label>
                <span className="mono crimson">{Math.round(thermalThrottle * 100)}%</span>
              </div>
              <input
                id="hdr-thermal"
                type="range"
                min={0}
                max={0.75}
                step={0.05}
                value={thermalThrottle}
                onChange={(e) => setThermalThrottle(Number(e.target.value))}
              />
            </div>

            <div className="control-card">
              <div className="control-label-row">
                <label htmlFor="hdr-budget">{t.hdrChaos.sloBudget}</label>
                <span className="mono emerald">{fmtNs(sloBudgetNs)}</span>
              </div>
              <input
                id="hdr-budget"
                type="range"
                min={800}
                max={25000}
                step={100}
                value={sloBudgetNs}
                onChange={(e) => setSloBudgetNs(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="two-col-grid">
            <div className="panel">
              <div className="panel-head">
                <h3>{t.hdrChaos.histogramTitle}</h3>
                <span className="mono cyan">
                  N = {hdrEval.snap.totalRequests.toLocaleString("en-US")} PKTS
                </span>
              </div>

              <svg
                viewBox="0 0 620 210"
                className="chart-svg"
                role="img"
                aria-label="Gil Tene 2560-slot HDR nanosecond tail-latency histogram"
              >
                {[0, 25, 50, 75, 100].map((g) => {
                  const y = 20 + (1 - g / 100) * 150;
                  return (
                    <line
                      key={g}
                      x1="42"
                      y1={y}
                      x2="604"
                      y2={y}
                      stroke="rgba(148,163,184,0.12)"
                    />
                  );
                })}
                {hdrEval.bins.map((bin, idx) => {
                  const barW = 54;
                  const gap = 15;
                  const x = 48 + idx * (barW + gap);
                  const hPx = Math.max(3, (bin.sharePct / maxBinPct) * 144);
                  const y = 170 - hPx;
                  const overBudget = bin.lowNs >= sloBudgetNs;
                  const fill = overBudget ? "#F43F5E" : idx <= 1 ? "#22D3EE" : "#10B981";
                  return (
                    <g key={bin.label}>
                      <rect
                        x={x}
                        y={y}
                        width={barW}
                        height={hPx}
                        rx="3"
                        fill={fill}
                        fillOpacity="0.82"
                      />
                      <text
                        x={x + barW / 2}
                        y={Math.max(14, y - 5)}
                        textAnchor="middle"
                        fill="#CBD5E1"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {bin.sharePct.toFixed(1)}%
                      </text>
                      <text
                        x={x + barW / 2}
                        y={188}
                        textAnchor="middle"
                        fill="#94A3B8"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {bin.label}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            <div className="panel">
              <div className="panel-head">
                <h3>{t.hdrChaos.sloTelemetryTitle}</h3>
                <span className={`status-badge ${hdrEval.snap.alertSeverity === "OK" ? "emerald" : "crimson"}`}>
                  {t.hdrChaos.severity}: {hdrEval.snap.alertSeverity}
                </span>
              </div>

              <div className="stress-metrics-grid">
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.p50}</span>
                  <strong className="mono cyan">{fmtNs(hdrEval.snap.latency.p50Us)}</strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.p95}</span>
                  <strong className="mono emerald">{fmtNs(hdrEval.snap.latency.p95Us)}</strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.p99}</span>
                  <strong className="mono amber">{fmtNs(hdrEval.snap.latency.p99Us)}</strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.p999}</span>
                  <strong className="mono crimson">{fmtNs(hdrEval.snap.latency.p999Us)}</strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.burnRate}</span>
                  <strong className={`mono ${sevClass}`}>{hdrEval.snap.burnRate.toFixed(2)}x</strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.budgetRem}</span>
                  <strong className="mono emerald">
                    {hdrEval.snap.errorBudgetRemainingPct.toFixed(2)}%
                  </strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">BREACHES</span>
                  <strong className="mono">
                    {hdrEval.snap.latencyBreaches.toLocaleString("en-US")}
                  </strong>
                </div>
                <div className="stat-box">
                  <span className="meta-label">{t.hdrChaos.mttr}</span>
                  <strong className="mono cyan">
                    {hdrEval.snap.outageActive
                      ? "ACTIVE OUTAGE"
                      : `${hdrEval.snap.mttrMs.toFixed(0)} ms`}
                  </strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeSubMode === "latency" && <LatencyTab t={t} />}

      {activeSubMode === "stress" && (
        <div className="tab-section">
          <div className="sync-stage-banner">
            <span className="mono muted">
              {symbol} · SHA-256 PARITY LOCKED
            </span>
            <div className="pill-row">
              <button
                type="button"
                className="btn-emerald"
                onClick={() => onTriggerLiveBurstOnStage(false)}
              >
                {t.tab03.syncToStageBtn} (10K)
              </button>
              <button
                type="button"
                className="btn-danger"
                onClick={() => onTriggerLiveBurstOnStage(true)}
              >
                {t.tab03.runFlashCrash}
              </button>
            </div>
          </div>
          <StressLuldTab symbol={symbol} t={t} />
        </div>
      )}

      {activeSubMode === "protocol" && (
        <ProtocolAuditTab snapshot={snapshot} t={t} onInjectOrder={onInjectOrder} />
      )}
    </section>
  );
};

export default DeepWorkbench;
