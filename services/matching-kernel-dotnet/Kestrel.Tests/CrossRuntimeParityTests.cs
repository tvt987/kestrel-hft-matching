using System.Text.Json;
using Kestrel.Api.Engine;
using Kestrel.Api.Models;
using Xunit;

namespace Kestrel.Tests;

public sealed class CrossRuntimeParityTests
{
    public const string GoldenSeedSha256 = "cf29117a5e623a374011fed9e7e460cd2f3dab519f2466a0c4c3c6f90804f6fe";
    public const string GoldenMixedSha256 = "6437920e018ded7489b31b06ee1da231fbcb5cd596ad07b6cb297fcbf2a880c4";
    public const string GoldenBurst10kSha256 = "26dd6dcf33257bd4a2166ec2dbfd525a20d02709be2022756ca2cc9f8316c7ce";
    public const string GoldenFlashCrashSha256 = "9fce143723dd2bde7aab35b46d7083865135c8f99e71b58f262608db2fe8e52e";
    public const string GoldenFix44Wire = "8=FIX.4.4|9=117|35=D|49=KESTREL_CLI|56=KESTREL_ME|34=1|52=20261204-07:15:00.000|11=CL-1001|55=NVDA-X|54=1|38=250|40=2|44=185.02|59=0|10=115|";
    public const string GoldenItchAddHex = "41002A00071F1ACEDBD24000000000000DBBA142000001904E5644412D582020001C3B58";
    public const string GoldenItchHaltHex = "48002A00091F1BF8DFE2004E5644412D58202048204C554450";

    private static readonly JsonSerializerOptions CamelJson = new()
    {
        PropertyNameCaseInsensitive = true
    };

    private static JsonDocument LoadSharedGoldenVectors()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            string candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate));
            }
            dir = dir.Parent;
        }
        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json above BaseDirectory.");
    }

    private static List<OrderCommand> ParseOrders(JsonElement arr)
    {
        var list = new List<OrderCommand>(arr.GetArrayLength());
        foreach (var item in arr.EnumerateArray())
        {
            var cmd = JsonSerializer.Deserialize<OrderCommand>(item.GetRawText(), CamelJson);
            Assert.NotNull(cmd);
            list.Add(cmd);
        }
        return list;
    }

    [Fact]
    public void GoldenSeedBook_DeterministicSha256MatchesTypeScriptTwin()
    {
        var snap = L3OrderBookEngine.ExecuteMatch(new MatchRequest(
            Symbol: "NVDA-X",
            Luld: new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500),
            InitialOrders: L3OrderBookEngine.CreateDefaultSeedBook(),
            Orders: []
        ));
        Assert.Equal(GoldenSeedSha256, snap.TradeTapeSha256);
        Assert.Equal(5, snap.Bids.Count);
        Assert.Equal(5, snap.Asks.Count);
    }

    [Fact]
    public void GoldenMixedScenario_DeterministicSha256MatchesTypeScriptTwin()
    {
        var snap = L3OrderBookEngine.ExecuteMatch(new MatchRequest(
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
        ));
        Assert.Equal(GoldenMixedSha256, snap.TradeTapeSha256);
        Assert.Equal(1, snap.Metrics.StpTriggers);
    }

    [Fact]
    public void Golden10KBurst_DeterministicSha256MatchesTypeScriptTwin()
    {
        var res = L3OrderBookEngine.ExecuteStressBurst(new StressBurstRequest(
            Symbol: "NVDA-X",
            OrderCount: 10000,
            Seed: 20260401u,
            LuldEnabled: true,
            LuldBandBps: 500,
            FlashCrashShock: false
        ));
        Assert.Equal(GoldenBurst10kSha256, res.TradeTapeSha256);
        Assert.Equal(8193, res.TotalFills);
        Assert.Equal(466119, res.TotalVolume);
        Assert.Equal("NORMAL", res.Luld.State);
    }

    [Fact]
    public void GoldenFlashCrashBurst_DeterministicSha256MatchesTypeScriptTwin()
    {
        var res = L3OrderBookEngine.ExecuteStressBurst(new StressBurstRequest(
            Symbol: "NVDA-X",
            OrderCount: 2000,
            Seed: 20260401u,
            LuldEnabled: true,
            LuldBandBps: 500,
            FlashCrashShock: true
        ));
        Assert.Equal(GoldenFlashCrashSha256, res.TradeTapeSha256);
        Assert.Equal("HALTED", res.Luld.State);
        Assert.Equal(1, res.Luld.HaltCount);
    }

    [Fact]
    public void GoldenFix44AndItch50Encodings_MatchTypeScriptTwinByteForByte()
    {
        string fix = FixItchCodec.EncodeFix44(
            new OrderCommand("CL-1001", "NEW", "BUY", "LIMIT", 18502, 250, 250, "TRD-ALPHA", "NONE"),
            "NVDA-X"
        );
        string itchAdd = FixItchCodec.EncodeItchAddOrder(42, 7, 34_200_000_123_456UL, 900_001UL, "BUY", 400u, "NVDA-X", 18502);
        string itchHalt = FixItchCodec.EncodeItchTradingAction(42, 9, 34_205_000_000_000UL, "NVDA-X", 'H', "LUDP");

        Assert.Equal(GoldenFix44Wire, fix);
        Assert.Equal(GoldenItchAddHex, itchAdd);
        Assert.Equal(GoldenItchHaltHex, itchHalt);
    }

    [Theory]
    [InlineData(0.35, 18400.0, 1900.0, 420.0)]
    [InlineData(0.65, 18400.0, 1900.0, 420.0)]
    [InlineData(0.85, 20967.0, 1947.7, 420.9)]
    public void GoldenLatencyProfiles_ExactParityCheck(double loadFactor, double expectedKernel, double expectedBypass, double expectedFpga)
    {
        var res = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(LoadFactor: loadFactor, RingBufferSize: 65536, ZeroAllocPool: true, PayloadBytes: 128));
        Assert.Equal(expectedKernel, res.Profiles[0].P50Ns);
        Assert.Equal(expectedBypass, res.Profiles[1].P50Ns);
        Assert.Equal(expectedFpga, res.Profiles[2].P50Ns);
    }

    [Fact]
    public void SharedGoldenVectorsJson_IntegerTicksAndNotionalSumZeroFloatDrift()
    {
        using var doc = LoadSharedGoldenVectors();
        var root = doc.RootElement;
        Assert.Equal(100L, root.GetProperty("ticksPerDollar").GetInt64());
        Assert.Equal(100L, L3OrderBookEngine.TicksPerDollar);

        foreach (var vec in root.GetProperty("integerTickVectors").EnumerateArray())
        {
            string usd = vec.GetProperty("usd").GetString() ?? "0";
            long expectedTicks = vec.GetProperty("expectedTicks").GetInt64();
            double expectedPrice = vec.GetProperty("expectedPrice").GetDouble();
            Assert.Equal(expectedTicks, L3OrderBookEngine.DollarsToTicks(usd));
            Assert.Equal(expectedPrice, L3OrderBookEngine.TicksToPrice(expectedTicks));
        }

        // Verify 184.10 + 0.20 === 18430 ticks === $184.30 (zero IEEE-754 float drift)
        long sumTicks = L3OrderBookEngine.DollarsToTicks("184.10") + L3OrderBookEngine.DollarsToTicks("0.20");
        Assert.Equal(18430L, sumTicks);
        Assert.Equal(184.30, L3OrderBookEngine.TicksToPrice(sumTicks));

        var notionalNode = root.GetProperty("notionalVectors");
        var fills = new List<TradeExecution>();
        int idx = 1;
        foreach (var f in notionalNode.GetProperty("fills").EnumerateArray())
        {
            long px = f.GetProperty("priceTicks").GetInt64();
            long qty = f.GetProperty("quantity").GetInt64();
            fills.Add(new TradeExecution($"T-{idx:D6}", idx, "AGG", "RST", "BUY", px, L3OrderBookEngine.TicksToPrice(px), qty, "A", "B", 1000L));
            idx++;
        }
        Assert.Equal(notionalNode.GetProperty("expectedNotionalTicks").GetInt64(), L3OrderBookEngine.ComputeExactNotionalTicks(fills));
    }

    [Fact]
    public void SharedGoldenVectorsJson_IcebergReplenishmentFifoTailLossParity()
    {
        using var doc = LoadSharedGoldenVectors();
        var node = doc.RootElement.GetProperty("icebergReplenishmentTailLoss");
        var eng = new L3OrderBookEngine(
            node.GetProperty("symbol").GetString() ?? "NVDA-X",
            new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500)
        );
        foreach (var ord in ParseOrders(node.GetProperty("orders")))
        {
            eng.Process(ord);
        }

        var snap = eng.Snapshot();
        var expTrades = node.GetProperty("expectedTrades").EnumerateArray().ToList();
        Assert.Equal(expTrades.Count, snap.Trades.Count);
        for (int i = 0; i < expTrades.Count; i++)
        {
            Assert.Equal(expTrades[i].GetProperty("restingOrderId").GetString(), snap.Trades[i].RestingOrderId);
            Assert.Equal(expTrades[i].GetProperty("priceTicks").GetInt64(), snap.Trades[i].PriceTicks);
            Assert.Equal(expTrades[i].GetProperty("quantity").GetInt64(), snap.Trades[i].Quantity);
        }

        Assert.Equal(node.GetProperty("expectedRemainingVisibleQty").GetInt64(), snap.Asks[0].VisibleQty);
        Assert.Equal(node.GetProperty("expectedRemainingHiddenQty").GetInt64(), snap.Asks[0].HiddenQty);
        Assert.Equal(node.GetProperty("expectedReplenishments").GetInt32(), snap.Metrics.IcebergReplenishments);
        Assert.Equal(node.GetProperty("expectedNotionalTicks").GetInt64(), L3OrderBookEngine.ComputeExactNotionalTicks(snap.Trades));
        Assert.Equal(node.GetProperty("expectedTradeTapeSha256").GetString(), snap.TradeTapeSha256);
    }

    [Fact]
    public void SharedGoldenVectorsJson_AtomicFokAndPostOnlyBitIdenticalRejectionParity()
    {
        using var doc = LoadSharedGoldenVectors();
        var node = doc.RootElement.GetProperty("atomicFokAndPostOnly");

        var fokEng = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500));
        foreach (var ord in ParseOrders(node.GetProperty("fokSetupOrders")))
        {
            fokEng.Process(ord);
        }
        string preFokSha = fokEng.Snapshot().TradeTapeSha256;
        var fokRej = JsonSerializer.Deserialize<OrderCommand>(node.GetProperty("fokRejectedOrder").GetRawText(), CamelJson)!;
        fokEng.Process(fokRej);
        var postFokSnap = fokEng.Snapshot();

        Assert.Equal(preFokSha, postFokSnap.TradeTapeSha256);
        Assert.Equal(node.GetProperty("expectedUnmutatedFokSha256").GetString(), postFokSnap.TradeTapeSha256);
        Assert.Empty(postFokSnap.Trades);

        var poEng = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500));
        var poSetup = JsonSerializer.Deserialize<OrderCommand>(node.GetProperty("postOnlySetupOrder").GetRawText(), CamelJson)!;
        var poRej = JsonSerializer.Deserialize<OrderCommand>(node.GetProperty("postOnlyRejectedOrder").GetRawText(), CamelJson)!;
        poEng.Process(poSetup);
        string prePoSha = poEng.Snapshot().TradeTapeSha256;
        poEng.Process(poRej);
        var postPoSnap = poEng.Snapshot();

        Assert.Equal(prePoSha, postPoSnap.TradeTapeSha256);
        Assert.Equal(node.GetProperty("expectedUnmutatedPostOnlySha256").GetString(), postPoSnap.TradeTapeSha256);
        Assert.Empty(postPoSnap.Trades);
    }

    [Fact]
    public void SharedGoldenVectorsJson_SelfTradePreventionModesParity()
    {
        using var doc = LoadSharedGoldenVectors();
        var node = doc.RootElement.GetProperty("selfTradePrevention");

        var crEng = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500));
        foreach (var ord in ParseOrders(node.GetProperty("cancelRestingOrders")))
        {
            crEng.Process(ord);
        }
        var crSnap = crEng.Snapshot();
        Assert.Single(crSnap.Trades);
        Assert.Equal(node.GetProperty("expectedCancelRestingFilledOrderId").GetString(), crSnap.Trades[0].RestingOrderId);
        Assert.Equal(node.GetProperty("expectedCancelRestingStpTriggers").GetInt32(), crSnap.Metrics.StpTriggers);
        Assert.Equal(node.GetProperty("expectedCancelRestingSha256").GetString(), crSnap.TradeTapeSha256);

        var caEng = new L3OrderBookEngine("NVDA-X", new LuldConfig(Enabled: true, ReferencePriceTicks: 18500, BandBps: 500));
        foreach (var ord in ParseOrders(node.GetProperty("cancelAggressingOrders")))
        {
            caEng.Process(ord);
        }
        var caSnap = caEng.Snapshot();
        Assert.Equal(node.GetProperty("expectedCancelAggressingTrades").GetInt32(), caSnap.Trades.Count);
        Assert.Equal(node.GetProperty("expectedCancelAggressingRestingQty").GetInt64(), caSnap.Asks[0].VisibleQty);
        Assert.Equal(node.GetProperty("expectedCancelAggressingStpTriggers").GetInt32(), caSnap.Metrics.StpTriggers);
        Assert.Equal(node.GetProperty("expectedCancelAggressingSha256").GetString(), caSnap.TradeTapeSha256);
    }

    [Fact]
    public void SharedGoldenVectorsJson_LuldHaltedRejectsNewMatchesWhilePermittingRestingCancels()
    {
        using var doc = LoadSharedGoldenVectors();
        var node = doc.RootElement.GetProperty("luldHaltedStateMachine");

        var eng = new L3OrderBookEngine("NVDA-X", new LuldConfig(
            Enabled: true,
            ReferencePriceTicks: node.GetProperty("referencePriceTicks").GetInt64(),
            BandBps: node.GetProperty("bandBps").GetInt32(),
            HaltThresholdMs: node.GetProperty("haltThresholdMs").GetInt64(),
            BreachesToHalt: node.GetProperty("breachesToHalt").GetInt32()
        ));
        foreach (var ord in ParseOrders(node.GetProperty("orders")))
        {
            eng.Process(ord);
        }

        var snap = eng.Snapshot();
        Assert.Equal(node.GetProperty("expectedLowerBandTicks").GetInt64(), snap.Luld.LowerBandTicks);
        Assert.Equal(node.GetProperty("expectedUpperBandTicks").GetInt64(), snap.Luld.UpperBandTicks);
        Assert.Equal(node.GetProperty("expectedState").GetString(), snap.Luld.State);
        Assert.Equal(node.GetProperty("expectedHaltCount").GetInt32(), snap.Luld.HaltCount);
        Assert.Equal(node.GetProperty("expectedTrades").GetInt32(), snap.Trades.Count);
        Assert.Equal(node.GetProperty("expectedRejectedOrders").GetInt32(), snap.Metrics.RejectedOrders);
        Assert.Equal(node.GetProperty("expectedCancelledOrders").GetInt32(), snap.Metrics.CancelledOrders);
        Assert.Equal(node.GetProperty("expectedRemainingBids").GetInt32(), snap.Bids.Count);
        Assert.Equal(node.GetProperty("expectedRemainingAskQty").GetInt64(), snap.Asks[0].VisibleQty);
        Assert.Equal(node.GetProperty("expectedSha256").GetString(), snap.TradeTapeSha256);
    }

    [Fact]
    public void SharedGoldenVectorsJson_DeterministicXorshift32And10KBurstParity()
    {
        using var doc = LoadSharedGoldenVectors();
        var node = doc.RootElement.GetProperty("deterministicTapeDigests");
        uint seed = node.GetProperty("xorshift32Seed").GetUInt32();
        uint s = seed;
        foreach (var expVal in node.GetProperty("expectedFirst8Xorshift32").EnumerateArray())
        {
            Assert.Equal(expVal.GetUInt32(), L3OrderBookEngine.Xorshift32(ref s));
        }

        var b10k = node.GetProperty("burst10kNormal");
        var r10k = L3OrderBookEngine.ExecuteStressBurst(new StressBurstRequest(
            Symbol: "NVDA-X",
            OrderCount: b10k.GetProperty("orderCount").GetInt32(),
            Seed: b10k.GetProperty("seed").GetUInt32(),
            LuldEnabled: true,
            LuldBandBps: b10k.GetProperty("bandBps").GetInt32(),
            FlashCrashShock: b10k.GetProperty("flashCrashShock").GetBoolean()
        ));
        Assert.Equal(b10k.GetProperty("expectedTotalFills").GetInt32(), r10k.TotalFills);
        Assert.Equal(b10k.GetProperty("expectedTotalVolume").GetInt64(), r10k.TotalVolume);
        Assert.Equal(b10k.GetProperty("expectedLuldState").GetString(), r10k.Luld.State);
        Assert.Equal(b10k.GetProperty("expectedSha256").GetString(), r10k.TradeTapeSha256);
    }
}
