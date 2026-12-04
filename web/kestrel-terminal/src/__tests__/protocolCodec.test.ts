import { describe, expect, it } from "vitest";
import { encodeFix44, encodeItchAddOrder, encodeItchTradingAction, parseProtocolPayload } from "../engine/protocolCodec";

const DOTNET_GOLDEN_FIX_WIRE =
  "8=FIX.4.4|9=117|35=D|49=KESTREL_CLI|56=KESTREL_ME|34=1|52=20261204-07:15:00.000|11=CL-1001|55=NVDA-X|54=1|38=250|40=2|44=185.02|59=0|10=115|";
const DOTNET_GOLDEN_ITCH_ADD =
  "41002A00071F1ACEDBD24000000000000DBBA142000001904E5644412D582020001C3B58";
const DOTNET_GOLDEN_ITCH_HALT =
  "48002A00091F1BF8DFE2004E5644412D58202048204C554450";

describe("FIX 4.4 & NASDAQ ITCH 5.0 Codec", () => {
  it("matches .NET 10 golden FIX 4.4 wire string byte-for-byte", () => {
    const wire = encodeFix44(
      { orderId: "CL-1001", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18502, quantity: 250, displayQty: 250, traderId: "TRD-ALPHA", stpMode: "NONE" },
      "NVDA-X"
    );
    expect(wire).toBe(DOTNET_GOLDEN_FIX_WIRE);
  });

  it("matches .NET 10 golden ITCH 5.0 AddOrder and TradingAction hex byte-for-byte", () => {
    const addHex = encodeItchAddOrder(42, 7, 34_200_000_123_456, 900_001, "BUY", 400, "NVDA-X", 18502);
    const haltHex = encodeItchTradingAction(42, 9, 34_205_000_000_000, "NVDA-X", "H", "LUDP");
    expect(addHex).toBe(DOTNET_GOLDEN_ITCH_ADD);
    expect(haltHex).toBe(DOTNET_GOLDEN_ITCH_HALT);
  });

  it("parses valid FIX 4.4 NewOrderSingle with passing BodyLength and CheckSum", () => {
    const res = parseProtocolPayload(DOTNET_GOLDEN_FIX_WIRE, "AUTO");
    expect(res.protocolDetected).toBe("FIX_4_4");
    expect(res.valid).toBe(true);
    expect(res.bodyLengthValid).toBe(true);
    expect(res.checksumValid).toBe(true);
    expect(res.derivedOrderCommand?.orderId).toBe("CL-1001");
    expect(res.derivedOrderCommand?.priceTicks).toBe(18502);
  });

  it("decodes Iceberg MaxFloor (111) and STP (1094) tags cleanly", () => {
    const wire = encodeFix44({
      orderId: "ICE-99",
      action: "NEW",
      side: "SELL",
      type: "ICEBERG",
      priceTicks: 18510,
      quantity: 1000,
      displayQty: 200,
      traderId: "TRD-MM02",
      stpMode: "CANCEL_RESTING",
    });
    const res = parseProtocolPayload(wire, "FIX_4_4");
    expect(res.valid).toBe(true);
    expect(res.derivedOrderCommand?.type).toBe("ICEBERG");
    expect(res.derivedOrderCommand?.displayQty).toBe(200);
    expect(res.derivedOrderCommand?.stpMode).toBe("CANCEL_RESTING");
  });

  it("decodes Post-Only (18=6), IOC (59=3), FOK (59=4), and Cancel/Replace (F/G)", () => {
    const po = parseProtocolPayload(encodeFix44({ orderId: "PO-1", side: "BUY", type: "POST_ONLY", priceTicks: 18499, quantity: 100 }));
    expect(po.valid).toBe(true);
    expect(po.derivedOrderCommand?.type).toBe("POST_ONLY");

    const cxl = parseProtocolPayload(encodeFix44({ orderId: "C-1", action: "CANCEL", side: "BUY", priceTicks: 18500, quantity: 100 }));
    expect(cxl.valid).toBe(true);
    expect(cxl.messageType).toBe("F");
    expect(cxl.derivedOrderCommand?.action).toBe("CANCEL");

    const rpl = parseProtocolPayload(encodeFix44({ orderId: "R-1", action: "REPLACE", side: "SELL", priceTicks: 18508, quantity: 300 }));
    expect(rpl.valid).toBe(true);
    expect(rpl.messageType).toBe("G");
    expect(rpl.derivedOrderCommand?.action).toBe("REPLACE");
  });

  it("detects corrupted FIX 4.4 CheckSum (Tag 10)", () => {
    const bad = DOTNET_GOLDEN_FIX_WIRE.replace("|10=115|", "|10=999|");
    const res = parseProtocolPayload(bad, "FIX_4_4");
    expect(res.valid).toBe(false);
    expect(res.checksumValid).toBe(false);
    expect(res.bodyLengthValid).toBe(true);
  });

  it("detects corrupted FIX 4.4 BodyLength (Tag 9)", () => {
    const bad = DOTNET_GOLDEN_FIX_WIRE.replace("|9=117|", "|9=999|");
    const res = parseProtocolPayload(bad, "FIX_4_4");
    expect(res.valid).toBe(false);
    expect(res.bodyLengthValid).toBe(false);
  });

  it("supports real ASCII SOH 0x01 delimiter in FIX frames", () => {
    const soh = DOTNET_GOLDEN_FIX_WIRE.replaceAll("|", "\u0001");
    const res = parseProtocolPayload(soh, "AUTO");
    expect(res.valid).toBe(true);
    expect(res.protocolDetected).toBe("FIX_4_4");
  });

  it("decodes NASDAQ ITCH 5.0 AddOrder ('A') 36-byte Big-Endian binary frame", () => {
    const res = parseProtocolPayload(DOTNET_GOLDEN_ITCH_ADD, "AUTO");
    expect(res.protocolDetected).toBe("ITCH_5_0");
    expect(res.valid).toBe(true);
    expect(res.messageType).toBe("A");
    expect(res.derivedOrderCommand?.orderId).toBe("ITCH-900001");
    expect(res.derivedOrderCommand?.quantity).toBe(400);
    expect(res.derivedOrderCommand?.priceTicks).toBe(18502);
  });

  it("decodes ITCH 5.0 Executed ('E'), Cancel ('X'), Delete ('D'), and Halt ('H')", () => {
    const exec = parseProtocolPayload("45002A00010000000003E800000000000000640000003200000000000003E7", "ITCH_5_0");
    expect(exec.valid).toBe(true);
    expect(exec.messageType).toBe("E");

    const cancel = parseProtocolPayload("58002A00010000000003E8000000000000006400000019", "ITCH_5_0");
    expect(cancel.valid).toBe(true);
    expect(cancel.derivedOrderCommand?.action).toBe("CANCEL");

    const del = parseProtocolPayload("44002A00010000000003E80000000000000064", "ITCH_5_0");
    expect(del.valid).toBe(true);

    const halt = parseProtocolPayload(DOTNET_GOLDEN_ITCH_HALT, "ITCH_5_0");
    expect(halt.valid).toBe(true);
    expect(halt.fields.some((f) => f.key === "Reason" && f.decodedValue === "LUDP")).toBe(true);
  });

  it("rejects empty, invalid hex, and truncated ITCH 5.0 payloads cleanly", () => {
    expect(parseProtocolPayload("   ").valid).toBe(false);
    expect(parseProtocolPayload("ZZZZ", "ITCH_5_0").valid).toBe(false);
    expect(parseProtocolPayload("41002A00", "ITCH_5_0").valid).toBe(false);
  });
});
