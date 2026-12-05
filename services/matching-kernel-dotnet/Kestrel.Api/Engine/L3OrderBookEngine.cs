using System.Diagnostics;
using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Kestrel.Api.Models;

namespace Kestrel.Api.Engine;

public sealed class L3OrderBookEngine
{
    public const string Version = "3.0.0";

    private sealed class RestingOrder
    {
        public required string OrderId { get; init; }
        public required string Side { get; init; }
        public required string Type { get; init; }
        public long PriceTicks { get; set; }
        public long RemainingQty { get; set; }
        public long DisplayQty { get; set; }
        public long VisibleQty { get; set; }
        public required string TraderId { get; init; }
        public required string StpMode { get; init; }
        public long PrioritySeq { get; set; }
        public bool IsIceberg => string.Equals(Type, "ICEBERG", StringComparison.OrdinalIgnoreCase);
        public long HiddenQty => Math.Max(0, RemainingQty - VisibleQty);
    }

    private readonly string _symbol;
    private readonly SortedDictionary<long, List<RestingOrder>> _bids = new(Comparer<long>.Create((a, b) => b.CompareTo(a)));
    private readonly SortedDictionary<long, List<RestingOrder>> _asks = new();
    private readonly Dictionary<string, RestingOrder> _orderIndex = new(StringComparer.Ordinal);
    private readonly List<TradeExecution> _trades = new();
    private readonly List<EngineEvent> _events = new();

    private readonly bool _luldEnabled;
    private readonly long _referencePriceTicks;
    private readonly int _bandBps;
    private readonly long _lowerBandTicks;
    private readonly long _upperBandTicks;
    private readonly long _haltThresholdMs;
    private readonly int _breachesToHalt;

    private string _luldState = "NORMAL";
    private long _limitStateDurationMs;
    private int _breachCount;
    private int _haltCount;

    private long _eventSeq;
    private long _tradeSeq;
    private long _prioritySeq;
    private long _clockNs = 1_000_000_000L;

    private int _stpTriggers;
    private int _icebergReplenishments;
    private int _rejectedOrders;
    private int _cancelledOrders;
    private long _totalVolume;

    public L3OrderBookEngine(string symbol = "NVDA-X", LuldConfig? luld = null)
    {
        _symbol = string.IsNullOrWhiteSpace(symbol) ? "NVDA-X" : symbol.Trim().ToUpperInvariant();
        var cfg = luld ?? new LuldConfig();
        _luldEnabled = cfg.Enabled;
        _referencePriceTicks = Math.Max(100, cfg.ReferencePriceTicks);
        _bandBps = Math.Clamp(cfg.BandBps, 50, 5000);
        _haltThresholdMs = Math.Max(1000, cfg.HaltThresholdMs);
        _breachesToHalt = Math.Max(1, cfg.BreachesToHalt);
        _upperBandTicks = (_referencePriceTicks * (10000L + _bandBps)) / 10000L;
        _lowerBandTicks = (_referencePriceTicks * (10000L - _bandBps) + 9999L) / 10000L;
    }

    public static IReadOnlyList<OrderCommand> CreateDefaultSeedBook() =>
    [
        new("SEED-B1", "NEW", "BUY", "LIMIT", 18498, 240, 240, "TRD-MM01", "NONE"),
        new("SEED-B2", "NEW", "BUY", "ICEBERG", 18498, 500, 120, "TRD-MM02", "NONE"),
        new("SEED-B3", "NEW", "BUY", "LIMIT", 18495, 420, 420, "TRD-MM01", "NONE"),
        new("SEED-B4", "NEW", "BUY", "LIMIT", 18490, 680, 680, "TRD-INST1", "NONE"),
        new("SEED-B5", "NEW", "BUY", "LIMIT", 18484, 950, 950, "TRD-INST2", "NONE"),
        new("SEED-B6", "NEW", "BUY", "LIMIT", 18478, 1200, 1200, "TRD-MM03", "NONE"),
        new("SEED-A1", "NEW", "SELL", "LIMIT", 18502, 220, 220, "TRD-MM01", "NONE"),
        new("SEED-A2", "NEW", "SELL", "ICEBERG", 18502, 600, 150, "TRD-MM02", "NONE"),
        new("SEED-A3", "NEW", "SELL", "LIMIT", 18505, 380, 380, "TRD-ALPHA", "NONE"),
        new("SEED-A4", "NEW", "SELL", "LIMIT", 18510, 640, 640, "TRD-INST1", "NONE"),
        new("SEED-A5", "NEW", "SELL", "LIMIT", 18516, 890, 890, "TRD-INST2", "NONE"),
        new("SEED-A6", "NEW", "SELL", "LIMIT", 18522, 1150, 1150, "TRD-MM03", "NONE")
    ];

    public void ResumeFromHalt()
    {
        if (_luldState == "HALTED")
        {
            _luldState = "NORMAL";
            _limitStateDurationMs = 0;
            _breachCount = 0;
            EmitEvent("LULD_RESUMED", "SYSTEM", "Trading resumed after LULD cooling period", _referencePriceTicks, 0, NextClock(0));
        }
    }

    public void Process(OrderCommand rawCmd)
    {
        var action = NormalizeUpper(rawCmd.Action, "NEW");
        var side = NormalizeUpper(rawCmd.Side, "BUY");
        var type = NormalizeUpper(rawCmd.Type, "LIMIT");
        var stp = NormalizeUpper(rawCmd.StpMode, "NONE");
        var traderId = string.IsNullOrWhiteSpace(rawCmd.TraderId) ? "TRD-DEFAULT" : rawCmd.TraderId.Trim();
        var orderId = string.IsNullOrWhiteSpace(rawCmd.OrderId) ? $"ORD-{_eventSeq + 1:D6}" : rawCmd.OrderId.Trim();
        var ts = NextClock(rawCmd.TimestampNs);

        if (action == "CANCEL")
        {
            ProcessCancel(orderId, ts);
            return;
        }

        if (action == "RESUME")
        {
            ResumeFromHalt();
            return;
        }

        if (_luldEnabled && _luldState == "HALTED")
        {
            _rejectedOrders++;
            EmitEvent("LULD_HALTED", orderId, "Order rejected while symbol is in LULD HALTED trading pause", rawCmd.PriceTicks, rawCmd.Quantity, ts);
            return;
        }

        if (action == "REPLACE")
        {
            ProcessReplace(orderId, rawCmd.PriceTicks, rawCmd.Quantity, rawCmd.DisplayQty, ts);
            return;
        }

        if (side is not ("BUY" or "SELL") || rawCmd.PriceTicks <= 0 || rawCmd.Quantity <= 0)
        {
            _rejectedOrders++;
            EmitEvent("REJECTED_INVALID", orderId, "Invalid side, priceTicks, or quantity", rawCmd.PriceTicks, rawCmd.Quantity, ts);
            return;
        }

        if (_orderIndex.ContainsKey(orderId))
        {
            _rejectedOrders++;
            EmitEvent("REJECTED_DUPLICATE_ID", orderId, "Duplicate active orderId", rawCmd.PriceTicks, rawCmd.Quantity, ts);
            return;
        }

        if (!CheckLuldOrderCollar(orderId, side, rawCmd.PriceTicks, rawCmd.Quantity, ts))
        {
            return;
        }

        var displayQty = type == "ICEBERG"
            ? Math.Clamp(rawCmd.DisplayQty > 0 ? rawCmd.DisplayQty : Math.Max(1, rawCmd.Quantity / 4), 1, rawCmd.Quantity)
            : rawCmd.Quantity;

        ExecuteNewOrder(orderId, side, type, rawCmd.PriceTicks, rawCmd.Quantity, displayQty, traderId, stp, ts);
    }

    private void ProcessCancel(string orderId, long ts)
    {
        if (!_orderIndex.TryGetValue(orderId, out var existing))
        {
            EmitEvent("CANCEL_NOT_FOUND", orderId, "Order not active on book", 0, 0, ts);
            return;
        }

        RemoveRestingOrder(existing);
        _cancelledOrders++;
        EmitEvent("CANCELLED", orderId, $"Cancelled remaining {existing.RemainingQty} @ {FormatTicks(existing.PriceTicks)}", existing.PriceTicks, existing.RemainingQty, ts);
    }

    private void ProcessReplace(string orderId, long newPriceTicks, long newQuantity, long newDisplayQty, long ts)
    {
        if (!_orderIndex.TryGetValue(orderId, out var existing))
        {
            _rejectedOrders++;
            EmitEvent("REPLACE_NOT_FOUND", orderId, "Order not active on book for replace", newPriceTicks, newQuantity, ts);
            return;
        }

        if (newPriceTicks <= 0 || newQuantity <= 0)
        {
            _rejectedOrders++;
            EmitEvent("REJECTED_INVALID", orderId, "Invalid replace priceTicks or quantity", newPriceTicks, newQuantity, ts);
            return;
        }

        if (!CheckLuldOrderCollar(orderId, existing.Side, newPriceTicks, newQuantity, ts))
        {
            return;
        }

        // Price unchanged and quantity reduced => preserve FIFO queue priority in place.
        if (newPriceTicks == existing.PriceTicks && newQuantity <= existing.RemainingQty)
        {
            existing.RemainingQty = newQuantity;
            if (existing.IsIceberg)
            {
                var effDisplay = newDisplayQty > 0 ? Math.Min(newDisplayQty, newQuantity) : Math.Min(existing.DisplayQty, newQuantity);
                existing.DisplayQty = Math.Max(1, effDisplay);
                existing.VisibleQty = Math.Min(existing.VisibleQty, newQuantity);
                if (existing.VisibleQty == 0)
                {
                    existing.VisibleQty = Math.Min(existing.DisplayQty, existing.RemainingQty);
                }
            }
            else
            {
                existing.DisplayQty = newQuantity;
                existing.VisibleQty = newQuantity;
            }

            EmitEvent("REPLACED_PRIORITY_KEPT", orderId, $"Quantity reduced to {newQuantity} @ {FormatTicks(newPriceTicks)} keeping FIFO priority", newPriceTicks, newQuantity, ts);
            return;
        }

        // Price changed or quantity increased => cancel old resting priority and re-enter matching/back of queue.
        var side = existing.Side;
        var type = existing.Type;
        var traderId = existing.TraderId;
        var stp = existing.StpMode;
        var resolvedDisplay = type == "ICEBERG"
            ? Math.Clamp(newDisplayQty > 0 ? newDisplayQty : existing.DisplayQty, 1, newQuantity)
            : newQuantity;

        RemoveRestingOrder(existing);
        EmitEvent("REPLACED_PRIORITY_LOST", orderId, $"Re-priced/upsized to {newQuantity} @ {FormatTicks(newPriceTicks)} losing FIFO priority", newPriceTicks, newQuantity, ts);
        ExecuteNewOrder(orderId, side, type, newPriceTicks, newQuantity, resolvedDisplay, traderId, stp, ts);
    }

    private bool CheckLuldOrderCollar(string orderId, string side, long priceTicks, long quantity, long ts)
    {
        if (!_luldEnabled)
        {
            return true;
        }

        var breachesUpper = side == "BUY" && priceTicks > _upperBandTicks;
        var breachesLower = side == "SELL" && priceTicks < _lowerBandTicks;
        if (!breachesUpper && !breachesLower)
        {
            return true;
        }

        _breachCount++;
        _limitStateDurationMs += 5000;
        _luldState = "LIMIT_STATE";
        EmitEvent(
            "LULD_BAND_BREACH",
            orderId,
            $"Order price {FormatTicks(priceTicks)} breached LULD [{FormatTicks(_lowerBandTicks)}, {FormatTicks(_upperBandTicks)}]",
            priceTicks,
            quantity,
            ts
        );

        var bandWidth = Math.Max(1, _upperBandTicks - _referencePriceTicks);
        var severeShock = priceTicks < _lowerBandTicks - bandWidth || priceTicks > _upperBandTicks + bandWidth;
        if (_breachCount >= _breachesToHalt || _limitStateDurationMs >= _haltThresholdMs || severeShock)
        {
            _luldState = "HALTED";
            _haltCount++;
            _rejectedOrders++;
            EmitEvent(
                "LULD_HALT_TRIGGERED",
                orderId,
                $"LULD circuit breaker HALTED trading after {_breachCount} breach(es) / {_limitStateDurationMs}ms limit state",
                priceTicks,
                quantity,
                ts
            );
            return false;
        }

        _rejectedOrders++;
        EmitEvent("LULD_COLLAR_REJECT", orderId, "Rejected outside LULD price band", priceTicks, quantity, ts);
        return false;
    }

    private void ExecuteNewOrder(
        string orderId,
        string side,
        string type,
        long priceTicks,
        long quantity,
        long displayQty,
        string traderId,
        string stp,
        long ts)
    {
        var opposing = side == "BUY" ? _asks : _bids;

        // Post-Only maker check: reject immediately if order would cross the book.
        if (type == "POST_ONLY" && WouldCross(side, priceTicks, opposing))
        {
            _rejectedOrders++;
            EmitEvent("POST_ONLY_WOULD_CROSS", orderId, $"Post-Only {side} @ {FormatTicks(priceTicks)} would cross spread; rejected without book mutation", priceTicks, quantity, ts);
            return;
        }

        // Fill-Or-Kill atomic pre-check: ensure 100% fillable without partial mutation.
        if (type == "FOK" && !CanFullyFillFok(side, priceTicks, quantity, traderId, stp, opposing))
        {
            _rejectedOrders++;
            EmitEvent("FOK_REJECTED", orderId, $"FOK {side} {quantity} @ {FormatTicks(priceTicks)} insufficient crossing liquidity", priceTicks, quantity, ts);
            return;
        }

        long remaining = quantity;
        bool abortedByStp = false;

        while (remaining > 0 && opposing.Count > 0)
        {
            var bestEntry = opposing.First();
            long bestPrice = bestEntry.Key;
            if (!PriceCrosses(side, priceTicks, bestPrice))
            {
                break;
            }

            var levelQueue = bestEntry.Value;
            if (levelQueue.Count == 0)
            {
                opposing.Remove(bestPrice);
                continue;
            }

            var resting = levelQueue[0];

            // Self-Trade Prevention (STP)
            if (stp != "NONE" && string.Equals(resting.TraderId, traderId, StringComparison.Ordinal))
            {
                if (stp == "CANCEL_RESTING")
                {
                    _stpTriggers++;
                    _cancelledOrders++;
                    RemoveRestingOrder(resting);
                    EmitEvent("STP_CANCEL_RESTING", resting.OrderId, $"Self-trade prevented for {traderId}: cancelled resting {resting.OrderId}", resting.PriceTicks, resting.RemainingQty, ts);
                    continue;
                }

                if (stp == "CANCEL_AGGRESSING")
                {
                    _stpTriggers++;
                    _cancelledOrders++;
                    EmitEvent("STP_CANCEL_AGGRESSING", orderId, $"Self-trade prevented for {traderId}: cancelled aggressing remainder {remaining}", priceTicks, remaining, ts);
                    remaining = 0;
                    abortedByStp = true;
                    break;
                }
            }

            long matchableQty = resting.IsIceberg ? resting.VisibleQty : resting.RemainingQty;
            long fillQty = Math.Min(remaining, matchableQty);

            _tradeSeq++;
            var tradeId = $"T-{_tradeSeq:D6}";
            _trades.Add(new TradeExecution(
                tradeId,
                _tradeSeq,
                orderId,
                resting.OrderId,
                side,
                resting.PriceTicks,
                TicksToPrice(resting.PriceTicks),
                fillQty,
                traderId,
                resting.TraderId,
                ts
            ));

            _totalVolume += fillQty;
            remaining -= fillQty;
            resting.RemainingQty -= fillQty;
            resting.VisibleQty -= fillQty;

            if (resting.RemainingQty == 0)
            {
                RemoveRestingOrder(resting);
            }
            else if (resting.IsIceberg && resting.VisibleQty == 0)
            {
                resting.VisibleQty = Math.Min(resting.DisplayQty, resting.RemainingQty);
                resting.PrioritySeq = ++_prioritySeq;
                levelQueue.RemoveAt(0);
                levelQueue.Add(resting);
                _icebergReplenishments++;
                EmitEvent("ICEBERG_REPLENISH", resting.OrderId, $"Iceberg replenished {resting.VisibleQty} (reserve {resting.HiddenQty}) and moved to back of FIFO queue", resting.PriceTicks, resting.VisibleQty, ts);
            }

            // Check if trade printed right on LULD band edge.
            if (_luldEnabled && (bestPrice <= _lowerBandTicks || bestPrice >= _upperBandTicks))
            {
                _breachCount++;
                _limitStateDurationMs += 5000;
                _luldState = "LIMIT_STATE";
                if (_breachCount >= _breachesToHalt || _limitStateDurationMs >= _haltThresholdMs)
                {
                    _luldState = "HALTED";
                    _haltCount++;
                    EmitEvent("LULD_HALT_TRIGGERED", orderId, $"Execution at band edge {FormatTicks(bestPrice)} tripped LULD HALT", bestPrice, fillQty, ts);
                    break;
                }
            }
        }

        if (abortedByStp)
        {
            return;
        }

        if (remaining > 0)
        {
            if (type == "IOC")
            {
                _cancelledOrders++;
                EmitEvent("IOC_CANCEL_REMAINDER", orderId, $"IOC cancelled unfilled remainder {remaining}", priceTicks, remaining, ts);
                return;
            }

            if (_luldEnabled && _luldState == "HALTED")
            {
                _cancelledOrders++;
                EmitEvent("LULD_HALTED_REMAINDER", orderId, $"Cancelled remainder {remaining} after LULD HALT tripped mid-sweep", priceTicks, remaining, ts);
                return;
            }

            var visible = type == "ICEBERG" ? Math.Min(displayQty, remaining) : remaining;
            var rested = new RestingOrder
            {
                OrderId = orderId,
                Side = side,
                Type = type,
                PriceTicks = priceTicks,
                RemainingQty = remaining,
                DisplayQty = type == "ICEBERG" ? displayQty : remaining,
                VisibleQty = visible,
                TraderId = traderId,
                StpMode = stp,
                PrioritySeq = ++_prioritySeq
            };

            var ownSide = side == "BUY" ? _bids : _asks;
            if (!ownSide.TryGetValue(priceTicks, out var queue))
            {
                queue = new List<RestingOrder>();
                ownSide[priceTicks] = queue;
            }
            queue.Add(rested);
            _orderIndex[orderId] = rested;
            EmitEvent("RESTED", orderId, $"Rested {visible} visible ({rested.HiddenQty} hidden) @ {FormatTicks(priceTicks)}", priceTicks, remaining, ts);
        }
        else
        {
            EmitEvent("FILLED", orderId, $"Fully filled {quantity} shares", priceTicks, quantity, ts);
        }
    }

    private static bool PriceCrosses(string incomingSide, long incomingPrice, long restingPrice) =>
        incomingSide == "BUY" ? incomingPrice >= restingPrice : incomingPrice <= restingPrice;

    private static bool WouldCross(string incomingSide, long incomingPrice, SortedDictionary<long, List<RestingOrder>> opposing)
    {
        if (opposing.Count == 0)
        {
            return false;
        }

        long bestOpposing = opposing.First().Key;
        return PriceCrosses(incomingSide, incomingPrice, bestOpposing);
    }

    private static bool CanFullyFillFok(
        string incomingSide,
        long incomingPrice,
        long targetQty,
        string traderId,
        string stp,
        SortedDictionary<long, List<RestingOrder>> opposing)
    {
        long available = 0;
        foreach (var (levelPrice, queue) in opposing)
        {
            if (!PriceCrosses(incomingSide, incomingPrice, levelPrice))
            {
                break;
            }

            foreach (var rest in queue)
            {
                if (stp != "NONE" && string.Equals(rest.TraderId, traderId, StringComparison.Ordinal))
                {
                    if (stp == "CANCEL_RESTING")
                    {
                        continue;
                    }

                    if (stp == "CANCEL_AGGRESSING")
                    {
                        return available >= targetQty;
                    }
                }

                available += rest.RemainingQty;
                if (available >= targetQty)
                {
                    return true;
                }
            }
        }

        return available >= targetQty;
    }

    private void RemoveRestingOrder(RestingOrder order)
    {
        _orderIndex.Remove(order.OrderId);
        var book = order.Side == "BUY" ? _bids : _asks;
        if (book.TryGetValue(order.PriceTicks, out var queue))
        {
            queue.Remove(order);
            if (queue.Count == 0)
            {
                book.Remove(order.PriceTicks);
            }
        }
    }

    private void EmitEvent(string eventType, string orderId, string detail, long priceTicks, long quantity, long ts)
    {
        _eventSeq++;
        _events.Add(new EngineEvent(_eventSeq, eventType, orderId, detail, priceTicks, quantity, ts));
    }

    private long NextClock(long explicitTs)
    {
        if (explicitTs > 0)
        {
            _clockNs = Math.Max(_clockNs, explicitTs);
            return explicitTs;
        }

        _clockNs += 420L;
        return _clockNs;
    }

    public MatchResponse Snapshot(int maxEvents = 500, int maxTrades = 500)
    {
        var bids = BuildLevels(_bids);
        var asks = BuildLevels(_asks);
        var luld = BuildLuldStatus();
        var metrics = BuildMetrics(bids, asks);
        var digest = ComputeTradeTapeSha256(bids, asks, luld);

        var tradesOut = _trades.Count <= maxTrades
            ? _trades.ToList()
            : _trades.Skip(_trades.Count - maxTrades).ToList();
        var eventsOut = _events.Count <= maxEvents
            ? _events.ToList()
            : _events.Skip(_events.Count - maxEvents).ToList();

        return new MatchResponse(
            _symbol,
            Version,
            luld,
            metrics,
            bids,
            asks,
            tradesOut,
            eventsOut,
            digest
        );
    }

    public static MatchResponse ExecuteMatch(MatchRequest request)
    {
        var engine = new L3OrderBookEngine(request.Symbol, request.Luld);
        var initial = request.InitialOrders ?? CreateDefaultSeedBook();
        foreach (var order in initial)
        {
            engine.Process(order);
        }

        if (request.Orders is not null)
        {
            foreach (var order in request.Orders)
            {
                engine.Process(order);
            }
        }

        return engine.Snapshot();
    }

    public static StressBurstResponse ExecuteStressBurst(StressBurstRequest request)
    {
        var count = Math.Clamp(request.OrderCount, 100, 50000);
        var symbol = string.IsNullOrWhiteSpace(request.Symbol) ? "NVDA-X" : request.Symbol.Trim().ToUpperInvariant();
        var luldCfg = new LuldConfig(
            Enabled: request.LuldEnabled,
            ReferencePriceTicks: 18500,
            BandBps: Math.Clamp(request.LuldBandBps, 50, 5000),
            HaltThresholdMs: 15000,
            BreachesToHalt: 3
        );

        var engine = new L3OrderBookEngine(symbol, luldCfg);
        foreach (var seedOrder in CreateDefaultSeedBook())
        {
            engine.Process(seedOrder);
        }

        uint rng = request.Seed == 0 ? 20260401u : request.Seed;
        int icebergBps = (int)Math.Round(Math.Clamp(request.IcebergRatio, 0, 0.5) * 10000);
        int stpBps = (int)Math.Round(Math.Clamp(request.StpRatio, 0, 0.5) * 10000);
        int cancelBps = (int)Math.Round(Math.Clamp(request.CancelRatio, 0, 0.5) * 10000);

        string[] traders = ["TRD-MM01", "TRD-MM02", "TRD-ALPHA", "TRD-INST1", "TRD-INST2"];
        var activeIds = new List<string>(512);
        var trajectory = new List<PricePointSample>(64);
        int sampleInterval = Math.Max(1, count / 40);

        var sw = Stopwatch.StartNew();
        long anchorTicks = 18500;

        for (int i = 1; i <= count; i++)
        {
            uint r1 = Xorshift32(ref rng);
            uint r2 = Xorshift32(ref rng);
            uint r3 = Xorshift32(ref rng);

            int actionRoll = (int)(r1 % 10000u);
            if (actionRoll < cancelBps && activeIds.Count > 0)
            {
                int idx = (int)(r2 % (uint)activeIds.Count);
                string cancelId = activeIds[idx];
                activeIds[idx] = activeIds[^1];
                activeIds.RemoveAt(activeIds.Count - 1);
                engine.Process(new OrderCommand(cancelId, "CANCEL"));
            }
            else
            {
                bool isShockPhase = request.FlashCrashShock && i > (count * 4) / 10;
                string side = isShockPhase
                    ? ((r2 % 100u) < 88u ? "SELL" : "BUY")
                    : ((r2 & 1u) == 0u ? "BUY" : "SELL");

                long priceTicks;
                if (isShockPhase)
                {
                    int dropStep = ((i - (count * 4) / 10) * 12) / Math.Max(1, count / 20);
                    priceTicks = Math.Max(16000, 18490 - dropStep * 28 - (long)(r3 % 18u));
                }
                else
                {
                    int delta = (int)(r3 % 41u) - 20;
                    anchorTicks = Math.Clamp(anchorTicks + ((int)(r1 % 3u) - 1), 18250, 18750);
                    priceTicks = anchorTicks + delta;
                }

                long qty = 20 + (long)((r2 >> 4) % 240u);
                int typeRoll = (int)((r3 >> 8) % 10000u);
                string type;
                long displayQty = qty;
                if (typeRoll < icebergBps)
                {
                    type = "ICEBERG";
                    displayQty = Math.Max(10, qty / 4);
                }
                else if (typeRoll < icebergBps + 900)
                {
                    type = "IOC";
                }
                else if (typeRoll < icebergBps + 1300)
                {
                    type = "POST_ONLY";
                }
                else if (typeRoll < icebergBps + 1600)
                {
                    type = "FOK";
                }
                else
                {
                    type = "LIMIT";
                }

                string trader = traders[(int)((r1 >> 16) % (uint)traders.Length)];
                string stpMode = (int)((r2 >> 16) % 10000u) < stpBps
                    ? (((r3 & 1u) == 0u) ? "CANCEL_RESTING" : "CANCEL_AGGRESSING")
                    : "NONE";

                string ordId = $"B-{i:D6}";
                engine.Process(new OrderCommand(ordId, "NEW", side, type, priceTicks, qty, displayQty, trader, stpMode));
                if (engine._orderIndex.ContainsKey(ordId) && activeIds.Count < 400)
                {
                    activeIds.Add(ordId);
                }
            }

            if (i == 1 || i % sampleInterval == 0 || i == count)
            {
                long samplePrice = engine._trades.Count > 0
                    ? engine._trades[^1].PriceTicks
                    : anchorTicks;
                trajectory.Add(new PricePointSample(i, samplePrice, TicksToPrice(samplePrice), engine._luldState));
            }
        }

        sw.Stop();
        double elapsedMs = Math.Max(0.05, Math.Round(sw.Elapsed.TotalMilliseconds, 3));
        double throughput = Math.Round(count / (elapsedMs / 1000.0), 1);

        var snap = engine.Snapshot(maxEvents: 80, maxTrades: 80);
        return new StressBurstResponse(
            symbol,
            count,
            rng == 0 ? 20260401u : request.Seed,
            request.FlashCrashShock,
            elapsedMs,
            throughput,
            engine._trades.Count,
            engine._totalVolume,
            engine._cancelledOrders,
            engine._rejectedOrders,
            engine._stpTriggers,
            engine._icebergReplenishments,
            snap.Luld,
            snap.Metrics,
            trajectory,
            snap.Bids.Take(8).ToList(),
            snap.Asks.Take(8).ToList(),
            snap.TradeTapeSha256
        );
    }

    public static uint Xorshift32(ref uint state)
    {
        uint x = state == 0 ? 0x9E3779B9u : state;
        x ^= x << 13;
        x ^= x >> 17;
        x ^= x << 5;
        state = x;
        return x;
    }

    private List<PriceLevelSummary> BuildLevels(SortedDictionary<long, List<RestingOrder>> sideBook)
    {
        var list = new List<PriceLevelSummary>(sideBook.Count);
        foreach (var (priceTicks, queue) in sideBook)
        {
            long visible = 0;
            long hidden = 0;
            var orders = new List<L3RestingOrderView>(queue.Count);
            foreach (var o in queue)
            {
                visible += o.VisibleQty;
                hidden += o.HiddenQty;
                orders.Add(new L3RestingOrderView(
                    o.OrderId,
                    o.Side,
                    o.Type,
                    o.PriceTicks,
                    TicksToPrice(o.PriceTicks),
                    o.VisibleQty,
                    o.HiddenQty,
                    o.RemainingQty,
                    o.DisplayQty,
                    o.TraderId,
                    o.PrioritySeq
                ));
            }

            list.Add(new PriceLevelSummary(
                priceTicks,
                TicksToPrice(priceTicks),
                visible,
                hidden,
                visible + hidden,
                queue.Count,
                orders
            ));
        }

        return list;
    }

    private LuldStatus BuildLuldStatus() => new(
        _luldEnabled,
        _luldState,
        _referencePriceTicks,
        TicksToPrice(_referencePriceTicks),
        _bandBps,
        _lowerBandTicks,
        TicksToPrice(_lowerBandTicks),
        _upperBandTicks,
        TicksToPrice(_upperBandTicks),
        _limitStateDurationMs,
        _haltThresholdMs,
        _breachCount,
        _haltCount
    );

    private BookMetrics BuildMetrics(IReadOnlyList<PriceLevelSummary> bids, IReadOnlyList<PriceLevelSummary> asks)
    {
        long? bestBid = bids.Count > 0 ? bids[0].PriceTicks : null;
        long? bestAsk = asks.Count > 0 ? asks[0].PriceTicks : null;
        long? spreadTicks = (bestBid.HasValue && bestAsk.HasValue) ? bestAsk.Value - bestBid.Value : null;
        double? midPrice = (bestBid.HasValue && bestAsk.HasValue) ? Math.Round((bestBid.Value + bestAsk.Value) / 200.0, 4) : null;
        double? spreadBps = (spreadTicks.HasValue && midPrice.HasValue && midPrice.Value > 0)
            ? Math.Round(((spreadTicks.Value / 100.0) / midPrice.Value) * 10000.0, 2)
            : null;

        long bidVis = bids.Sum(b => b.VisibleQty);
        long askVis = asks.Sum(a => a.VisibleQty);
        long totalHidden = bids.Sum(b => b.HiddenQty) + asks.Sum(a => a.HiddenQty);
        double imbalance = (bidVis + askVis) > 0
            ? Math.Round((double)(bidVis - askVis) / (bidVis + askVis), 4)
            : 0.0;

        return new BookMetrics(
            bestBid,
            bestBid.HasValue ? TicksToPrice(bestBid.Value) : null,
            bestAsk,
            bestAsk.HasValue ? TicksToPrice(bestAsk.Value) : null,
            spreadTicks,
            spreadBps,
            midPrice,
            bidVis,
            askVis,
            totalHidden,
            imbalance,
            _trades.Count,
            _totalVolume,
            _stpTriggers,
            _icebergReplenishments,
            _rejectedOrders,
            _cancelledOrders
        );
    }

    private string ComputeTradeTapeSha256(
        IReadOnlyList<PriceLevelSummary> bids,
        IReadOnlyList<PriceLevelSummary> asks,
        LuldStatus luld)
    {
        var sb = new StringBuilder(1024);
        sb.Append("KESTREL-L3-V3|SYM:").Append(_symbol)
          .Append("|LULD:").Append(luld.State).Append(':')
          .Append(luld.ReferencePriceTicks).Append(':')
          .Append(luld.LowerBandTicks).Append(':')
          .Append(luld.UpperBandTicks);

        foreach (var t in _trades)
        {
            sb.Append('\n')
              .Append("T|").Append(t.TradeId)
              .Append('|').Append(t.AggressorOrderId)
              .Append('|').Append(t.RestingOrderId)
              .Append('|').Append(t.AggressorSide)
              .Append('|').Append(t.PriceTicks)
              .Append('|').Append(t.Quantity)
              .Append('|').Append(t.AggressorTraderId)
              .Append('|').Append(t.RestingTraderId);
        }

        sb.Append("\nBOOK|BIDS=");
        for (int i = 0; i < bids.Count; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append("B:").Append(bids[i].PriceTicks).Append(':').Append(bids[i].VisibleQty).Append(':').Append(bids[i].HiddenQty);
        }

        sb.Append("|ASKS=");
        for (int i = 0; i < asks.Count; i++)
        {
            if (i > 0) sb.Append(',');
            sb.Append("A:").Append(asks[i].PriceTicks).Append(':').Append(asks[i].VisibleQty).Append(':').Append(asks[i].HiddenQty);
        }

        byte[] hash = SHA256.HashData(Encoding.UTF8.GetBytes(sb.ToString()));
        return Convert.ToHexStringLower(hash);
    }

    private static string NormalizeUpper(string? value, string fallback) =>
        string.IsNullOrWhiteSpace(value) ? fallback : value.Trim().ToUpperInvariant();

    public const long TicksPerDollar = 100L;

    public static double TicksToPrice(long ticks) => Math.Round(ticks / 100.0, 2);

    public static long DollarsToTicks(string usd)
    {
        if (string.IsNullOrWhiteSpace(usd))
        {
            return 0L;
        }

        string clean = usd.Trim().TrimStart('$');
        if (decimal.TryParse(clean, NumberStyles.Float, CultureInfo.InvariantCulture, out decimal dec))
        {
            return (long)Math.Round(dec * TicksPerDollar, MidpointRounding.AwayFromZero);
        }

        return 0L;
    }

    public static long ComputeExactNotionalTicks(IEnumerable<TradeExecution> trades)
    {
        long acc = 0L;
        foreach (var t in trades)
        {
            checked
            {
                acc += t.PriceTicks * t.Quantity;
            }
        }
        return acc;
    }

    private static string FormatTicks(long ticks) =>
        string.Create(CultureInfo.InvariantCulture, $"${ticks / 100.0:F2}");
}
