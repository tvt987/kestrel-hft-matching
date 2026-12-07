import React, { startTransition, useDeferredValue, useMemo, useState } from "react";
import { analyzeTickToTrade } from "../engine/latencyEngine";
import type { MatchSnapshot, OrderCommand } from "../engine/matchingEngine";
import { encodeFix44, encodeItchAddOrder, encodeItchTradingAction, parseProtocolPayload } from "../engine/protocolCodec";
import type { TranslationBundle } from "../i18n/translations";

interface ProtocolAuditTabProps {
  snapshot: MatchSnapshot;
  t: TranslationBundle;
  onInjectOrder: (cmd: OrderCommand) => void;
}

const FIX_PRESET_NEW = encodeFix44(
  { orderId: "CL-1001", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18502, quantity: 250, displayQty: 250, traderId: "TRD-ALPHA", stpMode: "NONE" },
  "NVDA-X"
);
const FIX_PRESET_ICEBERG_STP = encodeFix44(
  { orderId: "CL-ICE88", action: "NEW", side: "SELL", type: "ICEBERG", priceTicks: 18500, quantity: 600, displayQty: 150, traderId: "TRD-MM01", stpMode: "CANCEL_RESTING" },
  "NVDA-X"
);
const FIX_PRESET_POSTONLY = encodeFix44(
  { orderId: "CL-PO55", action: "NEW", side: "BUY", type: "POST_ONLY", priceTicks: 18502, quantity: 100, displayQty: 100, traderId: "TRD-MAKER", stpMode: "NONE" },
  "NVDA-X"
);
const FIX_PRESET_BAD_CS = FIX_PRESET_NEW.replace(/\|10=\d{3}\|$/, "|10=999|");

const ITCH_PRESET_ADD = encodeItchAddOrder(42, 7, 34_200_000_123_456, 900_001, "BUY", 400, "NVDA-X", 18502);
const ITCH_PRESET_EXEC = "45002A00010000000003E800000000000000640000003200000000000003E7";
const ITCH_PRESET_HALT = encodeItchTradingAction(42, 9, 34_205_000_000_000, "NVDA-X", "H", "LUDP");

const ProtocolAuditTab: React.FC<ProtocolAuditTabProps> = ({ snapshot, t, onInjectOrder }) => {
  const [mode, setMode] = useState<"FIX_4_4" | "ITCH_5_0">("FIX_4_4");
  const [payload, setPayload] = useState(FIX_PRESET_NEW);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const dPayload = useDeferredValue(payload);
  const dMode = useDeferredValue(mode);
  const parsed = useMemo(() => parseProtocolPayload(dPayload, dMode, true), [dPayload, dMode]);

  const selectPreset = (nextMode: "FIX_4_4" | "ITCH_5_0", nextPayload: string) => {
    startTransition(() => {
      setMode(nextMode);
      setPayload(nextPayload);
      setStatusNotice(null);
    });
  };

  const handleExportAudit = () => {
    const latency = analyzeTickToTrade();
    const dossier = {
      schema: "kestrel-hft-audit-dossier-v3.0",
      exportedAtUtc: new Date().toISOString(),
      symbol: snapshot.symbol,
      engineVersion: snapshot.engineVersion,
      tradeTapeSha256: snapshot.tradeTapeSha256,
      luld: snapshot.luld,
      metrics: snapshot.metrics,
      bids: snapshot.bids,
      asks: snapshot.asks,
      recentTrades: snapshot.trades.slice(-50),
      latencySummaryNs: latency.profiles.map((p) => ({
        profileId: p.profileId,
        p50Ns: p.p50Ns,
        p99Ns: p.p99Ns,
        p999Ns: p.p999Ns,
      })),
      inspectedWireFrame: {
        protocol: parsed.protocolDetected,
        messageType: parsed.messageType,
        valid: parsed.valid,
        normalizedWire: parsed.normalizedWire,
      },
    };
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `kestrel-hft-audit-${snapshot.symbol.toLowerCase()}-${snapshot.tradeTapeSha256.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotice(t.tab04.auditExported);
  };

  return (
    <section className="tab-section">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t.tab04.title}</h2>
          <p className="section-sub">{t.tab04.subtitle}</p>
        </div>
        <button type="button" className="btn-primary" onClick={handleExportAudit}>
          {t.tab04.exportAuditBtn}
        </button>
      </div>

      {statusNotice && <div className="notice-banner emerald">{statusNotice}</div>}

      <div className="panel">
        <div className="protocol-toolbar">
          <div className="seg-group">
            <button
              type="button"
              className={`seg-btn ${mode === "FIX_4_4" ? "active" : ""}`}
              onClick={() => selectPreset("FIX_4_4", FIX_PRESET_NEW)}
            >
              {t.tab04.modeFix}
            </button>
            <button
              type="button"
              className={`seg-btn ${mode === "ITCH_5_0" ? "active" : ""}`}
              onClick={() => selectPreset("ITCH_5_0", ITCH_PRESET_ADD)}
            >
              {t.tab04.modeItch}
            </button>
          </div>

          <div className="preset-row">
            {mode === "FIX_4_4" ? (
              <>
                <button type="button" className="btn-ghost" onClick={() => selectPreset("FIX_4_4", FIX_PRESET_NEW)}>
                  NewOrderSingle (D)
                </button>
                <button type="button" className="btn-ghost" onClick={() => selectPreset("FIX_4_4", FIX_PRESET_ICEBERG_STP)}>
                  Iceberg + STP
                </button>
                <button type="button" className="btn-ghost" onClick={() => selectPreset("FIX_4_4", FIX_PRESET_POSTONLY)}>
                  Post-Only (18=6)
                </button>
                <button type="button" className="btn-ghost danger-text" onClick={() => selectPreset("FIX_4_4", FIX_PRESET_BAD_CS)}>
                  Bad CheckSum
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn-ghost" onClick={() => selectPreset("ITCH_5_0", ITCH_PRESET_ADD)}>
                  &apos;A&apos; AddOrder (36B)
                </button>
                <button type="button" className="btn-ghost" onClick={() => selectPreset("ITCH_5_0", ITCH_PRESET_EXEC)}>
                  &apos;E&apos; Executed (31B)
                </button>
                <button type="button" className="btn-ghost danger-text" onClick={() => selectPreset("ITCH_5_0", ITCH_PRESET_HALT)}>
                  &apos;H&apos; LULD Halt (25B)
                </button>
              </>
            )}
          </div>
        </div>

        <label htmlFor="wire-input" className="meta-label">
          {t.tab04.wireInput}
        </label>
        <textarea
          id="wire-input"
          className="wire-textarea mono"
          rows={3}
          value={payload}
          onChange={(e) => setPayload(e.target.value)}
          spellCheck={false}
        />

        <div className="validation-bar">
          <div className="pill-row">
            <span className={`status-badge ${parsed.valid ? "emerald" : "crimson"}`}>
              {parsed.valid ? t.tab04.statusValid : t.tab04.statusInvalid} ({parsed.protocolDetected} :: {parsed.messageTypeName})
            </span>
            <span className={`tag-pill ${parsed.bodyLengthValid ? "emerald" : "crimson"}`}>
              {parsed.bodyLengthValid ? t.tab04.bodyLenOk : t.tab04.bodyLenFail}
            </span>
            <span className={`tag-pill ${parsed.checksumValid ? "emerald" : "crimson"}`}>
              {parsed.checksumValid ? t.tab04.checksumOk : t.tab04.checksumFail}
            </span>
          </div>

          {parsed.valid && parsed.derivedOrderCommand && (
            <button
              type="button"
              className="btn-emerald"
              onClick={() => {
                if (parsed.derivedOrderCommand) {
                  onInjectOrder({
                    ...parsed.derivedOrderCommand,
                    orderId: `${parsed.derivedOrderCommand.orderId}-${Date.now().toString().slice(-3)}`,
                  });
                }
              }}
            >
              {t.tab04.injectBtn}
            </button>
          )}
        </div>

        {parsed.validationErrors.length > 0 && (
          <div className="error-box mono">
            {parsed.validationErrors.map((err) => (
              <div key={err}>ERR: {err}</div>
            ))}
          </div>
        )}
      </div>

      <div className="two-col-grid">
        <div className="panel">
          <div className="panel-head">
            <h3>{t.tab04.decodedTableTitle}</h3>
            <span className="mono muted">{parsed.fields.length} fields</span>
          </div>
          <div className="table-scroll">
            <table className="data-table mono">
              <thead>
                <tr>
                  <th>{t.tab04.colTagOffset}</th>
                  <th>{t.tab04.colField}</th>
                  <th>{t.tab04.colRaw}</th>
                  <th>{t.tab04.colDecoded}</th>
                </tr>
              </thead>
              <tbody>
                {parsed.fields.map((f) => (
                  <tr key={`${f.offsetOrTag}-${f.key}`}>
                    <td className="cyan">{f.offsetOrTag}</td>
                    <td>{f.name}</td>
                    <td className="muted">{f.rawValue}</td>
                    <td>{f.decodedValue}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="panel">
          <div className="panel-head">
            <h3>{t.tab04.hexDumpTitle}</h3>
            <span className="mono muted">{parsed.protocolDetected}</span>
          </div>
          <pre className="hex-dump mono">{parsed.hexDump || "--"}</pre>
          <div className="digest-bar">
            <span className="meta-label">LIVE BOOK SHA-256</span>
            <code className="mono digest-code">{snapshot.tradeTapeSha256}</code>
          </div>
        </div>
      </div>
    </section>
  );
};

export default ProtocolAuditTab;
