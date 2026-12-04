import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  clampFrameDelta,
  createFpsWindow,
  expDampAlpha,
  isEditableTarget,
  recordFpsFrame,
  resolveStudioShortcut,
  shouldRunRenderLoop,
} from "../utils/studioMotion";

const SRC_DIR = path.resolve(__dirname, "..");

describe("Wave 9 P0 120Hz Timestep Fix, 60 FPS Lifecycle & VIP Shortcuts (Kestrel HFT)", () => {
  it("eliminates hardcoded += 0.016 timestep bug in LiquidityCanyon3D and enforces real clamped dt", () => {
    const sceneCode = fs.readFileSync(path.join(SRC_DIR, "components", "LiquidityCanyon3D.tsx"), "utf8");
    expect(sceneCode).not.toMatch(/\+=\s*0\.016\b/);
    expect(sceneCode).toContain("visibilitychange");
    expect(sceneCode).toContain("document.hidden");
    expect(sceneCode).toContain("IntersectionObserver");
    expect(sceneCode).toContain("prefers-reduced-motion: reduce");
    expect(sceneCode).toContain("Math.exp(");
    expect(sceneCode).toContain("0.05");
  });

  it("produces identical 1-second simulation advance on 60Hz and 120Hz displays", () => {
    let t60 = 0;
    let last60: number | null = 0;
    for (let i = 1; i <= 60; i++) {
      const now = (i * 1000) / 60;
      t60 += clampFrameDelta(now, last60, 0.05);
      last60 = now;
    }

    let t120 = 0;
    let last120: number | null = 0;
    for (let i = 1; i <= 120; i++) {
      const now = (i * 1000) / 120;
      t120 += clampFrameDelta(now, last120, 0.05);
      last120 = now;
    }

    expect(t60).toBeCloseTo(1.0, 5);
    expect(t120).toBeCloseTo(1.0, 5);
    expect(Math.abs(t60 - t120)).toBeLessThan(1e-5);
  });

  it("clamps long tab-resume spikes to 0.05s and resets cleanly after pause", () => {
    expect(clampFrameDelta(4200, null)).toBe(0);
    expect(clampFrameDelta(10_000, 1000, 0.05)).toBe(0.05);
    expect(clampFrameDelta(990, 1000, 0.05)).toBe(0);
  });

  it("keeps exponential camera damping invariant across 60Hz and 120Hz", () => {
    let pos60 = 0;
    for (let i = 0; i < 60; i++) pos60 += (10 - pos60) * expDampAlpha(5.2, 1 / 60);
    let pos120 = 0;
    for (let i = 0; i < 120; i++) pos120 += (10 - pos120) * expDampAlpha(5.2, 1 / 120);
    expect(Math.abs(pos60 - pos120)).toBeLessThan(1e-5);
  });

  it("pauses rAF loop when hidden, off-screen, paused, or reduced-motion and throttles FPS pill to 500ms", () => {
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: false, reducedMotion: false })).toBe(true);
    expect(shouldRunRenderLoop({ hidden: true, inViewport: true, userPaused: false, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: false, userPaused: false, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: true, reducedMotion: false })).toBe(false);
    expect(shouldRunRenderLoop({ hidden: false, inViewport: true, userPaused: false, reducedMotion: true })).toBe(false);

    const win = createFpsWindow(0);
    for (let i = 1; i <= 59; i++) {
      expect(recordFpsFrame(win, i * 8.3333, 500)).toBeNull();
    }
    expect(recordFpsFrame(win, 500, 500)).toBe("120 FPS | 8.3 ms");
  });

  it("routes VIP shortcuts (1-4, Space, R, L, ?) while ignoring editable inputs and enforces CSS smoothness", () => {
    expect(resolveStudioShortcut({ key: "1", target: null }, 4)).toEqual({ type: "tab", index: 0 });
    expect(resolveStudioShortcut({ key: "4", target: null }, 4)).toEqual({ type: "tab", index: 3 });
    expect(resolveStudioShortcut({ key: "5", target: null }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: " ", code: "Space", target: null }, 4)).toEqual({ type: "togglePlay" });
    expect(resolveStudioShortcut({ key: "R", target: null }, 4)).toEqual({ type: "resetCamera" });
    expect(resolveStudioShortcut({ key: "l", target: null }, 4)).toEqual({ type: "toggleLocale" });
    expect(resolveStudioShortcut({ key: "?", target: null }, 4)).toEqual({ type: "toggleHelp" });
    expect(resolveStudioShortcut({ key: "Escape", target: null }, 4)).toEqual({ type: "closeHelp" });

    expect(isEditableTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(resolveStudioShortcut({ key: " ", target: { tagName: "TEXTAREA" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: "r", target: { tagName: "SELECT" } as unknown as EventTarget }, 4)).toBeNull();
    expect(resolveStudioShortcut({ key: "l", target: { isContentEditable: true } as unknown as EventTarget }, 4)).toBeNull();

    const css = fs.readFileSync(path.join(SRC_DIR, "index.css"), "utf8");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain("content-visibility: auto");
    expect(css).toContain("overscroll-behavior: contain");
    expect(css).toContain("cubic-bezier(0.22, 1, 0.36, 1)");
  });
});
