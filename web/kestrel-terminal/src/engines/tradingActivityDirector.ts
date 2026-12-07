export type TradingActivityPhaseId =
  | "market-make"
  | "sweep-burst"
  | "kill-switch"
  | "spread-tight";

export type TradingActivityAccent = "emerald" | "gold" | "amber" | "cyan";

export interface TradingActivityPhaseDescriptor {
  readonly id: TradingActivityPhaseId;
  readonly index: number;
  readonly durationSec: number;
  readonly accent: TradingActivityAccent;
  readonly accentHex: number;
  readonly enLabel: string;
  readonly viLabel: string;
  readonly enTelemetry: string;
  readonly viTelemetry: string;
}

export const TRADING_ACTIVITY_PHASES: readonly TradingActivityPhaseDescriptor[] = [
  {
    id: "market-make",
    index: 0,
    durationSec: 7.5,
    accent: "cyan",
    accentHex: 0x22d3ee,
    enLabel: "Market Make",
    viLabel: "Tạo Lập Thanh Khoản",
    enTelemetry: "GANTRY SYNC · 0.4 bps FLOW",
    viTelemetry: "CẦU QUANG ĐỒNG BỘ · 0.4 bps",
  },
  {
    id: "sweep-burst",
    index: 1,
    durationSec: 6.5,
    accent: "gold",
    accentHex: 0xfbbf24,
    enLabel: "Sweep Burst",
    viLabel: "Quét Lệnh Tốc Độ Cao",
    enTelemetry: "DUAL LASER SWEEP · 1.8M OPS/S",
    viTelemetry: "QUÉT LASER ĐÔI · 1.8M LỆNH/S",
  },
  {
    id: "kill-switch",
    index: 2,
    durationSec: 6.5,
    accent: "amber",
    accentHex: 0xf59e0b,
    enLabel: "Kill-Switch",
    viLabel: "Kích Hoạt Cầu Dao Rủi Ro",
    enTelemetry: "FPGA CLAMP · ROGUE DEFLECTED",
    viTelemetry: "CẦU DAO FPGA · CHẶN LỆNH LỖI",
  },
  {
    id: "spread-tight",
    index: 3,
    durationSec: 6.5,
    accent: "emerald",
    accentHex: 0x10b981,
    enLabel: "Spread Tight",
    viLabel: "Khóa Spread 0.1 bps",
    enTelemetry: "0.1 bps LOCKED · ICEBERG SYNC",
    viTelemetry: "KHÓA 0.1 bps · NẠP ICEBERG",
  },
];

export interface TradingActivityDirectorState {
  readonly phase: TradingActivityPhaseId;
  readonly phaseElapsedSec: number;
  readonly autoCycle: boolean;
  readonly cycleCount: number;
  readonly manualOverrides: number;
}

export interface FpgaHardwareTargets {
  readonly carriageSweepFreqHz: number;
  readonly carriageSweepMinX: number;
  readonly carriageSweepMaxX: number;
  readonly gantryZScanAmp: number;
  readonly laserBeamIntensity: number;
  readonly shuttleSpeed: number;
  readonly icebergPistonSpeed: number;
  readonly icebergLiftGain: number;
  readonly clampLockEngaged: number;
}

export interface TradingChoreographyTargets {
  readonly phase: TradingActivityPhaseId;
  readonly accentHex: number;
  readonly projectileSpeed: number;
  readonly rogueSweepActive: boolean;
  readonly fillRingIntensity: number;
  readonly fillRingSpeed: number;
  readonly killSwitchShieldActive: boolean;
  readonly spreadCrownActive: boolean;
  readonly fpgaHaloSpeed: number;
  readonly sweepShaderBoost: number;
  readonly hardware: FpgaHardwareTargets;
}

const PHASE_LOOKUP: Readonly<Record<TradingActivityPhaseId, TradingActivityPhaseDescriptor>> = {
  "market-make": TRADING_ACTIVITY_PHASES[0],
  "sweep-burst": TRADING_ACTIVITY_PHASES[1],
  "kill-switch": TRADING_ACTIVITY_PHASES[2],
  "spread-tight": TRADING_ACTIVITY_PHASES[3],
};

export function getTradingPhaseDescriptor(
  phase: TradingActivityPhaseId
): TradingActivityPhaseDescriptor {
  return PHASE_LOOKUP[phase];
}

export function getNextTradingPhase(phase: TradingActivityPhaseId): TradingActivityPhaseId {
  const current = PHASE_LOOKUP[phase];
  const nextIdx = (current.index + 1) % TRADING_ACTIVITY_PHASES.length;
  return TRADING_ACTIVITY_PHASES[nextIdx].id;
}

export function createTradingDirectorState(
  initialPhase: TradingActivityPhaseId = "market-make",
  autoCycle = true
): TradingActivityDirectorState {
  return {
    phase: initialPhase,
    phaseElapsedSec: 0,
    autoCycle,
    cycleCount: 0,
    manualOverrides: 0,
  };
}

export function selectTradingPhase(
  state: TradingActivityDirectorState,
  phase: TradingActivityPhaseId,
  keepAutoCycle = false
): TradingActivityDirectorState {
  return {
    phase,
    phaseElapsedSec: 0,
    autoCycle: keepAutoCycle ? state.autoCycle : false,
    cycleCount: state.cycleCount,
    manualOverrides: state.manualOverrides + 1,
  };
}

export function toggleTradingAutoCycle(
  state: TradingActivityDirectorState
): TradingActivityDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
    phaseElapsedSec: state.autoCycle ? state.phaseElapsedSec : 0,
  };
}

export function advanceTradingDirector(
  state: TradingActivityDirectorState,
  rawDtSec: number
): TradingActivityDirectorState {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return state;
  }
  const dt = Math.min(0.05, rawDtSec);
  const nextElapsed = state.phaseElapsedSec + dt;
  const descriptor = PHASE_LOOKUP[state.phase];

  if (!state.autoCycle || nextElapsed < descriptor.durationSec) {
    return {
      ...state,
      phaseElapsedSec: nextElapsed,
    };
  }

  const nextPhase = getNextTradingPhase(state.phase);
  const wrapped = nextPhase === TRADING_ACTIVITY_PHASES[0].id;
  return {
    ...state,
    phase: nextPhase,
    phaseElapsedSec: nextElapsed - descriptor.durationSec,
    cycleCount: wrapped ? state.cycleCount + 1 : state.cycleCount,
  };
}

export function computeChoreographyTargets(
  phase: TradingActivityPhaseId,
  luldHalted: boolean
): TradingChoreographyTargets {
  const effectivePhase: TradingActivityPhaseId = luldHalted ? "kill-switch" : phase;

  if (effectivePhase === "sweep-burst") {
    return {
      phase: effectivePhase,
      accentHex: 0xfbbf24,
      projectileSpeed: 2.35,
      rogueSweepActive: false,
      fillRingIntensity: 1.0,
      fillRingSpeed: 2.1,
      killSwitchShieldActive: false,
      spreadCrownActive: false,
      fpgaHaloSpeed: 2.8,
      sweepShaderBoost: 0.92,
      hardware: {
        carriageSweepFreqHz: 1.85,
        carriageSweepMinX: 0.34,
        carriageSweepMaxX: 3.45,
        gantryZScanAmp: 0.58,
        laserBeamIntensity: 1.0,
        shuttleSpeed: 2.35,
        icebergPistonSpeed: 2.25,
        icebergLiftGain: 1.0,
        clampLockEngaged: 0.0,
      },
    };
  }

  if (effectivePhase === "kill-switch") {
    return {
      phase: effectivePhase,
      accentHex: 0xf59e0b,
      projectileSpeed: 1.75,
      rogueSweepActive: true,
      fillRingIntensity: 0.14,
      fillRingSpeed: 0.85,
      killSwitchShieldActive: true,
      spreadCrownActive: false,
      fpgaHaloSpeed: 0.45,
      sweepShaderBoost: 0.35,
      hardware: {
        carriageSweepFreqHz: 0.24,
        carriageSweepMinX: 1.38,
        carriageSweepMaxX: 1.62,
        gantryZScanAmp: 0.06,
        laserBeamIntensity: 0.38,
        shuttleSpeed: 1.75,
        icebergPistonSpeed: 0.22,
        icebergLiftGain: 0.14,
        clampLockEngaged: 1.0,
      },
    };
  }

  if (effectivePhase === "spread-tight") {
    return {
      phase: effectivePhase,
      accentHex: 0x10b981,
      projectileSpeed: 1.25,
      rogueSweepActive: false,
      fillRingIntensity: 0.72,
      fillRingSpeed: 1.38,
      killSwitchShieldActive: false,
      spreadCrownActive: true,
      fpgaHaloSpeed: 1.5,
      sweepShaderBoost: 0.48,
      hardware: {
        carriageSweepFreqHz: 0.46,
        carriageSweepMinX: 0.38,
        carriageSweepMaxX: 0.88,
        gantryZScanAmp: 0.22,
        laserBeamIntensity: 0.88,
        shuttleSpeed: 1.32,
        icebergPistonSpeed: 1.18,
        icebergLiftGain: 0.82,
        clampLockEngaged: 0.0,
      },
    };
  }

  return {
    phase: "market-make",
    accentHex: 0x22d3ee,
    projectileSpeed: 1.0,
    rogueSweepActive: false,
    fillRingIntensity: 0.56,
    fillRingSpeed: 1.08,
    killSwitchShieldActive: false,
    spreadCrownActive: false,
    fpgaHaloSpeed: 1.0,
    sweepShaderBoost: 0.22,
    hardware: {
      carriageSweepFreqHz: 0.72,
      carriageSweepMinX: 0.52,
      carriageSweepMaxX: 2.68,
      gantryZScanAmp: 0.34,
      laserBeamIntensity: 0.68,
      shuttleSpeed: 1.0,
      icebergPistonSpeed: 0.96,
      icebergLiftGain: 0.70,
      clampLockEngaged: 0.0,
    },
  };
}
