using Kestrel.Api.Engine;
using Kestrel.Api.Models;
using Xunit;

namespace Kestrel.Tests;

public sealed class LatencyEngineTests
{
    [Fact]
    public void DefaultProfile_CalibratesExact18_4usKernel_1_9usBypass_420nsFpga()
    {
        var res = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(
            LoadFactor: 0.65,
            RingBufferSize: 65536,
            ZeroAllocPool: true,
            PayloadBytes: 128
        ));

        Assert.Equal(3, res.Profiles.Count);
        var kernel = res.Profiles.Single(p => p.ProfileId == "KERNEL_TCP");
        var bypass = res.Profiles.Single(p => p.ProfileId == "SOLARFLARE_BYPASS");
        var fpga = res.Profiles.Single(p => p.ProfileId == "FPGA_HARDWARE");

        Assert.Equal(18400.0, kernel.P50Ns);
        Assert.Equal(1900.0, bypass.P50Ns);
        Assert.Equal(420.0, fpga.P50Ns);
        Assert.True(res.FpgaVsKernelSpeedup > 40.0);
        Assert.True(res.BypassVsKernelSpeedup > 9.0);
        Assert.True(res.FpgaVsBypassSpeedup > 4.0);
    }

    [Fact]
    public void AllStagePercentages_SumToApproximately100Percent()
    {
        var res = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest());
        foreach (var profile in res.Profiles)
        {
            double sum = profile.Stages.Sum(s => s.SharePct);
            Assert.InRange(sum, 99.5, 100.5);
        }
    }

    [Fact]
    public void CdfCurve_IsStrictlyNonDecreasingAndMaintainsArchitectureOrdering()
    {
        var res = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(LoadFactor: 0.75));
        Assert.Equal(21, res.CdfCurve.Count);

        for (int i = 0; i < res.CdfCurve.Count; i++)
        {
            var pt = res.CdfCurve[i];
            Assert.True(pt.FpgaHardwareNs < pt.SolarflareBypassNs);
            Assert.True(pt.SolarflareBypassNs < pt.KernelTcpNs);
            if (i > 0)
            {
                var prev = res.CdfCurve[i - 1];
                Assert.True(pt.Percentile > prev.Percentile);
                Assert.True(pt.KernelTcpNs >= prev.KernelTcpNs);
                Assert.True(pt.SolarflareBypassNs >= prev.SolarflareBypassNs);
                Assert.True(pt.FpgaHardwareNs >= prev.FpgaHardwareNs);
            }
        }
    }

    [Fact]
    public void DisablingZeroAllocPool_IncreasesP999TailLatencyAndGcTelemetry()
    {
        var zeroAlloc = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(ZeroAllocPool: true));
        var managedHeap = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(ZeroAllocPool: false));

        Assert.Equal(0.0, zeroAlloc.Disruptor.EstimatedGcPauseP999Ns);
        Assert.True(managedHeap.Disruptor.EstimatedGcPauseP999Ns >= 40000.0);

        var bypassZero = zeroAlloc.Profiles.Single(p => p.ProfileId == "SOLARFLARE_BYPASS");
        var bypassGc = managedHeap.Profiles.Single(p => p.ProfileId == "SOLARFLARE_BYPASS");
        Assert.True(bypassGc.P999Ns > bypassZero.P999Ns * 2.0);
    }

    [Fact]
    public void HigherLoadFactor_AmplifiesKernelLatencyMuchMoreThanFpga()
    {
        var low = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(LoadFactor: 0.40));
        var high = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(LoadFactor: 0.95));

        double kernelDelta = high.Profiles[0].P50Ns - low.Profiles[0].P50Ns;
        double fpgaDelta = high.Profiles[2].P50Ns - low.Profiles[2].P50Ns;
        Assert.True(kernelDelta > fpgaDelta * 100.0);
    }

    [Fact]
    public void RingBufferSize_NormalizesToPowerOfTwoAndEliminatesFalseSharing()
    {
        var res = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(RingBufferSize: 50000));
        Assert.Equal(65536, res.Disruptor.RingSizeSlots);
        Assert.Equal(64, res.Disruptor.CacheLineBytes);
        Assert.True(res.Disruptor.FalseSharingEliminated);
    }

    [Fact]
    public void LargerWirePayload_IncreasesPhySerializationLatency()
    {
        var small = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(PayloadBytes: 64));
        var large = TickToTradeLatencyEngine.Analyze(new TickToTradeRequest(PayloadBytes: 1400));
        Assert.True(large.Profiles[0].P50Ns > small.Profiles[0].P50Ns);
        Assert.True(large.Profiles[2].P50Ns > small.Profiles[2].P50Ns);
    }
}
