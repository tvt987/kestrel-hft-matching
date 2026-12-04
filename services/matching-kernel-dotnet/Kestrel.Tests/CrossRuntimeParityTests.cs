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
}
