import { describe, expect, it } from "vitest";
import { PROJECT_DOCS } from "../ProjectDocsDrawer";

const FORBIDDEN_EMOJI_OR_DINGBAT_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const FORBIDDEN_HTML_INJECTION_RE =
  /<\s*(script|iframe|object|embed|style|svg)\b|\bon(error|load|click|mouseover)\s*=|javascript:/i;

describe("Wave 18 Project Documentation Dossier (Browser-Safe Raw Imports)", () => {
  it("exposes all 4 standalone bilingual markdown files in canonical order", () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.filename)).toEqual([
      "docs/01-project-overview.md",
      "docs/02-user-guide.md",
      "docs/03-tech-architecture.md",
      "docs/04-engineering-skills.md",
    ]);
    expect(PROJECT_DOCS.map((d) => d.index)).toEqual([0, 1, 2, 3]);
    expect(PROJECT_DOCS.map((d) => d.viTab)).toEqual([
      "01 Tổng Quan",
      "02 Hướng Dẫn",
      "03 Công Nghệ",
      "04 Kỹ Năng",
    ]);
  });

  it("loads substantial, factual, codebase-grounded content for every standalone doc", () => {
    for (const doc of PROJECT_DOCS) {
      expect(doc.content.trim().length, `${doc.filename} too short`).toBeGreaterThan(3500);
      expect(doc.content, `${doc.filename} missing H1`).toMatch(/^#\s+/m);
      expect(doc.content, `${doc.filename} missing H2 sections`).toMatch(/^##\s+/m);
    }

    const [overview, guide, arch, skills] = PROJECT_DOCS.map((d) => d.content);

    // 01 Overview
    expect(overview).toContain("L3OrderBookEngine");
    expect(overview).toContain("420");
    expect(overview).toContain("SHA-256");
    expect(overview).toContain("tradingActivityDirector.ts");
    expect(overview).toContain("Living World");

    // 02 User Guide
    expect(guide).toContain("Canyon Overview");
    expect(guide).toContain("Iceberg X-Ray Cutaway");
    expect(guide).toContain("FPGA Bridge Close-Up");
    expect(guide).toContain("market-make");
    expect(guide).toContain("sweep-burst");
    expect(guide).toContain("kill-switch");
    expect(guide).toContain("spread-tight");
    expect(guide).toContain("FIX 4.4");
    expect(guide).toContain("ITCH 5.0");

    // 03 Tech Architecture
    expect(arch).toContain(".NET 10");
    expect(arch).toContain("Three.js");
    expect(arch).toContain("LiquidityCanyonTowerGLSL");
    expect(arch).toContain("BigUint64Array");
    expect(arch).toContain("fenceSync");
    expect(arch).toContain("tvt:pause-bg-webgl");
    expect(arch).toContain("OWASP");

    // 04 Engineering Skills
    expect(skills).toContain("Solution Architect");
    expect(skills).toContain("golden_vectors.json");
    expect(skills).toContain("LMAX Disruptor");
    expect(skills).toContain("Gil Tene HDR");
  });

  it("contains ZERO forbidden UI emojis, dingbats, or unsafe HTML injection patterns", () => {
    for (const doc of PROJECT_DOCS) {
      expect(
        FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(doc.content),
        `Forbidden emoji/dingbat found in ${doc.filename}`
      ).toBe(false);
      expect(
        FORBIDDEN_EMOJI_OR_DINGBAT_RE.test(`${doc.viTab} ${doc.enTab} ${doc.viTitle} ${doc.enTitle}`),
        `Forbidden emoji/dingbat found in metadata of ${doc.filename}`
      ).toBe(false);
      expect(
        FORBIDDEN_HTML_INJECTION_RE.test(doc.content),
        `Forbidden HTML/XSS pattern found in ${doc.filename}`
      ).toBe(false);
    }
  });
});
