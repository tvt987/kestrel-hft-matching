import React, { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import docOverview from "../../docs/01-project-overview.md?raw";
import docUserGuide from "../../docs/02-user-guide.md?raw";
import docTechArch from "../../docs/03-tech-architecture.md?raw";
import docSkills from "../../docs/04-engineering-skills.md?raw";
import type { Locale } from "../i18n/translations";

export interface ProjectDocEntry {
  readonly id: "overview" | "user-guide" | "tech-arch" | "skills";
  readonly index: number;
  readonly filename: string;
  readonly viTab: string;
  readonly enTab: string;
  readonly viTitle: string;
  readonly enTitle: string;
  readonly content: string;
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: "overview",
    index: 0,
    filename: "docs/01-project-overview.md",
    viTab: "01 Tổng Quan",
    enTab: "01 Overview",
    viTitle: "Tổng Quan Dự Án",
    enTitle: "Project Overview",
    content: docOverview,
  },
  {
    id: "user-guide",
    index: 1,
    filename: "docs/02-user-guide.md",
    viTab: "02 Hướng Dẫn",
    enTab: "02 User Guide",
    viTitle: "Hướng Dẫn Sử Dụng",
    enTitle: "User Guide",
    content: docUserGuide,
  },
  {
    id: "tech-arch",
    index: 2,
    filename: "docs/03-tech-architecture.md",
    viTab: "03 Công Nghệ",
    enTab: "03 Tech Stack",
    viTitle: "Công Nghệ & Kiến Trúc",
    enTitle: "Tech Stack & Architecture",
    content: docTechArch,
  },
  {
    id: "skills",
    index: 3,
    filename: "docs/04-engineering-skills.md",
    viTab: "04 Kỹ Năng",
    enTab: "04 Skills",
    viTitle: "Kỹ Năng Kỹ Thuật",
    enTitle: "Engineering Skills Matrix",
    content: docSkills,
  },
];

interface TocSection {
  readonly id: string;
  readonly level: number;
  readonly text: string;
}

type MdBlock =
  | { kind: "heading"; level: 1 | 2 | 3 | 4; text: string; anchorId: string }
  | { kind: "paragraph"; text: string }
  | { kind: "blockquote"; lines: string[] }
  | { kind: "code"; lang: string; code: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[] }
  | { kind: "table"; headers: string[]; alignments: Array<"left" | "center" | "right">; rows: string[][] }
  | { kind: "hr" };

function slugifyHeading(text: string, idx: number): string {
  const clean = text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 42);
  return `doc-sec-${idx}-${clean || "section"}`;
}

function splitTableCells(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableCells(trimmed);
  return cells.length >= 2 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableAlignments(line: string): Array<"left" | "center" | "right"> {
  return splitTableCells(line).map((cell) => {
    const starts = cell.startsWith(":");
    const ends = cell.endsWith(":");
    if (starts && ends) return "center";
    if (ends) return "right";
    return "left";
  });
}

function parseMarkdownDocument(raw: string): { blocks: MdBlock[]; toc: TocSection[] } {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  const blocks: MdBlock[] = [];
  const toc: TocSection[] = [];
  let headingCounter = 0;
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: "code", lang, code: codeLines.join("\n") });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: "hr" });
      i += 1;
      continue;
    }

    // Heading (# .. ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      const text = headingMatch[2].trim();
      const anchorId = slugifyHeading(text, headingCounter++);
      blocks.push({ kind: "heading", level, text, anchorId });
      if (level === 2) {
        toc.push({ id: anchorId, level, text });
      }
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const qLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        qLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({ kind: "blockquote", lines: qLines.filter((l) => l.length > 0) });
      continue;
    }

    // Markdown table
    if (
      trimmed.includes("|") &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableCells(line);
      const alignments = parseTableAlignments(lines[i + 1]);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length && lines[i].trim().includes("|") && lines[i].trim().length > 0) {
        rows.push(splitTableCells(lines[i]));
        i += 1;
      }
      blocks.push({ kind: "table", headers, alignments, rows });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push({ kind: "ol", items });
      continue;
    }

    // Paragraph (coalesce contiguous non-special lines)
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i].trim();
      if (
        !next ||
        next.startsWith("```") ||
        next.startsWith(">") ||
        /^#{1,4}\s+/.test(next) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(next) ||
        /^[-*]\s+/.test(next) ||
        /^\d+\.\s+/.test(next) ||
        (next.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(next);
      i += 1;
    }
    blocks.push({ kind: "paragraph", text: paraLines.join(" ") });
  }

  return { blocks, toc };
}

function renderInlineMarkdown(text: string, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const tokenRe =
    /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let partIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(text.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${partIdx++}`;
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={key}>{renderInlineMarkdown(token.slice(2, -2), `${key}-b`)}</strong>);
    } else if (token.startsWith("`") && token.endsWith("`")) {
      nodes.push(
        <code key={key} className="docs-inline-code mono">
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(<em key={key}>{token.slice(1, -1)}</em>);
    } else if (token.startsWith("[")) {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(token);
      if (linkMatch) {
        nodes.push(
          <a
            key={key}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className="docs-link"
          >
            {linkMatch[1]}
          </a>
        );
      } else {
        nodes.push(token);
      }
    }
    lastIdx = match.index + token.length;
  }

  if (lastIdx < text.length) {
    nodes.push(text.slice(lastIdx));
  }
  return nodes;
}

export interface ProjectDocsDrawerProps {
  readonly isOpen?: boolean;
  readonly onClose?: () => void;
  readonly locale?: Locale;
  readonly isDaylight?: boolean;
  readonly initialTab?: number;
}

const ProjectDocsDrawer: React.FC<ProjectDocsDrawerProps> = ({
  isOpen: controlledOpen,
  onClose,
  locale = "en",
  isDaylight = false,
  initialTab = 0,
}) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : uncontrolledOpen;

  const [activeIdx, setActiveIdx] = useState<number>(
    Math.max(0, Math.min(PROJECT_DOCS.length - 1, initialTab))
  );
  const [copied, setCopied] = useState(false);
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);

  const handleClose = () => {
    if (isControlled) {
      onClose?.();
    } else {
      setUncontrolledOpen(false);
    }
  };

  // Pause background 3D WebGL stage whenever Docs Drawer is open (0% GPU while reading)
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!open) return;

    window.dispatchEvent(new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: true } }));

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        handleClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      window.dispatchEvent(new CustomEvent("tvt:pause-bg-webgl", { detail: { paused: false } }));
    };
  }, [open]);

  // Reset scroll to top on tab switch
  useEffect(() => {
    setCopied(false);
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  }, [activeIdx]);

  const activeDoc = PROJECT_DOCS[activeIdx] ?? PROJECT_DOCS[0];
  const parsed = useMemo(() => parseMarkdownDocument(activeDoc.content), [activeDoc.content]);

  const handleCopyMarkdown = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(activeDoc.content);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1800);
      }
    } catch {
      setCopied(false);
    }
  };

  const handleJumpSection = (anchorId: string) => {
    const container = bodyScrollRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${CSS.escape(anchorId)}`);
    if (target) {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const modalNode =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            className={`docs-portal-backdrop ${isDaylight ? "daylight" : "aurora"}`}
            onClick={(ev) => {
              if (ev.target === ev.currentTarget) {
                handleClose();
              }
            }}
          >
            <div
              className="docs-drawer-dialog"
              role="dialog"
              aria-modal="true"
              aria-label={
                locale === "vi"
                  ? "Tài Liệu Dự Án Kestrel HFT"
                  : "Kestrel HFT Engineering Documentation"
              }
              data-testid="project-docs-drawer"
            >
              {/* Header Bar */}
              <div className="docs-drawer-header">
                <div className="docs-drawer-title-group">
                  <span className="docs-kicker mono">
                    KESTREL HFT v4.0 // {activeDoc.filename}
                  </span>
                  <h2 className="docs-drawer-heading">
                    {locale === "vi" ? activeDoc.viTitle : activeDoc.enTitle}
                  </h2>
                </div>

                <div className="docs-header-actions">
                  <button
                    type="button"
                    className="docs-action-btn mono"
                    onClick={handleCopyMarkdown}
                  >
                    {copied
                      ? locale === "vi"
                        ? "Đã sao chép"
                        : "Copied MD"
                      : locale === "vi"
                        ? "Sao chép MD"
                        : "Copy Markdown"}
                  </button>
                  <button
                    type="button"
                    className="docs-close-btn mono"
                    onClick={handleClose}
                    aria-label={locale === "vi" ? "Đóng tài liệu" : "Close documentation"}
                  >
                    ESC
                  </button>
                </div>
              </div>

              {/* 4 Separate Markdown File Tabs */}
              <div
                className="docs-tabs-bar"
                role="tablist"
                aria-label={locale === "vi" ? "Tài liệu dự án" : "Documentation sections"}
              >
                {PROJECT_DOCS.map((doc) => {
                  const isActive = doc.index === activeIdx;
                  return (
                    <button
                      key={doc.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      data-testid={`project-docs-tab-${doc.index}`}
                      className={`docs-tab-btn mono ${isActive ? "active" : ""}`}
                      onClick={() => setActiveIdx(doc.index)}
                    >
                      {locale === "vi" ? doc.viTab : doc.enTab}
                    </button>
                  );
                })}
              </div>

              {/* Quick Section Jump Strip */}
              {parsed.toc.length > 0 && (
                <div className="docs-toc-strip" aria-label="Quick section jump">
                  <span className="docs-toc-label mono">
                    {locale === "vi" ? "MỤC LỤC:" : "SECTIONS:"}
                  </span>
                  <div className="docs-toc-chips">
                    {parsed.toc.map((sec) => (
                      <button
                        key={sec.id}
                        type="button"
                        className="docs-toc-chip"
                        onClick={() => handleJumpSection(sec.id)}
                      >
                        {sec.text}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Pure React JSX Markdown Viewport */}
              <div ref={bodyScrollRef} className="docs-content-scroll">
                <article className="docs-markdown-body">
                  {parsed.blocks.map((block, bIdx) => {
                    const key = `md-${activeDoc.id}-${bIdx}`;
                    if (block.kind === "heading") {
                      if (block.level === 1) {
                        return (
                          <h1 key={key} id={block.anchorId} className="docs-md-h1">
                            {renderInlineMarkdown(block.text, key)}
                          </h1>
                        );
                      }
                      if (block.level === 2) {
                        return (
                          <h2 key={key} id={block.anchorId} className="docs-md-h2">
                            {renderInlineMarkdown(block.text, key)}
                          </h2>
                        );
                      }
                      if (block.level === 3) {
                        return (
                          <h3 key={key} id={block.anchorId} className="docs-md-h3">
                            {renderInlineMarkdown(block.text, key)}
                          </h3>
                        );
                      }
                      return (
                        <h4 key={key} id={block.anchorId} className="docs-md-h4">
                          {renderInlineMarkdown(block.text, key)}
                        </h4>
                      );
                    }

                    if (block.kind === "hr") {
                      return <hr key={key} className="docs-md-hr" />;
                    }

                    if (block.kind === "blockquote") {
                      return (
                        <blockquote key={key} className="docs-md-quote">
                          {block.lines.map((ql, qi) => (
                            <p key={`${key}-q-${qi}`}>
                              {renderInlineMarkdown(ql, `${key}-q-${qi}`)}
                            </p>
                          ))}
                        </blockquote>
                      );
                    }

                    if (block.kind === "code") {
                      return (
                        <pre key={key} className="docs-md-pre mono">
                          {block.lang && <span className="docs-code-lang">{block.lang}</span>}
                          <code>{block.code}</code>
                        </pre>
                      );
                    }

                    if (block.kind === "ul") {
                      return (
                        <ul key={key} className="docs-md-list">
                          {block.items.map((item, ii) => (
                            <li key={`${key}-li-${ii}`}>
                              {renderInlineMarkdown(item, `${key}-li-${ii}`)}
                            </li>
                          ))}
                        </ul>
                      );
                    }

                    if (block.kind === "ol") {
                      return (
                        <ol key={key} className="docs-md-list ordered">
                          {block.items.map((item, ii) => (
                            <li key={`${key}-ol-${ii}`}>
                              {renderInlineMarkdown(item, `${key}-ol-${ii}`)}
                            </li>
                          ))}
                        </ol>
                      );
                    }

                    if (block.kind === "table") {
                      return (
                        <div key={key} className="docs-md-table-wrap">
                          <table className="docs-md-table">
                            <thead>
                              <tr>
                                {block.headers.map((hCell, hi) => (
                                  <th
                                    key={`${key}-th-${hi}`}
                                    style={{ textAlign: block.alignments[hi] ?? "left" }}
                                  >
                                    {renderInlineMarkdown(hCell, `${key}-th-${hi}`)}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {block.rows.map((row, ri) => (
                                <tr key={`${key}-tr-${ri}`}>
                                  {row.map((cell, ci) => (
                                    <td
                                      key={`${key}-td-${ri}-${ci}`}
                                      style={{ textAlign: block.alignments[ci] ?? "left" }}
                                    >
                                      {renderInlineMarkdown(cell, `${key}-td-${ri}-${ci}`)}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    }

                    return (
                      <p key={key} className="docs-md-p">
                        {renderInlineMarkdown(block.text, key)}
                      </p>
                    );
                  })}
                </article>
              </div>

              {/* Footer Status */}
              <div className="docs-drawer-footer mono">
                <span>
                  {locale === "vi"
                    ? "WebGL2 nền đang tạm dừng (0% GPU) · Không HTML thô"
                    : "Background WebGL2 paused (0% GPU) · Pure React JSX Renderer"}
                </span>
                <span>
                  {activeDoc.content.length.toLocaleString("en-US")} chars ·{" "}
                  {activeIdx + 1} / {PROJECT_DOCS.length}
                </span>
              </div>
            </div>
          </div>,
          document.body
        )
      : null;

  if (isControlled) {
    return modalNode;
  }

  return (
    <>
      <button
        type="button"
        className="docs-launcher-btn mono"
        data-testid="project-docs-launcher"
        onClick={() => setUncontrolledOpen(true)}
      >
        {locale === "vi" ? "Tài Liệu" : "Docs & Tech"}
      </button>
      {modalNode}
    </>
  );
};

export default ProjectDocsDrawer;
