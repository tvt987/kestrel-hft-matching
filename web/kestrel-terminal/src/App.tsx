import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { DepthChartSvg } from "./components/DepthChartSvg";
import type { CameraPreset } from "./components/LiquidityCanyon3D";
import {
  L3OrderBookEngine,
  createDefaultSeedBook,
  type MatchSnapshot,
  type OrderCommand,
  type OrderSide,
  type OrderType,
  type StpMode,
} from "./engine/matchingEngine";
import { TRANSLATIONS, type Locale } from "./i18n/translations";
import { resolveStudioShortcut } from "./utils/studioMotion";

const LiquidityCanyon3D = lazy(() => import("./components/LiquidityCanyon3D"));
const LatencyTab = lazy(() => import("./components/LatencyTab"));
const StressLuldTab = lazy(() => import("./components/StressLuldTab"));
const ProtocolAuditTab = lazy(() => import("./components/ProtocolAuditTab"));

type ActiveTab = "book" | "latency" | "stress" | "protocol";
const WORKBENCH_TABS: ActiveTab[] = ["book", "latency", "stress", "protocol"];

function createSeededEngine(symbol: string): L3OrderBookEngine {
  const eng = new L3OrderBookEngine(symbol, {
    enabled: true,
    referencePriceTicks: 18500,
    bandBps: 500,
    haltThresholdMs: 15000,
    breachesToHalt: 3,
  });
  for (const seed of createDefaultSeedBook()) {
    eng.process(seed);
  }
  return eng;
}

const DarkroomSkeleton: React.FC<{ label: string; tall?: boolean }> = ({ label, tall }) => (
  <div className={`skeleton-box ${tall ? "tall" : ""}`} role="status" aria-live="polite">
    <div className="skeleton-pulse" />
    <span className="mono muted">{label}</span>
  </div>
);

export const App: React.FC = () => {
  const [locale, setLocale] = useState<Locale>("en");
  const [symbol, setSymbol] = useState("NVDA-X");
  const [activeTab, setActiveTab] = useState<ActiveTab>("book");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("CANYON");
  const [simPaused, setSimPaused] = useState(false);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);

  // Wave 9 VIP Pro Studio Keyboard Shortcuts (1-4 tabs, Space play/pause, R reset camera, L EN/VI, ? legend)
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      const action = resolveStudioShortcut(ev, WORKBENCH_TABS.length);
      if (!action) return;
      if (action.type === "tab") {
        setActiveTab(WORKBENCH_TABS[action.index]);
      } else if (action.type === "togglePlay") {
        ev.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        setCameraPreset("CANYON");
        setCameraResetSeq((n) => n + 1);
      } else if (action.type === "toggleLocale") {
        setLocale((prev) => (prev === "en" ? "vi" : "en"));
      } else if (action.type === "toggleHelp") {
        ev.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (action.type === "closeHelp") {
        setShowShortcuts(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const engineRef = useRef<L3OrderBookEngine>(createSeededEngine("NVDA-X"));
  const orderCounterRef = useRef(1);
  const [snapshot, setSnapshot] = useState<MatchSnapshot>(() => engineRef.current.snapshot());

  // Order entry ticket state
  const [side, setSide] = useState<OrderSide>("BUY");
  const [orderType, setOrderType] = useState<OrderType>("LIMIT");
  const [priceStr, setPriceStr] = useState("185.05");
  const [qtyStr, setQtyStr] = useState("320");
  const [displayStr, setDisplayStr] = useState("100");
  const [traderId, setTraderId] = useState("TRD-ALPHA");
  const [stpMode, setStpMode] = useState<StpMode>("CANCEL_RESTING");

  const t = TRANSLATIONS[locale];

  const dispatchCommand = (cmd: OrderCommand) => {
    engineRef.current.process(cmd);
    setSnapshot(engineRef.current.snapshot());
  };

  const resetBook = (nextSymbol = symbol) => {
    engineRef.current = createSeededEngine(nextSymbol);
    orderCounterRef.current = 1;
    setSnapshot(engineRef.current.snapshot());
  };

  const handleSymbolChange = (nextSymbol: string) => {
    setSymbol(nextSymbol);
    resetBook(nextSymbol);
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = Number.parseFloat(priceStr);
    const parsedQty = Number.parseInt(qtyStr, 10);
    const parsedDisplay = Number.parseInt(displayStr, 10);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      return;
    }

    const orderId = `KST-${String(orderCounterRef.current++).padStart(4, "0")}`;
    dispatchCommand({
      orderId,
      action: "NEW",
      side,
      type: orderType,
      priceTicks: Math.round(parsedPrice * 100),
      quantity: parsedQty,
      displayQty: orderType === "ICEBERG" ? Math.max(1, Number.isFinite(parsedDisplay) ? parsedDisplay : 100) : parsedQty,
      traderId,
      stpMode,
    });
  };

  const runQuickScenario = (kind: "sweep" | "iceberg" | "stp" | "fok" | "postonly") => {
    const seq = orderCounterRef.current++;
    if (kind === "sweep") {
      dispatchCommand({
        orderId: `SWP-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "LIMIT",
        priceTicks: 18505,
        quantity: 480,
        displayQty: 480,
        traderId: "TRD-INST9",
        stpMode: "NONE",
      });
    } else if (kind === "iceberg") {
      dispatchCommand({
        orderId: `ICE-ASK-${seq}`,
        action: "NEW",
        side: "SELL",
        type: "ICEBERG",
        priceTicks: 18502,
        quantity: 450,
        displayQty: 100,
        traderId: "TRD-MM02",
        stpMode: "NONE",
      });
      dispatchCommand({
        orderId: `ICE-BUY-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "IOC",
        priceTicks: 18502,
        quantity: 280,
        displayQty: 280,
        traderId: "TRD-INST8",
        stpMode: "NONE",
      });
    } else if (kind === "stp") {
      dispatchCommand({
        orderId: `STP-BUY-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "LIMIT",
        priceTicks: 18505,
        quantity: 920,
        displayQty: 920,
        traderId: "TRD-ALPHA",
        stpMode: "CANCEL_RESTING",
      });
    } else if (kind === "fok") {
      dispatchCommand({
        orderId: `FOK-REJ-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "FOK",
        priceTicks: 18505,
        quantity: 9500,
        displayQty: 9500,
        traderId: "TRD-INST1",
        stpMode: "NONE",
      });
    } else {
      dispatchCommand({
        orderId: `PO-REJ-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "POST_ONLY",
        priceTicks: 18502,
        quantity: 150,
        displayQty: 150,
        traderId: "TRD-MAKER",
        stpMode: "NONE",
      });
    }
  };

  const maxLevelQty = useMemo(() => {
    const vals = [...snapshot.bids, ...snapshot.asks].map((l) => l.totalQty);
    return Math.max(100, ...vals);
  }, [snapshot.bids, snapshot.asks]);

  return (
    <div className="app-shell">
      <header className="top-header">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="28" height="28">
              <rect width="32" height="32" rx="6" fill="#0B111B" stroke="#06B6D4" strokeWidth="1.5" />
              <path d="M7 22L15 8L19 16L25 10L21 24H15L13 17L7 22Z" fill="#10B981" />
            </svg>
          </div>
          <div className="brand-copy">
            <div className="brand-title-row">
              <h1>{t.brandTitle}</h1>
              <span className="tag-pill cyan">{t.badgeKernel}</span>
              <span className="tag-pill emerald">{t.badgeParity}</span>
            </div>
            <p className="brand-sub">{t.brandSub}</p>
          </div>
        </div>

        <div className="header-controls">
          <div className="ticker-pills" role="group" aria-label="Symbol selector">
            {["NVDA-X", "AAPL-X", "ESZ6"].map((sym) => (
              <button
                key={sym}
                type="button"
                className={`ticker-btn mono ${symbol === sym ? "active" : ""}`}
                onClick={() => handleSymbolChange(sym)}
              >
                {sym}
              </button>
            ))}
          </div>

          <button
            type="button"
            className={`shortcut-trigger-btn mono ${showShortcuts ? "active" : ""}`}
            aria-expanded={showShortcuts}
            aria-label={t.shortcuts.title}
            onClick={() => setShowShortcuts((v) => !v)}
            title="?"
          >
            <span className="shortcut-kbd">?</span>
            <span>{t.shortcuts.btnLabel}</span>
          </button>

          <div className="lang-toggle" role="group" aria-label="Language toggle">
            <button
              type="button"
              className={`lang-btn ${locale === "en" ? "active" : ""}`}
              onClick={() => setLocale("en")}
            >
              EN
            </button>
            <button
              type="button"
              className={`lang-btn ${locale === "vi" ? "active" : ""}`}
              onClick={() => setLocale("vi")}
            >
              VI
            </button>
          </div>
        </div>
      </header>

      <section className="kpi-rail" aria-label="Live matching telemetry">
        <div className="kpi-card">
          <span className="meta-label">{t.kpi.bestBidAsk}</span>
          <div className="kpi-value mono">
            <span className="emerald">{snapshot.metrics.bestBid !== null ? `$${snapshot.metrics.bestBid.toFixed(2)}` : "--"}</span>
            <span className="muted"> / </span>
            <span className="crimson">{snapshot.metrics.bestAsk !== null ? `$${snapshot.metrics.bestAsk.toFixed(2)}` : "--"}</span>
          </div>
        </div>

        <div className="kpi-card">
          <span className="meta-label">{t.kpi.spreadBps}</span>
          <div className="kpi-value mono cyan">
            {snapshot.metrics.spreadTicks !== null ? `${snapshot.metrics.spreadTicks}t` : "--"}
            <span className="kpi-sub"> ({snapshot.metrics.spreadBps !== null ? `${snapshot.metrics.spreadBps.toFixed(2)} bps` : "--"})</span>
          </div>
        </div>

        <div className="kpi-card">
          <span className="meta-label">{t.kpi.fillsVolume}</span>
          <div className="kpi-value mono">
            {snapshot.metrics.totalFills} <span className="kpi-sub">({snapshot.metrics.totalVolume.toLocaleString("en-US")} sh)</span>
          </div>
        </div>

        <div className="kpi-card">
          <span className="meta-label">{t.kpi.fpgaLatency}</span>
          <div className="kpi-value mono cyan">
            420 ns <span className="kpi-sub">vs 18.4 us TCP</span>
          </div>
        </div>

        <div className="kpi-card">
          <span className="meta-label">{t.kpi.luldStatus}</span>
          <div className={`kpi-value mono ${snapshot.luld.state === "HALTED" ? "crimson" : "emerald"}`}>
            {snapshot.luld.state}
          </div>
        </div>

        <div className="kpi-card">
          <span className="meta-label">{t.kpi.tapeDigest}</span>
          <div className="kpi-value mono digest-short" title={snapshot.tradeTapeSha256}>
            {snapshot.tradeTapeSha256.slice(0, 14)}...
          </div>
        </div>
      </section>

      <nav className="tab-nav" aria-label="Workbench modules">
        <button type="button" className={`tab-btn ${activeTab === "book" ? "active" : ""}`} onClick={() => setActiveTab("book")}>
          {t.tabs.t01}
        </button>
        <button type="button" className={`tab-btn ${activeTab === "latency" ? "active" : ""}`} onClick={() => setActiveTab("latency")}>
          {t.tabs.t02}
        </button>
        <button type="button" className={`tab-btn ${activeTab === "stress" ? "active" : ""}`} onClick={() => setActiveTab("stress")}>
          {t.tabs.t03}
        </button>
        <button type="button" className={`tab-btn ${activeTab === "protocol" ? "active" : ""}`} onClick={() => setActiveTab("protocol")}>
          {t.tabs.t04}
        </button>
      </nav>

      <main className="main-workspace">
        {activeTab === "book" && (
          <div className="book-workspace">
            <div className="panel canyon-panel">
              <div className="panel-head">
                <div>
                  <h2 className="panel-title">{t.tab01.canyonTitle}</h2>
                  <p className="panel-sub">{t.tab01.canyonSub}</p>
                </div>
                <div className="cam-controls">
                  {(["CANYON", "PIPELINE", "TOP"] as CameraPreset[]).map((cam) => (
                    <button
                      key={cam}
                      type="button"
                      className={`cam-btn mono ${cameraPreset === cam ? "active" : ""}`}
                      onClick={() => setCameraPreset(cam)}
                    >
                      {cam === "CANYON" ? t.tab01.camCanyon : cam === "PIPELINE" ? t.tab01.camPipeline : t.tab01.camTop}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`cam-btn mono ${simPaused ? "active" : ""}`}
                    aria-pressed={simPaused}
                    onClick={() => setSimPaused((v) => !v)}
                    title="Space"
                  >
                    {simPaused ? t.tab01.btnPlay : t.tab01.btnPause}
                  </button>
                  <button
                    type="button"
                    className="cam-btn mono"
                    onClick={() => {
                      setCameraPreset("CANYON");
                      setCameraResetSeq((n) => n + 1);
                    }}
                    title="R"
                  >
                    {t.tab01.btnResetCam}
                  </button>
                  {snapshot.luld.state === "HALTED" && (
                    <button type="button" className="btn-emerald" onClick={() => dispatchCommand({ orderId: "SYS", action: "RESUME" })}>
                      {t.tab01.resumeHalt}
                    </button>
                  )}
                </div>
              </div>
              <Suspense fallback={<DarkroomSkeleton label="INITIALIZING WEBGL LIQUIDITY CANYON..." tall />}>
                <LiquidityCanyon3D
                  bids={snapshot.bids}
                  asks={snapshot.asks}
                  tradeCount={snapshot.trades.length}
                  luldHalted={snapshot.luld.state === "HALTED"}
                  cameraPreset={cameraPreset}
                  paused={simPaused}
                  resetSignal={cameraResetSeq}
                  pausedLabel={t.tab01.pausedGpu}
                  reducedLabel={t.tab01.reducedGpu}
                />
              </Suspense>
            </div>

            <div className="book-lower-grid">
              {/* Left Column: Order Entry Ticket & Quick Scenarios */}
              <div className="panel ticket-panel">
                <div className="panel-head">
                  <h3>{t.tab01.ticketTitle}</h3>
                  <span className="mono cyan">{symbol}</span>
                </div>

                <form className="order-form" onSubmit={handleSubmitOrder}>
                  <div className="form-row-2">
                    <div>
                      <span className="meta-label">{t.tab01.side}</span>
                      <div className="seg-group">
                        <button
                          type="button"
                          className={`seg-btn ${side === "BUY" ? "active emerald-bg" : ""}`}
                          onClick={() => setSide("BUY")}
                        >
                          BUY
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${side === "SELL" ? "active crimson" : ""}`}
                          onClick={() => setSide("SELL")}
                        >
                          SELL
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="ord-type" className="meta-label">{t.tab01.orderType}</label>
                      <select id="ord-type" value={orderType} onChange={(e) => setOrderType(e.target.value as OrderType)}>
                        <option value="LIMIT">LIMIT (GTC)</option>
                        <option value="IOC">IOC</option>
                        <option value="FOK">FOK (Atomic)</option>
                        <option value="POST_ONLY">POST_ONLY</option>
                        <option value="ICEBERG">ICEBERG</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-row-2">
                    <div>
                      <label htmlFor="ord-price" className="meta-label">{t.tab01.priceUsd}</label>
                      <input
                        id="ord-price"
                        type="number"
                        step="0.01"
                        min="1"
                        value={priceStr}
                        onChange={(e) => setPriceStr(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="ord-qty" className="meta-label">{t.tab01.quantity}</label>
                      <input
                        id="ord-qty"
                        type="number"
                        min="1"
                        max="100000"
                        value={qtyStr}
                        onChange={(e) => setQtyStr(e.target.value)}
                      />
                    </div>
                  </div>

                  {orderType === "ICEBERG" && (
                    <div>
                      <label htmlFor="ord-display" className="meta-label">{t.tab01.displayPeak}</label>
                      <input
                        id="ord-display"
                        type="number"
                        min="1"
                        value={displayStr}
                        onChange={(e) => setDisplayStr(e.target.value)}
                      />
                    </div>
                  )}

                  <div className="form-row-2">
                    <div>
                      <label htmlFor="ord-trader" className="meta-label">{t.tab01.traderId}</label>
                      <select id="ord-trader" value={traderId} onChange={(e) => setTraderId(e.target.value)}>
                        <option value="TRD-ALPHA">TRD-ALPHA</option>
                        <option value="TRD-MM01">TRD-MM01</option>
                        <option value="TRD-MM02">TRD-MM02</option>
                        <option value="TRD-INST1">TRD-INST1</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="ord-stp" className="meta-label">{t.tab01.stpPolicy}</label>
                      <select id="ord-stp" value={stpMode} onChange={(e) => setStpMode(e.target.value as StpMode)}>
                        <option value="CANCEL_RESTING">CANCEL_RESTING</option>
                        <option value="CANCEL_AGGRESSING">CANCEL_AGGRESSING</option>
                        <option value="NONE">NONE</option>
                      </select>
                    </div>
                  </div>

                  <button type="submit" className={`btn-submit ${side === "BUY" ? "emerald-bg" : "crimson-bg"}`}>
                    {t.tab01.submitOrder} ({side} {orderType})
                  </button>
                </form>

                <div className="scenarios-box">
                  <span className="meta-label">{t.tab01.scenariosTitle}</span>
                  <div className="scenario-grid">
                    <button type="button" className="btn-ghost" onClick={() => runQuickScenario("sweep")}>{t.tab01.scSweep}</button>
                    <button type="button" className="btn-ghost" onClick={() => runQuickScenario("iceberg")}>{t.tab01.scIceberg}</button>
                    <button type="button" className="btn-ghost" onClick={() => runQuickScenario("stp")}>{t.tab01.scStp}</button>
                    <button type="button" className="btn-ghost" onClick={() => runQuickScenario("fok")}>{t.tab01.scFokReject}</button>
                    <button type="button" className="btn-ghost" onClick={() => runQuickScenario("postonly")}>{t.tab01.scPostOnlyReject}</button>
                    <button type="button" className="btn-ghost danger-text" onClick={() => resetBook()}>{t.tab01.scReset}</button>
                  </div>
                </div>
              </div>

              {/* Center Column: L3 Order Book Ladder */}
              <div className="panel ladder-panel">
                <div className="panel-head">
                  <h3>{t.tab01.ladderTitle}</h3>
                  <span className="mono muted">
                    IMBAL {(snapshot.metrics.imbalanceRatio * 100).toFixed(1)}%
                  </span>
                </div>

                <div className="table-scroll">
                  <table className="data-table mono ladder-table">
                    <thead>
                      <tr>
                        <th>{t.tab01.colPrice}</th>
                        <th>{t.tab01.colVisible}</th>
                        <th>{t.tab01.colHidden}</th>
                        <th>{t.tab01.colOrders}</th>
                        <th>{t.tab01.colAction}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...snapshot.asks].slice(0, 6).reverse().map((lvl) => {
                        const firstOrd = lvl.orders[0];
                        const barPct = Math.min(100, (lvl.totalQty / maxLevelQty) * 100);
                        return (
                          <tr key={`A-${lvl.priceTicks}`} className="ask-row">
                            <td className="crimson">${lvl.price.toFixed(2)}</td>
                            <td>
                              <div className="depth-cell">
                                <span className="depth-bar ask" style={{ width: `${barPct}%` }} />
                                <span className="depth-val">{lvl.visibleQty}</span>
                              </div>
                            </td>
                            <td className="cyan">{lvl.hiddenQty > 0 ? lvl.hiddenQty : "-"}</td>
                            <td className="muted">{lvl.orders.map((o) => o.orderId).slice(0, 2).join(", ")}</td>
                            <td>
                              {firstOrd && (
                                <div className="mini-ops">
                                  <button
                                    type="button"
                                    className="mini-btn"
                                    onClick={() =>
                                      dispatchCommand({
                                        orderId: firstOrd.orderId,
                                        action: "REPLACE",
                                        side: firstOrd.side,
                                        type: firstOrd.type,
                                        priceTicks: firstOrd.priceTicks,
                                        quantity: Math.max(10, Math.floor(firstOrd.remainingQty * 0.75)),
                                      })
                                    }
                                  >
                                    {t.tab01.trimBtn}
                                  </button>
                                  <button
                                    type="button"
                                    className="mini-btn danger-text"
                                    onClick={() => dispatchCommand({ orderId: firstOrd.orderId, action: "CANCEL" })}
                                  >
                                    {t.tab01.cancelBtn}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}

                      <tr className="spread-divider">
                        <td colSpan={5}>
                          SPREAD {snapshot.metrics.spreadTicks ?? "--"}t | MID{" "}
                          {snapshot.metrics.midPrice !== null ? `$${snapshot.metrics.midPrice.toFixed(2)}` : "--"} | LULD [
                          ${snapshot.luld.lowerBand.toFixed(2)} .. ${snapshot.luld.upperBand.toFixed(2)}]
                        </td>
                      </tr>

                      {snapshot.bids.slice(0, 6).map((lvl) => {
                        const firstOrd = lvl.orders[0];
                        const barPct = Math.min(100, (lvl.totalQty / maxLevelQty) * 100);
                        return (
                          <tr key={`B-${lvl.priceTicks}`} className="bid-row">
                            <td className="emerald">${lvl.price.toFixed(2)}</td>
                            <td>
                              <div className="depth-cell">
                                <span className="depth-bar bid" style={{ width: `${barPct}%` }} />
                                <span className="depth-val">{lvl.visibleQty}</span>
                              </div>
                            </td>
                            <td className="cyan">{lvl.hiddenQty > 0 ? lvl.hiddenQty : "-"}</td>
                            <td className="muted">{lvl.orders.map((o) => o.orderId).slice(0, 2).join(", ")}</td>
                            <td>
                              {firstOrd && (
                                <div className="mini-ops">
                                  <button
                                    type="button"
                                    className="mini-btn"
                                    onClick={() =>
                                      dispatchCommand({
                                        orderId: firstOrd.orderId,
                                        action: "REPLACE",
                                        side: firstOrd.side,
                                        type: firstOrd.type,
                                        priceTicks: firstOrd.priceTicks,
                                        quantity: Math.max(10, Math.floor(firstOrd.remainingQty * 0.75)),
                                      })
                                    }
                                  >
                                    {t.tab01.trimBtn}
                                  </button>
                                  <button
                                    type="button"
                                    className="mini-btn danger-text"
                                    onClick={() => dispatchCommand({ orderId: firstOrd.orderId, action: "CANCEL" })}
                                  >
                                    {t.tab01.cancelBtn}
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Right Column: Depth Chart & Execution Tape */}
              <div className="right-stack">
                <div className="panel">
                  <div className="panel-head">
                    <h3>{t.tab01.depthTitle}</h3>
                    <span className="mono cyan">L3 DEPTH</span>
                  </div>
                  <DepthChartSvg
                    bids={snapshot.bids}
                    asks={snapshot.asks}
                    midPrice={snapshot.metrics.midPrice}
                    spreadBps={snapshot.metrics.spreadBps}
                  />
                </div>

                <div className="panel">
                  <div className="panel-head">
                    <h3>{t.tab01.tapeTitle}</h3>
                    <span className="mono muted">
                      STP:{snapshot.metrics.stpTriggers} | ICE:{snapshot.metrics.icebergReplenishments}
                    </span>
                  </div>
                  {snapshot.trades.length === 0 ? (
                    <p className="empty-hint">{t.tab01.noTradesYet}</p>
                  ) : (
                    <div className="table-scroll tape-scroll">
                      <table className="data-table mono">
                        <thead>
                          <tr>
                            <th>ID</th>
                            <th>SIDE</th>
                            <th>PX</th>
                            <th>QTY</th>
                            <th>MATCH</th>
                          </tr>
                        </thead>
                        <tbody>
                          {[...snapshot.trades].slice(-8).reverse().map((tr) => (
                            <tr key={tr.tradeId}>
                              <td className="cyan">{tr.tradeId}</td>
                              <td className={tr.aggressorSide === "BUY" ? "emerald" : "crimson"}>{tr.aggressorSide}</td>
                              <td>${tr.price.toFixed(2)}</td>
                              <td>{tr.quantity}</td>
                              <td className="muted">
                                {tr.aggressorOrderId} x {tr.restingOrderId}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="events-strip">
                    <span className="meta-label">{t.tab01.eventsTitle}</span>
                    <div className="event-pills mono">
                      {[...snapshot.events].slice(-4).reverse().map((ev) => (
                        <div key={ev.sequence} className="event-line">
                          <span className="cyan">[{ev.eventType}]</span> {ev.orderId} — {ev.detail}
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeTab === "latency" && (
          <Suspense fallback={<DarkroomSkeleton label="LOADING NANOSECOND TICK-TO-TRADE PROFILER..." tall />}>
            <LatencyTab t={t} />
          </Suspense>
        )}

        {activeTab === "stress" && (
          <Suspense fallback={<DarkroomSkeleton label="LOADING 10K BURST & LULD CIRCUIT LAB..." tall />}>
            <StressLuldTab symbol={symbol} t={t} />
          </Suspense>
        )}

        {activeTab === "protocol" && (
          <Suspense fallback={<DarkroomSkeleton label="LOADING FIX 4.4 / ITCH 5.0 CODEC..." tall />}>
            <ProtocolAuditTab
              snapshot={snapshot}
              t={t}
              onInjectOrder={(cmd) => {
                dispatchCommand(cmd);
                setActiveTab("book");
              }}
            />
          </Suspense>
        )}
      </main>

      <footer className="app-footer mono">
        <span>{t.footer.stack}</span>
        <span className="muted">{t.footer.privacy}</span>
      </footer>

      {showShortcuts && (
        <aside
          className="shortcut-legend-popover"
          role="dialog"
          aria-label={t.shortcuts.title}
          data-testid="shortcut-legend"
        >
          <div className="shortcut-legend-head">
            <span className="mono">{t.shortcuts.title}</span>
            <button
              type="button"
              className="shortcut-close-btn mono"
              onClick={() => setShowShortcuts(false)}
              aria-label={t.shortcuts.close}
            >
              ESC
            </button>
          </div>
          <ul className="shortcut-legend-list">
            <li>
              <kbd className="shortcut-kbd">1-4</kbd>
              <span>{t.shortcuts.tabs}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">Space</kbd>
              <span>{t.shortcuts.playPause}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">R</kbd>
              <span>{t.shortcuts.resetCam}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">L</kbd>
              <span>{t.shortcuts.locale}</span>
            </li>
            <li>
              <kbd className="shortcut-kbd">?</kbd>
              <span>{t.shortcuts.legend}</span>
            </li>
          </ul>
        </aside>
      )}
    </div>
  );
};

export default App;
