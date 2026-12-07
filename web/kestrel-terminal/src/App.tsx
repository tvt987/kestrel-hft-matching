import React, {
  Suspense,
  lazy,
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { DepthChartSvg } from "./components/DepthChartSvg";
import type { WorkbenchSubMode } from "./components/DeepWorkbench";
import type {
  CameraPreset,
  LightingMode,
  SelectedTowerInfo,
} from "./components/LiquidityCanyon3D";
import {
  L3OrderBookEngine,
  createDefaultSeedBook,
  dollarsToTicks,
  type MatchSnapshot,
  type OrderCommand,
  type OrderSide,
  type OrderType,
  type StpMode,
} from "./engine/matchingEngine";
import { TRANSLATIONS, type Locale } from "./i18n/translations";
import { resolveStudioShortcut } from "./utils/studioMotion";

const LiquidityCanyon3D = lazy(() => import("./components/LiquidityCanyon3D"));
const DeepWorkbench = lazy(() => import("./components/DeepWorkbench"));
const loadProjectDocsDrawer = () => import("./components/ProjectDocsDrawer");
const ProjectDocsDrawer = lazy(loadProjectDocsDrawer);

const SUB_MODES: WorkbenchSubMode[] = ["hdr", "latency", "stress", "protocol"];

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
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("CANYON");
  const [lightingMode, setLightingMode] = useState<LightingMode>("aurora-dark");
  const [simPaused, setSimPaused] = useState(false);
  const [cameraResetSeq, setCameraResetSeq] = useState(0);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);
  const docsOpenRef = useRef(false);
  docsOpenRef.current = docsOpen;
  const [activeSubMode, setActiveSubMode] = useState<WorkbenchSubMode>("hdr");
  const [deepReady, setDeepReady] = useState(false);
  const [selectedPriceTicks, setSelectedPriceTicks] = useState<number | null>(18502);

  // Rule 5 TCP-Burst Cap: keep T=0 network load lean (ProjectDocsDrawer stays lazy on hover/focus/click);
  // mount the single deferred `workbench-deep` chunk on scroll, shortcut, or Deep Workbench click.
  useEffect(() => {
    if (deepReady) return;
    const onScroll = () => {
      if (window.scrollY > 24) {
        startTransition(() => setDeepReady(true));
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [deepReady]);

  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (docsOpenRef.current) return;
      const action = resolveStudioShortcut(ev, SUB_MODES.length);
      if (!action) return;
      if (action.type === "tab") {
        startTransition(() => {
          setDeepReady(true);
          setActiveSubMode(SUB_MODES[action.index]);
        });
      } else if (action.type === "togglePlay") {
        ev.preventDefault();
        setSimPaused((prev) => !prev);
      } else if (action.type === "resetCamera") {
        setCameraPreset("CANYON");
        setCameraResetSeq((n) => n + 1);
      } else if (action.type === "toggleLocale") {
        startTransition(() => setLocale((prev) => (prev === "en" ? "vi" : "en")));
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
  const deferredSnapshot = useDeferredValue(snapshot);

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
    const nextSnap = engineRef.current.snapshot();
    startTransition(() => setSnapshot(nextSnap));
  };

  const resetBook = (nextSymbol = symbol) => {
    engineRef.current = createSeededEngine(nextSymbol);
    orderCounterRef.current = 1;
    setSelectedPriceTicks(18502);
    const nextSnap = engineRef.current.snapshot();
    startTransition(() => setSnapshot(nextSnap));
  };

  const handleSymbolChange = (nextSymbol: string) => {
    setSymbol(nextSymbol);
    resetBook(nextSymbol);
  };

  const handleTowerPick = (tower: SelectedTowerInfo) => {
    setSelectedPriceTicks(tower.priceTicks);
    setPriceStr((tower.priceTicks / 100).toFixed(2));
    setSide(tower.side === "SELL" ? "BUY" : "SELL");
  };

  const handleSubmitOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const priceTicks = dollarsToTicks(priceStr);
    const parsedQty = Number.parseInt(qtyStr, 10);
    const parsedDisplay = Number.parseInt(displayStr, 10);
    if (priceTicks <= 0 || !Number.isFinite(parsedQty) || parsedQty <= 0) {
      return;
    }

    const orderId = `KST-${String(orderCounterRef.current++).padStart(4, "0")}`;
    dispatchCommand({
      orderId,
      action: "NEW",
      side,
      type: orderType,
      priceTicks,
      quantity: parsedQty,
      displayQty:
        orderType === "ICEBERG"
          ? Math.max(1, Number.isFinite(parsedDisplay) ? parsedDisplay : 100)
          : parsedQty,
      traderId,
      stpMode,
    });
  };

  const runQuickScenario = (
    kind: "sweep" | "iceberg" | "stp" | "fok" | "postonly" | "luld" | "cancel"
  ) => {
    const seq = orderCounterRef.current++;
    if (kind === "sweep") {
      const targetTick = selectedPriceTicks ?? 18505;
      engineRef.current.process({
        orderId: `FOK-SWP-${seq}`,
        action: "NEW",
        side: targetTick >= 18500 ? "BUY" : "SELL",
        type: "FOK",
        priceTicks: targetTick >= 18500 ? Math.max(18505, targetTick) : Math.min(18495, targetTick),
        quantity: 320,
        displayQty: 320,
        traderId: "TRD-INST9",
        stpMode: "NONE",
      });
    } else if (kind === "iceberg") {
      engineRef.current.process({
        orderId: `ICE-ASK-${seq}`,
        action: "NEW",
        side: "SELL",
        type: "ICEBERG",
        priceTicks: 18502,
        quantity: 480,
        displayQty: 120,
        traderId: "TRD-MM02",
        stpMode: "NONE",
      });
      engineRef.current.process({
        orderId: `ICE-BUY-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "IOC",
        priceTicks: 18502,
        quantity: 260,
        displayQty: 260,
        traderId: "TRD-INST8",
        stpMode: "NONE",
      });
    } else if (kind === "stp") {
      engineRef.current.process({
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
      engineRef.current.process({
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
    } else if (kind === "postonly") {
      engineRef.current.process({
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
    } else if (kind === "luld") {
      // Trip SEC Tier-1 +/-5% LULD HALTED circuit breaker on severe flash collar breach
      engineRef.current.process({
        orderId: `LULD-SHK-${seq}`,
        action: "NEW",
        side: "SELL",
        type: "LIMIT",
        priceTicks: 16200,
        quantity: 400,
        displayQty: 400,
        traderId: "TRD-SHOCK",
        stpMode: "NONE",
      });
    } else if (kind === "cancel") {
      // Cancel top resting quote — explicitly allowed even when LULD is HALTED!
      const topOrder = snapshot.bids[0]?.orders[0] ?? snapshot.asks[0]?.orders[0];
      if (topOrder) {
        engineRef.current.process({
          orderId: topOrder.orderId,
          action: "CANCEL",
        });
      }
    }
    const nextSnap = engineRef.current.snapshot();
    startTransition(() => setSnapshot(nextSnap));
  };

  const handleTriggerLiveBurstOnStage = (flashCrash: boolean) => {
    const seq = orderCounterRef.current++;
    if (flashCrash) {
      engineRef.current.process({
        orderId: `CRASH-${seq}`,
        action: "NEW",
        side: "SELL",
        type: "LIMIT",
        priceTicks: 16150,
        quantity: 650,
        displayQty: 650,
        traderId: "TRD-FLASH",
        stpMode: "NONE",
      });
      setCameraPreset("PIPELINE");
    } else {
      if (engineRef.current.getLuldState() === "HALTED") {
        engineRef.current.process({ orderId: "SYS", action: "RESUME" });
      }
      engineRef.current.process({
        orderId: `BURST-SWP-${seq}`,
        action: "NEW",
        side: "BUY",
        type: "LIMIT",
        priceTicks: 18505,
        quantity: 540,
        displayQty: 540,
        traderId: "TRD-ALPHA",
        stpMode: "CANCEL_RESTING",
      });
      setCameraPreset("CANYON");
    }
    const nextSnap = engineRef.current.snapshot();
    startTransition(() => setSnapshot(nextSnap));
  };

  const handleJumpDeepWorkbench = () => {
    startTransition(() => {
      setDeepReady(true);
      setActiveSubMode("hdr");
    });
    handleTriggerLiveBurstOnStage(true);
  };

  const maxLevelQty = useMemo(() => {
    const vals = [...deferredSnapshot.bids, ...deferredSnapshot.asks].map((l) => l.totalQty);
    return Math.max(100, ...vals);
  }, [deferredSnapshot.bids, deferredSnapshot.asks]);

  const isDaylight = lightingMode === "cleanroom-daylight";

  return (
    <div className={`app-shell ${isDaylight ? "theme-daylight" : "theme-aurora"}`}>
      {/* Compact Institutional Top Masthead (<= 52px on 1440x900) */}
      <header className="top-header">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="26" height="26">
              <rect
                width="32"
                height="32"
                rx="6"
                fill={isDaylight ? "#E2E8F0" : "#090D12"}
                stroke="#22D3EE"
                strokeWidth="1.6"
              />
              <path d="M7 22L15 8L19 16L25 10L21 24H15L13 17L7 22Z" fill="#10B981" />
            </svg>
          </div>
          <div className="brand-copy">
            <div className="brand-title-row">
              <h1>{t.brandTitle}</h1>
              <span className="tag-pill cyan">{t.badgeKernel}</span>
              <span className="tag-pill emerald">{t.badgeParity}</span>
            </div>
          </div>
        </div>

        {/* Inline Live NBBO & FPGA Telemetry Strip */}
        <div className="masthead-telemetry mono" aria-label="Live NBBO telemetry">
          <span className="tele-chip">
            <span className="muted">{t.kpi.bestBidAsk}:</span>{" "}
            <strong className="emerald">
              {snapshot.metrics.bestBid !== null ? `$${snapshot.metrics.bestBid.toFixed(2)}` : "--"}
            </strong>
            <span className="muted">/</span>
            <strong className="crimson">
              {snapshot.metrics.bestAsk !== null ? `$${snapshot.metrics.bestAsk.toFixed(2)}` : "--"}
            </strong>
          </span>
          <span className="tele-chip">
            <span className="muted">{t.kpi.spreadBps}:</span>{" "}
            <strong className="cyan">
              {snapshot.metrics.spreadTicks !== null ? `${snapshot.metrics.spreadTicks}t` : "--"}
            </strong>
          </span>
          <span className="tele-chip">
            <span className="muted">{t.kpi.fpgaLatency}:</span>{" "}
            <strong className="cyan">420ns</strong>
          </span>
          <span
            className={`tele-chip ${snapshot.luld.state === "HALTED" ? "crimson" : "emerald"}`}
          >
            {locale === "vi"
              ? snapshot.luld.state === "HALTED"
                ? "NGẮT LULD"
                : "ỔN ĐỊNH"
              : snapshot.luld.state}
          </span>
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
            id="workbench-jump-btn"
            type="button"
            className="workbench-jump-btn mono"
            onClick={handleJumpDeepWorkbench}
            aria-label="Deep Workbench HDR Latency and Stress"
          >
            {t.btnDeepWorkbench}
          </button>

          <button
            type="button"
            className={`docs-launcher-btn mono ${docsOpen ? "active" : ""}`}
            data-testid="project-docs-launcher"
            aria-haspopup="dialog"
            aria-expanded={docsOpen}
            aria-label={locale === "vi" ? "Mở tài liệu dự án" : "Open project documentation"}
            onPointerEnter={() => void loadProjectDocsDrawer()}
            onFocus={() => void loadProjectDocsDrawer()}
            onClick={() => {
              setShowShortcuts(false);
              setDocsOpen(true);
            }}
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path
                d="M3 2.5h6.5L13 6v7.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.4"
                strokeLinejoin="round"
              />
              <path
                d="M9 2.5V6h4M4.8 8.7h6.4M4.8 11.4h4.6"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.3"
                strokeLinecap="round"
              />
            </svg>
            <span>{locale === "vi" ? "Tài Liệu" : "Docs"}</span>
          </button>

          <button
            type="button"
            className={`shortcut-trigger-btn mono ${showShortcuts ? "active" : ""}`}
            aria-expanded={showShortcuts}
            aria-label={t.shortcuts.title}
            onClick={() => setShowShortcuts((v) => !v)}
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

      {/* Persistent Above-the-Fold 3D Hero Desk (>= 69% width x 604px height at 1440x900) */}
      <main className="main-workspace">
        <section className="hero-desk-grid" aria-label="3D Liquidity Canyon & Execution Desk">
          <div className="hero-stage-card">
            <Suspense
              fallback={
                <DarkroomSkeleton label="INITIALIZING CME AURORA WEBGL2 CANYON..." tall />
              }
            >
              <LiquidityCanyon3D
                bids={deferredSnapshot.bids}
                asks={deferredSnapshot.asks}
                tradeCount={deferredSnapshot.trades.length}
                luldHalted={deferredSnapshot.luld.state === "HALTED"}
                cameraPreset={cameraPreset}
                lightingMode={lightingMode}
                locale={locale}
                paused={simPaused}
                docsOpen={docsOpen}
                resetSignal={cameraResetSeq}
                selectedPriceTicks={selectedPriceTicks}
                onSelectTower={handleTowerPick}
                onChangeCameraPreset={setCameraPreset}
                onToggleLighting={() =>
                  setLightingMode((m) =>
                    m === "aurora-dark" ? "cleanroom-daylight" : "aurora-dark"
                  )
                }
                onTogglePause={() => setSimPaused((v) => !v)}
                onResetCamera={() => {
                  setCameraPreset("CANYON");
                  setCameraResetSeq((n) => n + 1);
                }}
                hudLabels={t.hud}
              />
            </Suspense>
          </div>

          {/* Right Focused Institutional Execution & L3 FIFO Ladder Rail */}
          <aside className="execution-rail scroll-contain" aria-label="Direct Order Ticket and L3 Book">
            <div className="panel compact-panel">
              <div className="panel-head">
                <h3>{t.tab01.ticketTitle}</h3>
                <div className="pill-row">
                  {selectedPriceTicks !== null && (
                    <span className="tag-pill cyan">
                      ${(selectedPriceTicks / 100).toFixed(2)} ({selectedPriceTicks}t)
                    </span>
                  )}
                  {snapshot.luld.state === "HALTED" && (
                    <button
                      type="button"
                      className="mini-resume-btn mono"
                      onClick={() => dispatchCommand({ orderId: "SYS", action: "RESUME" })}
                    >
                      {t.tab01.resumeHalt}
                    </button>
                  )}
                </div>
              </div>

              <form className="order-form compact-form" onSubmit={handleSubmitOrder}>
                <div className="form-row-2">
                  <div>
                    <span className="meta-label">{t.tab01.side}</span>
                    <div className="seg-group">
                      <button
                        type="button"
                        className={`seg-btn ${side === "BUY" ? "active emerald-bg" : ""}`}
                        onClick={() => setSide("BUY")}
                      >
                        {locale === "vi" ? "MUA" : "BUY"}
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${side === "SELL" ? "active crimson" : ""}`}
                        onClick={() => setSide("SELL")}
                      >
                        {locale === "vi" ? "BÁN" : "SELL"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="ord-type" className="meta-label">
                      {t.tab01.orderType}
                    </label>
                    <select
                      id="ord-type"
                      value={orderType}
                      onChange={(e) => setOrderType(e.target.value as OrderType)}
                    >
                      <option value="LIMIT">LIMIT (GTC)</option>
                      <option value="IOC">IOC</option>
                      <option value="FOK">FOK (Atomic)</option>
                      <option value="POST_ONLY">POST_ONLY</option>
                      <option value="ICEBERG">ICEBERG</option>
                    </select>
                  </div>
                </div>

                <div className="form-row-3">
                  <div>
                    <label htmlFor="ord-price" className="meta-label">
                      {t.tab01.priceUsd}
                    </label>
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
                    <label htmlFor="ord-qty" className="meta-label">
                      {t.tab01.quantity}
                    </label>
                    <input
                      id="ord-qty"
                      type="number"
                      min="1"
                      max="100000"
                      value={qtyStr}
                      onChange={(e) => setQtyStr(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-stp" className="meta-label">
                      {t.tab01.stpPolicy}
                    </label>
                    <select
                      id="ord-stp"
                      value={stpMode}
                      onChange={(e) => setStpMode(e.target.value as StpMode)}
                    >
                      <option value="CANCEL_RESTING">CXL_REST</option>
                      <option value="CANCEL_AGGRESSING">CXL_AGG</option>
                      <option value="NONE">NONE</option>
                    </select>
                  </div>
                </div>

                {orderType === "ICEBERG" && (
                  <div className="form-row-2">
                    <div>
                      <label htmlFor="ord-display" className="meta-label">
                        {t.tab01.displayPeak}
                      </label>
                      <input
                        id="ord-display"
                        type="number"
                        min="1"
                        value={displayStr}
                        onChange={(e) => setDisplayStr(e.target.value)}
                      />
                    </div>
                    <div>
                      <label htmlFor="ord-trader" className="meta-label">
                        {t.tab01.traderId}
                      </label>
                      <select
                        id="ord-trader"
                        value={traderId}
                        onChange={(e) => setTraderId(e.target.value)}
                      >
                        <option value="TRD-ALPHA">TRD-ALPHA</option>
                        <option value="TRD-MM01">TRD-MM01</option>
                        <option value="TRD-MM02">TRD-MM02</option>
                        <option value="TRD-INST1">TRD-INST1</option>
                      </select>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  className={`btn-submit ${side === "BUY" ? "emerald-bg" : "crimson-bg"}`}
                >
                  {t.tab01.submitOrder} ({locale === "vi" ? (side === "BUY" ? "MUA" : "BÁN") : side} {orderType})
                </button>
              </form>

              <div className="scenarios-box">
                <div className="scenario-grid">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => runQuickScenario("sweep")}
                  >
                    {t.tab01.scSweep}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => runQuickScenario("iceberg")}
                  >
                    {t.tab01.scIceberg}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => runQuickScenario("stp")}
                  >
                    {t.tab01.scStp}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => runQuickScenario("postonly")}
                  >
                    {t.tab01.scPostOnlyReject}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost danger-text"
                    onClick={() => runQuickScenario("luld")}
                  >
                    {t.tab01.scLuldShock}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => runQuickScenario("cancel")}
                  >
                    {t.tab01.scCancelResting}
                  </button>
                </div>
              </div>
            </div>

            {/* L3 Price-Time FIFO Ladder */}
            <div className="panel compact-panel">
              <div className="panel-head">
                <h3>{t.tab01.ladderTitle}</h3>
                <button
                  type="button"
                  className="mini-btn"
                  onClick={() => resetBook()}
                >
                  {t.tab01.scReset}
                </button>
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
                    {[...deferredSnapshot.asks].slice(0, 4).reverse().map((lvl) => {
                      const firstOrd = lvl.orders[0];
                      const barPct = Math.min(100, (lvl.totalQty / maxLevelQty) * 100);
                      return (
                        <tr
                          key={`A-${lvl.priceTicks}`}
                          className={`ask-row ${selectedPriceTicks === lvl.priceTicks ? "selected-row" : ""}`}
                          onClick={() =>
                            handleTowerPick({
                              side: "SELL",
                              priceTicks: lvl.priceTicks,
                              price: lvl.price,
                              visibleQty: lvl.visibleQty,
                              hiddenQty: lvl.hiddenQty,
                              orderCount: lvl.orderCount,
                            })
                          }
                        >
                          <td className="crimson">${lvl.price.toFixed(2)}</td>
                          <td>
                            <div className="depth-cell">
                              <span className="depth-bar ask" style={{ width: `${barPct}%` }} />
                              <span className="depth-val">{lvl.visibleQty}</span>
                            </div>
                          </td>
                          <td className="cyan">{lvl.hiddenQty > 0 ? lvl.hiddenQty : "-"}</td>
                          <td className="muted">{lvl.orderCount}</td>
                          <td>
                            {firstOrd && (
                              <button
                                type="button"
                                className="mini-btn danger-text"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  dispatchCommand({ orderId: firstOrd.orderId, action: "CANCEL" });
                                }}
                              >
                                {t.tab01.cancelBtn}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}

                    <tr className="spread-divider">
                      <td colSpan={5}>
                        SPD {deferredSnapshot.metrics.spreadTicks ?? "--"}t · LULD [$
                        {deferredSnapshot.luld.lowerBand.toFixed(2)}..${deferredSnapshot.luld.upperBand.toFixed(2)}]
                      </td>
                    </tr>

                    {deferredSnapshot.bids.slice(0, 4).map((lvl) => {
                      const firstOrd = lvl.orders[0];
                      const barPct = Math.min(100, (lvl.totalQty / maxLevelQty) * 100);
                      return (
                        <tr
                          key={`B-${lvl.priceTicks}`}
                          className={`bid-row ${selectedPriceTicks === lvl.priceTicks ? "selected-row" : ""}`}
                          onClick={() =>
                            handleTowerPick({
                              side: "BUY",
                              priceTicks: lvl.priceTicks,
                              price: lvl.price,
                              visibleQty: lvl.visibleQty,
                              hiddenQty: lvl.hiddenQty,
                              orderCount: lvl.orderCount,
                            })
                          }
                        >
                          <td className="emerald">${lvl.price.toFixed(2)}</td>
                          <td>
                            <div className="depth-cell">
                              <span className="depth-bar bid" style={{ width: `${barPct}%` }} />
                              <span className="depth-val">{lvl.visibleQty}</span>
                            </div>
                          </td>
                          <td className="cyan">{lvl.hiddenQty > 0 ? lvl.hiddenQty : "-"}</td>
                          <td className="muted">{lvl.orderCount}</td>
                          <td>
                            {firstOrd && (
                              <button
                                type="button"
                                className="mini-btn danger-text"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  dispatchCommand({ orderId: firstOrd.orderId, action: "CANCEL" });
                                }}
                              >
                                {t.tab01.cancelBtn}
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </aside>
        </section>

        {/* Deferred Single `workbench-deep` Chunk (Never unmounts 3D Hero Stage) */}
        {deepReady && (
          <Suspense
            fallback={
              <DarkroomSkeleton label="LOADING GIL TENE HDR & PROTOCOL WORKBENCH..." />
            }
          >
            <DeepWorkbench
              symbol={symbol}
              snapshot={deferredSnapshot}
              t={t}
              activeSubMode={activeSubMode}
              onChangeSubMode={(mode) => startTransition(() => setActiveSubMode(mode))}
              onInjectOrder={(cmd) => dispatchCommand(cmd)}
              onTriggerLiveBurstOnStage={handleTriggerLiveBurstOnStage}
            />
          </Suspense>
        )}

        {/* Compact Below-Stage Live Depth & Deterministic SHA-256 Execution Tape Strip */}
        <section className="mid-telemetry-band">
          <div className="panel">
            <div className="panel-head">
              <h3>{t.tab01.depthTitle}</h3>
              <span className="mono cyan">
                {locale === "vi" ? "KHỚP" : "FILLS"} {deferredSnapshot.metrics.totalFills} ·{" "}
                {locale === "vi" ? "KL" : "VOL"}{" "}
                {deferredSnapshot.metrics.totalVolume.toLocaleString("en-US")}
              </span>
            </div>
            <DepthChartSvg
              bids={deferredSnapshot.bids}
              asks={deferredSnapshot.asks}
              midPrice={deferredSnapshot.metrics.midPrice}
              spreadBps={deferredSnapshot.metrics.spreadBps}
            />
          </div>

          <div className="panel">
            <div className="panel-head">
              <h3>{t.tab01.tapeTitle}</h3>
              <span className="mono muted" title={deferredSnapshot.tradeTapeSha256}>
                SHA-256 {deferredSnapshot.tradeTapeSha256.slice(0, 16)}...
              </span>
            </div>

            {deferredSnapshot.trades.length === 0 ? (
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
                    {[...deferredSnapshot.trades].slice(-6).reverse().map((tr) => (
                      <tr key={tr.tradeId}>
                        <td className="cyan">{tr.tradeId}</td>
                        <td className={tr.aggressorSide === "BUY" ? "emerald" : "crimson"}>
                          {tr.aggressorSide}
                        </td>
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
              <div className="event-pills mono">
                {[...deferredSnapshot.events].slice(-3).reverse().map((ev) => (
                  <div key={ev.sequence} className="event-line">
                    <span className="cyan">[{ev.eventType}]</span> {ev.orderId} — {ev.detail}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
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

      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            isOpen={docsOpen}
            onClose={() => setDocsOpen(false)}
            locale={locale}
            isDaylight={isDaylight}
          />
        </Suspense>
      )}
    </div>
  );
};

export default App;
