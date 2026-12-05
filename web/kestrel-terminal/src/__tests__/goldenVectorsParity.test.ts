import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ChaosSloStressEngine,
  HDR_MAX_LATENCY_US,
  HDR_SLOT_COUNT,
  HdrLatencyHistogram,
  hdrIndexToHighestUs,
  hdrIndexToLowestUs,
  hdrValueToIndex,
} from "../engine/chaosSloStressEngine";
import { analyzeTickToTrade } from "../engine/latencyEngine";
import {
  L3OrderBookEngine,
  TICKS_PER_DOLLAR,
  computeExactNotionalTicks,
  createDefaultSeedBook,
  dollarsToTicks,
  executeMatch,
  executeStressBurst,
  ticksToPrice,
  xorshift32,
  type OrderCommand,
} from "../engine/matchingEngine";
import { encodeFix44, encodeItchAddOrder, encodeItchTradingAction } from "../engine/protocolCodec";
import {
  ClientPerfTelemetryGuard,
  assertRule14Consistency,
  formatTelemetryPill,
} from "../utils/clientPerfTelemetryGuard";

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const GOLDEN_VECTORS_PATH = path.join(REPO_ROOT, "tests", "golden_vectors.json");

const golden = JSON.parse(fs.readFileSync(GOLDEN_VECTORS_PATH, "utf8"));

describe("Shared tests/golden_vectors.json Cross-Language Parity", () => {
  it("enforces exact integer tick representation (100 ticks === $1.00) with zero IEEE-754 float drift", () => {
    expect(golden.ticksPerDollar).toBe(100);
    expect(TICKS_PER_DOLLAR).toBe(100);

    for (const vec of golden.integerTickVectors) {
      expect(dollarsToTicks(vec.usd)).toBe(vec.expectedTicks);
      expect(ticksToPrice(vec.expectedTicks)).toBe(vec.expectedPrice);
    }

    // Classic IEEE-754 184.10 + 0.20 = 184.30000000000001 trap
    const sumTicks = dollarsToTicks("184.10") + dollarsToTicks("0.20");
    expect(sumTicks).toBe(18430);
    expect(ticksToPrice(sumTicks)).toBe(184.3);

    const notionalTicks = computeExactNotionalTicks(golden.notionalVectors.fills);
    expect(notionalTicks).toBe(BigInt(golden.notionalVectors.expectedNotionalTicks));
  });

  it("enforces Iceberg replenishment FIFO tail loss and exact SHA-256 tape parity", () => {
    const v = golden.icebergReplenishmentTailLoss;
    const eng = new L3OrderBookEngine(v.symbol, v.luld);
    for (const ord of v.orders as OrderCommand[]) {
      eng.process(ord);
    }
    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(v.expectedTrades.length);
    for (let i = 0; i < v.expectedTrades.length; i++) {
      expect(snap.trades[i].restingOrderId).toBe(v.expectedTrades[i].restingOrderId);
      expect(snap.trades[i].priceTicks).toBe(v.expectedTrades[i].priceTicks);
      expect(snap.trades[i].quantity).toBe(v.expectedTrades[i].quantity);
    }
    expect(snap.asks[0].visibleQty).toBe(v.expectedRemainingVisibleQty);
    expect(snap.asks[0].hiddenQty).toBe(v.expectedRemainingHiddenQty);
    expect(snap.metrics.icebergReplenishments).toBe(v.expectedReplenishments);
    expect(computeExactNotionalTicks(snap.trades)).toBe(BigInt(v.expectedNotionalTicks));
    expect(snap.tradeTapeSha256).toBe(v.expectedTradeTapeSha256);
  });

  it("enforces atomic FOK & crossing Post-Only rejections leaving book state bit-for-bit identical", () => {
    const v = golden.atomicFokAndPostOnly;
    const fokEng = new L3OrderBookEngine("NVDA-X", { enabled: true, referencePriceTicks: 18500, bandBps: 500 });
    for (const ord of v.fokSetupOrders as OrderCommand[]) {
      fokEng.process(ord);
    }
    const preFokSha = fokEng.snapshot().tradeTapeSha256;
    fokEng.process(v.fokRejectedOrder as OrderCommand);
    const postFokSnap = fokEng.snapshot();
    expect(postFokSnap.tradeTapeSha256).toBe(preFokSha);
    expect(postFokSnap.tradeTapeSha256).toBe(v.expectedUnmutatedFokSha256);
    expect(postFokSnap.trades).toHaveLength(0);

    const poEng = new L3OrderBookEngine("NVDA-X", { enabled: true, referencePriceTicks: 18500, bandBps: 500 });
    poEng.process(v.postOnlySetupOrder as OrderCommand);
    const prePoSha = poEng.snapshot().tradeTapeSha256;
    poEng.process(v.postOnlyRejectedOrder as OrderCommand);
    const postPoSnap = poEng.snapshot();
    expect(postPoSnap.tradeTapeSha256).toBe(prePoSha);
    expect(postPoSnap.tradeTapeSha256).toBe(v.expectedUnmutatedPostOnlySha256);
    expect(postPoSnap.trades).toHaveLength(0);
  });

  it("enforces Self-Trade Prevention CANCEL_RESTING & CANCEL_AGGRESSING with zero wash fills", () => {
    const v = golden.selfTradePrevention;
    const crEng = new L3OrderBookEngine("NVDA-X", { enabled: true, referencePriceTicks: 18500, bandBps: 500 });
    for (const ord of v.cancelRestingOrders as OrderCommand[]) {
      crEng.process(ord);
    }
    const crSnap = crEng.snapshot();
    expect(crSnap.trades).toHaveLength(1);
    expect(crSnap.trades[0].restingOrderId).toBe(v.expectedCancelRestingFilledOrderId);
    expect(crSnap.metrics.stpTriggers).toBe(v.expectedCancelRestingStpTriggers);
    expect(crSnap.tradeTapeSha256).toBe(v.expectedCancelRestingSha256);

    const caEng = new L3OrderBookEngine("NVDA-X", { enabled: true, referencePriceTicks: 18500, bandBps: 500 });
    for (const ord of v.cancelAggressingOrders as OrderCommand[]) {
      caEng.process(ord);
    }
    const caSnap = caEng.snapshot();
    expect(caSnap.trades).toHaveLength(v.expectedCancelAggressingTrades);
    expect(caSnap.asks[0].visibleQty).toBe(v.expectedCancelAggressingRestingQty);
    expect(caSnap.metrics.stpTriggers).toBe(v.expectedCancelAggressingStpTriggers);
    expect(caSnap.tradeTapeSha256).toBe(v.expectedCancelAggressingSha256);
  });

  it("enforces LULD HALTED rejecting new matches while explicitly allowing resting cancellations", () => {
    const v = golden.luldHaltedStateMachine;
    const eng = new L3OrderBookEngine("NVDA-X", {
      enabled: true,
      referencePriceTicks: v.referencePriceTicks,
      bandBps: v.bandBps,
      haltThresholdMs: v.haltThresholdMs,
      breachesToHalt: v.breachesToHalt,
    });
    for (const ord of v.orders as OrderCommand[]) {
      eng.process(ord);
    }
    const snap = eng.snapshot();
    expect(snap.luld.lowerBandTicks).toBe(v.expectedLowerBandTicks);
    expect(snap.luld.upperBandTicks).toBe(v.expectedUpperBandTicks);
    expect(snap.luld.state).toBe(v.expectedState);
    expect(snap.luld.haltCount).toBe(v.expectedHaltCount);
    expect(snap.trades).toHaveLength(v.expectedTrades);
    expect(snap.metrics.rejectedOrders).toBe(v.expectedRejectedOrders);
    expect(snap.metrics.cancelledOrders).toBe(v.expectedCancelledOrders);
    expect(snap.bids).toHaveLength(v.expectedRemainingBids);
    expect(snap.asks[0].visibleQty).toBe(v.expectedRemainingAskQty);
    expect(snap.tradeTapeSha256).toBe(v.expectedSha256);
  });

  it("enforces deterministic xorshift32 sequence, seed book, 10K-burst, Flash-Crash, and wire/latency vectors", () => {
    const v = golden.deterministicTapeDigests;
    const rng = { value: v.xorshift32Seed as number };
    const seq = Array.from({ length: 8 }, () => xorshift32(rng));
    expect(seq).toEqual(v.expectedFirst8Xorshift32);

    const seedSnap = executeMatch(
      "NVDA-X",
      [],
      { enabled: true, referencePriceTicks: 18500, bandBps: 500 },
      createDefaultSeedBook()
    );
    expect(seedSnap.tradeTapeSha256).toBe(v.seedBookSha256);

    const b10k = executeStressBurst({
      symbol: "NVDA-X",
      orderCount: v.burst10kNormal.orderCount,
      seed: v.burst10kNormal.seed,
      luldEnabled: true,
      luldBandBps: v.burst10kNormal.bandBps,
      flashCrashShock: v.burst10kNormal.flashCrashShock,
    });
    expect(b10k.totalFills).toBe(v.burst10kNormal.expectedTotalFills);
    expect(b10k.totalVolume).toBe(v.burst10kNormal.expectedTotalVolume);
    expect(b10k.luld.state).toBe(v.burst10kNormal.expectedLuldState);
    expect(b10k.tradeTapeSha256).toBe(v.burst10kNormal.expectedSha256);

    const bFlash = executeStressBurst({
      symbol: "NVDA-X",
      orderCount: v.burst2kFlashCrash.orderCount,
      seed: v.burst2kFlashCrash.seed,
      luldEnabled: true,
      luldBandBps: v.burst2kFlashCrash.bandBps,
      flashCrashShock: v.burst2kFlashCrash.flashCrashShock,
    });
    expect(bFlash.luld.state).toBe(v.burst2kFlashCrash.expectedLuldState);
    expect(bFlash.luld.haltCount).toBe(v.burst2kFlashCrash.expectedHaltCount);
    expect(bFlash.tradeTapeSha256).toBe(v.burst2kFlashCrash.expectedSha256);

    const wl = golden.wireAndLatencyVectors;
    expect(
      encodeFix44(
        { orderId: "CL-1001", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18502, quantity: 250, displayQty: 250, traderId: "TRD-ALPHA", stpMode: "NONE" },
        "NVDA-X"
      )
    ).toBe(wl.fix44Wire);
    expect(encodeItchAddOrder(42, 7, 34_200_000_123_456, 900_001, "BUY", 400, "NVDA-X", 18502)).toBe(wl.itch50AddHex);
    expect(encodeItchTradingAction(42, 9, 34_205_000_000_000, "NVDA-X", "H", "LUDP")).toBe(wl.itch50HaltHex);

    const lat65 = analyzeTickToTrade({ loadFactor: 0.65, ringBufferSize: 65536, zeroAllocPool: true, payloadBytes: 128 });
    expect(lat65.profiles[0].p50Ns).toBe(wl.latencyBaselinesNs.loadFactor065.kernelP50Ns);
    expect(lat65.profiles[1].p50Ns).toBe(wl.latencyBaselinesNs.loadFactor065.bypassP50Ns);
    expect(lat65.profiles[2].p50Ns).toBe(wl.latencyBaselinesNs.loadFactor065.fpgaP50Ns);
  });
});

describe("Wave 13 ClientPerfTelemetryGuard (Rule 3 + Rule 14)", () => {
  it("skips skipFirstN=5 shader warmup frames and publishes consistent 60 FPS · <6ms | SW pill", () => {
    const domPill = { textContent: null as string | null };
    const guard = new ClientPerfTelemetryGuard({ skipFirstN: 5, tierLabel: "SW", domUpdateStride: 1 });
    guard.bindElement(domPill);
    expect(domPill.textContent).toBe("WARMUP | SW");

    // 5 warmup frames (even if slow shader compile) must be skipped
    for (let i = 0; i < 5; i++) {
      expect(guard.beginFrame(i * 100)).toBe(true);
      expect(guard.endFrame(i * 100 + 85)).toBe(false);
      expect(guard.getSnapshot().sampleCount).toBe(0);
    }

    // Frame 6: real steady-state 2.2ms CPU work
    expect(guard.beginFrame(600)).toBe(true);
    expect(guard.endFrame(602.2)).toBe(true);
    const snap = guard.getSnapshot();
    expect(snap.sampleCount).toBe(1);
    expect(snap.warmupFramesSkipped).toBe(5);
    expect(snap.displayedFps).toBe(60);
    expect(snap.displayedMs).toBe(2.2);
    expect(assertRule14Consistency(snap.displayedFps, snap.displayedMs)).toBe(true);
    expect(domPill.textContent).toBe("60 FPS \u00B7 2.2ms | SW");
    expect(guard.toStageMetricsPatch().fpsRolling).toBe(60);
  });

  it("enforces Rule 14 mathematical consistency across edge cases and pause/dispose transitions", () => {
    expect(assertRule14Consistency(60, 2.1)).toBe(true);
    expect(assertRule14Consistency(51, 354.6)).toBe(false);
    expect(assertRule14Consistency(61, 1.0)).toBe(false);
    expect(assertRule14Consistency(0, 0)).toBe(true);
    expect(assertRule14Consistency(Number.NaN, 2.0)).toBe(false);

    const guard = new ClientPerfTelemetryGuard({ skipFirstN: 0, tierLabel: "GPU" });
    guard.beginFrame(0);
    guard.endFrame(40); // 40ms -> 25 FPS
    expect(guard.getSnapshot().displayedFps).toBe(25);
    expect(assertRule14Consistency(guard.getSnapshot().displayedFps, guard.getSnapshot().displayedMs)).toBe(true);

    guard.setPaused(true);
    expect(formatTelemetryPill(guard.getSnapshot())).toBe("0 FPS \u00B7 PAUSED | GPU");
    guard.dispose();
    expect(guard.getSnapshot().disposed).toBe(true);
  });
});

describe("Wave 13 Gil Tene HDR Nanosecond Histogram & Chaos SLO Engine", () => {
  it("maps 0..60,000,000 ns into 2,560 bitwise slots with <= 0.78125% relative quantization error", () => {
    expect(HDR_SLOT_COUNT).toBe(2560);
    expect(hdrValueToIndex(0)).toBe(0);
    expect(hdrValueToIndex(255)).toBe(255);
    expect(hdrValueToIndex(420)).toBeGreaterThanOrEqual(256);

    for (const sampleNs of [420, 1_900, 18_400, 125_000, 4_500_000, HDR_MAX_LATENCY_US]) {
      const idx = hdrValueToIndex(sampleNs);
      const lo = hdrIndexToLowestUs(idx);
      const hi = hdrIndexToHighestUs(idx);
      expect(sampleNs).toBeGreaterThanOrEqual(lo);
      expect(sampleNs).toBeLessThanOrEqual(hi);
      if (sampleNs < HDR_MAX_LATENCY_US) {
        const relErr = (hi - sampleNs) / sampleNs;
        expect(relErr).toBeLessThanOrEqual(0.0078125 + 1e-9);
      }
    }
  });

  it("computes exact BigInt percentiles, decade nanosecond bins, and atomic associative merges", () => {
    const hA = new HdrLatencyHistogram();
    const hB = new HdrLatencyHistogram();
    hA.recordNs(420, 900);
    hA.recordNs(1_900, 90);
    hB.recordNs(18_400, 9);
    hB.recordNs(85_000, 1);

    expect(hA.merge(hB)).toBe(true);
    const snap = hA.snapshot();
    expect(snap.totalCount).toBe(1000n);
    expect(snap.p50Us).toBeGreaterThanOrEqual(420);
    expect(snap.p50Us).toBeLessThanOrEqual(424);
    expect(snap.p99Us).toBeGreaterThanOrEqual(1_900);
    expect(snap.p999Us).toBeGreaterThanOrEqual(18_400);

    const bins = hA.decadeBinsNs();
    expect(bins).toHaveLength(8);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(1000);
    expect(bins[0].count).toBe(900); // <500ns FPGA tier
  });

  it("simulates deterministic SRE chaos bursts, burn-rate alerts, and monotonic MTTR recovery", () => {
    const engine = new ChaosSloStressEngine(
      0x20261205,
      { sloTarget: 0.999, latencyBudgetUs: 2_500, windowHours: 720 },
      { baseLatencyUs: 420, jitterUs: 40, packetLossRate: 0, networkPartitionActive: false }
    );
    engine.simulateBatch(2000, 1000);
    const healthy = engine.getSnapshot();
    expect(healthy.alertSeverity).toBe("OK");
    expect(healthy.outageActive).toBe(false);
    expect(healthy.errorBudgetRemainingPct).toBe(100);

    // Inject severe partition + noisy-neighbor tail spike
    engine.setChaosFaults({ networkPartitionActive: true, partitionBlastPct: 0.25, noisyNeighborIntensity: 0.85 });
    engine.simulateBatch(1000, 2000);
    const degraded = engine.getSnapshot();
    expect(degraded.outageActive).toBe(true);
    expect(degraded.alertSeverity).toBe("CRITICAL_14.4X");

    // Stale recovery timestamp (< outageStartMs) must be rejected without corrupting MTTR
    expect(engine.markOutageRecovered(1500)).toBe(0);
    expect(engine.getSnapshot().outageActive).toBe(true);

    // Valid recovery advances resolvedIncidents & MTTR cleanly
    engine.setChaosFaults({ networkPartitionActive: false, partitionBlastPct: 0, noisyNeighborIntensity: 0 });
    engine.simulateBatch(1000, 5500);
    const recovered = engine.getSnapshot();
    expect(recovered.outageActive).toBe(false);
    expect(recovered.resolvedIncidents).toBe(1);
    expect(recovered.mttrMs).toBe(3500);
  });
});
