import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "../engine/sha256";
import { TRANSLATIONS } from "../i18n/translations";

const TERMINAL_ROOT = path.resolve(__dirname, "..", "..");
const SRC_DIR = path.join(TERMINAL_ROOT, "src");

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__") continue;
      out.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  const keys: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    const next = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === "object" && !Array.isArray(v)) {
      keys.push(...flattenKeys(v as Record<string, unknown>, next));
    } else {
      keys.push(next);
    }
  }
  return keys.sort();
}

describe("Security, OWASP CSP, SAST, Wave 11 Hardening & i18n Guards", () => {
  it("verifies pure TS SHA-256 against NIST FIPS 180-4 vectors", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe(
      "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
    );
  });

  it("enforces Strict OWASP CSP meta tag in index.html without unsafe-eval, external CDN, or frame-ancestors", () => {
    const html = fs.readFileSync(path.join(TERMINAL_ROOT, "index.html"), "utf8");
    expect(html).toContain('http-equiv="Content-Security-Policy"');
    expect(html).toContain("script-src 'self'");
    expect(html).toContain("object-src 'none'");
    expect(html).not.toContain("unsafe-eval");
    expect(html).not.toContain("frame-ancestors");
    expect(html).not.toContain("fonts.googleapis.com");
  });

  it("has ZERO SAST dangerous DOM/eval sinks across all production src files", () => {
    const files = collectSourceFiles(SRC_DIR);
    expect(files.length).toBeGreaterThan(8);
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `innerHTML found in ${file}`).not.toMatch(/\.innerHTML\b/);
      expect(content, `dangerouslySetInnerHTML found in ${file}`).not.toContain("dangerouslySetInnerHTML");
      expect(content, `eval() found in ${file}`).not.toMatch(/\beval\s*\(/);
      expect(content, `new Function found in ${file}`).not.toContain("new Function");
    }
  });

  it("contains ZERO UI emojis across production source and index.html", () => {
    const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
    const targets = [...collectSourceFiles(SRC_DIR), path.join(TERMINAL_ROOT, "index.html")];
    for (const file of targets) {
      const content = fs.readFileSync(file, "utf8");
      expect(emojiRe.test(content), `Emoji found in ${file}`).toBe(false);
    }
  });

  it("uses replaceChildren(), preserveDrawingBuffer: false, zero PointLights, and disposes GPU resources", () => {
    const canyonCode = fs.readFileSync(path.join(SRC_DIR, "components", "LiquidityCanyon3D.tsx"), "utf8");
    const runtimeCode = fs.readFileSync(path.join(SRC_DIR, "graphics", "canyonStageRuntime.ts"), "utf8");
    expect(canyonCode).toContain("FallbackCanyonSvg");
    expect(canyonCode).not.toContain("PointLight(");
    expect(runtimeCode).toContain("preserveDrawingBuffer: false");
    expect(runtimeCode).toContain("fenceSync");
    expect(runtimeCode).toContain("replaceChildren(");
    expect(runtimeCode).toContain("renderer.dispose()");
  });

  it("lazy-loads 3D Canyon and single deferred DeepWorkbench via React.lazy + Suspense", () => {
    const appCode = fs.readFileSync(path.join(SRC_DIR, "App.tsx"), "utf8");
    expect(appCode).toContain('lazy(() => import("./components/LiquidityCanyon3D"))');
    expect(appCode).toContain('lazy(() => import("./components/DeepWorkbench"))');
    expect(appCode).toContain("<Suspense");
  });

  it("configures Vite base './', Windows path normalization, and single deferred workbench-deep chunk", () => {
    const viteCfg = fs.readFileSync(path.join(TERMINAL_ROOT, "vite.config.ts"), "utf8");
    expect(viteCfg).toContain('base: "./"');
    expect(viteCfg).toContain('split("\\\\").join("/")');
    expect(viteCfg).toContain('"vendor-three"');
    expect(viteCfg).toContain('"vendor-react"');
    expect(viteCfg).toContain('"workbench-deep"');
  });

  it("enforces Rule 11 zero backdrop-blur and Rule 12 overflow-x: clip without html/body scroll traps", () => {
    const css = fs.readFileSync(path.join(SRC_DIR, "index.css"), "utf8");
    expect(css).toMatch(/\.panel\s*\{[^}]*min-width:\s*0;/s);
    expect(css).toMatch(/\.panel\s*\{[^}]*max-width:\s*100%;/s);
    expect(css).not.toMatch(/grid-template-columns:\s*1fr\s*;/);
    expect(css).not.toContain("backdrop-filter");
    expect(css).toContain("overflow-x: clip");
  });

  it("maintains 100% key parity between EN and VI bilingual translation bundles", () => {
    const enKeys = flattenKeys(TRANSLATIONS.en as unknown as Record<string, unknown>);
    const viKeys = flattenKeys(TRANSLATIONS.vi as unknown as Record<string, unknown>);
    expect(enKeys).toEqual(viKeys);
    expect(enKeys.length).toBeGreaterThan(95);
  });

  it("contains authentic Vietnamese translations across all workbench modules", () => {
    expect(TRANSLATIONS.vi.tabs.t01).toContain("PHỔ ĐỘ TRỄ HDR");
    expect(TRANSLATIONS.vi.tabs.t02).toContain("THÁC ĐỘ TRỄ");
    expect(TRANSLATIONS.vi.tabs.t03).toContain("NGẮT MẠCH");
    expect(TRANSLATIONS.vi.tabs.t04).toContain("GIẢI MÃ");
  });
});
