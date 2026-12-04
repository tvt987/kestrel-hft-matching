import type { OrderAction, OrderCommand, OrderSide, OrderType, StpMode } from "./matchingEngine";

export interface ProtocolFieldItem {
  key: string;
  name: string;
  rawValue: string;
  decodedValue: string;
  offsetOrTag: string;
}

export interface ProtocolParseResult {
  protocolDetected: "FIX_4_4" | "ITCH_5_0" | "UNKNOWN";
  messageType: string;
  messageTypeName: string;
  valid: boolean;
  checksumValid: boolean;
  bodyLengthValid: boolean;
  validationErrors: string[];
  fields: ProtocolFieldItem[];
  normalizedWire: string;
  hexDump: string;
  derivedOrderCommand: OrderCommand | null;
}

const FIX_TAG_NAMES: Record<string, string> = {
  "8": "BeginString",
  "9": "BodyLength",
  "10": "CheckSum",
  "11": "ClOrdID",
  "18": "ExecInst",
  "34": "MsgSeqNum",
  "35": "MsgType",
  "38": "OrderQty",
  "40": "OrdType",
  "41": "OrigClOrdID",
  "44": "Price",
  "49": "SenderCompID",
  "52": "SendingTime",
  "54": "Side",
  "55": "Symbol",
  "56": "TargetCompID",
  "59": "TimeInForce",
  "111": "MaxFloor (Iceberg)",
  "1094": "SelfTradePrevention",
};

const FIX_MSG_TYPES: Record<string, string> = {
  D: "NewOrderSingle",
  F: "OrderCancelRequest",
  G: "OrderCancelReplaceRequest",
  "8": "ExecutionReport",
  "9": "OrderCancelReject",
};

function decodeFixValue(tag: string, val: string): string {
  switch (tag) {
    case "35":
      return FIX_MSG_TYPES[val] ?? val;
    case "54":
      return val === "1" ? "BUY (1)" : val === "2" ? "SELL (2)" : val;
    case "40":
      return val === "1" ? "Market (1)" : val === "2" ? "Limit (2)" : val;
    case "59":
      if (val === "0") return "DAY / GTC (0)";
      if (val === "3") return "IOC (3)";
      if (val === "4") return "FOK (4)";
      return val;
    case "18":
      return val === "6" ? "ParticipateDoNotInitiate / POST_ONLY (6)" : val;
    case "1094":
      if (val === "1") return "CANCEL_RESTING (1)";
      if (val === "2") return "CANCEL_AGGRESSING (2)";
      return "NONE";
    default:
      return val;
  }
}

function formatHexDump(bytes: Uint8Array): string {
  const lines: string[] = [];
  for (let i = 0; i < bytes.length; i += 16) {
    const chunk = bytes.slice(i, Math.min(bytes.length, i + 16));
    const offset = i.toString(16).toUpperCase().padStart(4, "0");
    let hexPart = "";
    let asciiPart = "";
    for (let j = 0; j < 16; j++) {
      if (j < chunk.length) {
        hexPart += `${chunk[j].toString(16).toUpperCase().padStart(2, "0")} `;
        asciiPart += chunk[j] >= 32 && chunk[j] <= 126 ? String.fromCharCode(chunk[j]) : ".";
      } else {
        hexPart += "   ";
      }
    }
    lines.push(`${offset}  ${hexPart} |${asciiPart}|`);
  }
  return lines.join("\n");
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).toUpperCase().padStart(2, "0"))
    .join("");
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function encodeFix44(
  cmd: OrderCommand,
  symbol = "NVDA-X",
  sender = "KESTREL_CLI",
  target = "KESTREL_ME",
  seqNum = 1
): string {
  const action = (cmd.action ?? "NEW").toUpperCase();
  const msgType = action === "CANCEL" ? "F" : action === "REPLACE" ? "G" : "D";
  const sideCode = (cmd.side ?? "BUY").toUpperCase() === "SELL" ? "2" : "1";

  const bodyTags: string[] = [
    `35=${msgType}`,
    `49=${sender}`,
    `56=${target}`,
    `34=${seqNum}`,
    "52=20261204-07:15:00.000",
    `11=${cmd.orderId}`,
    `55=${symbol.trim().toUpperCase()}`,
    `54=${sideCode}`,
  ];

  if (action === "CANCEL" || action === "REPLACE") {
    bodyTags.push(`41=${cmd.orderId}`);
  }

  if (action !== "CANCEL") {
    const qty = Math.trunc(cmd.quantity ?? 100);
    const priceTicks = Math.trunc(cmd.priceTicks ?? 18500);
    bodyTags.push(`38=${qty}`);
    bodyTags.push("40=2");
    bodyTags.push(`44=${(priceTicks / 100).toFixed(2)}`);

    const type = (cmd.type ?? "LIMIT").toUpperCase();
    const tif = type === "IOC" ? "3" : type === "FOK" ? "4" : "0";
    bodyTags.push(`59=${tif}`);
    if (type === "POST_ONLY") bodyTags.push("18=6");
    if (type === "ICEBERG" && (cmd.displayQty ?? 0) > 0) bodyTags.push(`111=${Math.trunc(cmd.displayQty ?? 0)}`);

    const stp = (cmd.stpMode ?? "NONE").toUpperCase();
    if (stp === "CANCEL_RESTING") bodyTags.push("1094=1");
    else if (stp === "CANCEL_AGGRESSING") bodyTags.push("1094=2");
  }

  const bodySoh = `${bodyTags.join("\u0001")}\u0001`;
  const bodyLen = new TextEncoder().encode(bodySoh).length;
  const headerAndBody = `8=FIX.4.4\u00019=${bodyLen}\u0001${bodySoh}`;
  const headerBytes = new TextEncoder().encode(headerAndBody);
  let sum = 0;
  for (let i = 0; i < headerBytes.length; i++) sum += headerBytes[i];
  const checksum = String(sum % 256).padStart(3, "0");
  return `${headerAndBody}10=${checksum}\u0001`.replaceAll("\u0001", "|");
}

export function encodeItchAddOrder(
  stockLocate: number,
  trackingNumber: number,
  timestampNs: number,
  orderRef: number,
  side: OrderSide,
  shares: number,
  symbol: string,
  priceTicks: number
): string {
  const buf = new Uint8Array(36);
  const view = new DataView(buf.buffer);
  buf[0] = 0x41; // 'A'
  view.setUint16(1, stockLocate & 0xffff, false);
  view.setUint16(3, trackingNumber & 0xffff, false);

  const tsBig = BigInt(Math.max(0, Math.trunc(timestampNs)));
  buf[5] = Number((tsBig >> 40n) & 0xffn);
  buf[6] = Number((tsBig >> 32n) & 0xffn);
  buf[7] = Number((tsBig >> 24n) & 0xffn);
  buf[8] = Number((tsBig >> 16n) & 0xffn);
  buf[9] = Number((tsBig >> 8n) & 0xffn);
  buf[10] = Number(tsBig & 0xffn);

  view.setBigUint64(11, BigInt(Math.max(0, Math.trunc(orderRef))), false);
  buf[19] = side === "SELL" ? 0x53 : 0x42; // 'S' / 'B'
  view.setUint32(20, shares >>> 0, false);

  const paddedSym = (symbol.trim().toUpperCase() || "NVDA-X").padEnd(8, " ").slice(0, 8);
  for (let i = 0; i < 8; i++) buf[24 + i] = paddedSym.charCodeAt(i);

  const itchPrice4 = Math.max(0, Math.trunc(priceTicks * 100)) >>> 0;
  view.setUint32(32, itchPrice4, false);
  return bytesToHex(buf);
}

export function encodeItchTradingAction(
  stockLocate: number,
  trackingNumber: number,
  timestampNs: number,
  symbol: string,
  tradingState: "H" | "P" | "Q" | "T",
  reasonCode: string
): string {
  const buf = new Uint8Array(25);
  const view = new DataView(buf.buffer);
  buf[0] = 0x48; // 'H'
  view.setUint16(1, stockLocate & 0xffff, false);
  view.setUint16(3, trackingNumber & 0xffff, false);

  const tsBig = BigInt(Math.max(0, Math.trunc(timestampNs)));
  buf[5] = Number((tsBig >> 40n) & 0xffn);
  buf[6] = Number((tsBig >> 32n) & 0xffn);
  buf[7] = Number((tsBig >> 24n) & 0xffn);
  buf[8] = Number((tsBig >> 16n) & 0xffn);
  buf[9] = Number((tsBig >> 8n) & 0xffn);
  buf[10] = Number(tsBig & 0xffn);

  const paddedSym = (symbol.trim().toUpperCase() || "NVDA-X").padEnd(8, " ").slice(0, 8);
  for (let i = 0; i < 8; i++) buf[11 + i] = paddedSym.charCodeAt(i);
  buf[19] = tradingState.charCodeAt(0);
  buf[20] = 0x20;
  const paddedReason = (reasonCode.trim().toUpperCase() || "LUDP").padEnd(4, " ").slice(0, 4);
  for (let i = 0; i < 4; i++) buf[21 + i] = paddedReason.charCodeAt(i);
  return bytesToHex(buf);
}

function parseFix44(raw: string, reEncode: boolean): ProtocolParseResult {
  const errors: string[] = [];
  let sohWire = raw.includes("\u0001") ? raw : raw.replaceAll("|", "\u0001");
  if (!sohWire.endsWith("\u0001")) sohWire += "\u0001";

  const parts = sohWire.split("\u0001").filter((p) => p.length > 0);
  const fields: ProtocolFieldItem[] = [];
  const tagMap: Record<string, string> = {};

  for (const token of parts) {
    const eq = token.indexOf("=");
    if (eq <= 0 || eq === token.length - 1) {
      errors.push(`Malformed tag=value token: '${token}'`);
      continue;
    }
    const tag = token.slice(0, eq).trim();
    const val = token.slice(eq + 1).trim();
    tagMap[tag] = val;
    fields.push({
      key: tag,
      name: FIX_TAG_NAMES[tag] ?? `Tag_${tag}`,
      rawValue: val,
      decodedValue: decodeFixValue(tag, val),
      offsetOrTag: `Tag ${tag}`,
    });
  }

  if (!tagMap["8"] || !tagMap["8"].startsWith("FIX.4.4")) {
    errors.push("Missing or non-FIX.4.4 BeginString (Tag 8)");
  }

  let bodyLengthValid = false;
  const idxTag9 = sohWire.indexOf("\u00019=");
  const idxTag10 = sohWire.indexOf("\u000110=");
  if (idxTag9 >= 0 && idxTag10 > idxTag9 && tagMap["9"] && /^\d+$/.test(tagMap["9"])) {
    const declaredLen = parseInt(tagMap["9"], 10);
    const bodyStart = sohWire.indexOf("\u0001", idxTag9 + 1) + 1;
    const actualLen = new TextEncoder().encode(sohWire.slice(bodyStart, idxTag10 + 1)).length;
    bodyLengthValid = actualLen === declaredLen;
    if (!bodyLengthValid) {
      errors.push(`BodyLength mismatch: declared ${declaredLen}, actual ${actualLen}`);
    }
  } else {
    errors.push("Missing Tag 9 (BodyLength) or Tag 10 (CheckSum)");
  }

  let checksumValid = false;
  if (idxTag10 >= 0 && tagMap["10"]) {
    const preBytes = new TextEncoder().encode(sohWire.slice(0, idxTag10 + 1));
    let sum = 0;
    for (let i = 0; i < preBytes.length; i++) sum += preBytes[i];
    const expectedCs = String(sum % 256).padStart(3, "0");
    checksumValid = tagMap["10"] === expectedCs;
    if (!checksumValid) {
      errors.push(`CheckSum mismatch: declared ${tagMap["10"]}, expected ${expectedCs}`);
    }
  }

  const msgType = tagMap["35"] ?? "?";
  const msgTypeName = FIX_MSG_TYPES[msgType] ?? "UnknownMsgType";
  let derived: OrderCommand | null = null;

  if (msgType === "D" || msgType === "F" || msgType === "G") {
    const action: OrderAction = msgType === "F" ? "CANCEL" : msgType === "G" ? "REPLACE" : "NEW";
    const orderId = tagMap["11"] ?? tagMap["41"] ?? "FIX-001";
    const side: OrderSide = tagMap["54"] === "2" ? "SELL" : "BUY";
    const quantity = Number.isFinite(Number(tagMap["38"])) ? Math.trunc(Number(tagMap["38"])) : 100;
    const priceTicks = Number.isFinite(Number(tagMap["44"])) ? Math.round(Number(tagMap["44"]) * 100) : 18500;
    const maxFloor = Number.isFinite(Number(tagMap["111"])) ? Math.trunc(Number(tagMap["111"])) : 0;

    let type: OrderType = "LIMIT";
    if (tagMap["18"] === "6") type = "POST_ONLY";
    else if (maxFloor > 0 && maxFloor < quantity) type = "ICEBERG";
    else if (tagMap["59"] === "3") type = "IOC";
    else if (tagMap["59"] === "4") type = "FOK";

    const stpMode: StpMode =
      tagMap["1094"] === "1" ? "CANCEL_RESTING" : tagMap["1094"] === "2" ? "CANCEL_AGGRESSING" : "NONE";

    derived = {
      orderId,
      action,
      side,
      type,
      priceTicks,
      quantity,
      displayQty: maxFloor > 0 ? maxFloor : quantity,
      traderId: tagMap["49"] ?? "TRD-FIX",
      stpMode,
    };
  }

  const normalizedWire =
    reEncode && derived
      ? encodeFix44(derived, tagMap["55"] ?? "NVDA-X", tagMap["49"] ?? "KESTREL_CLI", tagMap["56"] ?? "KESTREL_ME")
      : sohWire.replaceAll("\u0001", "|");

  return {
    protocolDetected: "FIX_4_4",
    messageType: msgType,
    messageTypeName: msgTypeName,
    valid: errors.length === 0 && checksumValid && bodyLengthValid,
    checksumValid,
    bodyLengthValid,
    validationErrors: errors,
    fields,
    normalizedWire,
    hexDump: formatHexDump(new TextEncoder().encode(sohWire)),
    derivedOrderCommand: derived,
  };
}

function readUint48BigEndian(bytes: Uint8Array, offset: number): bigint {
  return (
    (BigInt(bytes[offset]) << 40n) |
    (BigInt(bytes[offset + 1]) << 32n) |
    (BigInt(bytes[offset + 2]) << 24n) |
    (BigInt(bytes[offset + 3]) << 16n) |
    (BigInt(bytes[offset + 4]) << 8n) |
    BigInt(bytes[offset + 5])
  );
}

function parseItch50(rawHex: string): ProtocolParseResult {
  const errors: string[] = [];
  let cleanHex = rawHex.replace(/[\s:-]/g, "").toUpperCase();
  if (cleanHex.startsWith("0X")) cleanHex = cleanHex.slice(2);

  if (cleanHex.length === 0 || cleanHex.length % 2 !== 0 || !/^[0-9A-F]+$/.test(cleanHex)) {
    return {
      protocolDetected: "ITCH_5_0",
      messageType: "?",
      messageTypeName: "InvalidHexFrame",
      valid: false,
      checksumValid: false,
      bodyLengthValid: false,
      validationErrors: ["Input is not a valid even-length hexadecimal ITCH 5.0 frame"],
      fields: [],
      normalizedWire: cleanHex,
      hexDump: "",
      derivedOrderCommand: null,
    };
  }

  const bytes = hexToBytes(cleanHex);
  const view = new DataView(bytes.buffer);
  const msgType = String.fromCharCode(bytes[0]);
  const expectedLengths: Record<string, number> = { A: 36, E: 31, X: 23, D: 19, H: 25 };
  const typeNames: Record<string, string> = {
    A: "AddOrderNoMpid (36B)",
    E: "OrderExecuted (31B)",
    X: "OrderCancel (23B)",
    D: "OrderDelete (19B)",
    H: "StockTradingAction (25B)",
  };
  const expectedLen = expectedLengths[msgType] ?? -1;
  const msgTypeName = typeNames[msgType] ?? `UnsupportedItchType (0x${bytes[0].toString(16).toUpperCase().padStart(2, "0")})`;
  const lenValid = expectedLen > 0 && bytes.length === expectedLen;

  if (expectedLen < 0) {
    errors.push(`Unsupported ITCH 5.0 message type byte: 0x${bytes[0].toString(16).toUpperCase().padStart(2, "0")}`);
  } else if (!lenValid) {
    errors.push(`ITCH '${msgType}' frame length mismatch: expected ${expectedLen} bytes, received ${bytes.length} bytes`);
  }

  const fields: ProtocolFieldItem[] = [];
  let derived: OrderCommand | null = null;

  if (bytes.length >= 11 && expectedLen > 0) {
    const locate = view.getUint16(1, false);
    const tracking = view.getUint16(3, false);
    const tsNs = readUint48BigEndian(bytes, 5);
    fields.push({ key: "MessageType", name: "Message Type", rawValue: bytesToHex(bytes.slice(0, 1)), decodedValue: `'${msgType}' (${msgTypeName})`, offsetOrTag: "0..0 (1B)" });
    fields.push({ key: "StockLocate", name: "Stock Locate", rawValue: bytesToHex(bytes.slice(1, 3)), decodedValue: String(locate), offsetOrTag: "1..2 (2B)" });
    fields.push({ key: "TrackingNumber", name: "Tracking Number", rawValue: bytesToHex(bytes.slice(3, 5)), decodedValue: String(tracking), offsetOrTag: "3..4 (2B)" });
    fields.push({ key: "Timestamp", name: "Nanoseconds Since Midnight", rawValue: bytesToHex(bytes.slice(5, 11)), decodedValue: `${tsNs.toLocaleString("en-US")} ns`, offsetOrTag: "5..10 (6B)" });

    if (msgType === "A" && lenValid) {
      const orderRef = view.getBigUint64(11, false);
      const sideChar = String.fromCharCode(bytes[19]);
      const shares = view.getUint32(20, false);
      const stock = new TextDecoder("ascii").decode(bytes.slice(24, 32)).trim();
      const price4 = view.getUint32(32, false);
      const priceTicks = Math.round(price4 / 100);

      fields.push({ key: "OrderReferenceNumber", name: "Order Reference #", rawValue: bytesToHex(bytes.slice(11, 19)), decodedValue: orderRef.toString(), offsetOrTag: "11..18 (8B)" });
      fields.push({ key: "BuySellIndicator", name: "Side Indicator", rawValue: bytesToHex(bytes.slice(19, 20)), decodedValue: sideChar === "S" ? "SELL ('S')" : "BUY ('B')", offsetOrTag: "19..19 (1B)" });
      fields.push({ key: "Shares", name: "Share Quantity", rawValue: bytesToHex(bytes.slice(20, 24)), decodedValue: shares.toLocaleString("en-US"), offsetOrTag: "20..23 (4B)" });
      fields.push({ key: "Stock", name: "Symbol (ASCII 8B)", rawValue: bytesToHex(bytes.slice(24, 32)), decodedValue: stock, offsetOrTag: "24..31 (8B)" });
      fields.push({ key: "Price", name: "Price(4) Fixed-Point", rawValue: bytesToHex(bytes.slice(32, 36)), decodedValue: `$${(price4 / 10000).toFixed(4)}`, offsetOrTag: "32..35 (4B)" });

      derived = {
        orderId: `ITCH-${orderRef.toString()}`,
        action: "NEW",
        side: sideChar === "S" ? "SELL" : "BUY",
        type: "LIMIT",
        priceTicks,
        quantity: shares,
        displayQty: shares,
        traderId: "TRD-ITCH",
        stpMode: "NONE",
      };
    } else if (msgType === "E" && lenValid) {
      const orderRef = view.getBigUint64(11, false);
      const execShares = view.getUint32(19, false);
      const matchNo = view.getBigUint64(23, false);
      fields.push({ key: "OrderReferenceNumber", name: "Order Reference #", rawValue: bytesToHex(bytes.slice(11, 19)), decodedValue: orderRef.toString(), offsetOrTag: "11..18 (8B)" });
      fields.push({ key: "ExecutedShares", name: "Executed Shares", rawValue: bytesToHex(bytes.slice(19, 23)), decodedValue: execShares.toLocaleString("en-US"), offsetOrTag: "19..22 (4B)" });
      fields.push({ key: "MatchNumber", name: "Exchange Match #", rawValue: bytesToHex(bytes.slice(23, 31)), decodedValue: matchNo.toString(), offsetOrTag: "23..30 (8B)" });
    } else if (msgType === "X" && lenValid) {
      const orderRef = view.getBigUint64(11, false);
      const cancelShares = view.getUint32(19, false);
      fields.push({ key: "OrderReferenceNumber", name: "Order Reference #", rawValue: bytesToHex(bytes.slice(11, 19)), decodedValue: orderRef.toString(), offsetOrTag: "11..18 (8B)" });
      fields.push({ key: "CancelledShares", name: "Cancelled Shares", rawValue: bytesToHex(bytes.slice(19, 23)), decodedValue: cancelShares.toLocaleString("en-US"), offsetOrTag: "19..22 (4B)" });
      derived = { orderId: `ITCH-${orderRef.toString()}`, action: "CANCEL", side: "BUY", type: "LIMIT", priceTicks: 0, quantity: cancelShares, displayQty: 0, traderId: "TRD-ITCH", stpMode: "NONE" };
    } else if (msgType === "D" && lenValid) {
      const orderRef = view.getBigUint64(11, false);
      fields.push({ key: "OrderReferenceNumber", name: "Order Reference #", rawValue: bytesToHex(bytes.slice(11, 19)), decodedValue: orderRef.toString(), offsetOrTag: "11..18 (8B)" });
      derived = { orderId: `ITCH-${orderRef.toString()}`, action: "CANCEL", side: "BUY", type: "LIMIT", priceTicks: 0, quantity: 0, displayQty: 0, traderId: "TRD-ITCH", stpMode: "NONE" };
    } else if (msgType === "H" && lenValid) {
      const stock = new TextDecoder("ascii").decode(bytes.slice(11, 19)).trim();
      const stateChar = String.fromCharCode(bytes[19]);
      const reason = new TextDecoder("ascii").decode(bytes.slice(21, 25)).trim();
      const stateLabel =
        stateChar === "H" ? "HALTED ('H')" : stateChar === "P" ? "PAUSED / LULD ('P')" : stateChar === "Q" ? "QUOTATION_ONLY ('Q')" : stateChar === "T" ? "TRADING ('T')" : stateChar;
      fields.push({ key: "Stock", name: "Symbol (ASCII 8B)", rawValue: bytesToHex(bytes.slice(11, 19)), decodedValue: stock, offsetOrTag: "11..18 (8B)" });
      fields.push({ key: "TradingState", name: "Trading State", rawValue: bytesToHex(bytes.slice(19, 20)), decodedValue: stateLabel, offsetOrTag: "19..19 (1B)" });
      fields.push({ key: "Reserved", name: "Reserved Byte", rawValue: bytesToHex(bytes.slice(20, 21)), decodedValue: "0x20", offsetOrTag: "20..20 (1B)" });
      fields.push({ key: "Reason", name: "Halt Reason Code", rawValue: bytesToHex(bytes.slice(21, 25)), decodedValue: reason, offsetOrTag: "21..24 (4B)" });
    }
  }

  return {
    protocolDetected: "ITCH_5_0",
    messageType: msgType,
    messageTypeName: msgTypeName,
    valid: errors.length === 0 && lenValid,
    checksumValid: lenValid,
    bodyLengthValid: lenValid,
    validationErrors: errors,
    fields,
    normalizedWire: cleanHex,
    hexDump: formatHexDump(bytes),
    derivedOrderCommand: derived,
  };
}

export function parseProtocolPayload(
  payload: string,
  protocol: "AUTO" | "FIX_4_4" | "ITCH_5_0" = "AUTO",
  reEncode = true
): ProtocolParseResult {
  const trimmed = payload.trim();
  if (!trimmed) {
    return {
      protocolDetected: "UNKNOWN",
      messageType: "?",
      messageTypeName: "EmptyPayload",
      valid: false,
      checksumValid: false,
      bodyLengthValid: false,
      validationErrors: ["Payload cannot be empty"],
      fields: [],
      normalizedWire: "",
      hexDump: "",
      derivedOrderCommand: null,
    };
  }
  const isFix =
    protocol === "FIX_4_4" || (protocol === "AUTO" && (trimmed.toUpperCase().includes("8=FIX") || trimmed.includes("35=")));
  return isFix ? parseFix44(trimmed, reEncode) : parseItch50(trimmed);
}
