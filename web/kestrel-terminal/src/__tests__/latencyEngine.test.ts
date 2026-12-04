import { describe, expect, it } from "vitest";
import { analyzeTickToTrade } from "../engine/latencyEngine";

describe("TickToTradeLatencyEngine", () => {
  it("calibrates exact 18.4us Kernel TCP, 1.9us Solarflare Bypass, and 420ns FPGA baselines", () => {
    const res = analyzeTickToTrade({ loadFactor: 0.65, ringBufferSize: 65536, zeroAllocPool: true, payloadBytes: 128 });
    expect(res.profiles).toHaveLength(3);
    expect(res.profiles[0].p50Ns).toBe(18400);
    expect(res.profiles[1].p50Ns).toBe(1900);
    expect(res.profiles[2].p50Ns).toBe(420);
  });

  it("matches .NET 10 high-load latency parity at loadFactor=0.85", () => {
    const res = analyzeTickToTrade({ loadFactor: 0.85, ringBufferSize: 65536, zeroAllocPool: true, payloadBytes: 128 });
    expect(res.profiles[0].p50Ns).toBe(20967);
    expect(res.profiles[1].p50Ns).toBe(1947.7);
    expect(res.profiles[2].p50Ns).toBe(420.9);
  });

  it("produces 21-point strictly non-decreasing CDF maintaining FPGA < Bypass < Kernel", () => {
    const res = analyzeTickToTrade({ loadFactor: 0.75 });
    expect(res.cdfCurve).toHaveLength(21);
    for (let i = 0; i < res.cdfCurve.length; i++) {
      const pt = res.cdfCurve[i];
      expect(pt.fpgaHardwareNs).toBeLessThan(pt.solarflareBypassNs);
      expect(pt.solarflareBypassNs).toBeLessThan(pt.kernelTcpNs);
      if (i > 0) {
        expect(pt.percentile).toBeGreaterThan(res.cdfCurve[i - 1].percentile);
        expect(pt.kernelTcpNs).toBeGreaterThanOrEqual(res.cdfCurve[i - 1].kernelTcpNs);
        expect(pt.solarflareBypassNs).toBeGreaterThanOrEqual(res.cdfCurve[i - 1].solarflareBypassNs);
        expect(pt.fpgaHardwareNs).toBeGreaterThanOrEqual(res.cdfCurve[i - 1].fpgaHardwareNs);
      }
    }
  });

  it("sums stage share percentages to ~100% for every profile", () => {
    const res = analyzeTickToTrade();
    for (const p of res.profiles) {
      const sum = p.stages.reduce((acc, s) => acc + s.sharePct, 0);
      expect(sum).toBeGreaterThan(99.5);
      expect(sum).toBeLessThan(100.5);
    }
  });

  it("models GC pause penalty when zeroAllocPool is disabled", () => {
    const zero = analyzeTickToTrade({ zeroAllocPool: true });
    const gc = analyzeTickToTrade({ zeroAllocPool: false });
    expect(zero.disruptor.estimatedGcPauseP999Ns).toBe(0);
    expect(gc.disruptor.estimatedGcPauseP999Ns).toBe(42000);
    expect(gc.profiles[1].p999Ns).toBeGreaterThan(zero.profiles[1].p999Ns * 2);
  });

  it("normalizes LMAX Disruptor ring size to power-of-two with 64-byte cache-line padding", () => {
    const res = analyzeTickToTrade({ ringBufferSize: 50000 });
    expect(res.disruptor.ringSizeSlots).toBe(65536);
    expect(res.disruptor.cacheLineBytes).toBe(64);
    expect(res.disruptor.falseSharingEliminated).toBe(true);
  });

  it("computes accurate speedup ratios vs Linux Kernel TCP", () => {
    const res = analyzeTickToTrade();
    expect(res.bypassVsKernelSpeedup).toBe(9.68);
    expect(res.fpgaVsKernelSpeedup).toBe(43.81);
    expect(res.fpgaVsBypassSpeedup).toBe(4.52);
  });

  it("scales PHY serialization delay with larger wire payload bytes", () => {
    const small = analyzeTickToTrade({ payloadBytes: 64 });
    const large = analyzeTickToTrade({ payloadBytes: 1400 });
    expect(large.profiles[0].p50Ns).toBeGreaterThan(small.profiles[0].p50Ns);
    expect(large.profiles[2].p50Ns).toBeGreaterThan(small.profiles[2].p50Ns);
  });

  it("isolates FPGA latency from burst load spikes relative to Kernel TCP", () => {
    const low = analyzeTickToTrade({ loadFactor: 0.4 });
    const high = analyzeTickToTrade({ loadFactor: 0.95 });
    const kernelDelta = high.profiles[0].p50Ns - low.profiles[0].p50Ns;
    const fpgaDelta = high.profiles[2].p50Ns - low.profiles[2].p50Ns;
    expect(kernelDelta).toBeGreaterThan(fpgaDelta * 100);
  });
});
