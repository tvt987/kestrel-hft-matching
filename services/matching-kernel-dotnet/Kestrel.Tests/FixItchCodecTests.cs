using Kestrel.Api.Engine;
using Kestrel.Api.Models;
using Xunit;

namespace Kestrel.Tests;

public sealed class FixItchCodecTests
{
    [Fact]
    public void Fix44_EncodeAndParseRoundTrip_PassesBodyLengthAndChecksum()
    {
        var cmd = new OrderCommand("CL-1001", "NEW", "BUY", "LIMIT", 18502, 250, 250, "TRD-ALPHA", "NONE");
        string wire = FixItchCodec.EncodeFix44(cmd, "NVDA-X");
        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", wire));

        Assert.Equal("FIX_4_4", parsed.ProtocolDetected);
        Assert.Equal("D", parsed.MessageType);
        Assert.Equal("NewOrderSingle", parsed.MessageTypeName);
        Assert.True(parsed.Valid);
        Assert.True(parsed.BodyLengthValid);
        Assert.True(parsed.ChecksumValid);
        Assert.Empty(parsed.ValidationErrors);
        Assert.NotNull(parsed.DerivedOrderCommand);
        Assert.Equal("CL-1001", parsed.DerivedOrderCommand.OrderId);
        Assert.Equal("BUY", parsed.DerivedOrderCommand.Side);
        Assert.Equal(18502, parsed.DerivedOrderCommand.PriceTicks);
        Assert.Equal(250, parsed.DerivedOrderCommand.Quantity);
    }

    [Fact]
    public void Fix44_IcebergAndStpTags_DecodeAccurately()
    {
        var cmd = new OrderCommand("ICE-99", "NEW", "SELL", "ICEBERG", 18510, 1000, 200, "TRD-MM02", "CANCEL_RESTING");
        string wire = FixItchCodec.EncodeFix44(cmd, "NVDA-X");
        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("AUTO", wire));

        Assert.True(parsed.Valid);
        Assert.NotNull(parsed.DerivedOrderCommand);
        Assert.Equal("ICEBERG", parsed.DerivedOrderCommand.Type);
        Assert.Equal(200, parsed.DerivedOrderCommand.DisplayQty);
        Assert.Equal("CANCEL_RESTING", parsed.DerivedOrderCommand.StpMode);
        Assert.Contains(parsed.Fields, f => f.Key == "111" && f.RawValue == "200");
        Assert.Contains(parsed.Fields, f => f.Key == "1094" && f.RawValue == "1");
    }

    [Fact]
    public void Fix44_PostOnlyAndIocFokTags_DecodeAccurately()
    {
        string poWire = FixItchCodec.EncodeFix44(new OrderCommand("PO-1", "NEW", "BUY", "POST_ONLY", 18499, 100, 100, "MM1"));
        var poParsed = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", poWire));
        Assert.True(poParsed.Valid);
        Assert.Equal("POST_ONLY", poParsed.DerivedOrderCommand?.Type);

        string fokWire = FixItchCodec.EncodeFix44(new OrderCommand("FOK-1", "NEW", "SELL", "FOK", 18498, 500, 500, "ALPHA", "CANCEL_AGGRESSING"));
        var fokParsed = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", fokWire));
        Assert.True(fokParsed.Valid);
        Assert.Equal("FOK", fokParsed.DerivedOrderCommand?.Type);
        Assert.Equal("CANCEL_AGGRESSING", fokParsed.DerivedOrderCommand?.StpMode);
    }

    [Fact]
    public void Fix44_OrderCancelAndReplace_MapToCancelAndReplaceActions()
    {
        string cancelWire = FixItchCodec.EncodeFix44(new OrderCommand("CXL-1", "CANCEL", "BUY", "LIMIT", 18500, 100));
        var cancelRes = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", cancelWire));
        Assert.True(cancelRes.Valid);
        Assert.Equal("F", cancelRes.MessageType);
        Assert.Equal("CANCEL", cancelRes.DerivedOrderCommand?.Action);

        string replaceWire = FixItchCodec.EncodeFix44(new OrderCommand("RPL-1", "REPLACE", "SELL", "LIMIT", 18508, 300));
        var replaceRes = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", replaceWire));
        Assert.True(replaceRes.Valid);
        Assert.Equal("G", replaceRes.MessageType);
        Assert.Equal("REPLACE", replaceRes.DerivedOrderCommand?.Action);
    }

    [Fact]
    public void Fix44_CorruptedChecksum_DetectedAndFlaggedInvalid()
    {
        string wire = FixItchCodec.EncodeFix44(new OrderCommand("CS-1", "NEW", "BUY", "LIMIT", 18500, 100));
        int idx = wire.IndexOf("|10=", StringComparison.Ordinal);
        string corrupted = wire[..(idx + 4)] + "999|";

        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", corrupted));
        Assert.False(parsed.Valid);
        Assert.False(parsed.ChecksumValid);
        Assert.True(parsed.BodyLengthValid);
        Assert.Contains(parsed.ValidationErrors, e => e.Contains("CheckSum mismatch", StringComparison.Ordinal));
    }

    [Fact]
    public void Fix44_WrongBodyLength_DetectedAndFlaggedInvalid()
    {
        string wire = FixItchCodec.EncodeFix44(new OrderCommand("BL-1", "NEW", "BUY", "LIMIT", 18500, 100));
        string corrupted = wire.Replace("|9=", "|9=9", StringComparison.Ordinal);
        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("FIX_4_4", corrupted));

        Assert.False(parsed.Valid);
        Assert.False(parsed.BodyLengthValid);
    }

    [Fact]
    public void Fix44_SupportsRealSohDelimiterByte0x01()
    {
        string wire = FixItchCodec.EncodeFix44(new OrderCommand("SOH-1", "NEW", "BUY", "IOC", 18505, 150)).Replace('|', '\u0001');
        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("AUTO", wire));
        Assert.True(parsed.Valid);
        Assert.Equal("IOC", parsed.DerivedOrderCommand?.Type);
    }

    [Fact]
    public void Itch50_AddOrderEncodeAndParseRoundTrip_36BytesExact()
    {
        string hex = FixItchCodec.EncodeItchAddOrder(
            stockLocate: 42,
            trackingNumber: 7,
            timestampNs: 34_200_000_123_456UL,
            orderRef: 900_001UL,
            side: "BUY",
            shares: 400u,
            symbol: "NVDA-X",
            priceTicks: 18502
        );

        Assert.Equal(72, hex.Length); // 36 bytes = 72 hex chars
        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("AUTO", hex));

        Assert.Equal("ITCH_5_0", parsed.ProtocolDetected);
        Assert.Equal("A", parsed.MessageType);
        Assert.True(parsed.Valid);
        Assert.NotNull(parsed.DerivedOrderCommand);
        Assert.Equal("ITCH-900001", parsed.DerivedOrderCommand.OrderId);
        Assert.Equal("BUY", parsed.DerivedOrderCommand.Side);
        Assert.Equal(400, parsed.DerivedOrderCommand.Quantity);
        Assert.Equal(18502, parsed.DerivedOrderCommand.PriceTicks);
        Assert.Contains(parsed.Fields, f => f.Key == "Price" && f.DecodedValue == "$185.0200");
    }

    [Fact]
    public void Itch50_StockTradingActionLuldHalt_Decodes25ByteFrame()
    {
        string hex = FixItchCodec.EncodeItchTradingAction(
            stockLocate: 42,
            trackingNumber: 9,
            timestampNs: 34_205_000_000_000UL,
            symbol: "NVDA-X",
            tradingState: 'H',
            reasonCode: "LUDP"
        );

        Assert.Equal(50, hex.Length); // 25 bytes
        var parsed = FixItchCodec.Parse(new ProtocolParseRequest("ITCH_5_0", hex));
        Assert.True(parsed.Valid);
        Assert.Equal("H", parsed.MessageType);
        Assert.Contains(parsed.Fields, f => f.Key == "TradingState" && f.DecodedValue.Contains("HALTED", StringComparison.Ordinal));
        Assert.Contains(parsed.Fields, f => f.Key == "Reason" && f.DecodedValue == "LUDP");
    }

    [Fact]
    public void Itch50_OrderExecutedCancelDeleteFrames_DecodeCleanly()
    {
        // 'E' (31 bytes): type=45, locate=002A, track=0001, ts=0000000003E8 (1000ns), ref=0000000000000064 (100), shares=00000032 (50), match=00000000000003E7 (999)
        string execHex = "45002A00010000000003E800000000000000640000003200000000000003E7";
        var execRes = FixItchCodec.Parse(new ProtocolParseRequest("ITCH_5_0", execHex));
        Assert.True(execRes.Valid);
        Assert.Equal("E", execRes.MessageType);
        Assert.Contains(execRes.Fields, f => f.Key == "MatchNumber" && f.DecodedValue == "999");

        // 'X' (23 bytes): type=58
        string cancelHex = "58002A00010000000003E8000000000000006400000019";
        var cancelRes = FixItchCodec.Parse(new ProtocolParseRequest("ITCH_5_0", cancelHex));
        Assert.True(cancelRes.Valid);
        Assert.Equal("X", cancelRes.MessageType);
        Assert.Equal("CANCEL", cancelRes.DerivedOrderCommand?.Action);

        // 'D' (19 bytes): type=44
        string delHex = "44002A00010000000003E80000000000000064";
        var delRes = FixItchCodec.Parse(new ProtocolParseRequest("ITCH_5_0", delHex));
        Assert.True(delRes.Valid);
        Assert.Equal("D", delRes.MessageType);
        Assert.Equal("ITCH-100", delRes.DerivedOrderCommand?.OrderId);
    }

    [Fact]
    public void Itch50_InvalidHexAndTruncatedFrame_ReportValidationErrors()
    {
        var badHex = FixItchCodec.Parse(new ProtocolParseRequest("ITCH_5_0", "ZZZZ"));
        Assert.False(badHex.Valid);
        Assert.NotEmpty(badHex.ValidationErrors);

        var shortAdd = FixItchCodec.Parse(new ProtocolParseRequest("ITCH_5_0", "41002A00010000"));
        Assert.False(shortAdd.Valid);
        Assert.Contains(shortAdd.ValidationErrors, e => e.Contains("length mismatch", StringComparison.Ordinal));
    }

    [Fact]
    public void EmptyPayload_ReturnsInvalidResponseCleanly()
    {
        var res = FixItchCodec.Parse(new ProtocolParseRequest("AUTO", "   "));
        Assert.False(res.Valid);
        Assert.Equal("UNKNOWN", res.ProtocolDetected);
    }
}
