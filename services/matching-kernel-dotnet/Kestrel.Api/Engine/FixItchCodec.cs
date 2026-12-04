using System.Buffers.Binary;
using System.Globalization;
using System.Text;
using Kestrel.Api.Models;

namespace Kestrel.Api.Engine;

public static class FixItchCodec
{
    private static readonly Dictionary<string, string> FixTagNames = new(StringComparer.Ordinal)
    {
        ["8"] = "BeginString",
        ["9"] = "BodyLength",
        ["10"] = "CheckSum",
        ["11"] = "ClOrdID",
        ["18"] = "ExecInst",
        ["34"] = "MsgSeqNum",
        ["35"] = "MsgType",
        ["38"] = "OrderQty",
        ["40"] = "OrdType",
        ["41"] = "OrigClOrdID",
        ["44"] = "Price",
        ["49"] = "SenderCompID",
        ["52"] = "SendingTime",
        ["54"] = "Side",
        ["55"] = "Symbol",
        ["56"] = "TargetCompID",
        ["59"] = "TimeInForce",
        ["111"] = "MaxFloor (Iceberg)",
        ["1094"] = "SelfTradePrevention"
    };

    private static readonly Dictionary<string, string> FixMsgTypes = new(StringComparer.Ordinal)
    {
        ["D"] = "NewOrderSingle",
        ["F"] = "OrderCancelRequest",
        ["G"] = "OrderCancelReplaceRequest",
        ["8"] = "ExecutionReport",
        ["9"] = "OrderCancelReject"
    };

    public static ProtocolParseResponse Parse(ProtocolParseRequest request)
    {
        var proto = string.IsNullOrWhiteSpace(request.Protocol) ? "AUTO" : request.Protocol.Trim().ToUpperInvariant();
        var raw = request.Payload?.Trim() ?? string.Empty;

        if (string.IsNullOrEmpty(raw))
        {
            return new ProtocolParseResponse(
                "UNKNOWN",
                "?",
                "EmptyPayload",
                false,
                false,
                false,
                ["Payload cannot be empty"],
                [],
                string.Empty,
                string.Empty,
                null
            );
        }

        bool isFix = proto == "FIX_4_4" || (proto == "AUTO" && (raw.Contains("8=FIX", StringComparison.OrdinalIgnoreCase) || raw.Contains("35=", StringComparison.Ordinal)));
        return isFix ? ParseFix44(raw, request.ReEncode) : ParseItch50(raw);
    }

    public static string EncodeFix44(OrderCommand cmd, string symbol = "NVDA-X", string sender = "KESTREL_CLI", string target = "KESTREL_ME", int seqNum = 1)
    {
        var action = string.IsNullOrWhiteSpace(cmd.Action) ? "NEW" : cmd.Action.Trim().ToUpperInvariant();
        string msgType = action switch
        {
            "CANCEL" => "F",
            "REPLACE" => "G",
            _ => "D"
        };

        var bodyTags = new List<string>
        {
            $"35={msgType}",
            $"49={sender}",
            $"56={target}",
            $"34={seqNum}",
            "52=20261204-07:15:00.000",
            $"11={cmd.OrderId}",
            $"55={symbol.Trim().ToUpperInvariant()}",
            $"54={(string.Equals(cmd.Side, "SELL", StringComparison.OrdinalIgnoreCase) ? "2" : "1")}"
        };

        if (action is "CANCEL" or "REPLACE")
        {
            bodyTags.Add($"41={cmd.OrderId}");
        }

        if (action != "CANCEL")
        {
            bodyTags.Add($"38={cmd.Quantity}");
            bodyTags.Add("40=2");
            bodyTags.Add(string.Create(CultureInfo.InvariantCulture, $"44={cmd.PriceTicks / 100.0:F2}"));

            string type = (cmd.Type ?? "LIMIT").Trim().ToUpperInvariant();
            string tif = type switch
            {
                "IOC" => "3",
                "FOK" => "4",
                _ => "0"
            };
            bodyTags.Add($"59={tif}");

            if (type == "POST_ONLY")
            {
                bodyTags.Add("18=6");
            }

            if (type == "ICEBERG" && cmd.DisplayQty > 0)
            {
                bodyTags.Add($"111={cmd.DisplayQty}");
            }

            string stp = (cmd.StpMode ?? "NONE").Trim().ToUpperInvariant();
            if (stp == "CANCEL_RESTING")
            {
                bodyTags.Add("1094=1");
            }
            else if (stp == "CANCEL_AGGRESSING")
            {
                bodyTags.Add("1094=2");
            }
        }

        string bodySoh = string.Join('\u0001', bodyTags) + "\u0001";
        int bodyLen = Encoding.ASCII.GetByteCount(bodySoh);
        string headerAndBody = $"8=FIX.4.4\u00019={bodyLen}\u0001{bodySoh}";
        int sum = 0;
        foreach (byte b in Encoding.ASCII.GetBytes(headerAndBody))
        {
            sum += b;
        }
        string checksum = (sum % 256).ToString("D3", CultureInfo.InvariantCulture);
        string fullSoh = $"{headerAndBody}10={checksum}\u0001";
        return fullSoh.Replace('\u0001', '|');
    }

    public static string EncodeItchAddOrder(
        ushort stockLocate,
        ushort trackingNumber,
        ulong timestampNs,
        ulong orderRef,
        string side,
        uint shares,
        string symbol,
        long priceTicks)
    {
        byte[] buf = new byte[36];
        buf[0] = (byte)'A';
        BinaryPrimitives.WriteUInt16BigEndian(buf.AsSpan(1, 2), stockLocate);
        BinaryPrimitives.WriteUInt16BigEndian(buf.AsSpan(3, 2), trackingNumber);
        // 6-byte big-endian timestamp
        buf[5] = (byte)((timestampNs >> 40) & 0xFF);
        buf[6] = (byte)((timestampNs >> 32) & 0xFF);
        buf[7] = (byte)((timestampNs >> 24) & 0xFF);
        buf[8] = (byte)((timestampNs >> 16) & 0xFF);
        buf[9] = (byte)((timestampNs >> 8) & 0xFF);
        buf[10] = (byte)(timestampNs & 0xFF);
        BinaryPrimitives.WriteUInt64BigEndian(buf.AsSpan(11, 8), orderRef);
        buf[19] = string.Equals(side, "SELL", StringComparison.OrdinalIgnoreCase) ? (byte)'S' : (byte)'B';
        BinaryPrimitives.WriteUInt32BigEndian(buf.AsSpan(20, 4), shares);

        string paddedSym = (symbol ?? "NVDA-X").Trim().ToUpperInvariant().PadRight(8)[..8];
        Encoding.ASCII.GetBytes(paddedSym, buf.AsSpan(24, 8));

        // NASDAQ ITCH 5.0 Price(4): integer with 4 implied decimal places ($0.0001). Our tick is $0.01 => * 100.
        uint itchPrice4 = (uint)Math.Max(0, priceTicks * 100L);
        BinaryPrimitives.WriteUInt32BigEndian(buf.AsSpan(32, 4), itchPrice4);

        return Convert.ToHexString(buf);
    }

    public static string EncodeItchTradingAction(
        ushort stockLocate,
        ushort trackingNumber,
        ulong timestampNs,
        string symbol,
        char tradingState,
        string reasonCode)
    {
        byte[] buf = new byte[25];
        buf[0] = (byte)'H';
        BinaryPrimitives.WriteUInt16BigEndian(buf.AsSpan(1, 2), stockLocate);
        BinaryPrimitives.WriteUInt16BigEndian(buf.AsSpan(3, 2), trackingNumber);
        buf[5] = (byte)((timestampNs >> 40) & 0xFF);
        buf[6] = (byte)((timestampNs >> 32) & 0xFF);
        buf[7] = (byte)((timestampNs >> 24) & 0xFF);
        buf[8] = (byte)((timestampNs >> 16) & 0xFF);
        buf[9] = (byte)((timestampNs >> 8) & 0xFF);
        buf[10] = (byte)(timestampNs & 0xFF);

        string paddedSym = (symbol ?? "NVDA-X").Trim().ToUpperInvariant().PadRight(8)[..8];
        Encoding.ASCII.GetBytes(paddedSym, buf.AsSpan(11, 8));
        buf[19] = (byte)tradingState;
        buf[20] = 0x20; // Reserved space
        string paddedReason = (reasonCode ?? "LUDP").Trim().ToUpperInvariant().PadRight(4)[..4];
        Encoding.ASCII.GetBytes(paddedReason, buf.AsSpan(21, 4));

        return Convert.ToHexString(buf);
    }

    private static ProtocolParseResponse ParseFix44(string raw, bool reEncode)
    {
        var errors = new List<string>();
        string sohWire = raw.Contains('\u0001') ? raw : raw.Replace('|', '\u0001');
        if (!sohWire.EndsWith('\u0001'))
        {
            sohWire += '\u0001';
        }

        string[] parts = sohWire.Split('\u0001', StringSplitOptions.RemoveEmptyEntries);
        var fields = new List<ProtocolFieldItem>(parts.Length);
        var tagMap = new Dictionary<string, string>(StringComparer.Ordinal);

        foreach (var token in parts)
        {
            int eq = token.IndexOf('=');
            if (eq <= 0 || eq == token.Length - 1)
            {
                errors.Add($"Malformed tag=value token: '{token}'");
                continue;
            }

            string tag = token[..eq].Trim();
            string val = token[(eq + 1)..].Trim();
            tagMap[tag] = val;
            string name = FixTagNames.GetValueOrDefault(tag, $"Tag_{tag}");
            fields.Add(new ProtocolFieldItem(tag, name, val, DecodeFixValue(tag, val), $"Tag {tag}"));
        }

        if (!tagMap.TryGetValue("8", out var beginStr) || !beginStr.StartsWith("FIX.4.4", StringComparison.Ordinal))
        {
            errors.Add("Missing or non-FIX.4.4 BeginString (Tag 8)");
        }

        // BodyLength (Tag 9): byte count strictly after "9=...<SOH>" and strictly before "10=..."
        bool bodyLengthValid = false;
        int idxTag9End = sohWire.IndexOf("\u00019=", StringComparison.Ordinal);
        int idxTag10Start = sohWire.IndexOf("\u000110=", StringComparison.Ordinal);
        if (idxTag9End >= 0 && idxTag10Start > idxTag9End && tagMap.TryGetValue("9", out var declaredLenStr) && int.TryParse(declaredLenStr, out int declaredLen))
        {
            int bodyStart = sohWire.IndexOf('\u0001', idxTag9End + 1) + 1;
            int actualLen = Encoding.ASCII.GetByteCount(sohWire.AsSpan(bodyStart, idxTag10Start - bodyStart + 1));
            bodyLengthValid = actualLen == declaredLen;
            if (!bodyLengthValid)
            {
                errors.Add($"BodyLength mismatch: declared {declaredLen}, actual {actualLen}");
            }
        }
        else
        {
            errors.Add("Missing Tag 9 (BodyLength) or Tag 10 (CheckSum)");
        }

        // CheckSum (Tag 10): sum of all bytes prior to "10=" modulo 256 formatted as 3 digits
        bool checksumValid = false;
        if (idxTag10Start >= 0 && tagMap.TryGetValue("10", out var declaredCs))
        {
            int checksumEnd = idxTag10Start + 1;
            int sum = 0;
            foreach (byte b in Encoding.ASCII.GetBytes(sohWire[..checksumEnd]))
            {
                sum += b;
            }
            string expectedCs = (sum % 256).ToString("D3", CultureInfo.InvariantCulture);
            checksumValid = string.Equals(declaredCs, expectedCs, StringComparison.Ordinal);
            if (!checksumValid)
            {
                errors.Add($"CheckSum mismatch: declared {declaredCs}, expected {expectedCs}");
            }
        }

        string msgType = tagMap.GetValueOrDefault("35", "?");
        string msgTypeName = FixMsgTypes.GetValueOrDefault(msgType, "UnknownMsgType");
        var derived = BuildDerivedOrderFromFix(tagMap, msgType);
        string normalizedWire = reEncode && derived is not null
            ? EncodeFix44(derived, tagMap.GetValueOrDefault("55", "NVDA-X"), tagMap.GetValueOrDefault("49", "KESTREL_CLI"), tagMap.GetValueOrDefault("56", "KESTREL_ME"))
            : sohWire.Replace('\u0001', '|');
        string hexDump = FormatHexDump(Encoding.ASCII.GetBytes(sohWire));

        return new ProtocolParseResponse(
            "FIX_4_4",
            msgType,
            msgTypeName,
            errors.Count == 0 && checksumValid && bodyLengthValid,
            checksumValid,
            bodyLengthValid,
            errors,
            fields,
            normalizedWire,
            hexDump,
            derived
        );
    }

    private static OrderCommand? BuildDerivedOrderFromFix(Dictionary<string, string> tags, string msgType)
    {
        if (msgType is not ("D" or "F" or "G"))
        {
            return null;
        }

        string action = msgType switch
        {
            "F" => "CANCEL",
            "G" => "REPLACE",
            _ => "NEW"
        };
        string orderId = tags.GetValueOrDefault("11", tags.GetValueOrDefault("41", "FIX-001"));
        string side = tags.GetValueOrDefault("54", "1") == "2" ? "SELL" : "BUY";
        long qty = long.TryParse(tags.GetValueOrDefault("38", "100"), out var q) ? q : 100;
        long priceTicks = decimal.TryParse(tags.GetValueOrDefault("44", "185.00"), NumberStyles.Float, CultureInfo.InvariantCulture, out var p)
            ? (long)Math.Round(p * 100m)
            : 18500;
        long maxFloor = long.TryParse(tags.GetValueOrDefault("111", "0"), out var mf) ? mf : 0;

        string type = "LIMIT";
        if (tags.GetValueOrDefault("18") == "6")
        {
            type = "POST_ONLY";
        }
        else if (maxFloor > 0 && maxFloor < qty)
        {
            type = "ICEBERG";
        }
        else if (tags.GetValueOrDefault("59") == "3")
        {
            type = "IOC";
        }
        else if (tags.GetValueOrDefault("59") == "4")
        {
            type = "FOK";
        }

        string stp = tags.GetValueOrDefault("1094") switch
        {
            "1" => "CANCEL_RESTING",
            "2" => "CANCEL_AGGRESSING",
            _ => "NONE"
        };
        string trader = tags.GetValueOrDefault("49", "TRD-FIX");
        return new OrderCommand(orderId, action, side, type, priceTicks, qty, maxFloor > 0 ? maxFloor : qty, trader, stp);
    }

    private static string DecodeFixValue(string tag, string val) => tag switch
    {
        "35" => FixMsgTypes.GetValueOrDefault(val, val),
        "54" => val == "1" ? "BUY (1)" : val == "2" ? "SELL (2)" : val,
        "40" => val == "1" ? "Market (1)" : val == "2" ? "Limit (2)" : val,
        "59" => val switch
        {
            "0" => "DAY / GTC (0)",
            "3" => "IOC (3)",
            "4" => "FOK (4)",
            _ => val
        },
        "18" => val == "6" ? "ParticipateDoNotInitiate / POST_ONLY (6)" : val,
        "1094" => val switch
        {
            "1" => "CANCEL_RESTING (1)",
            "2" => "CANCEL_AGGRESSING (2)",
            _ => "NONE"
        },
        _ => val
    };

    private static ProtocolParseResponse ParseItch50(string rawHex)
    {
        var errors = new List<string>();
        string cleanHex = new string(rawHex.Where(c => !char.IsWhiteSpace(c) && c != ':' && c != '-').ToArray()).ToUpperInvariant();
        if (cleanHex.StartsWith("0X", StringComparison.Ordinal))
        {
            cleanHex = cleanHex[2..];
        }

        if (cleanHex.Length == 0 || cleanHex.Length % 2 != 0 || !cleanHex.All(Uri.IsHexDigit))
        {
            return new ProtocolParseResponse(
                "ITCH_5_0",
                "?",
                "InvalidHexFrame",
                false,
                false,
                false,
                ["Input is not a valid even-length hexadecimal ITCH 5.0 frame"],
                [],
                cleanHex,
                string.Empty,
                null
            );
        }

        byte[] bytes = Convert.FromHexString(cleanHex);
        char msgType = (char)bytes[0];
        var fields = new List<ProtocolFieldItem>();
        OrderCommand? derived = null;

        string msgTypeName = msgType switch
        {
            'A' => "AddOrderNoMpid (36B)",
            'E' => "OrderExecuted (31B)",
            'X' => "OrderCancel (23B)",
            'D' => "OrderDelete (19B)",
            'H' => "StockTradingAction (25B)",
            _ => $"UnsupportedItchType (0x{bytes[0]:X2})"
        };

        int expectedLen = msgType switch
        {
            'A' => 36,
            'E' => 31,
            'X' => 23,
            'D' => 19,
            'H' => 25,
            _ => -1
        };

        bool lenValid = expectedLen > 0 && bytes.Length == expectedLen;
        if (expectedLen < 0)
        {
            errors.Add($"Unsupported ITCH 5.0 message type byte: 0x{bytes[0]:X2}");
        }
        else if (!lenValid)
        {
            errors.Add($"ITCH '{msgType}' frame length mismatch: expected {expectedLen} bytes, received {bytes.Length} bytes");
        }

        if (bytes.Length >= 11 && expectedLen > 0)
        {
            ushort locate = BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(1, 2));
            ushort tracking = BinaryPrimitives.ReadUInt16BigEndian(bytes.AsSpan(3, 2));
            ulong tsNs = ReadUInt48BigEndian(bytes.AsSpan(5, 6));

            fields.Add(new("MessageType", "Message Type", Convert.ToHexString(bytes.AsSpan(0, 1)), $"'{msgType}' ({msgTypeName})", "0..0 (1B)"));
            fields.Add(new("StockLocate", "Stock Locate", Convert.ToHexString(bytes.AsSpan(1, 2)), locate.ToString(CultureInfo.InvariantCulture), "1..2 (2B)"));
            fields.Add(new("TrackingNumber", "Tracking Number", Convert.ToHexString(bytes.AsSpan(3, 2)), tracking.ToString(CultureInfo.InvariantCulture), "3..4 (2B)"));
            fields.Add(new("Timestamp", "Nanoseconds Since Midnight", Convert.ToHexString(bytes.AsSpan(5, 6)), $"{tsNs:N0} ns", "5..10 (6B)"));

            if (msgType == 'A' && lenValid)
            {
                ulong orderRef = BinaryPrimitives.ReadUInt64BigEndian(bytes.AsSpan(11, 8));
                char sideChar = (char)bytes[19];
                uint shares = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(20, 4));
                string stock = Encoding.ASCII.GetString(bytes.AsSpan(24, 8)).Trim();
                uint price4 = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(32, 4));
                double priceUsd = price4 / 10000.0;
                long priceTicks = (long)Math.Round(price4 / 100.0);

                fields.Add(new("OrderReferenceNumber", "Order Reference #", Convert.ToHexString(bytes.AsSpan(11, 8)), orderRef.ToString(CultureInfo.InvariantCulture), "11..18 (8B)"));
                fields.Add(new("BuySellIndicator", "Side Indicator", Convert.ToHexString(bytes.AsSpan(19, 1)), sideChar == 'S' ? "SELL ('S')" : "BUY ('B')", "19..19 (1B)"));
                fields.Add(new("Shares", "Share Quantity", Convert.ToHexString(bytes.AsSpan(20, 4)), shares.ToString("N0", CultureInfo.InvariantCulture), "20..23 (4B)"));
                fields.Add(new("Stock", "Symbol (ASCII 8B)", Convert.ToHexString(bytes.AsSpan(24, 8)), stock, "24..31 (8B)"));
                fields.Add(new("Price", "Price(4) Fixed-Point", Convert.ToHexString(bytes.AsSpan(32, 4)), string.Create(CultureInfo.InvariantCulture, $"${priceUsd:F4}"), "32..35 (4B)"));

                derived = new OrderCommand($"ITCH-{orderRef}", "NEW", sideChar == 'S' ? "SELL" : "BUY", "LIMIT", priceTicks, shares, shares, "TRD-ITCH", "NONE");
            }
            else if (msgType == 'E' && lenValid)
            {
                ulong orderRef = BinaryPrimitives.ReadUInt64BigEndian(bytes.AsSpan(11, 8));
                uint execShares = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(19, 4));
                ulong matchNo = BinaryPrimitives.ReadUInt64BigEndian(bytes.AsSpan(23, 8));
                fields.Add(new("OrderReferenceNumber", "Order Reference #", Convert.ToHexString(bytes.AsSpan(11, 8)), orderRef.ToString(CultureInfo.InvariantCulture), "11..18 (8B)"));
                fields.Add(new("ExecutedShares", "Executed Shares", Convert.ToHexString(bytes.AsSpan(19, 4)), execShares.ToString("N0", CultureInfo.InvariantCulture), "19..22 (4B)"));
                fields.Add(new("MatchNumber", "Exchange Match #", Convert.ToHexString(bytes.AsSpan(23, 8)), matchNo.ToString(CultureInfo.InvariantCulture), "23..30 (8B)"));
            }
            else if (msgType == 'X' && lenValid)
            {
                ulong orderRef = BinaryPrimitives.ReadUInt64BigEndian(bytes.AsSpan(11, 8));
                uint cancelShares = BinaryPrimitives.ReadUInt32BigEndian(bytes.AsSpan(19, 4));
                fields.Add(new("OrderReferenceNumber", "Order Reference #", Convert.ToHexString(bytes.AsSpan(11, 8)), orderRef.ToString(CultureInfo.InvariantCulture), "11..18 (8B)"));
                fields.Add(new("CancelledShares", "Cancelled Shares", Convert.ToHexString(bytes.AsSpan(19, 4)), cancelShares.ToString("N0", CultureInfo.InvariantCulture), "19..22 (4B)"));
                derived = new OrderCommand($"ITCH-{orderRef}", "CANCEL", "BUY", "LIMIT", 0, cancelShares, 0, "TRD-ITCH", "NONE");
            }
            else if (msgType == 'D' && lenValid)
            {
                ulong orderRef = BinaryPrimitives.ReadUInt64BigEndian(bytes.AsSpan(11, 8));
                fields.Add(new("OrderReferenceNumber", "Order Reference #", Convert.ToHexString(bytes.AsSpan(11, 8)), orderRef.ToString(CultureInfo.InvariantCulture), "11..18 (8B)"));
                derived = new OrderCommand($"ITCH-{orderRef}", "CANCEL", "BUY", "LIMIT", 0, 0, 0, "TRD-ITCH", "NONE");
            }
            else if (msgType == 'H' && lenValid)
            {
                string stock = Encoding.ASCII.GetString(bytes.AsSpan(11, 8)).Trim();
                char state = (char)bytes[19];
                string reason = Encoding.ASCII.GetString(bytes.AsSpan(21, 4)).Trim();
                string stateLabel = state switch
                {
                    'H' => "HALTED ('H')",
                    'P' => "PAUSED / LULD ('P')",
                    'Q' => "QUOTATION_ONLY ('Q')",
                    'T' => "TRADING ('T')",
                    _ => state.ToString()
                };
                fields.Add(new("Stock", "Symbol (ASCII 8B)", Convert.ToHexString(bytes.AsSpan(11, 8)), stock, "11..18 (8B)"));
                fields.Add(new("TradingState", "Trading State", Convert.ToHexString(bytes.AsSpan(19, 1)), stateLabel, "19..19 (1B)"));
                fields.Add(new("Reserved", "Reserved Byte", Convert.ToHexString(bytes.AsSpan(20, 1)), "0x20", "20..20 (1B)"));
                fields.Add(new("Reason", "Halt Reason Code", Convert.ToHexString(bytes.AsSpan(21, 4)), reason, "21..24 (4B)"));
            }
        }

        return new ProtocolParseResponse(
            "ITCH_5_0",
            msgType.ToString(),
            msgTypeName,
            errors.Count == 0 && lenValid,
            lenValid,
            lenValid,
            errors,
            fields,
            cleanHex,
            FormatHexDump(bytes),
            derived
        );
    }

    private static ulong ReadUInt48BigEndian(ReadOnlySpan<byte> span) =>
        ((ulong)span[0] << 40) |
        ((ulong)span[1] << 32) |
        ((ulong)span[2] << 24) |
        ((ulong)span[3] << 16) |
        ((ulong)span[4] << 8) |
        span[5];

    private static string FormatHexDump(byte[] bytes)
    {
        var sb = new StringBuilder(bytes.Length * 4);
        for (int i = 0; i < bytes.Length; i += 16)
        {
            if (i > 0) sb.Append('\n');
            sb.Append($"{i:X4}  ");
            int chunk = Math.Min(16, bytes.Length - i);
            for (int j = 0; j < 16; j++)
            {
                if (j < chunk) sb.Append($"{bytes[i + j]:X2} ");
                else sb.Append("   ");
            }
            sb.Append(" |");
            for (int j = 0; j < chunk; j++)
            {
                byte b = bytes[i + j];
                sb.Append(b is >= 32 and <= 126 ? (char)b : '.');
            }
            sb.Append('|');
        }
        return sb.ToString();
    }
}
