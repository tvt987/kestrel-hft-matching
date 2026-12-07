import React, { startTransition, useDeferredValue, useMemo, useState } from "react";
import { executeStressBurst } from "../engine/matchingEngine";
import type { TranslationBundle } from "../i18n/translations";

interface StressLuldTabProps {
  symbol: string;
  t: TranslationBundle;
}

const StressLuldTab: React.FC<StressLuldTabProps> = ({ symbol, t }) => {
  const [orderCount, setOrderCount] = useState(10000);
  const [seed, setSeed] = useState(20260401);
  const [luldBandBps, setLuldBandBps] = useState(500);
  const [flashCrashShock, setFlashCrashShock] = useState(false);

  const dSymbol = useDeferredValue(symbol);
  const dOrderCount = useDeferredValue(orderCount);
  const dSeed = useDeferredValue(seed);
  const dLuldBandBps = useDeferredValue(luldBandBps);
  const dFlashCrashShock = useDeferredValue(flashCrashShock);

  const result = useMemo(
    () =>
      executeStressBurst({
        symbol: dSymbol,
        orderCount: dOrderCount,
        seed: dSeed,
        luldEnabled: true,
        luldBandBps: dLuldBandBps,
        flashCrashShock: dFlashCrashShock,
      }),
    [dSymbol, dOrderCount, dSeed, dLuldBandBps, dFlashCrashShock]
  );

  // Price Trajectory & LULD Band SVG
  const w = 720;
  const h = 250;
  const padL = 56;
  const padR = 24;
  const padT = 22;
  const padB = 30;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const prices = result.priceTrajectory.map((p) => p.price);
  const minY = Math.min(result.luld.lowerBand - 2, ...prices);
  const maxY = Math.max(result.luld.upperBand + 2, ...prices);
  const ySpan = Math.max(1, maxY - minY);

  const toX = (orderIdx: number) => padL + (orderIdx / Math.max(1, result.orderCount)) * plotW;
  const toY = (px: number) => padT + plotH - ((px - minY) / ySpan) * plotH;

  const pathD = result.priceTrajectory
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${toX(pt.orderIndex).toFixed(1)} ${toY(pt.price).toFixed(1)}`)
    .join(" ");

  const firstHaltPt = result.priceTrajectory.find((pt) => pt.luldState === "HALTED");
  const haltX = firstHaltPt ? toX(firstHaltPt.orderIndex) : null;

  return (
    <section className="tab-section">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t.tab03.title}</h2>
          <p className="section-sub">{t.tab03.subtitle}</p>
        </div>
        <div className="pill-row">
          <button
            type="button"
            className="btn-primary"
            onClick={() =>
              startTransition(() => {
                setOrderCount(10000);
                setSeed(20260401);
                setLuldBandBps(500);
                setFlashCrashShock(false);
              })
            }
          >
            {t.tab03.runNormal}
          </button>
          <button
            type="button"
            className="btn-danger"
            onClick={() =>
              startTransition(() => {
                setOrderCount(2000);
                setSeed(20260401);
                setLuldBandBps(500);
                setFlashCrashShock(true);
              })
            }
          >
            {t.tab03.runFlashCrash}
          </button>
        </div>
      </div>

      <div className="controls-grid">
        <div className="control-card">
          <div className="control-label-row">
            <label htmlFor="stress-count">{t.tab03.burstSize}</label>
            <span className="mono cyan">{orderCount.toLocaleString("en-US")}</span>
          </div>
          <select id="stress-count" value={orderCount} onChange={(e) => setOrderCount(Number(e.target.value))}>
            <option value={1000}>1,000 orders</option>
            <option value={2000}>2,000 orders</option>
            <option value={10000}>10,000 orders (Canonical Parity)</option>
            <option value={25000}>25,000 orders</option>
          </select>
        </div>

        <div className="control-card">
          <div className="control-label-row">
            <label htmlFor="stress-seed">{t.tab03.prngSeed}</label>
            <span className="mono">{seed}</span>
          </div>
          <input
            id="stress-seed"
            type="number"
            value={seed}
            min={1}
            max={999999999}
            onChange={(e) => setSeed(Math.max(1, Number(e.target.value) || 20260401))}
          />
        </div>

        <div className="control-card">
          <div className="control-label-row">
            <label htmlFor="stress-band">{t.tab03.luldBand}</label>
            <span className="mono amber">+/- {(luldBandBps / 100).toFixed(1)}%</span>
          </div>
          <select id="stress-band" value={luldBandBps} onChange={(e) => setLuldBandBps(Number(e.target.value))}>
            <option value={200}>+/- 2.0% Tight Collar</option>
            <option value={500}>+/- 5.0% SEC Tier-1 NMS</option>
            <option value={1000}>+/- 10.0% Tier-2 NMS</option>
          </select>
        </div>

        <div className="control-card">
          <div className="control-label-row">
            <span>{t.tab03.flashCrash}</span>
            <span className={`mono ${flashCrashShock ? "crimson" : "emerald"}`}>
              {flashCrashShock ? "ARMED" : "OFF"}
            </span>
          </div>
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${!flashCrashShock ? "active" : ""}`}
              onClick={() => setFlashCrashShock(false)}
            >
              NORMAL
            </button>
            <button
              type="button"
              className={`seg-btn ${flashCrashShock ? "active crimson" : ""}`}
              onClick={() => setFlashCrashShock(true)}
            >
              SHOCK SWEEP
            </button>
          </div>
        </div>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>{t.tab03.chartTitle}</h3>
          <span className={`status-badge ${result.luld.state === "HALTED" ? "crimson" : "emerald"}`}>
            LULD: {result.luld.state} ({result.luld.lowerBand.toFixed(2)} - {result.luld.upperBand.toFixed(2)})
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="chart-svg" role="img" aria-label="Execution price trajectory and LULD bands">
          {haltX !== null && (
            <g>
              <rect
                x={haltX}
                y={padT}
                width={Math.max(4, w - padR - haltX)}
                height={plotH}
                fill="rgba(244, 63, 94, 0.14)"
              />
              <text
                x={Math.min(w - padR - 6, haltX + 8)}
                y={padT + 14}
                fill="#FDA4AF"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {t.tab03.haltedZone}
              </text>
            </g>
          )}

          {/* Upper LULD Band */}
          <line
            x1={padL}
            y1={toY(result.luld.upperBand)}
            x2={w - padR}
            y2={toY(result.luld.upperBand)}
            stroke="#F43F5E"
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
          <text x={padL - 6} y={toY(result.luld.upperBand) + 3} textAnchor="end" fill="#F43F5E" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            ${result.luld.upperBand.toFixed(2)}
          </text>

          {/* Reference Price */}
          <line
            x1={padL}
            y1={toY(result.luld.referencePrice)}
            x2={w - padR}
            y2={toY(result.luld.referencePrice)}
            stroke="#06B6D4"
            strokeWidth="1.1"
            strokeDasharray="3 3"
          />
          <text x={padL - 6} y={toY(result.luld.referencePrice) + 3} textAnchor="end" fill="#06B6D4" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            ${result.luld.referencePrice.toFixed(2)}
          </text>

          {/* Lower LULD Band */}
          <line
            x1={padL}
            y1={toY(result.luld.lowerBand)}
            x2={w - padR}
            y2={toY(result.luld.lowerBand)}
            stroke="#F59E0B"
            strokeWidth="1.4"
            strokeDasharray="5 4"
          />
          <text x={padL - 6} y={toY(result.luld.lowerBand) + 3} textAnchor="end" fill="#F59E0B" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
            ${result.luld.lowerBand.toFixed(2)}
          </text>

          {/* Execution Price Polyline */}
          <path d={pathD} fill="none" stroke="#10B981" strokeWidth="2.3" />

          {[0, 0.25, 0.5, 0.75, 1].map((r) => {
            const ord = Math.round(r * result.orderCount);
            return (
              <text key={r} x={padL + r * plotW} y={h - 8} textAnchor="middle" fill="#64748B" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                #{ord.toLocaleString("en-US")}
              </text>
            );
          })}
        </svg>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h3>{t.tab03.telemetryTitle}</h3>
          <span className="mono muted">{result.elapsedMs.toFixed(2)} ms</span>
        </div>
        <div className="stress-metrics-grid">
          <div className="stat-box">
            <span className="meta-label">{t.tab03.throughput}</span>
            <strong className="mono cyan">{Math.round(result.throughputOrdersPerSec).toLocaleString("en-US")} ord/s</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.fills}</span>
            <strong className="mono emerald">{result.totalFills.toLocaleString("en-US")}</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.volume}</span>
            <strong className="mono">{result.totalVolume.toLocaleString("en-US")}</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.cancels}</span>
            <strong className="mono">{result.cancelledOrders.toLocaleString("en-US")}</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.rejects}</span>
            <strong className="mono crimson">{result.rejectedOrders.toLocaleString("en-US")}</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.stpTriggers}</span>
            <strong className="mono amber">{result.stpTriggers.toLocaleString("en-US")}</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.icebergReloads}</span>
            <strong className="mono cyan">{result.icebergReplenishments.toLocaleString("en-US")}</strong>
          </div>
          <div className="stat-box">
            <span className="meta-label">{t.tab03.luldHalts}</span>
            <strong className={`mono ${result.luld.haltCount > 0 ? "crimson" : "emerald"}`}>
              {result.luld.haltCount} ({result.luld.breachCount} breaches)
            </strong>
          </div>
        </div>
        <div className="digest-bar">
          <span className="meta-label">{t.tab03.shaDigest}</span>
          <code className="mono digest-code">{result.tradeTapeSha256}</code>
        </div>
      </div>
    </section>
  );
};

export default StressLuldTab;
