import { ENGINE_VERSION } from "./matchingEngine";

export interface TickToTradeRequest {
  loadFactor?: number;
  ringBufferSize?: number;
  zeroAllocPool?: boolean;
  payloadBytes?: number;
}

export interface LatencyStage {
  stageName: string;
  layer: string;
  p50Ns: number;
  p99Ns: number;
  sharePct: number;
}

export interface LatencyCdfPoint {
  percentile: number;
  kernelTcpNs: number;
  solarflareBypassNs: number;
  fpgaHardwareNs: number;
}

export interface ArchitectureLatencyProfile {
  profileId: "KERNEL_TCP" | "SOLARFLARE_BYPASS" | "FPGA_HARDWARE";
  label: string;
  p50Ns: number;
  p90Ns: number;
  p99Ns: number;
  p999Ns: number;
  p9999Ns: number;
  maxNs: number;
  speedupVsKernel: number;
  maxThroughputOpsPerSec: number;
  stages: LatencyStage[];
}

export interface RingBufferTelemetry {
  ringSizeSlots: number;
  cacheLineBytes: number;
  slotStrideBytes: number;
  falseSharingEliminated: boolean;
  zeroAllocHotPath: boolean;
  estimatedGcPauseP999Ns: number;
  loadFactor: number;
}

export interface TickToTradeAnalysis {
  engineVersion: string;
  disruptor: RingBufferTelemetry;
  profiles: ArchitectureLatencyProfile[];
  cdfCurve: LatencyCdfPoint[];
  bypassVsKernelSpeedup: number;
  fpgaVsKernelSpeedup: number;
  fpgaVsBypassSpeedup: number;
}

const CDF_PERCENTILES = [
  5, 10, 20, 30, 40, 50, 60, 70, 75, 80, 85, 90, 92, 95, 97, 98, 99, 99.5, 99.9, 99.95, 99.99,
];

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizePowerOfTwo(value: number): number {
  let p = 1024;
  while (p < value && p < 262144) {
    p <<= 1;
  }
  return p;
}

function buildStages(raw: Array<[string, string, number, number]>): LatencyStage[] {
  const total = raw.reduce((acc, s) => acc + s[2], 0);
  return raw.map(([stageName, layer, p50, p99]) => ({
    stageName,
    layer,
    p50Ns: round1(p50),
    p99Ns: round1(p99),
    sharePct: round2((p50 / total) * 100),
  }));
}

function buildProfile(
  profileId: ArchitectureLatencyProfile["profileId"],
  label: string,
  p50: number,
  stages: LatencyStage[],
  p90Mul: number,
  p99Mul: number,
  p999Mul: number,
  p9999Mul: number,
  speedupVsKernel: number
): ArchitectureLatencyProfile {
  const p90 = round1(p50 * p90Mul);
  const p99 = round1(p50 * p99Mul);
  const p999 = round1(p50 * p999Mul);
  const p9999 = round1(p50 * p9999Mul);
  const maxNs = round1(p9999 * 1.18);
  const maxThroughputOpsPerSec = Math.round(1_000_000_000 / Math.max(1, p50));
  return {
    profileId,
    label,
    p50Ns: p50,
    p90Ns: p90,
    p99Ns: p99,
    p999Ns: p999,
    p9999Ns: p9999,
    maxNs,
    speedupVsKernel: round2(speedupVsKernel),
    maxThroughputOpsPerSec,
    stages,
  };
}

function interpolatePercentile(p: ArchitectureLatencyProfile, pct: number): number {
  if (pct <= 50) {
    const t = pct / 50;
    const floorVal = p.p50Ns * 0.78;
    return round1(floorVal + (p.p50Ns - floorVal) * Math.pow(t, 0.85));
  }
  if (pct <= 90) {
    const t = (pct - 50) / 40;
    return round1(p.p50Ns + (p.p90Ns - p.p50Ns) * t);
  }
  if (pct <= 99) {
    const t = (pct - 90) / 9;
    return round1(p.p90Ns + (p.p99Ns - p.p90Ns) * t);
  }
  if (pct <= 99.9) {
    const t = (pct - 99) / 0.9;
    return round1(p.p99Ns + (p.p999Ns - p.p99Ns) * t);
  }
  const tTail = Math.min(1, (pct - 99.9) / 0.09);
  return round1(p.p999Ns + (p.p9999Ns - p.p999Ns) * tTail);
}

export function analyzeTickToTrade(req: TickToTradeRequest = {}): TickToTradeAnalysis {
  const loadFactor = Math.min(0.98, Math.max(0.1, req.loadFactor ?? 0.65));
  const ringSize = normalizePowerOfTwo(Math.min(262144, Math.max(1024, Math.trunc(req.ringBufferSize ?? 65536))));
  const zeroAlloc = req.zeroAllocPool ?? true;
  const payloadBytes = Math.min(1500, Math.max(32, Math.trunc(req.payloadBytes ?? 128)));

  const wireExtraNs = Math.max(0, payloadBytes - 128) * 0.8;
  const loadScaleKernel = 1 + Math.max(0, loadFactor - 0.65) * 0.85;
  const loadScaleBypass = 1 + Math.max(0, loadFactor - 0.65) * 0.28;
  const loadScaleFpga = 1 + Math.max(0, loadFactor - 0.65) * 0.04;
  const gcPenaltyP999 = zeroAlloc ? 0 : 42000;

  const kernelStages = buildStages([
    ["NIC PHY/MAC RX", "HARDWARE", 320 + wireExtraNs, 410 + wireExtraNs],
    ["Linux IRQ + SoftIRQ + sk_buff", "KERNEL", 4200 * loadScaleKernel, 14800 * loadScaleKernel],
    ["Kernel TCP/IP Stack + Epoll", "KERNEL", 5850 * loadScaleKernel, 22400 * loadScaleKernel],
    ["User-Space Context Switch", "OS_SCHED", 1950 * loadScaleKernel, 8900 * loadScaleKernel],
    ["FIX/ITCH Parse + Disruptor Ring", "DISRUPTOR", 1480, 2900 + (zeroAlloc ? 0 : 9500)],
    ["L3 Price-Time Matching Core", "ENGINE", 920, 1750 + (zeroAlloc ? 0 : 12000)],
    ["LULD + STP Pre-Trade Risk", "RISK", 580, 1040],
    ["Kernel Socket TX + NIC DMA", "KERNEL", 3100 * loadScaleKernel, 11200 * loadScaleKernel],
  ]);

  const bypassStages = buildStages([
    ["Solarflare X2522 PHY/MAC RX", "HARDWARE", 240 + wireExtraNs * 0.6, 270 + wireExtraNs * 0.6],
    ["OpenOnload / ef_vi Poll DMA", "BYPASS", 310 * loadScaleBypass, 490 * loadScaleBypass],
    ["Zero-Copy ITCH/FIX Decode", "USER_NET", 180, 260],
    ["LMAX Disruptor Cache-Line Ring", "DISRUPTOR", 210 * loadScaleBypass, 380 * loadScaleBypass + (zeroAlloc ? 0 : 4200)],
    ["Lock-Free L3 Matching Core", "ENGINE", 490, 810 + (zeroAlloc ? 0 : 8800)],
    ["Inline LULD/STP Risk Gate", "RISK", 140, 210],
    ["ef_vi CTPIO Cut-Through TX", "BYPASS", 330 * loadScaleBypass, 520 * loadScaleBypass],
  ]);

  const fpgaStages = buildStages([
    ["SFP28 Ultra-Low-Latency SerDes", "FPGA_PHY", 85 + wireExtraNs * 0.25, 88 + wireExtraNs * 0.25],
    ["Hard-MAC + RTL ITCH Parser", "FPGA_RTL", 65, 68],
    ["BRAM Lock-Free L3 Book Pipeline", "FPGA_CORE", 115 * loadScaleFpga, 126 * loadScaleFpga],
    ["Parallel Hardware LULD/Risk Gate", "FPGA_RISK", 45, 48],
    ["Cut-Through TX Injector + PHY", "FPGA_PHY", 110, 118],
  ]);

  const kernelP50 = round1(kernelStages.reduce((a, b) => a + b.p50Ns, 0));
  const bypassP50 = round1(bypassStages.reduce((a, b) => a + b.p50Ns, 0));
  const fpgaP50 = round1(fpgaStages.reduce((a, b) => a + b.p50Ns, 0));

  const kernelProfile = buildProfile(
    "KERNEL_TCP",
    "Kernel TCP (Linux Epoll)",
    kernelP50,
    kernelStages,
    1.85,
    3.45,
    7.2 + (zeroAlloc ? 0 : 2.3),
    12.8 + (zeroAlloc ? 0 : 4.1),
    1
  );
  const bypassProfile = buildProfile(
    "SOLARFLARE_BYPASS",
    "Solarflare Kernel-Bypass (ef_vi + Disruptor)",
    bypassP50,
    bypassStages,
    1.24,
    1.56,
    2.35 + (zeroAlloc ? 0 : 5.2),
    3.4 + (zeroAlloc ? 0 : 9.4),
    kernelP50 / bypassP50
  );
  const fpgaProfile = buildProfile(
    "FPGA_HARDWARE",
    "FPGA Hardware Pipeline (RTL + BRAM)",
    fpgaP50,
    fpgaStages,
    1.03,
    1.07,
    1.12,
    1.19,
    kernelP50 / fpgaP50
  );

  const cdfCurve: LatencyCdfPoint[] = CDF_PERCENTILES.map((pct) => ({
    percentile: pct,
    kernelTcpNs: interpolatePercentile(kernelProfile, pct),
    solarflareBypassNs: interpolatePercentile(bypassProfile, pct),
    fpgaHardwareNs: interpolatePercentile(fpgaProfile, pct),
  }));

  return {
    engineVersion: ENGINE_VERSION,
    disruptor: {
      ringSizeSlots: ringSize,
      cacheLineBytes: 64,
      slotStrideBytes: 128,
      falseSharingEliminated: true,
      zeroAllocHotPath: zeroAlloc,
      estimatedGcPauseP999Ns: gcPenaltyP999,
      loadFactor: round2(loadFactor),
    },
    profiles: [kernelProfile, bypassProfile, fpgaProfile],
    cdfCurve,
    bypassVsKernelSpeedup: round2(kernelP50 / bypassP50),
    fpgaVsKernelSpeedup: round2(kernelP50 / fpgaP50),
    fpgaVsBypassSpeedup: round2(bypassP50 / fpgaP50),
  };
}
