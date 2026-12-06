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
    enTelemetry: "SPREAD 0.4 bps · DUAL FLOW",
    viTelemetry: "CHÊNH 0.4 bps · CÂN BẰNG",
  },
  {
    id: "sweep-burst",
    index: 1,
    durationSec: 6.5,
    accent: "gold",
    accentHex: 0xfbbf24,
    enLabel: "Sweep Burst",
    viLabel: "Quét Lệnh Tốc Độ Cao",
    enTelemetry: "1.8M OPS/S · FILL RINGS",
    viTelemetry: "1.8M LỆNH/S · SÓNG KHỚP",
  },
  {
    id: "kill-switch",
    index: 2,
    durationSec: 6.5,
    accent: "amber",
    accentHex: 0xf59e0b,
    enLabel: "Kill-Switch",
    viLabel: "Kích Hoạt Cầu Dao Rủi Ro",
    enTelemetry: "FPGA CLAMP · ROGUE BLOCKED",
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
    enTelemetry: "0.1 bps LOCKED · 420ns OK",
    viTelemetry: "KHÓA 0.1 bps · 420ns CHUẨN",
  },
];

export interface TradingActivityDirectorState {
  readonly phase: TradingActivityPhaseId;
  readonly phaseElapsedSec: number;
  readonly autoCycle: boolean;
  readonly cycleCount: number;
  readonly manualOverrides: number;
}

export interface TraderPostureTargets {
  readonly leanForwardRad: number;
  readonly typingFreqHz: number;
  readonly typingAmp: number;
  readonly killSwitchReach: number;
  readonly approveNodAmpRad: number;
  readonly gazeScanSpeed: number;
  readonly headTurnBiasRad: number;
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
  readonly trader: TraderPostureTargets;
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
      trader: {
        leanForwardRad: 0.19,
        typingFreqHz: 9.2,
        typingAmp: 0.085,
        killSwitchReach: 0.0,
        approveNodAmpRad: 0.03,
        gazeScanSpeed: 1.9,
        headTurnBiasRad: 0.12,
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
      trader: {
        leanForwardRad: 0.11,
        typingFreqHz: 2.0,
        typingAmp: 0.025,
        killSwitchReach: 1.0,
        approveNodAmpRad: 0.015,
        gazeScanSpeed: 0.85,
        headTurnBiasRad: 0.22,
      },
    };
  }

  if (effectivePhase === "spread-tight") {
    return {
      phase: effectivePhase,
      accentHex: 0x10b981,
      projectileSpeed: 1.25,
      rogueSweepActive: false,
      fillRingIntensity: 0.68,
      fillRingSpeed: 1.35,
      killSwitchShieldActive: false,
      spreadCrownActive: true,
      fpgaHaloSpeed: 1.45,
      sweepShaderBoost: 0.45,
      trader: {
        leanForwardRad: -0.02,
        typingFreqHz: 2.8,
        typingAmp: 0.032,
        killSwitchReach: 0.0,
        approveNodAmpRad: 0.115,
        gazeScanSpeed: 0.72,
        headTurnBiasRad: 0.04,
      },
    };
  }

  return {
    phase: "market-make",
    accentHex: 0x22d3ee,
    projectileSpeed: 1.0,
    rogueSweepActive: false,
    fillRingIntensity: 0.52,
    fillRingSpeed: 1.05,
    killSwitchShieldActive: false,
    spreadCrownActive: false,
    fpgaHaloSpeed: 1.0,
    sweepShaderBoost: 0.18,
    trader: {
      leanForwardRad: 0.045,
      typingFreqHz: 4.4,
      typingAmp: 0.045,
      killSwitchReach: 0.0,
      approveNodAmpRad: 0.025,
      gazeScanSpeed: 0.95,
      headTurnBiasRad: 0.08,
    },
  };
}
