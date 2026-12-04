import { describe, expect, it } from "vitest";
import {
  L3OrderBookEngine,
  createDefaultSeedBook,
  executeMatch,
  executeStressBurst,
  xorshift32,
} from "../engine/matchingEngine";

// Exact golden SHA-256 trade-tape digests verified against .NET 10 Kestrel.Tests.CrossRuntimeParityTests
const DOTNET_GOLDEN_SEED_SHA256 = "cf29117a5e623a374011fed9e7e460cd2f3dab519f2466a0c4c3c6f90804f6fe";
const DOTNET_GOLDEN_MIXED_SHA256 = "6437920e018ded7489b31b06ee1da231fbcb5cd596ad07b6cb297fcbf2a880c4";
const DOTNET_GOLDEN_BURST10K_SHA256 = "26dd6dcf33257bd4a2166ec2dbfd525a20d02709be2022756ca2cc9f8316c7ce";
const DOTNET_GOLDEN_FLASH_SHA256 = "9fce143723dd2bde7aab35b46d7083865135c8f99e71b58f262608db2fe8e52e";

describe("L3OrderBookEngine", () => {
  it("matches best price first then strict FIFO arrival priority", () => {
    const eng = new L3OrderBookEngine("NVDA-X", { enabled: false });
    eng.process({ orderId: "S1", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "T1" });
    eng.process({ orderId: "S2", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "T2" });
    eng.process({ orderId: "S3", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "T3" });
    eng.process({ orderId: "B1", side: "BUY", type: "LIMIT", priceTicks: 18506, quantity: 250, traderId: "BUYER" });

    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(3);
    expect(snap.trades[0].restingOrderId).toBe("S2");
    expect(snap.trades[1].restingOrderId).toBe("S3");
    expect(snap.trades[2].restingOrderId).toBe("S1");
    expect(snap.trades[2].quantity).toBe(50);
    expect(snap.asks[0].visibleQty).toBe(50);
  });

  it("rests unfilled Limit remainder on book", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18500, quantity: 60, traderId: "MM1" });
    eng.process({ orderId: "B1", side: "BUY", type: "LIMIT", priceTicks: 18500, quantity: 150, traderId: "ALPHA" });
    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(1);
    expect(snap.asks).toHaveLength(0);
    expect(snap.bids[0].visibleQty).toBe(90);
  });

  it("executes IOC and cancels remainder without resting", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18500, quantity: 80, traderId: "MM1" });
    eng.process({ orderId: "B-IOC", side: "BUY", type: "IOC", priceTicks: 18500, quantity: 200, traderId: "ALPHA" });
    const snap = eng.snapshot();
    expect(snap.trades[0].quantity).toBe(80);
    expect(snap.bids).toHaveLength(0);
    expect(snap.events.some((e) => e.eventType === "IOC_CANCEL_REMAINDER" && e.quantity === 120)).toBe(true);
  });

  it("atomically rejects FOK when total crossing liquidity is insufficient", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18500, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "A2", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "MM2" });
    eng.process({ orderId: "B-FOK", side: "BUY", type: "FOK", priceTicks: 18505, quantity: 250, traderId: "ALPHA" });
    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(0);
    expect(snap.asks).toHaveLength(2);
    expect(snap.events.some((e) => e.eventType === "FOK_REJECTED")).toBe(true);
  });

  it("fills FOK across multiple levels when liquidity suffices", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18500, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "A2", side: "SELL", type: "LIMIT", priceTicks: 18504, quantity: 150, traderId: "MM2" });
    eng.process({ orderId: "B-FOK", side: "BUY", type: "FOK", priceTicks: 18505, quantity: 250, traderId: "ALPHA" });
    const snap = eng.snapshot();
    expect(snap.metrics.totalVolume).toBe(250);
    expect(snap.asks).toHaveLength(0);
  });

  it("rejects Post-Only if it would cross the spread", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "B-PO", side: "BUY", type: "POST_ONLY", priceTicks: 18502, quantity: 50, traderId: "MAKER" });
    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(0);
    expect(snap.bids).toHaveLength(0);
    expect(snap.metrics.rejectedOrders).toBe(1);
    expect(snap.events.some((e) => e.eventType === "POST_ONLY_WOULD_CROSS")).toBe(true);
  });

  it("rests passive Post-Only orders cleanly", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "B-PO", side: "BUY", type: "POST_ONLY", priceTicks: 18501, quantity: 75, traderId: "MAKER" });
    const snap = eng.snapshot();
    expect(snap.bids[0].visibleQty).toBe(75);
  });

  it("replenishes Iceberg peak and moves reloaded slice to back of FIFO queue", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "ICE-1", side: "SELL", type: "ICEBERG", priceTicks: 18505, quantity: 300, displayQty: 100, traderId: "MM1" });
    eng.process({ orderId: "LMT-2", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 80, traderId: "MM2" });
    eng.process({ orderId: "BUY-SWEEP", side: "BUY", type: "LIMIT", priceTicks: 18505, quantity: 250, traderId: "ALPHA" });

    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(3);
    expect(snap.trades[0].restingOrderId).toBe("ICE-1");
    expect(snap.trades[0].quantity).toBe(100);
    expect(snap.trades[1].restingOrderId).toBe("LMT-2");
    expect(snap.trades[1].quantity).toBe(80);
    expect(snap.trades[2].restingOrderId).toBe("ICE-1");
    expect(snap.trades[2].quantity).toBe(70);
    expect(snap.asks[0].visibleQty).toBe(30);
    expect(snap.asks[0].hiddenQty).toBe(100);
  });

  it("counts hidden Iceberg reserve in FOK liquidity check", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "ICE-1", side: "SELL", type: "ICEBERG", priceTicks: 18500, quantity: 300, displayQty: 50, traderId: "MM1" });
    eng.process({ orderId: "B-FOK", side: "BUY", type: "FOK", priceTicks: 18500, quantity: 250, traderId: "ALPHA" });
    const snap = eng.snapshot();
    expect(snap.metrics.totalVolume).toBe(250);
    expect(snap.trades).toHaveLength(5);
  });

  it("cancels resting orders and deletes empty levels", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "B1", side: "BUY", type: "LIMIT", priceTicks: 18495, quantity: 200, traderId: "MM1" });
    eng.process({ orderId: "B1", action: "CANCEL" });
    const snap = eng.snapshot();
    expect(snap.bids).toHaveLength(0);
    expect(snap.metrics.cancelledOrders).toBe(1);
  });

  it("preserves FIFO priority on Replace quantity reduction at same price", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "T1" });
    eng.process({ orderId: "A2", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "T2" });
    eng.process({ orderId: "A1", action: "REPLACE", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 60, traderId: "T1" });
    eng.process({ orderId: "B1", side: "BUY", type: "LIMIT", priceTicks: 18505, quantity: 60, traderId: "BUYER" });
    const snap = eng.snapshot();
    expect(snap.trades[0].restingOrderId).toBe("A1");
    expect(snap.events.some((e) => e.eventType === "REPLACED_PRIORITY_KEPT")).toBe(true);
  });

  it("loses FIFO priority on Replace quantity increase", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "T1" });
    eng.process({ orderId: "A2", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "T2" });
    eng.process({ orderId: "A1", action: "REPLACE", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 150, traderId: "T1" });
    eng.process({ orderId: "B1", side: "BUY", type: "LIMIT", priceTicks: 18505, quantity: 100, traderId: "BUYER" });
    const snap = eng.snapshot();
    expect(snap.trades[0].restingOrderId).toBe("A2");
    expect(snap.events.some((e) => e.eventType === "REPLACED_PRIORITY_LOST")).toBe(true);
  });

  it("enforces Self-Trade Prevention CANCEL_RESTING", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A-OWN", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "TRD-ALPHA" });
    eng.process({ orderId: "A-EXT", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "TRD-MM01" });
    eng.process({ orderId: "B-AGG", side: "BUY", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "TRD-ALPHA", stpMode: "CANCEL_RESTING" });

    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(1);
    expect(snap.trades[0].restingOrderId).toBe("A-EXT");
    expect(snap.metrics.stpTriggers).toBe(1);
  });

  it("enforces Self-Trade Prevention CANCEL_AGGRESSING", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "A-OWN", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "TRD-ALPHA" });
    eng.process({ orderId: "B-AGG", side: "BUY", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "TRD-ALPHA", stpMode: "CANCEL_AGGRESSING" });

    const snap = eng.snapshot();
    expect(snap.trades).toHaveLength(0);
    expect(snap.asks[0].visibleQty).toBe(100);
    expect(snap.metrics.stpTriggers).toBe(1);
  });

  it("computes exact SEC Tier-1 +/-5% LULD bands and halts on repeated breaches", () => {
    const eng = new L3OrderBookEngine("NVDA-X", { enabled: true, referencePriceTicks: 18500, bandBps: 500, breachesToHalt: 3 });
    eng.process({ orderId: "REST-B1", side: "BUY", type: "LIMIT", priceTicks: 18490, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "BR-1", side: "SELL", type: "LIMIT", priceTicks: 17500, quantity: 50, traderId: "S1" });
    eng.process({ orderId: "BR-2", side: "SELL", type: "LIMIT", priceTicks: 17490, quantity: 50, traderId: "S2" });
    eng.process({ orderId: "BR-3", side: "SELL", type: "LIMIT", priceTicks: 17480, quantity: 50, traderId: "S3" });

    const snap = eng.snapshot();
    expect(snap.luld.upperBandTicks).toBe(19425);
    expect(snap.luld.lowerBandTicks).toBe(17575);
    expect(snap.luld.state).toBe("HALTED");

    // Cancel allowed while halted, new order rejected
    eng.process({ orderId: "BLOCKED", side: "BUY", type: "LIMIT", priceTicks: 18500, quantity: 100, traderId: "ALPHA" });
    eng.process({ orderId: "REST-B1", action: "CANCEL" });
    const after = eng.snapshot();
    expect(after.events.some((e) => e.eventType === "LULD_HALTED" && e.orderId === "BLOCKED")).toBe(true);
    expect(after.bids).toHaveLength(0);
  });

  it("resumes normal trading after LULD RESUME action", () => {
    const eng = new L3OrderBookEngine("NVDA-X", { enabled: true, referencePriceTicks: 18500, bandBps: 500, breachesToHalt: 1 });
    eng.process({ orderId: "BR-1", side: "BUY", type: "LIMIT", priceTicks: 19900, quantity: 10, traderId: "SHK" });
    expect(eng.snapshot().luld.state).toBe("HALTED");
    eng.process({ orderId: "SYS", action: "RESUME" });
    eng.process({ orderId: "OK-1", side: "BUY", type: "LIMIT", priceTicks: 18500, quantity: 100, traderId: "MM1" });
    const snap = eng.snapshot();
    expect(snap.luld.state).toBe("NORMAL");
    expect(snap.bids).toHaveLength(1);
  });

  it("computes spread bps, mid price, and book imbalance accurately", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "B1", side: "BUY", type: "LIMIT", priceTicks: 18498, quantity: 300, traderId: "MM1" });
    eng.process({ orderId: "A1", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 100, traderId: "MM2" });
    const snap = eng.snapshot();
    expect(snap.metrics.spreadTicks).toBe(4);
    expect(snap.metrics.midPrice).toBe(185);
    expect(snap.metrics.spreadBps).toBe(2.16);
    expect(snap.metrics.imbalanceRatio).toBe(0.5);
  });

  it("rejects duplicate active orderIds and invalid quantities", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "DUP", side: "BUY", type: "LIMIT", priceTicks: 18490, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "DUP", side: "BUY", type: "LIMIT", priceTicks: 18490, quantity: 100, traderId: "MM1" });
    eng.process({ orderId: "BAD", side: "BUY", type: "LIMIT", priceTicks: 18490, quantity: 0, traderId: "MM1" });
    expect(eng.snapshot().metrics.rejectedOrders).toBe(2);
  });

  it("matches .NET 10 golden SHA-256 trade-tape digest on default seed book", () => {
    const snap = executeMatch("NVDA-X", [], { enabled: true, referencePriceTicks: 18500, bandBps: 500 });
    expect(snap.tradeTapeSha256).toBe(DOTNET_GOLDEN_SEED_SHA256);
  });

  it("matches .NET 10 golden SHA-256 trade-tape digest on mixed STP + Iceberg + PostOnly + FOK batch", () => {
    const snap = executeMatch(
      "NVDA-X",
      [
        { orderId: "ORD-01", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18505, quantity: 900, displayQty: 900, traderId: "TRD-ALPHA", stpMode: "CANCEL_RESTING" },
        { orderId: "ORD-02", action: "NEW", side: "SELL", type: "IOC", priceTicks: 18498, quantity: 300, displayQty: 300, traderId: "TRD-INST1", stpMode: "NONE" },
        { orderId: "ORD-03", action: "NEW", side: "BUY", type: "POST_ONLY", priceTicks: 18510, quantity: 100, displayQty: 100, traderId: "TRD-MM01", stpMode: "NONE" },
        { orderId: "ORD-04", action: "NEW", side: "BUY", type: "FOK", priceTicks: 18510, quantity: 5000, displayQty: 5000, traderId: "TRD-INST2", stpMode: "NONE" },
      ],
      { enabled: true, referencePriceTicks: 18500, bandBps: 500 },
      createDefaultSeedBook()
    );
    expect(snap.tradeTapeSha256).toBe(DOTNET_GOLDEN_MIXED_SHA256);
    expect(snap.metrics.stpTriggers).toBe(1);
  });

  it("matches .NET 10 golden SHA-256 digest BIT-FOR-BIT across 10,000 seeded burst orders", () => {
    const res = executeStressBurst({
      symbol: "NVDA-X",
      orderCount: 10000,
      seed: 20260401,
      luldEnabled: true,
      luldBandBps: 500,
      flashCrashShock: false,
    });
    expect(res.tradeTapeSha256).toBe(DOTNET_GOLDEN_BURST10K_SHA256);
    expect(res.totalFills).toBe(8193);
    expect(res.totalVolume).toBe(466119);
    expect(res.luld.state).toBe("NORMAL");
  });

  it("matches .NET 10 golden SHA-256 digest BIT-FOR-BIT on Flash-Crash LULD Halt burst", () => {
    const res = executeStressBurst({
      symbol: "NVDA-X",
      orderCount: 2000,
      seed: 20260401,
      luldEnabled: true,
      luldBandBps: 500,
      flashCrashShock: true,
    });
    expect(res.tradeTapeSha256).toBe(DOTNET_GOLDEN_FLASH_SHA256);
    expect(res.luld.state).toBe("HALTED");
    expect(res.luld.haltCount).toBe(1);
  });

  it("generates deterministic unsigned 32-bit xorshift32 sequence", () => {
    const s1 = { value: 20260401 };
    const s2 = { value: 20260401 };
    const a = xorshift32(s1);
    const b = xorshift32(s2);
    expect(a).toBe(b);
    expect(a).toBeGreaterThan(0);
    expect(xorshift32(s1)).toBe(xorshift32(s2));
  });

  it("handles Cancel/Replace on missing order without crashing", () => {
    const eng = new L3OrderBookEngine("NVDA-X");
    eng.process({ orderId: "GHOST", action: "CANCEL" });
    eng.process({ orderId: "GHOST", action: "REPLACE", priceTicks: 18500, quantity: 50 });
    const snap = eng.snapshot();
    expect(snap.events.some((e) => e.eventType === "CANCEL_NOT_FOUND")).toBe(true);
    expect(snap.events.some((e) => e.eventType === "REPLACE_NOT_FOUND")).toBe(true);
  });
});
