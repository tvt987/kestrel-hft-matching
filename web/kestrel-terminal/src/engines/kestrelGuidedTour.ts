import type { TradingActivityPhaseId } from "./tradingActivityDirector";

export type GuidedTourStopId =
  | "quant-desk"
  | "liquidity-canyon"
  | "fpga-core"
  | "floor-overview";

export type Vec3Tuple = readonly [number, number, number];
export type MutableVec3Tuple = [number, number, number];

export interface GuidedTourStopDescriptor {
  readonly id: GuidedTourStopId;
  readonly index: number;
  readonly pos: Vec3Tuple;
  readonly look: Vec3Tuple;
  readonly transitionSec: number;
  readonly dwellSec: number;
  readonly driftAmpRad: number;
  readonly enTitle: string;
  readonly viTitle: string;
  readonly enShort: string;
  readonly viShort: string;
  readonly recommendedPhase: TradingActivityPhaseId;
}

/**
 * 4 bespoke unobstructed cinematic viewpoints across Kestrel HFT's Living World:
 * 01 Quant Execution Trader & 3-Monitor FPGA Desk (rule-of-thirds portrait + canyon behind)
 * 02 Bid/Ask Liquidity Canyon & Central Mid-Price Spread Spine (fill shock rings & icebergs)
 * 03 Matching Engine Core & 420ns FPGA Feed Pipe (Alveo die, gold fins, 8 fiber SerDes arcs)
 * 04 Full Exchange Floor Overview (panoramic establishing vista of desk + canyon + bridge)
 */
export const KESTREL_GUIDED_TOUR_STOPS: readonly GuidedTourStopDescriptor[] = [
  {
    id: "quant-desk",
    index: 0,
    pos: [-1.25, 2.95, 8.15],
    look: [-2.45, 1.35, 2.55],
    transitionSec: 1.75,
    dwellSec: 4.2,
    driftAmpRad: 0.028,
    enTitle: "01 Quant Execution Trader & Orderbook Desk",
    viTitle: "01 Giao Dịch Viên Quant & Bàn Lệnh FPGA",
    enShort: "Quant Desk",
    viShort: "Bàn Quant",
    recommendedPhase: "sweep-burst",
  },
  {
    id: "liquidity-canyon",
    index: 1,
    pos: [0.42, 3.38, 7.65],
    look: [0.0, 1.48, -0.10],
    transitionSec: 1.85,
    dwellSec: 4.2,
    driftAmpRad: 0.036,
    enTitle: "02 Bid/Ask Liquidity Canyon & Mid-Price Spread",
    viTitle: "02 Hẻm Núi Thanh Khoản & Spread Giữa",
    enShort: "Liquidity Canyon",
    viShort: "Hẻm Núi L3",
    recommendedPhase: "market-make",
  },
  {
    id: "fpga-core",
    index: 2,
    pos: [-3.35, 5.18, 4.78],
    look: [0.0, 3.22, -3.65],
    transitionSec: 1.85,
    dwellSec: 4.2,
    driftAmpRad: 0.032,
    enTitle: "03 Matching Engine Core & FPGA Feed Pipe",
    viTitle: "03 Lõi Khớp Lệnh & Ống Quang FPGA 420ns",
    enShort: "FPGA Core",
    viShort: "Lõi FPGA",
    recommendedPhase: "kill-switch",
  },
  {
    id: "floor-overview",
    index: 3,
    pos: [0.78, 6.90, 14.15],
    look: [-0.25, 1.35, -0.20],
    transitionSec: 1.95,
    dwellSec: 4.2,
    driftAmpRad: 0.024,
    enTitle: "04 Full Exchange Floor Overview",
    viTitle: "04 Toàn Cảnh Sàn Giao Dịch CME",
    enShort: "Floor Overview",
    viShort: "Toàn Cảnh",
    recommendedPhase: "spread-tight",
  },
];

export type GuidedTourMode = "transition" | "dwell";

export interface GuidedTourState {
  readonly active: boolean;
  readonly stopIndex: number;
  readonly mode: GuidedTourMode;
  readonly modeElapsedSec: number;
  readonly activeTransitionSec: number;
  readonly fromPos: Vec3Tuple;
  readonly fromLook: Vec3Tuple;
  readonly completedLoops: number;
}

export interface GuidedTourPoseResult {
  readonly pos: MutableVec3Tuple;
  readonly look: MutableVec3Tuple;
  readonly stop: GuidedTourStopDescriptor;
  readonly glideProgress: number;
}

/**
 * Quintic Perlin C2 smoothstep: f(0)=0, f(1)=1, f'(0)=f'(1)=0, f''(0)=f''(1)=0.
 * Eliminates velocity AND acceleration discontinuities at every stop transition.
 */
export function smoothstepC2(rawT: number): number {
  if (!Number.isFinite(rawT) || rawT <= 0) return 0;
  if (rawT >= 1) return 1;
  return rawT * rawT * rawT * (rawT * (rawT * 6 - 15) + 10);
}

/**
 * Shortest-arc signed angular delta in [-PI, PI] for smooth spherical azimuth glides.
 */
export function shortestAngleDelta(fromRad: number, toRad: number): number {
  return Math.atan2(Math.sin(toRad - fromRad), Math.cos(toRad - fromRad));
}

function toSphericalOffset(
  pos: Vec3Tuple,
  target: Vec3Tuple
): { radius: number; theta: number; phi: number } {
  const dx = pos[0] - target[0];
  const dy = pos[1] - target[1];
  const dz = pos[2] - target[2];
  const radius = Math.max(0.25, Math.hypot(dx, dy, dz));
  const theta = Math.atan2(dx, dz);
  const cosPhi = Math.max(-0.995, Math.min(0.995, dy / radius));
  const phi = Math.acos(cosPhi);
  return { radius, theta, phi };
}

export function getGuidedTourStop(index: number): GuidedTourStopDescriptor {
  const len = KESTREL_GUIDED_TOUR_STOPS.length;
  const norm = ((Math.trunc(index) % len) + len) % len;
  return KESTREL_GUIDED_TOUR_STOPS[norm];
}

export function createGuidedTourState(): GuidedTourState {
  const first = KESTREL_GUIDED_TOUR_STOPS[0];
  return {
    active: false,
    stopIndex: 0,
    mode: "dwell",
    modeElapsedSec: 0,
    activeTransitionSec: first.transitionSec,
    fromPos: first.pos,
    fromLook: first.look,
    completedLoops: 0,
  };
}

/**
 * Starts the 4-stop guided tour gliding smoothly from the live camera pose
 * into Stop 01 (with crisp 0.62s opening C2 glide for immediate visual response).
 */
export function startGuidedTour(
  currentPos: Vec3Tuple,
  currentLook: Vec3Tuple,
  startStopIndex = 0
): GuidedTourState {
  const stop = getGuidedTourStop(startStopIndex);
  return {
    active: true,
    stopIndex: stop.index,
    mode: "transition",
    modeElapsedSec: 0,
    activeTransitionSec: 0.62,
    fromPos: [currentPos[0], currentPos[1], currentPos[2]],
    fromLook: [currentLook[0], currentLook[1], currentLook[2]],
    completedLoops: 0,
  };
}

export function jumpToGuidedTourStop(
  state: GuidedTourState,
  targetStopIndex: number,
  currentPos: Vec3Tuple,
  currentLook: Vec3Tuple
): GuidedTourState {
  const stop = getGuidedTourStop(targetStopIndex);
  return {
    active: true,
    stopIndex: stop.index,
    mode: "transition",
    modeElapsedSec: 0,
    activeTransitionSec: 1.05,
    fromPos: [currentPos[0], currentPos[1], currentPos[2]],
    fromLook: [currentLook[0], currentLook[1], currentLook[2]],
    completedLoops: state.completedLoops,
  };
}

export function cancelGuidedTour(state: GuidedTourState): GuidedTourState {
  if (!state.active) return state;
  return {
    ...state,
    active: false,
  };
}

export function advanceGuidedTour(state: GuidedTourState, rawDtSec: number): GuidedTourState {
  if (!state.active || !Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return state;
  }

  const dt = Math.min(0.05, rawDtSec);
  const stop = getGuidedTourStop(state.stopIndex);
  const nextElapsed = state.modeElapsedSec + dt;

  if (state.mode === "transition") {
    const duration = Math.max(0.25, state.activeTransitionSec);
    if (nextElapsed < duration) {
      return {
        ...state,
        modeElapsedSec: nextElapsed,
      };
    }
    return {
      ...state,
      mode: "dwell",
      modeElapsedSec: nextElapsed - duration,
    };
  }

  // Dwell mode
  if (nextElapsed < stop.dwellSec) {
    return {
      ...state,
      modeElapsedSec: nextElapsed,
    };
  }

  // Transition to next stop along 4-stop ring
  const nextIdx = (stop.index + 1) % KESTREL_GUIDED_TOUR_STOPS.length;
  const nextStop = getGuidedTourStop(nextIdx);
  return {
    active: true,
    stopIndex: nextIdx,
    mode: "transition",
    modeElapsedSec: nextElapsed - stop.dwellSec,
    activeTransitionSec: nextStop.transitionSec,
    fromPos: stop.pos,
    fromLook: stop.look,
    completedLoops: nextIdx === 0 ? state.completedLoops + 1 : state.completedLoops,
  };
}

/**
 * Evaluates current spherical + target C2 smoothstep camera pose.
 * Accepts optional pre-allocated output tuples so rAF execution incurs ZERO heap allocations.
 */
export function evaluateGuidedTourPose(
  state: GuidedTourState,
  elapsedSec: number,
  outPos: MutableVec3Tuple = [0, 0, 0],
  outLook: MutableVec3Tuple = [0, 0, 0]
): GuidedTourPoseResult {
  const stop = getGuidedTourStop(state.stopIndex);

  if (state.mode === "transition") {
    const duration = Math.max(0.25, state.activeTransitionSec);
    const rawProgress = Math.max(0, Math.min(1, state.modeElapsedSec / duration));
    const u = smoothstepC2(rawProgress);

    // 1. C2 smoothstep target glide
    outLook[0] = state.fromLook[0] + (stop.look[0] - state.fromLook[0]) * u;
    outLook[1] = state.fromLook[1] + (stop.look[1] - state.fromLook[1]) * u;
    outLook[2] = state.fromLook[2] + (stop.look[2] - state.fromLook[2]) * u;

    // 2. Spherical (radius, azimuth theta, polar phi) interpolation around look target
    const sFrom = toSphericalOffset(state.fromPos, state.fromLook);
    const sTo = toSphericalOffset(stop.pos, stop.look);

    const r = sFrom.radius + (sTo.radius - sFrom.radius) * u;
    const theta = sFrom.theta + shortestAngleDelta(sFrom.theta, sTo.theta) * u;
    const phi = sFrom.phi + (sTo.phi - sFrom.phi) * u;

    const sinPhi = Math.sin(phi);
    outPos[0] = outLook[0] + r * sinPhi * Math.sin(theta);
    outPos[1] = Math.max(1.55, outLook[1] + r * Math.cos(phi));
    outPos[2] = outLook[2] + r * sinPhi * Math.cos(theta);

    return { pos: outPos, look: outLook, stop, glideProgress: u };
  }

  // Dwell mode: hold target cleanly with subtle steadicam spherical drift
  const sStop = toSphericalOffset(stop.pos, stop.look);
  const dwellRatio = Math.min(1, state.modeElapsedSec / Math.max(0.5, stop.dwellSec));
  const sway = Math.sin(elapsedSec * 0.65) * stop.driftAmpRad * Math.sin(dwellRatio * Math.PI);
  const theta = sStop.theta + sway;
  const sinPhi = Math.sin(sStop.phi);

  outLook[0] = stop.look[0];
  outLook[1] = stop.look[1];
  outLook[2] = stop.look[2];

  outPos[0] = outLook[0] + sStop.radius * sinPhi * Math.sin(theta);
  outPos[1] = Math.max(1.55, outLook[1] + sStop.radius * Math.cos(sStop.phi));
  outPos[2] = outLook[2] + sStop.radius * sinPhi * Math.cos(theta);

  return { pos: outPos, look: outLook, stop, glideProgress: 1 };
}
