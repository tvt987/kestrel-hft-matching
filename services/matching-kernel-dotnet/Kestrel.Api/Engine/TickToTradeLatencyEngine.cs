using Kestrel.Api.Models;

namespace Kestrel.Api.Engine;

public static class TickToTradeLatencyEngine
{
    private static readonly double[] CdfPercentiles =
    [
        5, 10, 20, 30, 40, 50, 60, 70, 75, 80, 85, 90, 92, 95, 97, 98, 99, 99.5, 99.9, 99.95, 99.99
    ];

    public static TickToTradeResponse Analyze(TickToTradeRequest request)
    {
        double loadFactor = Math.Clamp(request.LoadFactor, 0.10, 0.98);
        int ringSize = NormalizePowerOfTwo(Math.Clamp(request.RingBufferSize, 1024, 262144));
        bool zeroAlloc = request.ZeroAllocPool;
        int payloadBytes = Math.Clamp(request.PayloadBytes, 32, 1500);

        // Baseline P50 benchmarks calibrated at reference operating point:
        // Kernel TCP = 18.4us (18,400ns) | Solarflare Kernel-Bypass = 1.9us (1,900ns) | FPGA = 420ns
        double wireExtraNs = Math.Max(0, payloadBytes - 128) * 0.8; // 10GbE wire serialization ~0.8 ns/byte
        double loadScaleKernel = 1.0 + Math.Max(0, loadFactor - 0.65) * 0.85;
        double loadScaleBypass = 1.0 + Math.Max(0, loadFactor - 0.65) * 0.28;
        double loadScaleFpga = 1.0 + Math.Max(0, loadFactor - 0.65) * 0.04;
        double gcPenaltyP999 = zeroAlloc ? 0.0 : 42000.0; // Managed heap Gen0/Gen1 pause spike

        var kernelStages = BuildStages(
        [
            ("NIC PHY/MAC RX", "HARDWARE", 320.0 + wireExtraNs, 410.0 + wireExtraNs),
            ("Linux IRQ + SoftIRQ + sk_buff", "KERNEL", 4200.0 * loadScaleKernel, 14800.0 * loadScaleKernel),
            ("Kernel TCP/IP Stack + Epoll", "KERNEL", 5850.0 * loadScaleKernel, 22400.0 * loadScaleKernel),
            ("User-Space Context Switch", "OS_SCHED", 1950.0 * loadScaleKernel, 8900.0 * loadScaleKernel),
            ("FIX/ITCH Parse + Disruptor Ring", "DISRUPTOR", 1480.0, 2900.0 + (zeroAlloc ? 0 : 9500.0)),
            ("L3 Price-Time Matching Core", "ENGINE", 920.0, 1750.0 + (zeroAlloc ? 0 : 12000.0)),
            ("LULD + STP Pre-Trade Risk", "RISK", 580.0, 1040.0),
            ("Kernel Socket TX + NIC DMA", "KERNEL", 3100.0 * loadScaleKernel, 11200.0 * loadScaleKernel)
        ]);

        var bypassStages = BuildStages(
        [
            ("Solarflare X2522 PHY/MAC RX", "HARDWARE", 240.0 + wireExtraNs * 0.6, 270.0 + wireExtraNs * 0.6),
            ("OpenOnload / ef_vi Poll DMA", "BYPASS", 310.0 * loadScaleBypass, 490.0 * loadScaleBypass),
            ("Zero-Copy ITCH/FIX Decode", "USER_NET", 180.0, 260.0),
            ("LMAX Disruptor Cache-Line Ring", "DISRUPTOR", 210.0 * loadScaleBypass, 380.0 * loadScaleBypass + (zeroAlloc ? 0 : 4200.0)),
            ("Lock-Free L3 Matching Core", "ENGINE", 490.0, 810.0 + (zeroAlloc ? 0 : 8800.0)),
            ("Inline LULD/STP Risk Gate", "RISK", 140.0, 210.0),
            ("ef_vi CTPIO Cut-Through TX", "BYPASS", 330.0 * loadScaleBypass, 520.0 * loadScaleBypass)
        ]);

        var fpgaStages = BuildStages(
        [
            ("SFP28 Ultra-Low-Latency SerDes", "FPGA_PHY", 85.0 + wireExtraNs * 0.25, 88.0 + wireExtraNs * 0.25),
            ("Hard-MAC + RTL ITCH Parser", "FPGA_RTL", 65.0, 68.0),
            ("BRAM Lock-Free L3 Book Pipeline", "FPGA_CORE", 115.0 * loadScaleFpga, 126.0 * loadScaleFpga),
            ("Parallel Hardware LULD/Risk Gate", "FPGA_RISK", 45.0, 48.0),
            ("Cut-Through TX Injector + PHY", "FPGA_PHY", 110.0, 118.0)
        ]);

        double kernelP50 = Math.Round(kernelStages.Sum(s => s.P50Ns), 1);
        double bypassP50 = Math.Round(bypassStages.Sum(s => s.P50Ns), 1);
        double fpgaP50 = Math.Round(fpgaStages.Sum(s => s.P50Ns), 1);

        var kernelProfile = BuildProfile("KERNEL_TCP", "Kernel TCP (Linux Epoll)", kernelP50, kernelStages, 1.85, 3.45, 7.20 + (zeroAlloc ? 0 : 2.3), 12.80 + (zeroAlloc ? 0 : 4.1), 1.0);
        var bypassProfile = BuildProfile("SOLARFLARE_BYPASS", "Solarflare Kernel-Bypass (ef_vi + Disruptor)", bypassP50, bypassStages, 1.24, 1.56, 2.35 + (zeroAlloc ? 0 : 5.2), 3.40 + (zeroAlloc ? 0 : 9.4), kernelP50 / bypassP50);
        var fpgaProfile = BuildProfile("FPGA_HARDWARE", "FPGA Hardware Pipeline (RTL + BRAM)", fpgaP50, fpgaStages, 1.03, 1.07, 1.12, 1.19, kernelP50 / fpgaP50);

        var cdf = new List<LatencyCdfPoint>(CdfPercentiles.Length);
        foreach (double pct in CdfPercentiles)
        {
            cdf.Add(new LatencyCdfPoint(
                pct,
                InterpolatePercentile(kernelProfile, pct),
                InterpolatePercentile(bypassProfile, pct),
                InterpolatePercentile(fpgaProfile, pct)
            ));
        }

        var disruptor = new RingBufferTelemetry(
            RingSizeSlots: ringSize,
            CacheLineBytes: 64,
            SlotStrideBytes: 128,
            FalseSharingEliminated: true,
            ZeroAllocHotPath: zeroAlloc,
            EstimatedGcPauseP999Ns: gcPenaltyP999,
            LoadFactor: Math.Round(loadFactor, 2)
        );

        return new TickToTradeResponse(
            L3OrderBookEngine.Version,
            disruptor,
            [kernelProfile, bypassProfile, fpgaProfile],
            cdf,
            Math.Round(kernelP50 / bypassP50, 2),
            Math.Round(kernelP50 / fpgaP50, 2),
            Math.Round(bypassP50 / fpgaP50, 2)
        );
    }

    private static List<LatencyStage> BuildStages((string Name, string Layer, double P50, double P99)[] raw)
    {
        double total = raw.Sum(x => x.P50);
        var list = new List<LatencyStage>(raw.Length);
        foreach (var item in raw)
        {
            list.Add(new LatencyStage(
                item.Name,
                item.Layer,
                Math.Round(item.P50, 1),
                Math.Round(item.P99, 1),
                Math.Round((item.P50 / total) * 100.0, 2)
            ));
        }
        return list;
    }

    private static ArchitectureLatencyProfile BuildProfile(
        string id,
        string label,
        double p50,
        List<LatencyStage> stages,
        double p90Mul,
        double p99Mul,
        double p999Mul,
        double p9999Mul,
        double speedupVsKernel)
    {
        double p90 = Math.Round(p50 * p90Mul, 1);
        double p99 = Math.Round(p50 * p99Mul, 1);
        double p999 = Math.Round(p50 * p999Mul, 1);
        double p9999 = Math.Round(p50 * p9999Mul, 1);
        double maxNs = Math.Round(p9999 * 1.18, 1);
        double maxOps = Math.Round(1_000_000_000.0 / Math.Max(1.0, p50), 0);

        return new ArchitectureLatencyProfile(
            id,
            label,
            p50,
            p90,
            p99,
            p999,
            p9999,
            maxNs,
            Math.Round(speedupVsKernel, 2),
            maxOps,
            stages
        );
    }

    private static double InterpolatePercentile(ArchitectureLatencyProfile p, double pct)
    {
        if (pct <= 50.0)
        {
            double t = pct / 50.0;
            double floorVal = p.P50Ns * 0.78;
            return Math.Round(floorVal + (p.P50Ns - floorVal) * Math.Pow(t, 0.85), 1);
        }
        if (pct <= 90.0)
        {
            double t = (pct - 50.0) / 40.0;
            return Math.Round(p.P50Ns + (p.P90Ns - p.P50Ns) * t, 1);
        }
        if (pct <= 99.0)
        {
            double t = (pct - 90.0) / 9.0;
            return Math.Round(p.P90Ns + (p.P99Ns - p.P90Ns) * t, 1);
        }
        if (pct <= 99.9)
        {
            double t = (pct - 99.0) / 0.9;
            return Math.Round(p.P99Ns + (p.P999Ns - p.P99Ns) * t, 1);
        }

        double tTail = Math.Min(1.0, (pct - 99.9) / 0.09);
        return Math.Round(p.P999Ns + (p.P9999Ns - p.P999Ns) * tTail, 1);
    }

    private static int NormalizePowerOfTwo(int value)
    {
        int p = 1024;
        while (p < value && p < 262144)
        {
            p <<= 1;
        }
        return p;
    }
}
