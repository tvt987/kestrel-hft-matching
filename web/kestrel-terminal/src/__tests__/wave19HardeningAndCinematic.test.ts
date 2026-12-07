import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import {
  KestrelAudioFoley,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type GainNodeLike,
  type OscillatorNodeLike,
  type StereoPannerNodeLike,
} from "../engines/kestrelAudioFoley";
import {
  KESTREL_GUIDED_TOUR_STOPS,
  advanceGuidedTour,
  cancelGuidedTour,
  createGuidedTourState,
  evaluateGuidedTourPose,
  jumpToGuidedTourStop,
  shortestAngleDelta,
  smoothstepC2,
  startGuidedTour,
  type MutableVec3Tuple,
} from "../engines/kestrelGuidedTour";
import {
  isSoftwareOrIntegratedGpu,
  resolveShadowConfig,
  shouldEnableLazyBloom,
} from "../graphics/canyonStageRuntime";

const TERMINAL_ROOT = path.resolve(__dirname, "..", "..");
const SRC_DIR = path.join(TERMINAL_ROOT, "src");

function createMockAudioContext() {
  let state: "running" | "suspended" | "closed" = "running";
  let oscCount = 0;
  let bufferSourceCount = 0;
  let suspendCalls = 0;
  let resumeCalls = 0;
  let closeCalls = 0;

  const makeParam = (initial = 0): AudioParamLike => ({
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    cancelScheduledValues: vi.fn(),
  });
  let param: AudioParamLike;
  const freshParam = (initial = 0): AudioParamLike => {
    param = makeParam(initial);
    return param;
  };

  const ctx: AudioContextLike = {
    currentTime: 1.0,
    sampleRate: 44100,
    get state() {
      return state;
    },
    destination: {
      connect: vi.fn(),
      disconnect: vi.fn(),
    },
    createGain(): GainNodeLike {
      return {
        gain: freshParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
    createOscillator(): OscillatorNodeLike {
      oscCount += 1;
      return {
        type: "sine",
        frequency: freshParam(440),
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
    },
    createBiquadFilter(): BiquadFilterNodeLike {
      return {
        type: "lowpass",
        frequency: freshParam(350),
        Q: freshParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
    createBuffer(_ch: number, length: number): AudioBufferLike {
      const buf = new Float32Array(length);
      return {
        getChannelData: () => buf,
      };
    },
    createBufferSource(): AudioBufferSourceNodeLike {
      bufferSourceCount += 1;
      return {
        buffer: null,
        loop: false,
        onended: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
    },
    createStereoPanner(): StereoPannerNodeLike {
      return {
        pan: freshParam(0),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
    resume: vi.fn(() => {
      resumeCalls += 1;
      if (state === "suspended") state = "running";
    }),
    suspend: vi.fn(() => {
      suspendCalls += 1;
      if (state === "running") state = "suspended";
    }),
    close: vi.fn(() => {
      closeCalls += 1;
      state = "closed";
    }),
  };

  return {
    ctx,
    stats: () => ({ state, oscCount, bufferSourceCount, suspendCalls, resumeCalls, closeCalls }),
  };
}

describe("Wave 19G Zero-Lag Bundle Hygiene, Shadow Downscaling, Lazy Bloom & React INP", () => {
  it("excludes lazy docs, deep workbench, and postprocessing chunks from Vite modulePreload and keeps preload-helper in vendor-react", () => {
    const viteCfg = fs.readFileSync(path.join(TERMINAL_ROOT, "vite.config.ts"), "utf8");
    expect(viteCfg).toContain("modulePreload");
    expect(viteCfg).toContain("resolveDependencies");
    expect(viteCfg).toContain("ProjectDocsDrawer");
    expect(viteCfg).toContain("workbench-deep");
    expect(viteCfg).toContain("three-postprocessing");
    expect(viteCfg).toContain("vite/preload-helper");
    expect(viteCfg).toMatch(/vite\/preload-helper[\s\S]{0,260}return\s+"vendor-react"/);
  });

  it("clamps shadow maps to <= 1024 on discrete GPU and 512 BasicShadowMap on SwiftShader with lazy bloom bypass", () => {
    const highCfg = resolveShadowConfig("high-gpu");
    const swCfg = resolveShadowConfig("balanced-swiftshader");

    expect(highCfg.mapSize).toBeLessThanOrEqual(1024);
    expect(highCfg.mapSize).toBe(1024);
    expect(highCfg.type).toBe(THREE.PCFSoftShadowMap);

    expect(swCfg.mapSize).toBe(512);
    expect(swCfg.type).toBe(THREE.BasicShadowMap);
    expect(swCfg.autoUpdate).toBe(false);

    expect(isSoftwareOrIntegratedGpu("Google SwiftShader", "Google Inc.")).toBe(true);
    expect(isSoftwareOrIntegratedGpu("ANGLE (Intel, Intel(R) UHD Graphics 630)")).toBe(true);
    expect(isSoftwareOrIntegratedGpu("ANGLE (NVIDIA, NVIDIA GeForce RTX 4080)")).toBe(false);

    expect(shouldEnableLazyBloom("balanced-swiftshader", "Google SwiftShader")).toBe(false);
    expect(shouldEnableLazyBloom("high-gpu", "Intel(R) Iris(R) Xe Graphics")).toBe(false);
    expect(shouldEnableLazyBloom("high-gpu", "NVIDIA GeForce RTX 4080")).toBe(true);

    const runtimeCode = fs.readFileSync(
      path.join(SRC_DIR, "graphics", "canyonStageRuntime.ts"),
      "utf8"
    );
    const canyonCode = fs.readFileSync(
      path.join(SRC_DIR, "components", "LiquidityCanyon3D.tsx"),
      "utf8"
    );

    expect(runtimeCode).not.toContain("2048");
    expect(canyonCode).not.toContain("2048");
    expect(runtimeCode).not.toMatch(/import\s*\{[^}]*(EffectComposer|UnrealBloomPass|OutputPass)/);
    expect(canyonCode).not.toMatch(/import\s*\{[^}]*(EffectComposer|UnrealBloomPass|OutputPass)/);
    expect(runtimeCode).toContain('import("./canyonPostprocessing")');
  });

  it("wraps non-urgent React L3 orderbook, HDR histogram, latency, and stress computations in useDeferredValue + startTransition", () => {
    const targets = [
      path.join(SRC_DIR, "App.tsx"),
      path.join(SRC_DIR, "components", "DeepWorkbench.tsx"),
      path.join(SRC_DIR, "components", "LatencyTab.tsx"),
      path.join(SRC_DIR, "components", "StressLuldTab.tsx"),
      path.join(SRC_DIR, "components", "ProtocolAuditTab.tsx"),
    ];
    for (const file of targets) {
      const code = fs.readFileSync(file, "utf8");
      expect(code, `${file} missing useDeferredValue`).toContain("useDeferredValue");
      expect(code, `${file} missing startTransition`).toContain("startTransition");
    }
  });
});

describe("Wave 19G 4-Stop Guided Cinematic Camera Tour (C2 Smoothstep + Spherical Glides)", () => {
  it("satisfies C2 quintic smoothstep boundary & smoothness invariants and shortest-arc azimuth wrap", () => {
    expect(smoothstepC2(-0.5)).toBe(0);
    expect(smoothstepC2(0)).toBe(0);
    expect(smoothstepC2(0.5)).toBeCloseTo(0.5, 6);
    expect(smoothstepC2(1)).toBe(1);
    expect(smoothstepC2(1.8)).toBe(1);

    // Zero first derivative near boundaries (f(eps) ~ O(eps^3))
    const eps = 1e-3;
    expect(smoothstepC2(eps) / eps).toBeLessThan(1e-4);
    expect((1 - smoothstepC2(1 - eps)) / eps).toBeLessThan(1e-4);

    // Shortest angle wrap across +/-PI seam
    const delta = shortestAngleDelta(Math.PI - 0.1, -Math.PI + 0.1);
    expect(delta).toBeCloseTo(0.2, 5);
  });

  it("cycles smoothly across all 4 bilingual viewpoints, clamps dt <= 0.05s, and cancels gracefully", () => {
    expect(KESTREL_GUIDED_TOUR_STOPS.map((s) => s.id)).toEqual([
      "fpga-matching-bridge",
      "liquidity-canyon",
      "fpga-core",
      "floor-overview",
    ]);
    expect(KESTREL_GUIDED_TOUR_STOPS[0].enTitle).toContain("420ns FPGA Bridge");
    expect(KESTREL_GUIDED_TOUR_STOPS[0].viTitle).toContain("FPGA 420ns");
    for (const stop of KESTREL_GUIDED_TOUR_STOPS) {
      expect(stop.enTitle.toLowerCase()).not.toContain("trader");
      expect(stop.viTitle.toLowerCase()).not.toContain("giao dịch viên");
    }

    const idle = createGuidedTourState();
    expect(idle.active).toBe(false);
    expect(advanceGuidedTour(idle, 0.05)).toBe(idle);

    let state = startGuidedTour([0.42, 6.72, 13.7], [0.0, 1.55, -0.3], 0);
    expect(state.active).toBe(true);
    expect(state.stopIndex).toBe(0);
    expect(state.mode).toBe("transition");

    // Tab resume spike (12s) must clamp to 0.05s
    const spiked = advanceGuidedTour(state, 12.0);
    expect(spiked.mode).toBe("transition");
    expect(spiked.modeElapsedSec).toBeCloseTo(0.05, 6);

    // Reusable output tuples avoid heap allocations
    const outPos: MutableVec3Tuple = [0, 0, 0];
    const outLook: MutableVec3Tuple = [0, 0, 0];
    const pose0 = evaluateGuidedTourPose(state, 0, outPos, outLook);
    expect(pose0.pos).toBe(outPos);
    expect(pose0.look).toBe(outLook);
    expect(pose0.pos[0]).toBeCloseTo(0.42, 2);
    expect(pose0.pos[2]).toBeCloseTo(13.7, 2);

    // Advance across all 4 stops and verify wrap-around
    const visited: number[] = [state.stopIndex];
    for (let i = 0; i < 620; i++) {
      const next = advanceGuidedTour(state, 0.05);
      if (next.stopIndex !== state.stopIndex) {
        visited.push(next.stopIndex);
      }
      state = next;
    }
    expect(visited.slice(0, 5)).toEqual([0, 1, 2, 3, 0]);
    expect(state.completedLoops).toBeGreaterThanOrEqual(1);

    // Direct jump & graceful cancel
    const jumped = jumpToGuidedTourStop(state, 2, [0, 4, 8], [0, 1, 0]);
    expect(jumped.active).toBe(true);
    expect(jumped.stopIndex).toBe(2);
    expect(jumped.mode).toBe("transition");

    const cancelled = cancelGuidedTour(jumped);
    expect(cancelled.active).toBe(false);
    expect(advanceGuidedTour(cancelled, 0.05)).toBe(cancelled);
  });
});

describe("Wave 19G Opt-In Procedural Web Audio HFT Foley Synthesizer", () => {
  it("stays strictly muted by default with ZERO AudioContext created until explicit user opt-in", () => {
    const factory = vi.fn(() => createMockAudioContext().ctx);
    const foley = new KestrelAudioFoley({
      createAudioContext: factory,
      attachGlobalListeners: false,
    });

    expect(foley.isEnabled()).toBe(false);
    expect(foley.isAudible()).toBe(false);
    expect(foley.getSnapshot().contextCreated).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    // Ticking, phase transitions, and sweep pulses while muted NEVER create an AudioContext
    foley.tick(0.05, {
      phase: "sweep-burst",
      luldHalted: false,
      throughputNorm: 0.9,
      sweepBurst: 1.0,
    });
    foley.notifyPhaseTransition("kill-switch", true);
    foley.triggerSweepPulse(1.0);
    expect(factory).not.toHaveBeenCalled();

    foley.dispose();
  });

  it("synthesizes colocation bed, throughput-modulated clicks, sweep pulse, phase chimes, and auto-silences on pause/hidden/docs/dispose", () => {
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);
    const foley = new KestrelAudioFoley({
      createAudioContext: factory,
      attachGlobalListeners: false,
    });

    expect(foley.setEnabled(true)).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(foley.isAudible()).toBe(true);
    expect(mock.stats().bufferSourceCount).toBe(1); // Colocation cage airflow bed

    const oscBeforeTicks = mock.stats().oscCount;
    for (let i = 0; i < 12; i++) {
      foley.tick(0.05, {
        phase: "sweep-burst",
        luldHalted: false,
        throughputNorm: 0.95,
        sweepBurst: 0.9,
      });
    }
    expect(mock.stats().oscCount).toBeGreaterThan(oscBeforeTicks);

    // Phase transition chimes & sweep pulse
    const oscBeforeChimes = mock.stats().oscCount;
    foley.notifyPhaseTransition("kill-switch", true);
    foley.notifyPhaseTransition("spread-tight", false);
    foley.notifyPhaseTransition("sweep-burst", false);
    foley.triggerSweepPulse(0.8);
    expect(mock.stats().oscCount).toBeGreaterThan(oscBeforeChimes + 6);

    // Auto-silences immediately on external bg pause (tvt:pause-bg-webgl), hidden tab, docs open, user pause
    foley.setExternalBgPaused(true);
    expect(foley.isAudible()).toBe(false);
    expect(mock.stats().suspendCalls).toBeGreaterThanOrEqual(1);

    foley.setExternalBgPaused(false);
    expect(foley.isAudible()).toBe(true);
    expect(mock.stats().resumeCalls).toBeGreaterThanOrEqual(1);

    foley.setDocumentHidden(true);
    expect(foley.isAudible()).toBe(false);
    foley.setDocumentHidden(false);
    expect(foley.isAudible()).toBe(true);

    foley.setDocsOpen(true);
    expect(foley.isAudible()).toBe(false);
    foley.setDocsOpen(false);
    expect(foley.isAudible()).toBe(true);

    foley.setUserPaused(true);
    expect(foley.isAudible()).toBe(false);
    foley.setUserPaused(false);
    expect(foley.isAudible()).toBe(true);

    // Dispose cleans up context and prevents re-enabling
    foley.dispose();
    expect(foley.getSnapshot().disposed).toBe(true);
    expect(mock.stats().closeCalls).toBe(1);
    expect(foley.setEnabled(true)).toBe(false);
  });

  it("falls back safely as a no-op when AudioContext is unavailable or throws", () => {
    const foleyNull = new KestrelAudioFoley({
      createAudioContext: () => null,
      attachGlobalListeners: false,
    });
    expect(foleyNull.setEnabled(true)).toBe(false);
    expect(foleyNull.isAudible()).toBe(false);
    expect(() => {
      foleyNull.tick(0.05, {
        phase: "market-make",
        luldHalted: false,
        throughputNorm: 0.5,
        sweepBurst: 0.2,
      });
      foleyNull.notifyPhaseTransition("spread-tight", false);
      foleyNull.triggerSweepPulse(1.0);
      foleyNull.dispose();
    }).not.toThrow();
  });
});
