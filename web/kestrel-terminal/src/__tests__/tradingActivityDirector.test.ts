import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  TRADING_ACTIVITY_PHASES,
  advanceTradingDirector,
  computeChoreographyTargets,
  createTradingDirectorState,
  getNextTradingPhase,
  getTradingPhaseDescriptor,
  selectTradingPhase,
  toggleTradingAutoCycle,
} from "../engines/tradingActivityDirector";

const SRC_DIR = path.resolve(__dirname, "..");

describe("Wave 18 Trading Activity Director & Living World Choreography", () => {
  it("defines all 4 bilingual HFT activity phases in deterministic order", () => {
    expect(TRADING_ACTIVITY_PHASES.map((p) => p.id)).toEqual([
      "market-make",
      "sweep-burst",
      "kill-switch",
      "spread-tight",
    ]);

    expect(getTradingPhaseDescriptor("market-make").enLabel).toBe("Market Make");
    expect(getTradingPhaseDescriptor("market-make").viLabel).toBe("Tạo Lập Thanh Khoản");
    expect(getTradingPhaseDescriptor("sweep-burst").enLabel).toBe("Sweep Burst");
    expect(getTradingPhaseDescriptor("sweep-burst").viLabel).toBe("Quét Lệnh Tốc Độ Cao");
    expect(getTradingPhaseDescriptor("kill-switch").enLabel).toBe("Kill-Switch");
    expect(getTradingPhaseDescriptor("kill-switch").viLabel).toBe("Kích Hoạt Cầu Dao Rủi Ro");
    expect(getTradingPhaseDescriptor("spread-tight").enLabel).toBe("Spread Tight");
    expect(getTradingPhaseDescriptor("spread-tight").viLabel).toBe("Khóa Spread 0.1 bps");
  });

  it("handles manual phase selection and Auto-Cycle toggling cleanly", () => {
    const initial = createTradingDirectorState();
    expect(initial.phase).toBe("market-make");
    expect(initial.autoCycle).toBe(true);
    expect(initial.manualOverrides).toBe(0);

    const selected = selectTradingPhase(initial, "sweep-burst");
    expect(selected.phase).toBe("sweep-burst");
    expect(selected.phaseElapsedSec).toBe(0);
    expect(selected.autoCycle).toBe(false);
    expect(selected.manualOverrides).toBe(1);

    const resumed = toggleTradingAutoCycle(selected);
    expect(resumed.autoCycle).toBe(true);
    expect(resumed.phase).toBe("sweep-burst");

    const paused = toggleTradingAutoCycle(resumed);
    expect(paused.autoCycle).toBe(false);
  });

  it("clamps dt <= 0.05s and auto-cycles deterministically across all 4 phases", () => {
    let state = createTradingDirectorState("market-make", true);

    // Negative / NaN / zero dt are safely ignored
    expect(advanceTradingDirector(state, -1)).toBe(state);
    expect(advanceTradingDirector(state, 0)).toBe(state);
    expect(advanceTradingDirector(state, Number.NaN)).toBe(state);

    // A massive 10s tab-resume spike is clamped to 0.05s (never skips phases!)
    const spiked = advanceTradingDirector(state, 10);
    expect(spiked.phase).toBe("market-make");
    expect(spiked.phaseElapsedSec).toBeCloseTo(0.05, 6);

    // Step across all 4 phases with 0.05s ticks and verify full cycle + cycleCount wrap
    const visited: string[] = [state.phase];
    const totalDuration = TRADING_ACTIVITY_PHASES.reduce((acc, p) => acc + p.durationSec, 0);
    const totalSteps = Math.ceil((totalDuration + 0.2) / 0.05);

    for (let i = 0; i < totalSteps; i++) {
      const next = advanceTradingDirector(state, 0.05);
      if (next.phase !== state.phase) {
        visited.push(next.phase);
      }
      state = next;
    }

    expect(visited).toEqual([
      "market-make",
      "sweep-burst",
      "kill-switch",
      "spread-tight",
      "market-make",
    ]);
    expect(state.cycleCount).toBe(1);
    expect(getNextTradingPhase("spread-tight")).toBe("market-make");
  });

  it("holds current phase indefinitely when autoCycle is disabled", () => {
    let state = selectTradingPhase(createTradingDirectorState(), "kill-switch", false);
    for (let i = 0; i < 400; i++) {
      state = advanceTradingDirector(state, 0.05);
    }
    expect(state.phase).toBe("kill-switch");
    expect(state.cycleCount).toBe(0);
    expect(state.phaseElapsedSec).toBeCloseTo(20.0, 4);
  });

  it("computes distinct choreography targets per phase and harmonizes live LULD halt", () => {
    const mm = computeChoreographyTargets("market-make", false);
    const sweep = computeChoreographyTargets("sweep-burst", false);
    const kill = computeChoreographyTargets("kill-switch", false);
    const tight = computeChoreographyTargets("spread-tight", false);
    const luldOverride = computeChoreographyTargets("market-make", true);

    expect(sweep.projectileSpeed).toBeGreaterThan(mm.projectileSpeed * 2);
    expect(sweep.fillRingIntensity).toBe(1.0);
    expect(sweep.trader.leanForwardRad).toBeGreaterThan(mm.trader.leanForwardRad);
    expect(sweep.trader.typingFreqHz).toBeGreaterThan(mm.trader.typingFreqHz);

    expect(kill.killSwitchShieldActive).toBe(true);
    expect(kill.rogueSweepActive).toBe(true);
    expect(kill.trader.killSwitchReach).toBe(1.0);

    expect(tight.spreadCrownActive).toBe(true);
    expect(tight.trader.approveNodAmpRad).toBeGreaterThan(0.08);
    expect(tight.accentHex).toBe(0x10b981);

    // Live matching engine LULD HALTED always engages Kill-Switch choreography
    expect(luldOverride.phase).toBe("kill-switch");
    expect(luldOverride.killSwitchShieldActive).toBe(true);
    expect(luldOverride.rogueSweepActive).toBe(true);
  });

  it("enforces zero PointLights and safe back-tilted hair craft in livingTradingDeskActors.ts", () => {
    const actorsCode = fs.readFileSync(
      path.join(SRC_DIR, "graphics", "livingTradingDeskActors.ts"),
      "utf8"
    );
    expect(actorsCode).not.toContain("PointLight(");
    expect(actorsCode).not.toContain("new THREE.PointLight");
    expect(actorsCode).toContain("Math.PI * 0.46");
    expect(actorsCode).toContain("hairCrown.rotation.x = -0.64");
    expect(actorsCode).toContain("hairCrown.position.set(0, 0.038, -0.088)");
  });
});
