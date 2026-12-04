namespace Kestrel.Api.Models;

public sealed record OrderCommand(
    string OrderId,
    string Action = "NEW",
    string Side = "BUY",
    string Type = "LIMIT",
    long PriceTicks = 18500,
    long Quantity = 100,
    long DisplayQty = 0,
    string TraderId = "TRD-ALPHA",
    string StpMode = "NONE",
    long TimestampNs = 0
);

public sealed record LuldConfig(
    bool Enabled = true,
    long ReferencePriceTicks = 18500,
    int BandBps = 500,
    long HaltThresholdMs = 15000,
    int BreachesToHalt = 3
);

public sealed record MatchRequest(
    string Symbol = "NVDA-X",
    LuldConfig? Luld = null,
    IReadOnlyList<OrderCommand>? InitialOrders = null,
    IReadOnlyList<OrderCommand>? Orders = null
);

public sealed record TradeExecution(
    string TradeId,
    long Sequence,
    string AggressorOrderId,
    string RestingOrderId,
    string AggressorSide,
    long PriceTicks,
    double Price,
    long Quantity,
    string AggressorTraderId,
    string RestingTraderId,
    long TimestampNs
);

public sealed record EngineEvent(
    long Sequence,
    string EventType,
    string OrderId,
    string Detail,
    long PriceTicks,
    long Quantity,
    long TimestampNs
);

public sealed record L3RestingOrderView(
    string OrderId,
    string Side,
    string Type,
    long PriceTicks,
    double Price,
    long VisibleQty,
    long HiddenQty,
    long RemainingQty,
    long DisplayQty,
    string TraderId,
    long PrioritySeq
);

public sealed record PriceLevelSummary(
    long PriceTicks,
    double Price,
    long VisibleQty,
    long HiddenQty,
    long TotalQty,
    int OrderCount,
    IReadOnlyList<L3RestingOrderView> Orders
);

public sealed record LuldStatus(
    bool Enabled,
    string State,
    long ReferencePriceTicks,
    double ReferencePrice,
    int BandBps,
    long LowerBandTicks,
    double LowerBand,
    long UpperBandTicks,
    double UpperBand,
    long LimitStateDurationMs,
    long HaltThresholdMs,
    int BreachCount,
    int HaltCount
);

public sealed record BookMetrics(
    long? BestBidTicks,
    double? BestBid,
    long? BestAskTicks,
    double? BestAsk,
    long? SpreadTicks,
    double? SpreadBps,
    double? MidPrice,
    long TotalBidVisibleQty,
    long TotalAskVisibleQty,
    long TotalHiddenQty,
    double ImbalanceRatio,
    int TotalFills,
    long TotalVolume,
    int StpTriggers,
    int IcebergReplenishments,
    int RejectedOrders,
    int CancelledOrders
);

public sealed record MatchResponse(
    string Symbol,
    string EngineVersion,
    LuldStatus Luld,
    BookMetrics Metrics,
    IReadOnlyList<PriceLevelSummary> Bids,
    IReadOnlyList<PriceLevelSummary> Asks,
    IReadOnlyList<TradeExecution> Trades,
    IReadOnlyList<EngineEvent> Events,
    string TradeTapeSha256
);

public sealed record StressBurstRequest(
    string Symbol = "NVDA-X",
    int OrderCount = 10000,
    uint Seed = 20260401,
    bool LuldEnabled = true,
    int LuldBandBps = 500,
    bool FlashCrashShock = false,
    double IcebergRatio = 0.12,
    double StpRatio = 0.08,
    double CancelRatio = 0.15
);

public sealed record PricePointSample(
    int OrderIndex,
    long PriceTicks,
    double Price,
    string LuldState
);

public sealed record StressBurstResponse(
    string Symbol,
    int OrderCount,
    uint Seed,
    bool FlashCrashShock,
    double ElapsedMs,
    double ThroughputOrdersPerSec,
    int TotalFills,
    long TotalVolume,
    int CancelledOrders,
    int RejectedOrders,
    int StpTriggers,
    int IcebergReplenishments,
    LuldStatus Luld,
    BookMetrics Metrics,
    IReadOnlyList<PricePointSample> PriceTrajectory,
    IReadOnlyList<PriceLevelSummary> TopBids,
    IReadOnlyList<PriceLevelSummary> TopAsks,
    string TradeTapeSha256
);

public sealed record TickToTradeRequest(
    double LoadFactor = 0.65,
    int RingBufferSize = 65536,
    bool ZeroAllocPool = true,
    int PayloadBytes = 128
);

public sealed record LatencyStage(
    string StageName,
    string Layer,
    double P50Ns,
    double P99Ns,
    double SharePct
);

public sealed record LatencyCdfPoint(
    double Percentile,
    double KernelTcpNs,
    double SolarflareBypassNs,
    double FpgaHardwareNs
);

public sealed record ArchitectureLatencyProfile(
    string ProfileId,
    string Label,
    double P50Ns,
    double P90Ns,
    double P99Ns,
    double P999Ns,
    double P9999Ns,
    double MaxNs,
    double SpeedupVsKernel,
    double MaxThroughputOpsPerSec,
    IReadOnlyList<LatencyStage> Stages
);

public sealed record RingBufferTelemetry(
    int RingSizeSlots,
    int CacheLineBytes,
    int SlotStrideBytes,
    bool FalseSharingEliminated,
    bool ZeroAllocHotPath,
    double EstimatedGcPauseP999Ns,
    double LoadFactor
);

public sealed record TickToTradeResponse(
    string EngineVersion,
    RingBufferTelemetry Disruptor,
    IReadOnlyList<ArchitectureLatencyProfile> Profiles,
    IReadOnlyList<LatencyCdfPoint> CdfCurve,
    double BypassVsKernelSpeedup,
    double FpgaVsKernelSpeedup,
    double FpgaVsBypassSpeedup
);

public sealed record ProtocolParseRequest(
    string Protocol = "AUTO",
    string Payload = "",
    bool ReEncode = true
);

public sealed record ProtocolFieldItem(
    string Key,
    string Name,
    string RawValue,
    string DecodedValue,
    string OffsetOrTag
);

public sealed record ProtocolParseResponse(
    string ProtocolDetected,
    string MessageType,
    string MessageTypeName,
    bool Valid,
    bool ChecksumValid,
    bool BodyLengthValid,
    IReadOnlyList<string> ValidationErrors,
    IReadOnlyList<ProtocolFieldItem> Fields,
    string NormalizedWire,
    string HexDump,
    OrderCommand? DerivedOrderCommand
);
