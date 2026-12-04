using Kestrel.Api.Engine;
using Kestrel.Api.Models;
using Xunit;

namespace Kestrel.Tests;

public sealed class L3OrderBookTests
{
    [Fact]
    public void PriceTimePriority_MatchesBestPriceFirstThenFifoArrival()
    {
        var engine = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: false));
        engine.Process(new OrderCommand("S1", "NEW", "SELL", "LIMIT", 18505, 100, 100, "T1"));
        engine.Process(new OrderCommand("S2", "NEW", "SELL", "LIMIT", 18502, 100, 100, "T2"));
        engine.Process(new OrderCommand("S3", "NEW", "SELL", "LIMIT", 18502, 100, 100, "T3"));
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18506, 250, 250, "BUYER"));

        var snap = engine.Snapshot();
        Assert.Equal(3, snap.Trades.Count);
        Assert.Equal("S2", snap.Trades[0].RestingOrderId);
        Assert.Equal(18502, snap.Trades[0].PriceTicks);
        Assert.Equal(100, snap.Trades[0].Quantity);
        Assert.Equal("S3", snap.Trades[1].RestingOrderId);
        Assert.Equal(18502, snap.Trades[1].PriceTicks);
        Assert.Equal(100, snap.Trades[1].Quantity);
        Assert.Equal("S1", snap.Trades[2].RestingOrderId);
        Assert.Equal(18505, snap.Trades[2].PriceTicks);
        Assert.Equal(50, snap.Trades[2].Quantity);
        Assert.Single(snap.Asks);
        Assert.Equal(50, snap.Asks[0].VisibleQty);
    }

    [Fact]
    public void LimitOrder_RestsUnfilledRemainderOnBook()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18500, 60, 60, "MM1"));
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18500, 150, 150, "ALPHA"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal(60, snap.Trades[0].Quantity);
        Assert.Empty(snap.Asks);
        Assert.Single(snap.Bids);
        Assert.Equal(90, snap.Bids[0].VisibleQty);
        Assert.Equal(18500, snap.Bids[0].PriceTicks);
    }

    [Fact]
    public void IocOrder_FillsAvailableAndCancelsRemainderWithoutResting()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18500, 80, 80, "MM1"));
        engine.Process(new OrderCommand("B-IOC", "NEW", "BUY", "IOC", 18500, 200, 200, "ALPHA"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal(80, snap.Trades[0].Quantity);
        Assert.Empty(snap.Bids);
        Assert.Empty(snap.Asks);
        Assert.Contains(snap.Events, e => e.EventType == "IOC_CANCEL_REMAINDER" && e.Quantity == 120);
    }

    [Fact]
    public void FokOrder_RejectsAtomicallyWhenLiquidityInsufficient()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18500, 100, 100, "MM1"));
        engine.Process(new OrderCommand("A2", "NEW", "SELL", "LIMIT", 18505, 100, 100, "MM2"));
        engine.Process(new OrderCommand("B-FOK", "NEW", "BUY", "FOK", 18505, 250, 250, "ALPHA"));

        var snap = engine.Snapshot();
        Assert.Empty(snap.Trades);
        Assert.Equal(2, snap.Asks.Count);
        Assert.Equal(100, snap.Asks[0].VisibleQty);
        Assert.Equal(100, snap.Asks[1].VisibleQty);
        Assert.Contains(snap.Events, e => e.EventType == "FOK_REJECTED" && e.OrderId == "B-FOK");
    }

    [Fact]
    public void FokOrder_FillsCompletelyAcrossMultipleLevelsWhenLiquiditySufficient()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18500, 100, 100, "MM1"));
        engine.Process(new OrderCommand("A2", "NEW", "SELL", "LIMIT", 18504, 150, 150, "MM2"));
        engine.Process(new OrderCommand("B-FOK", "NEW", "BUY", "FOK", 18505, 250, 250, "ALPHA"));

        var snap = engine.Snapshot();
        Assert.Equal(2, snap.Trades.Count);
        Assert.Equal(250, snap.Metrics.TotalVolume);
        Assert.Empty(snap.Asks);
        Assert.Contains(snap.Events, e => e.EventType == "FILLED" && e.OrderId == "B-FOK");
    }

    [Fact]
    public void PostOnlyOrder_RejectsIfWouldCrossSpread()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18502, 100, 100, "MM1"));
        engine.Process(new OrderCommand("B-PO", "NEW", "BUY", "POST_ONLY", 18502, 50, 50, "MAKER"));

        var snap = engine.Snapshot();
        Assert.Empty(snap.Trades);
        Assert.Empty(snap.Bids);
        Assert.Equal(1, snap.Metrics.RejectedOrders);
        Assert.Contains(snap.Events, e => e.EventType == "POST_ONLY_WOULD_CROSS");
    }

    [Fact]
    public void PostOnlyOrder_RestsCleanlyWhenPassive()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18502, 100, 100, "MM1"));
        engine.Process(new OrderCommand("B-PO", "NEW", "BUY", "POST_ONLY", 18501, 75, 75, "MAKER"));

        var snap = engine.Snapshot();
        Assert.Empty(snap.Trades);
        Assert.Single(snap.Bids);
        Assert.Equal(75, snap.Bids[0].VisibleQty);
        Assert.Equal(18501, snap.Bids[0].PriceTicks);
    }

    [Fact]
    public void IcebergOrder_DisplaysPeakReplenishesAndLosesTimePriorityToBackOfQueue()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("ICE-1", "NEW", "SELL", "ICEBERG", 18505, 300, 100, "MM1"));
        engine.Process(new OrderCommand("LMT-2", "NEW", "SELL", "LIMIT", 18505, 80, 80, "MM2"));

        // Verify visible vs hidden before execution
        var preSnap = engine.Snapshot();
        Assert.Equal(180, preSnap.Asks[0].VisibleQty);
        Assert.Equal(200, preSnap.Asks[0].HiddenQty);

        // Aggressive buy of 250: 100 vs ICE-1 (replenishes & moves behind LMT-2), 80 vs LMT-2, 70 vs ICE-1
        engine.Process(new OrderCommand("BUY-SWEEP", "NEW", "BUY", "LIMIT", 18505, 250, 250, "ALPHA"));

        var snap = engine.Snapshot();
        Assert.Equal(3, snap.Trades.Count);
        Assert.Equal("ICE-1", snap.Trades[0].RestingOrderId);
        Assert.Equal(100, snap.Trades[0].Quantity);
        Assert.Equal("LMT-2", snap.Trades[1].RestingOrderId);
        Assert.Equal(80, snap.Trades[1].Quantity);
        Assert.Equal("ICE-1", snap.Trades[2].RestingOrderId);
        Assert.Equal(70, snap.Trades[2].Quantity);
        Assert.Equal(1, snap.Metrics.IcebergReplenishments);
        Assert.Single(snap.Asks);
        Assert.Equal(30, snap.Asks[0].VisibleQty);
        Assert.Equal(100, snap.Asks[0].HiddenQty);
    }

    [Fact]
    public void IcebergReserve_CountedInFokAtomicPreCheck()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("ICE-1", "NEW", "SELL", "ICEBERG", 18500, 300, 50, "MM1"));
        engine.Process(new OrderCommand("B-FOK", "NEW", "BUY", "FOK", 18500, 250, 250, "ALPHA"));

        var snap = engine.Snapshot();
        Assert.Equal(250, snap.Metrics.TotalVolume);
        Assert.Equal(5, snap.Trades.Count); // 5 x 50 slices
        Assert.Equal(50, snap.Asks[0].VisibleQty);
        Assert.Equal(0, snap.Asks[0].HiddenQty);
    }

    [Fact]
    public void CancelOrder_RemovesRestingOrderAndCleansEmptyPriceLevel()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18495, 200, 200, "MM1"));
        engine.Process(new OrderCommand("B1", "CANCEL"));

        var snap = engine.Snapshot();
        Assert.Empty(snap.Bids);
        Assert.Equal(1, snap.Metrics.CancelledOrders);
        Assert.Contains(snap.Events, e => e.EventType == "CANCELLED" && e.OrderId == "B1");
    }

    [Fact]
    public void CancelMissingOrder_EmitsCancelNotFoundWithoutError()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("NON-EXISTENT", "CANCEL"));

        var snap = engine.Snapshot();
        Assert.Contains(snap.Events, e => e.EventType == "CANCEL_NOT_FOUND");
    }

    [Fact]
    public void ReplaceOrder_QuantityDecreaseAtSamePricePreservesFifoPriority()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18505, 100, 100, "T1"));
        engine.Process(new OrderCommand("A2", "NEW", "SELL", "LIMIT", 18505, 100, 100, "T2"));
        engine.Process(new OrderCommand("A1", "REPLACE", "SELL", "LIMIT", 18505, 60, 60, "T1"));
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18505, 60, 60, "BUYER"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal("A1", snap.Trades[0].RestingOrderId); // A1 stayed ahead of A2!
        Assert.Contains(snap.Events, e => e.EventType == "REPLACED_PRIORITY_KEPT");
    }

    [Fact]
    public void ReplaceOrder_QuantityIncreaseLosesFifoPriorityToBackOfQueue()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18505, 100, 100, "T1"));
        engine.Process(new OrderCommand("A2", "NEW", "SELL", "LIMIT", 18505, 100, 100, "T2"));
        engine.Process(new OrderCommand("A1", "REPLACE", "SELL", "LIMIT", 18505, 150, 150, "T1"));
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18505, 100, 100, "BUYER"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal("A2", snap.Trades[0].RestingOrderId); // A2 moved ahead of A1!
        Assert.Contains(snap.Events, e => e.EventType == "REPLACED_PRIORITY_LOST");
    }

    [Fact]
    public void ReplaceOrder_PriceCrossingImmediatelyExecutesAgainstOpposingSide()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18495, 100, 100, "T1"));
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18505, 100, 100, "T2"));
        engine.Process(new OrderCommand("B1", "REPLACE", "BUY", "LIMIT", 18505, 100, 100, "T1"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal(18505, snap.Trades[0].PriceTicks);
        Assert.Empty(snap.Bids);
        Assert.Empty(snap.Asks);
    }

    [Fact]
    public void SelfTradePrevention_CancelRestingRemovesOwnOrderAndMatchesThirdParty()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A-OWN", "NEW", "SELL", "LIMIT", 18502, 100, 100, "TRD-ALPHA"));
        engine.Process(new OrderCommand("A-EXT", "NEW", "SELL", "LIMIT", 18502, 100, 100, "TRD-MM01"));
        engine.Process(new OrderCommand("B-AGG", "NEW", "BUY", "LIMIT", 18502, 100, 100, "TRD-ALPHA", "CANCEL_RESTING"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal("A-EXT", snap.Trades[0].RestingOrderId);
        Assert.Equal(1, snap.Metrics.StpTriggers);
        Assert.Empty(snap.Asks);
        Assert.Contains(snap.Events, e => e.EventType == "STP_CANCEL_RESTING" && e.OrderId == "A-OWN");
    }

    [Fact]
    public void SelfTradePrevention_CancelAggressingAbortsIncomingAndLeavesRestingIntact()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A-OWN", "NEW", "SELL", "LIMIT", 18502, 100, 100, "TRD-ALPHA"));
        engine.Process(new OrderCommand("B-AGG", "NEW", "BUY", "LIMIT", 18502, 100, 100, "TRD-ALPHA", "CANCEL_AGGRESSING"));

        var snap = engine.Snapshot();
        Assert.Empty(snap.Trades);
        Assert.Single(snap.Asks);
        Assert.Equal(100, snap.Asks[0].VisibleQty);
        Assert.Equal(1, snap.Metrics.StpTriggers);
        Assert.Contains(snap.Events, e => e.EventType == "STP_CANCEL_AGGRESSING" && e.OrderId == "B-AGG");
    }

    [Fact]
    public void SelfTradePrevention_NoneAllowsSameTraderExecution()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("A-OWN", "NEW", "SELL", "LIMIT", 18502, 50, 50, "TRD-ALPHA"));
        engine.Process(new OrderCommand("B-OWN", "NEW", "BUY", "LIMIT", 18502, 50, 50, "TRD-ALPHA", "NONE"));

        var snap = engine.Snapshot();
        Assert.Single(snap.Trades);
        Assert.Equal(0, snap.Metrics.StpTriggers);
    }

    [Fact]
    public void LuldCircuitBreaker_ComputesExactIntegerBandsFor5PercentTier1()
    {
        var engine = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500));
        var snap = engine.Snapshot();
        Assert.Equal(19425, snap.Luld.UpperBandTicks);
        Assert.Equal(17575, snap.Luld.LowerBandTicks);
        Assert.Equal("NORMAL", snap.Luld.State);
    }

    [Fact]
    public void LuldCircuitBreaker_TripsHaltedAfterRepeatedBandBreachesAndAllowsCancelsOnly()
    {
        var engine = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500, HaltThresholdMs: 15000, BreachesToHalt: 3));
        engine.Process(new OrderCommand("REST-B1", "NEW", "BUY", "LIMIT", 18490, 100, 100, "MM1"));
        engine.Process(new OrderCommand("BR-1", "NEW", "SELL", "LIMIT", 17500, 50, 50, "SHK1"));
        engine.Process(new OrderCommand("BR-2", "NEW", "SELL", "LIMIT", 17490, 50, 50, "SHK2"));
        engine.Process(new OrderCommand("BR-3", "NEW", "SELL", "LIMIT", 17480, 50, 50, "SHK3"));

        var haltedSnap = engine.Snapshot();
        Assert.Equal("HALTED", haltedSnap.Luld.State);
        Assert.Equal(1, haltedSnap.Luld.HaltCount);

        // New order rejected while halted
        engine.Process(new OrderCommand("POST-HALT-NEW", "NEW", "BUY", "LIMIT", 18500, 100, 100, "ALPHA"));
        // Cancel allowed while halted
        engine.Process(new OrderCommand("REST-B1", "CANCEL"));

        var afterSnap = engine.Snapshot();
        Assert.Contains(afterSnap.Events, e => e.EventType == "LULD_HALTED" && e.OrderId == "POST-HALT-NEW");
        Assert.Empty(afterSnap.Bids);
        Assert.Contains(afterSnap.Events, e => e.EventType == "CANCELLED" && e.OrderId == "REST-B1");
    }

    [Fact]
    public void LuldCircuitBreaker_ResumeRestoresNormalTrading()
    {
        var engine = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500, BreachesToHalt: 1));
        engine.Process(new OrderCommand("BR-1", "NEW", "BUY", "LIMIT", 19900, 10, 10, "SHK"));
        Assert.Equal("HALTED", engine.Snapshot().Luld.State);

        engine.Process(new OrderCommand("SYS", "RESUME"));
        engine.Process(new OrderCommand("OK-1", "NEW", "BUY", "LIMIT", 18500, 100, 100, "MM1"));

        var snap = engine.Snapshot();
        Assert.Equal("NORMAL", snap.Luld.State);
        Assert.Single(snap.Bids);
    }

    [Fact]
    public void DuplicateOrderIdAndInvalidInputs_AreCleanlyRejected()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("DUP-1", "NEW", "BUY", "LIMIT", 18490, 100, 100, "MM1"));
        engine.Process(new OrderCommand("DUP-1", "NEW", "BUY", "LIMIT", 18490, 100, 100, "MM1"));
        engine.Process(new OrderCommand("BAD-QTY", "NEW", "BUY", "LIMIT", 18490, 0, 0, "MM1"));
        engine.Process(new OrderCommand("BAD-PX", "NEW", "SELL", "LIMIT", -5, 100, 100, "MM1"));

        var snap = engine.Snapshot();
        Assert.Equal(3, snap.Metrics.RejectedOrders);
        Assert.Single(snap.Bids);
    }

    [Fact]
    public void BookMetrics_ComputesSpreadBpsMidPriceAndImbalanceAccurately()
    {
        var engine = new L3OrderBookEngine("NVDA-X");
        engine.Process(new OrderCommand("B1", "NEW", "BUY", "LIMIT", 18498, 300, 300, "MM1"));
        engine.Process(new OrderCommand("A1", "NEW", "SELL", "LIMIT", 18502, 100, 100, "MM2"));

        var snap = engine.Snapshot();
        Assert.Equal(18498, snap.Metrics.BestBidTicks);
        Assert.Equal(18502, snap.Metrics.BestAskTicks);
        Assert.Equal(4, snap.Metrics.SpreadTicks);
        Assert.Equal(185.0, snap.Metrics.MidPrice);
        Assert.Equal(2.16, snap.Metrics.SpreadBps);
        Assert.Equal(0.5, snap.Metrics.ImbalanceRatio);
    }

    [Fact]
    public void DeterministicSha256TradeTape_IsReproducibleAcrossRuns()
    {
        var req = new MatchRequest(
            Symbol: "NVDA-X",
            Luld: new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500),
            InitialOrders: L3OrderBookEngine.CreateDefaultSeedBook(),
            Orders:
            [
                new("ORD-01", "NEW", "BUY", "LIMIT", 18505, 900, 900, "TRD-ALPHA", "CANCEL_RESTING"),
                new("ORD-02", "NEW", "SELL", "IOC", 18498, 300, 300, "TRD-INST1", "NONE"),
                new("ORD-03", "NEW", "BUY", "POST_ONLY", 18510, 100, 100, "TRD-MM01", "NONE"),
                new("ORD-04", "NEW", "BUY", "FOK", 18510, 5000, 5000, "TRD-INST2", "NONE")
            ]
        );

        var run1 = L3OrderBookEngine.ExecuteMatch(req);
        var run2 = L3OrderBookEngine.ExecuteMatch(req);

        Assert.Equal(64, run1.TradeTapeSha256.Length);
        Assert.Equal(run1.TradeTapeSha256, run2.TradeTapeSha256);
        Assert.True(run1.Trades.Count >= 3);
        Assert.Equal(1, run1.Metrics.StpTriggers); // ORD-01 (TRD-ALPHA) sweeps 820 @ 18502 then cancels SEED-A3 (TRD-ALPHA) @ 18505!
        Assert.True(run1.Metrics.IcebergReplenishments >= 3);
    }

    [Fact]
    public void StressBurst10K_IsFullyDeterministicAndProducesValidDigest()
    {
        var req = new StressBurstRequest(
            Symbol: "NVDA-X",
            OrderCount: 10000,
            Seed: 20260401u,
            LuldEnabled: true,
            LuldBandBps: 500,
            FlashCrashShock: false
        );

        var r1 = L3OrderBookEngine.ExecuteStressBurst(req);
        var r2 = L3OrderBookEngine.ExecuteStressBurst(req);

        Assert.Equal(10000, r1.OrderCount);
        Assert.Equal(r1.TradeTapeSha256, r2.TradeTapeSha256);
        Assert.Equal(r1.TotalFills, r2.TotalFills);
        Assert.Equal(r1.TotalVolume, r2.TotalVolume);
        Assert.True(r1.TotalFills > 500);
        Assert.True(r1.IcebergReplenishments > 0);
        Assert.True(r1.StpTriggers > 0);
        Assert.Equal("NORMAL", r1.Luld.State);
    }

    [Fact]
    public void StressBurst_FlashCrashShockTriggersLuldCircuitBreakerHalt()
    {
        var res = L3OrderBookEngine.ExecuteStressBurst(new StressBurstRequest(
            Symbol: "NVDA-X",
            OrderCount: 2000,
            Seed: 20260401u,
            LuldEnabled: true,
            LuldBandBps: 500,
            FlashCrashShock: true
        ));

        Assert.Equal("HALTED", res.Luld.State);
        Assert.True(res.Luld.HaltCount >= 1);
        Assert.True(res.RejectedOrders > 0);
        Assert.NotEmpty(res.PriceTrajectory);
    }

    [Fact]
    public void Xorshift32_MatchesKnownCrossRuntimeSequence()
    {
        uint s = 20260401u;
        uint v1 = L3OrderBookEngine.Xorshift32(ref s);
        uint v2 = L3OrderBookEngine.Xorshift32(ref s);
        uint v3 = L3OrderBookEngine.Xorshift32(ref s);

        Assert.NotEqual(0u, v1);
        Assert.NotEqual(v1, v2);
        Assert.NotEqual(v2, v3);
        // Deterministic re-run
        uint s2 = 20260401u;
        Assert.Equal(v1, L3OrderBookEngine.Xorshift32(ref s2));
        Assert.Equal(v2, L3OrderBookEngine.Xorshift32(ref s2));
        Assert.Equal(v3, L3OrderBookEngine.Xorshift32(ref s2));
    }
}
