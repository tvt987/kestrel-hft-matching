import { sha256Hex } from "./sha256";

export type OrderSide = "BUY" | "SELL";
export type OrderType = "LIMIT" | "IOC" | "FOK" | "POST_ONLY" | "ICEBERG";
export type OrderAction = "NEW" | "CANCEL" | "REPLACE" | "RESUME";
export type StpMode = "NONE" | "CANCEL_RESTING" | "CANCEL_AGGRESSING";
export type LuldState = "NORMAL" | "LIMIT_STATE" | "HALTED";

export interface OrderCommand {
  orderId: string;
  action?: OrderAction;
  side?: OrderSide;
  type?: OrderType;
  priceTicks?: number;
  quantity?: number;
  displayQty?: number;
  traderId?: string;
  stpMode?: StpMode;
  timestampNs?: number;
}

export interface LuldConfig {
  enabled?: boolean;
  referencePriceTicks?: number;
  bandBps?: number;
  haltThresholdMs?: number;
  breachesToHalt?: number;
}

export interface TradeExecution {
  tradeId: string;
  sequence: number;
  aggressorOrderId: string;
  restingOrderId: string;
  aggressorSide: OrderSide;
  priceTicks: number;
  price: number;
  quantity: number;
  aggressorTraderId: string;
  restingTraderId: string;
  timestampNs: number;
}

export interface EngineEvent {
  sequence: number;
  eventType: string;
  orderId: string;
  detail: string;
  priceTicks: number;
  quantity: number;
  timestampNs: number;
}

export interface L3RestingOrderView {
  orderId: string;
  side: OrderSide;
  type: OrderType;
  priceTicks: number;
  price: number;
  visibleQty: number;
  hiddenQty: number;
  remainingQty: number;
  displayQty: number;
  traderId: string;
  prioritySeq: number;
}

export interface PriceLevelSummary {
  priceTicks: number;
  price: number;
  visibleQty: number;
  hiddenQty: number;
  totalQty: number;
  orderCount: number;
  orders: L3RestingOrderView[];
}

export interface LuldStatus {
  enabled: boolean;
  state: LuldState;
  referencePriceTicks: number;
  referencePrice: number;
  bandBps: number;
  lowerBandTicks: number;
  lowerBand: number;
  upperBandTicks: number;
  upperBand: number;
  limitStateDurationMs: number;
  haltThresholdMs: number;
  breachCount: number;
  haltCount: number;
}

export interface BookMetrics {
  bestBidTicks: number | null;
  bestBid: number | null;
  bestAskTicks: number | null;
  bestAsk: number | null;
  spreadTicks: number | null;
  spreadBps: number | null;
  midPrice: number | null;
  totalBidVisibleQty: number;
  totalAskVisibleQty: number;
  totalHiddenQty: number;
  imbalanceRatio: number;
  totalFills: number;
  totalVolume: number;
  stpTriggers: number;
  icebergReplenishments: number;
  rejectedOrders: number;
  cancelledOrders: number;
}

export interface MatchSnapshot {
  symbol: string;
  engineVersion: string;
  luld: LuldStatus;
  metrics: BookMetrics;
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  trades: TradeExecution[];
  events: EngineEvent[];
  tradeTapeSha256: string;
}

export interface StressBurstRequest {
  symbol?: string;
  orderCount?: number;
  seed?: number;
  luldEnabled?: boolean;
  luldBandBps?: number;
  flashCrashShock?: boolean;
  icebergRatio?: number;
  stpRatio?: number;
  cancelRatio?: number;
}

export interface PricePointSample {
  orderIndex: number;
  priceTicks: number;
  price: number;
  luldState: LuldState;
}

export interface StressBurstResult {
  symbol: string;
  orderCount: number;
  seed: number;
  flashCrashShock: boolean;
  elapsedMs: number;
  throughputOrdersPerSec: number;
  totalFills: number;
  totalVolume: number;
  cancelledOrders: number;
  rejectedOrders: number;
  stpTriggers: number;
  icebergReplenishments: number;
  luld: LuldStatus;
  metrics: BookMetrics;
  priceTrajectory: PricePointSample[];
  topBids: PriceLevelSummary[];
  topAsks: PriceLevelSummary[];
  tradeTapeSha256: string;
}

interface InternalOrder {
  orderId: string;
  side: OrderSide;
  type: OrderType;
  priceTicks: number;
  remainingQty: number;
  displayQty: number;
  visibleQty: number;
  traderId: string;
  stpMode: StpMode;
  prioritySeq: number;
}

export const ENGINE_VERSION = "3.0.0";
export const TICKS_PER_DOLLAR = 100;

export function ticksToPrice(ticks: number): number {
  return Math.round(ticks) / TICKS_PER_DOLLAR;
}

/**
 * Exact integer tick parser (`100 ticks === $1.00`) eliminating IEEE-754 float drift
 * such as `184.10 + 0.20 = 184.30000000000001` or `19.99 * 100 = 1998.9999999999998`.
 */
export function dollarsToTicks(usd: string | number): number {
  if (typeof usd === "string") {
    const clean = usd.trim().replace(/^\$/, "");
    const m = /^([+-]?\d+)(?:\.(\d{1,6}))?$/.exec(clean);
    if (m) {
      const sign = m[1].startsWith("-") ? -1 : 1;
      const whole = Math.abs(Number.parseInt(m[1], 10));
      const fracPadded = (m[2] ?? "").padEnd(3, "0");
      const cents = Number.parseInt(fracPadded.slice(0, 2), 10);
      const milliDigit = Number.parseInt(fracPadded.slice(2, 3), 10);
      return sign * (whole * TICKS_PER_DOLLAR + cents + (milliDigit >= 5 ? 1 : 0));
    }
    const parsed = Number.parseFloat(clean);
    return Number.isFinite(parsed) ? Math.round(parsed * TICKS_PER_DOLLAR) : 0;
  }
  return Number.isFinite(usd) ? Math.round(usd * TICKS_PER_DOLLAR) : 0;
}

/** Exact 64-bit BigInt notional sum in cent-ticks (`sum(priceTicks * quantity)`), zero float drift. */
export function computeExactNotionalTicks(
  fills: ReadonlyArray<{ readonly priceTicks: number; readonly quantity: number }>
): bigint {
  let acc = 0n;
  for (const f of fills) {
    acc += BigInt(Math.trunc(f.priceTicks)) * BigInt(Math.trunc(f.quantity));
  }
  return acc;
}

function formatTicks(ticks: number): string {
  return `$${(ticks / 100).toFixed(2)}`;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

export function xorshift32(stateRef: { value: number }): number {
  let x = (stateRef.value === 0 ? 0x9e3779b9 : stateRef.value) >>> 0;
  x = (x ^ ((x << 13) >>> 0)) >>> 0;
  x = (x ^ (x >>> 17)) >>> 0;
  x = (x ^ ((x << 5) >>> 0)) >>> 0;
  stateRef.value = x;
  return x;
}

export function createDefaultSeedBook(): OrderCommand[] {
  return [
    { orderId: "SEED-B1", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18498, quantity: 240, displayQty: 240, traderId: "TRD-MM01", stpMode: "NONE" },
    { orderId: "SEED-B2", action: "NEW", side: "BUY", type: "ICEBERG", priceTicks: 18498, quantity: 500, displayQty: 120, traderId: "TRD-MM02", stpMode: "NONE" },
    { orderId: "SEED-B3", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18495, quantity: 420, displayQty: 420, traderId: "TRD-MM01", stpMode: "NONE" },
    { orderId: "SEED-B4", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18490, quantity: 680, displayQty: 680, traderId: "TRD-INST1", stpMode: "NONE" },
    { orderId: "SEED-B5", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18484, quantity: 950, displayQty: 950, traderId: "TRD-INST2", stpMode: "NONE" },
    { orderId: "SEED-B6", action: "NEW", side: "BUY", type: "LIMIT", priceTicks: 18478, quantity: 1200, displayQty: 1200, traderId: "TRD-MM03", stpMode: "NONE" },
    { orderId: "SEED-A1", action: "NEW", side: "SELL", type: "LIMIT", priceTicks: 18502, quantity: 220, displayQty: 220, traderId: "TRD-MM01", stpMode: "NONE" },
    { orderId: "SEED-A2", action: "NEW", side: "SELL", type: "ICEBERG", priceTicks: 18502, quantity: 600, displayQty: 150, traderId: "TRD-MM02", stpMode: "NONE" },
    { orderId: "SEED-A3", action: "NEW", side: "SELL", type: "LIMIT", priceTicks: 18505, quantity: 380, displayQty: 380, traderId: "TRD-ALPHA", stpMode: "NONE" },
    { orderId: "SEED-A4", action: "NEW", side: "SELL", type: "LIMIT", priceTicks: 18510, quantity: 640, displayQty: 640, traderId: "TRD-INST1", stpMode: "NONE" },
    { orderId: "SEED-A5", action: "NEW", side: "SELL", type: "LIMIT", priceTicks: 18516, quantity: 890, displayQty: 890, traderId: "TRD-INST2", stpMode: "NONE" },
    { orderId: "SEED-A6", action: "NEW", side: "SELL", type: "LIMIT", priceTicks: 18522, quantity: 1150, displayQty: 1150, traderId: "TRD-MM03", stpMode: "NONE" },
  ];
}

export class L3OrderBookEngine {
  private readonly symbol: string;
  private readonly bids = new Map<number, InternalOrder[]>();
  private readonly asks = new Map<number, InternalOrder[]>();
  private readonly orderIndex = new Map<string, InternalOrder>();
  private readonly trades: TradeExecution[] = [];
  private readonly events: EngineEvent[] = [];

  private readonly luldEnabled: boolean;
  private readonly referencePriceTicks: number;
  private readonly bandBps: number;
  private readonly lowerBandTicks: number;
  private readonly upperBandTicks: number;
  private readonly haltThresholdMs: number;
  private readonly breachesToHalt: number;

  private luldState: LuldState = "NORMAL";
  private limitStateDurationMs = 0;
  private breachCount = 0;
  private haltCount = 0;

  private eventSeq = 0;
  private tradeSeq = 0;
  private prioritySeq = 0;
  private clockNs = 1_000_000_000;

  private stpTriggers = 0;
  private icebergReplenishments = 0;
  private rejectedOrders = 0;
  private cancelledOrders = 0;
  private totalVolume = 0;

  constructor(symbol = "NVDA-X", luld?: LuldConfig) {
    this.symbol = symbol.trim() ? symbol.trim().toUpperCase() : "NVDA-X";
    this.luldEnabled = luld?.enabled ?? true;
    this.referencePriceTicks = Math.max(100, Math.trunc(luld?.referencePriceTicks ?? 18500));
    this.bandBps = clamp(Math.trunc(luld?.bandBps ?? 500), 50, 5000);
    this.haltThresholdMs = Math.max(1000, Math.trunc(luld?.haltThresholdMs ?? 15000));
    this.breachesToHalt = Math.max(1, Math.trunc(luld?.breachesToHalt ?? 3));
    this.upperBandTicks = Math.floor((this.referencePriceTicks * (10000 + this.bandBps)) / 10000);
    this.lowerBandTicks = Math.floor((this.referencePriceTicks * (10000 - this.bandBps) + 9999) / 10000);
  }

  public hasActiveOrder(orderId: string): boolean {
    return this.orderIndex.has(orderId);
  }

  public getTradeCount(): number {
    return this.trades.length;
  }

  public getLastTradePriceTicks(): number | null {
    return this.trades.length > 0 ? this.trades[this.trades.length - 1].priceTicks : null;
  }

  public getLuldState(): LuldState {
    return this.luldState;
  }

  public resumeFromHalt(): void {
    if (this.luldState === "HALTED") {
      this.luldState = "NORMAL";
      this.limitStateDurationMs = 0;
      this.breachCount = 0;
      this.emitEvent("LULD_RESUMED", "SYSTEM", "Trading resumed after LULD cooling period", this.referencePriceTicks, 0, this.nextClock(0));
    }
  }

  public process(rawCmd: OrderCommand): void {
    const action = (rawCmd.action ?? "NEW").trim().toUpperCase() as OrderAction;
    const side = (rawCmd.side ?? "BUY").trim().toUpperCase() as OrderSide;
    const type = (rawCmd.type ?? "LIMIT").trim().toUpperCase() as OrderType;
    const stp = (rawCmd.stpMode ?? "NONE").trim().toUpperCase() as StpMode;
    const traderId = rawCmd.traderId?.trim() || "TRD-DEFAULT";
    const orderId = rawCmd.orderId?.trim() || `ORD-${String(this.eventSeq + 1).padStart(6, "0")}`;
    const priceTicks = Math.trunc(rawCmd.priceTicks ?? 18500);
    const quantity = Math.trunc(rawCmd.quantity ?? 100);
    const rawDisplay = Math.trunc(rawCmd.displayQty ?? 0);
    const ts = this.nextClock(rawCmd.timestampNs ?? 0);

    if (action === "CANCEL") {
      this.processCancel(orderId, ts);
      return;
    }

    if (action === "RESUME") {
      this.resumeFromHalt();
      return;
    }

    if (this.luldEnabled && this.luldState === "HALTED") {
      this.rejectedOrders++;
      this.emitEvent("LULD_HALTED", orderId, "Order rejected while symbol is in LULD HALTED trading pause", priceTicks, quantity, ts);
      return;
    }

    if (action === "REPLACE") {
      this.processReplace(orderId, priceTicks, quantity, rawDisplay, ts);
      return;
    }

    if ((side !== "BUY" && side !== "SELL") || priceTicks <= 0 || quantity <= 0) {
      this.rejectedOrders++;
      this.emitEvent("REJECTED_INVALID", orderId, "Invalid side, priceTicks, or quantity", priceTicks, quantity, ts);
      return;
    }

    if (this.orderIndex.has(orderId)) {
      this.rejectedOrders++;
      this.emitEvent("REJECTED_DUPLICATE_ID", orderId, "Duplicate active orderId", priceTicks, quantity, ts);
      return;
    }

    if (!this.checkLuldOrderCollar(orderId, side, priceTicks, quantity, ts)) {
      return;
    }

    const displayQty =
      type === "ICEBERG"
        ? clamp(rawDisplay > 0 ? rawDisplay : Math.max(1, Math.floor(quantity / 4)), 1, quantity)
        : quantity;

    this.executeNewOrder(orderId, side, type, priceTicks, quantity, displayQty, traderId, stp, ts);
  }

  private processCancel(orderId: string, ts: number): void {
    const existing = this.orderIndex.get(orderId);
    if (!existing) {
      this.emitEvent("CANCEL_NOT_FOUND", orderId, "Order not active on book", 0, 0, ts);
      return;
    }

    this.removeRestingOrder(existing);
    this.cancelledOrders++;
    this.emitEvent("CANCELLED", orderId, `Cancelled remaining ${existing.remainingQty} @ ${formatTicks(existing.priceTicks)}`, existing.priceTicks, existing.remainingQty, ts);
  }

  private processReplace(orderId: string, newPriceTicks: number, newQuantity: number, newDisplayQty: number, ts: number): void {
    const existing = this.orderIndex.get(orderId);
    if (!existing) {
      this.rejectedOrders++;
      this.emitEvent("REPLACE_NOT_FOUND", orderId, "Order not active on book for replace", newPriceTicks, newQuantity, ts);
      return;
    }

    if (newPriceTicks <= 0 || newQuantity <= 0) {
      this.rejectedOrders++;
      this.emitEvent("REJECTED_INVALID", orderId, "Invalid replace priceTicks or quantity", newPriceTicks, newQuantity, ts);
      return;
    }

    if (!this.checkLuldOrderCollar(orderId, existing.side, newPriceTicks, newQuantity, ts)) {
      return;
    }

    if (newPriceTicks === existing.priceTicks && newQuantity <= existing.remainingQty) {
      existing.remainingQty = newQuantity;
      if (existing.type === "ICEBERG") {
        const effDisplay = newDisplayQty > 0 ? Math.min(newDisplayQty, newQuantity) : Math.min(existing.displayQty, newQuantity);
        existing.displayQty = Math.max(1, effDisplay);
        existing.visibleQty = Math.min(existing.visibleQty, newQuantity);
        if (existing.visibleQty === 0) {
          existing.visibleQty = Math.min(existing.displayQty, existing.remainingQty);
        }
      } else {
        existing.displayQty = newQuantity;
        existing.visibleQty = newQuantity;
      }
      this.emitEvent("REPLACED_PRIORITY_KEPT", orderId, `Quantity reduced to ${newQuantity} @ ${formatTicks(newPriceTicks)} keeping FIFO priority`, newPriceTicks, newQuantity, ts);
      return;
    }

    const { side, type, traderId, stpMode, displayQty } = existing;
    const resolvedDisplay = type === "ICEBERG" ? clamp(newDisplayQty > 0 ? newDisplayQty : displayQty, 1, newQuantity) : newQuantity;
    this.removeRestingOrder(existing);
    this.emitEvent("REPLACED_PRIORITY_LOST", orderId, `Re-priced/upsized to ${newQuantity} @ ${formatTicks(newPriceTicks)} losing FIFO priority`, newPriceTicks, newQuantity, ts);
    this.executeNewOrder(orderId, side, type, newPriceTicks, newQuantity, resolvedDisplay, traderId, stpMode, ts);
  }

  private checkLuldOrderCollar(orderId: string, side: OrderSide, priceTicks: number, quantity: number, ts: number): boolean {
    if (!this.luldEnabled) {
      return true;
    }

    const breachesUpper = side === "BUY" && priceTicks > this.upperBandTicks;
    const breachesLower = side === "SELL" && priceTicks < this.lowerBandTicks;
    if (!breachesUpper && !breachesLower) {
      return true;
    }

    this.breachCount++;
    this.limitStateDurationMs += 5000;
    this.luldState = "LIMIT_STATE";
    this.emitEvent("LULD_BAND_BREACH", orderId, `Order price ${formatTicks(priceTicks)} breached LULD [${formatTicks(this.lowerBandTicks)}, ${formatTicks(this.upperBandTicks)}]`, priceTicks, quantity, ts);

    const bandWidth = Math.max(1, this.upperBandTicks - this.referencePriceTicks);
    const severeShock = priceTicks < this.lowerBandTicks - bandWidth || priceTicks > this.upperBandTicks + bandWidth;
    if (this.breachCount >= this.breachesToHalt || this.limitStateDurationMs >= this.haltThresholdMs || severeShock) {
      this.luldState = "HALTED";
      this.haltCount++;
      this.rejectedOrders++;
      this.emitEvent("LULD_HALT_TRIGGERED", orderId, `LULD circuit breaker HALTED trading after ${this.breachCount} breach(es) / ${this.limitStateDurationMs}ms limit state`, priceTicks, quantity, ts);
      return false;
    }

    this.rejectedOrders++;
    this.emitEvent("LULD_COLLAR_REJECT", orderId, "Rejected outside LULD price band", priceTicks, quantity, ts);
    return false;
  }

  private executeNewOrder(
    orderId: string,
    side: OrderSide,
    type: OrderType,
    priceTicks: number,
    quantity: number,
    displayQty: number,
    traderId: string,
    stp: StpMode,
    ts: number
  ): void {
    const opposing = side === "BUY" ? this.asks : this.bids;

    if (type === "POST_ONLY" && this.wouldCross(side, priceTicks, opposing)) {
      this.rejectedOrders++;
      this.emitEvent("POST_ONLY_WOULD_CROSS", orderId, `Post-Only ${side} @ ${formatTicks(priceTicks)} would cross spread; rejected without book mutation`, priceTicks, quantity, ts);
      return;
    }

    if (type === "FOK" && !this.canFullyFillFok(side, priceTicks, quantity, traderId, stp, opposing)) {
      this.rejectedOrders++;
      this.emitEvent("FOK_REJECTED", orderId, `FOK ${side} ${quantity} @ ${formatTicks(priceTicks)} insufficient crossing liquidity`, priceTicks, quantity, ts);
      return;
    }

    let remaining = quantity;
    let abortedByStp = false;

    while (remaining > 0 && opposing.size > 0) {
      const bestPrice = this.getBestPrice(opposing, side === "BUY" ? "ASC" : "DESC");
      if (bestPrice === null || !this.priceCrosses(side, priceTicks, bestPrice)) {
        break;
      }

      const levelQueue = opposing.get(bestPrice);
      if (!levelQueue || levelQueue.length === 0) {
        opposing.delete(bestPrice);
        continue;
      }

      const resting = levelQueue[0];

      if (stp !== "NONE" && resting.traderId === traderId) {
        if (stp === "CANCEL_RESTING") {
          this.stpTriggers++;
          this.cancelledOrders++;
          this.removeRestingOrder(resting);
          this.emitEvent("STP_CANCEL_RESTING", resting.orderId, `Self-trade prevented for ${traderId}: cancelled resting ${resting.orderId}`, resting.priceTicks, resting.remainingQty, ts);
          continue;
        }
        if (stp === "CANCEL_AGGRESSING") {
          this.stpTriggers++;
          this.cancelledOrders++;
          this.emitEvent("STP_CANCEL_AGGRESSING", orderId, `Self-trade prevented for ${traderId}: cancelled aggressing remainder ${remaining}`, priceTicks, remaining, ts);
          remaining = 0;
          abortedByStp = true;
          break;
        }
      }

      const matchableQty = resting.type === "ICEBERG" ? resting.visibleQty : resting.remainingQty;
      const fillQty = Math.min(remaining, matchableQty);

      this.tradeSeq++;
      const tradeId = `T-${String(this.tradeSeq).padStart(6, "0")}`;
      this.trades.push({
        tradeId,
        sequence: this.tradeSeq,
        aggressorOrderId: orderId,
        restingOrderId: resting.orderId,
        aggressorSide: side,
        priceTicks: resting.priceTicks,
        price: ticksToPrice(resting.priceTicks),
        quantity: fillQty,
        aggressorTraderId: traderId,
        restingTraderId: resting.traderId,
        timestampNs: ts,
      });

      this.totalVolume += fillQty;
      remaining -= fillQty;
      resting.remainingQty -= fillQty;
      resting.visibleQty -= fillQty;

      if (resting.remainingQty === 0) {
        this.removeRestingOrder(resting);
      } else if (resting.type === "ICEBERG" && resting.visibleQty === 0) {
        resting.visibleQty = Math.min(resting.displayQty, resting.remainingQty);
        resting.prioritySeq = ++this.prioritySeq;
        levelQueue.shift();
        levelQueue.push(resting);
        this.icebergReplenishments++;
        const hidden = Math.max(0, resting.remainingQty - resting.visibleQty);
        this.emitEvent("ICEBERG_REPLENISH", resting.orderId, `Iceberg replenished ${resting.visibleQty} (reserve ${hidden}) and moved to back of FIFO queue`, resting.priceTicks, resting.visibleQty, ts);
      }

      if (this.luldEnabled && (bestPrice <= this.lowerBandTicks || bestPrice >= this.upperBandTicks)) {
        this.breachCount++;
        this.limitStateDurationMs += 5000;
        this.luldState = "LIMIT_STATE";
        if (this.breachCount >= this.breachesToHalt || this.limitStateDurationMs >= this.haltThresholdMs) {
          this.luldState = "HALTED";
          this.haltCount++;
          this.emitEvent("LULD_HALT_TRIGGERED", orderId, `Execution at band edge ${formatTicks(bestPrice)} tripped LULD HALT`, bestPrice, fillQty, ts);
          break;
        }
      }
    }

    if (abortedByStp) {
      return;
    }

    if (remaining > 0) {
      if (type === "IOC") {
        this.cancelledOrders++;
        this.emitEvent("IOC_CANCEL_REMAINDER", orderId, `IOC cancelled unfilled remainder ${remaining}`, priceTicks, remaining, ts);
        return;
      }

      if (this.luldEnabled && this.luldState === "HALTED") {
        this.cancelledOrders++;
        this.emitEvent("LULD_HALTED_REMAINDER", orderId, `Cancelled remainder ${remaining} after LULD HALT tripped mid-sweep`, priceTicks, remaining, ts);
        return;
      }

      const visible = type === "ICEBERG" ? Math.min(displayQty, remaining) : remaining;
      const rested: InternalOrder = {
        orderId,
        side,
        type,
        priceTicks,
        remainingQty: remaining,
        displayQty: type === "ICEBERG" ? displayQty : remaining,
        visibleQty: visible,
        traderId,
        stpMode: stp,
        prioritySeq: ++this.prioritySeq,
      };

      const ownSide = side === "BUY" ? this.bids : this.asks;
      let queue = ownSide.get(priceTicks);
      if (!queue) {
        queue = [];
        ownSide.set(priceTicks, queue);
      }
      queue.push(rested);
      this.orderIndex.set(orderId, rested);
      const hidden = Math.max(0, rested.remainingQty - rested.visibleQty);
      this.emitEvent("RESTED", orderId, `Rested ${visible} visible (${hidden} hidden) @ ${formatTicks(priceTicks)}`, priceTicks, remaining, ts);
    } else {
      this.emitEvent("FILLED", orderId, `Fully filled ${quantity} shares`, priceTicks, quantity, ts);
    }
  }

  private priceCrosses(incomingSide: OrderSide, incomingPrice: number, restingPrice: number): boolean {
    return incomingSide === "BUY" ? incomingPrice >= restingPrice : incomingPrice <= restingPrice;
  }

  private getBestPrice(book: Map<number, InternalOrder[]>, dir: "ASC" | "DESC"): number | null {
    let best: number | null = null;
    for (const px of book.keys()) {
      if (best === null || (dir === "ASC" ? px < best : px > best)) {
        best = px;
      }
    }
    return best;
  }

  private wouldCross(incomingSide: OrderSide, incomingPrice: number, opposing: Map<number, InternalOrder[]>): boolean {
    const best = this.getBestPrice(opposing, incomingSide === "BUY" ? "ASC" : "DESC");
    return best !== null && this.priceCrosses(incomingSide, incomingPrice, best);
  }

  private canFullyFillFok(
    incomingSide: OrderSide,
    incomingPrice: number,
    targetQty: number,
    traderId: string,
    stp: StpMode,
    opposing: Map<number, InternalOrder[]>
  ): boolean {
    const sortedPrices = Array.from(opposing.keys()).sort((a, b) => (incomingSide === "BUY" ? a - b : b - a));
    let available = 0;

    for (const levelPrice of sortedPrices) {
      if (!this.priceCrosses(incomingSide, incomingPrice, levelPrice)) {
        break;
      }
      const queue = opposing.get(levelPrice) ?? [];
      for (const rest of queue) {
        if (stp !== "NONE" && rest.traderId === traderId) {
          if (stp === "CANCEL_RESTING") {
            continue;
          }
          if (stp === "CANCEL_AGGRESSING") {
            return available >= targetQty;
          }
        }
        available += rest.remainingQty;
        if (available >= targetQty) {
          return true;
        }
      }
    }
    return available >= targetQty;
  }

  private removeRestingOrder(order: InternalOrder): void {
    this.orderIndex.delete(order.orderId);
    const book = order.side === "BUY" ? this.bids : this.asks;
    const queue = book.get(order.priceTicks);
    if (queue) {
      const idx = queue.indexOf(order);
      if (idx >= 0) {
        queue.splice(idx, 1);
      }
      if (queue.length === 0) {
        book.delete(order.priceTicks);
      }
    }
  }

  private emitEvent(eventType: string, orderId: string, detail: string, priceTicks: number, quantity: number, ts: number): void {
    this.eventSeq++;
    this.events.push({ sequence: this.eventSeq, eventType, orderId, detail, priceTicks, quantity, timestampNs: ts });
  }

  private nextClock(explicitTs: number): number {
    if (explicitTs > 0) {
      this.clockNs = Math.max(this.clockNs, explicitTs);
      return explicitTs;
    }
    this.clockNs += 420;
    return this.clockNs;
  }

  private buildLevels(book: Map<number, InternalOrder[]>, dir: "ASC" | "DESC"): PriceLevelSummary[] {
    const prices = Array.from(book.keys()).sort((a, b) => (dir === "ASC" ? a - b : b - a));
    return prices.map((priceTicks) => {
      const queue = book.get(priceTicks) ?? [];
      let visible = 0;
      let hidden = 0;
      const orders: L3RestingOrderView[] = queue.map((o) => {
        const h = Math.max(0, o.remainingQty - o.visibleQty);
        visible += o.visibleQty;
        hidden += h;
        return {
          orderId: o.orderId,
          side: o.side,
          type: o.type,
          priceTicks: o.priceTicks,
          price: ticksToPrice(o.priceTicks),
          visibleQty: o.visibleQty,
          hiddenQty: h,
          remainingQty: o.remainingQty,
          displayQty: o.displayQty,
          traderId: o.traderId,
          prioritySeq: o.prioritySeq,
        };
      });
      return {
        priceTicks,
        price: ticksToPrice(priceTicks),
        visibleQty: visible,
        hiddenQty: hidden,
        totalQty: visible + hidden,
        orderCount: queue.length,
        orders,
      };
    });
  }

  private buildLuldStatus(): LuldStatus {
    return {
      enabled: this.luldEnabled,
      state: this.luldState,
      referencePriceTicks: this.referencePriceTicks,
      referencePrice: ticksToPrice(this.referencePriceTicks),
      bandBps: this.bandBps,
      lowerBandTicks: this.lowerBandTicks,
      lowerBand: ticksToPrice(this.lowerBandTicks),
      upperBandTicks: this.upperBandTicks,
      upperBand: ticksToPrice(this.upperBandTicks),
      limitStateDurationMs: this.limitStateDurationMs,
      haltThresholdMs: this.haltThresholdMs,
      breachCount: this.breachCount,
      haltCount: this.haltCount,
    };
  }

  private buildMetrics(bids: PriceLevelSummary[], asks: PriceLevelSummary[]): BookMetrics {
    const bestBidTicks = bids.length > 0 ? bids[0].priceTicks : null;
    const bestAskTicks = asks.length > 0 ? asks[0].priceTicks : null;
    const spreadTicks = bestBidTicks !== null && bestAskTicks !== null ? bestAskTicks - bestBidTicks : null;
    const midPrice = bestBidTicks !== null && bestAskTicks !== null ? Math.round(((bestBidTicks + bestAskTicks) / 200) * 10000) / 10000 : null;
    const spreadBps =
      spreadTicks !== null && midPrice !== null && midPrice > 0
        ? Math.round((((spreadTicks / 100) / midPrice) * 10000) * 100) / 100
        : null;

    const totalBidVisibleQty = bids.reduce((acc, b) => acc + b.visibleQty, 0);
    const totalAskVisibleQty = asks.reduce((acc, a) => acc + a.visibleQty, 0);
    const totalHiddenQty =
      bids.reduce((acc, b) => acc + b.hiddenQty, 0) + asks.reduce((acc, a) => acc + a.hiddenQty, 0);
    const imbalanceRatio =
      totalBidVisibleQty + totalAskVisibleQty > 0
        ? Math.round(((totalBidVisibleQty - totalAskVisibleQty) / (totalBidVisibleQty + totalAskVisibleQty)) * 10000) / 10000
        : 0;

    return {
      bestBidTicks,
      bestBid: bestBidTicks !== null ? ticksToPrice(bestBidTicks) : null,
      bestAskTicks,
      bestAsk: bestAskTicks !== null ? ticksToPrice(bestAskTicks) : null,
      spreadTicks,
      spreadBps,
      midPrice,
      totalBidVisibleQty,
      totalAskVisibleQty,
      totalHiddenQty,
      imbalanceRatio,
      totalFills: this.trades.length,
      totalVolume: this.totalVolume,
      stpTriggers: this.stpTriggers,
      icebergReplenishments: this.icebergReplenishments,
      rejectedOrders: this.rejectedOrders,
      cancelledOrders: this.cancelledOrders,
    };
  }

  private computeTradeTapeSha256(bids: PriceLevelSummary[], asks: PriceLevelSummary[], luld: LuldStatus): string {
    const lines: string[] = [
      `KESTREL-L3-V3|SYM:${this.symbol}|LULD:${luld.state}:${luld.referencePriceTicks}:${luld.lowerBandTicks}:${luld.upperBandTicks}`,
    ];
    for (const t of this.trades) {
      lines.push(
        `T|${t.tradeId}|${t.aggressorOrderId}|${t.restingOrderId}|${t.aggressorSide}|${t.priceTicks}|${t.quantity}|${t.aggressorTraderId}|${t.restingTraderId}`
      );
    }
    const bidsStr = bids.map((b) => `B:${b.priceTicks}:${b.visibleQty}:${b.hiddenQty}`).join(",");
    const asksStr = asks.map((a) => `A:${a.priceTicks}:${a.visibleQty}:${a.hiddenQty}`).join(",");
    lines.push(`BOOK|BIDS=${bidsStr}|ASKS=${asksStr}`);
    return sha256Hex(lines.join("\n"));
  }

  public snapshot(maxEvents = 500, maxTrades = 500): MatchSnapshot {
    const bids = this.buildLevels(this.bids, "DESC");
    const asks = this.buildLevels(this.asks, "ASC");
    const luld = this.buildLuldStatus();
    const metrics = this.buildMetrics(bids, asks);
    const tradeTapeSha256 = this.computeTradeTapeSha256(bids, asks, luld);

    return {
      symbol: this.symbol,
      engineVersion: ENGINE_VERSION,
      luld,
      metrics,
      bids,
      asks,
      trades: this.trades.length <= maxTrades ? [...this.trades] : this.trades.slice(-maxTrades),
      events: this.events.length <= maxEvents ? [...this.events] : this.events.slice(-maxEvents),
      tradeTapeSha256,
    };
  }
}

export function executeMatch(
  symbol: string,
  orders: OrderCommand[],
  luld?: LuldConfig,
  initialOrders?: OrderCommand[]
): MatchSnapshot {
  const engine = new L3OrderBookEngine(symbol, luld);
  for (const seed of initialOrders ?? createDefaultSeedBook()) {
    engine.process(seed);
  }
  for (const ord of orders) {
    engine.process(ord);
  }
  return engine.snapshot();
}

export function executeStressBurst(req: StressBurstRequest = {}): StressBurstResult {
  const count = clamp(Math.trunc(req.orderCount ?? 10000), 100, 50000);
  const symbol = (req.symbol?.trim() || "NVDA-X").toUpperCase();
  const seed = ((req.seed ?? 20260401) >>> 0) || 20260401;
  const luldEnabled = req.luldEnabled ?? true;
  const bandBps = clamp(Math.trunc(req.luldBandBps ?? 500), 50, 5000);
  const flashCrashShock = req.flashCrashShock ?? false;

  const engine = new L3OrderBookEngine(symbol, {
    enabled: luldEnabled,
    referencePriceTicks: 18500,
    bandBps,
    haltThresholdMs: 15000,
    breachesToHalt: 3,
  });

  for (const seedOrder of createDefaultSeedBook()) {
    engine.process(seedOrder);
  }

  const rng = { value: seed };
  const icebergBps = Math.round(clamp(req.icebergRatio ?? 0.12, 0, 0.5) * 10000);
  const stpBps = Math.round(clamp(req.stpRatio ?? 0.08, 0, 0.5) * 10000);
  const cancelBps = Math.round(clamp(req.cancelRatio ?? 0.15, 0, 0.5) * 10000);

  const traders = ["TRD-MM01", "TRD-MM02", "TRD-ALPHA", "TRD-INST1", "TRD-INST2"];
  const activeIds: string[] = [];
  const trajectory: PricePointSample[] = [];
  const sampleInterval = Math.max(1, Math.floor(count / 40));

  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  let anchorTicks = 18500;
  const shockStart = Math.floor((count * 4) / 10);
  const shockDivisor = Math.max(1, Math.floor(count / 20));

  for (let i = 1; i <= count; i++) {
    const r1 = xorshift32(rng);
    const r2 = xorshift32(rng);
    const r3 = xorshift32(rng);

    const actionRoll = r1 % 10000;
    if (actionRoll < cancelBps && activeIds.length > 0) {
      const idx = r2 % activeIds.length;
      const cancelId = activeIds[idx];
      activeIds[idx] = activeIds[activeIds.length - 1];
      activeIds.pop();
      engine.process({ orderId: cancelId, action: "CANCEL" });
    } else {
      const isShockPhase = flashCrashShock && i > shockStart;
      const side: OrderSide = isShockPhase ? (r2 % 100 < 88 ? "SELL" : "BUY") : (r2 & 1) === 0 ? "BUY" : "SELL";

      let priceTicks: number;
      if (isShockPhase) {
        const dropStep = Math.floor(((i - shockStart) * 12) / shockDivisor);
        priceTicks = Math.max(16000, 18490 - dropStep * 28 - (r3 % 18));
      } else {
        const delta = (r3 % 41) - 20;
        anchorTicks = clamp(anchorTicks + ((r1 % 3) - 1), 18250, 18750);
        priceTicks = anchorTicks + delta;
      }

      const qty = 20 + ((r2 >>> 4) % 240);
      const typeRoll = (r3 >>> 8) % 10000;
      let type: OrderType;
      let displayQty = qty;
      if (typeRoll < icebergBps) {
        type = "ICEBERG";
        displayQty = Math.max(10, Math.floor(qty / 4));
      } else if (typeRoll < icebergBps + 900) {
        type = "IOC";
      } else if (typeRoll < icebergBps + 1300) {
        type = "POST_ONLY";
      } else if (typeRoll < icebergBps + 1600) {
        type = "FOK";
      } else {
        type = "LIMIT";
      }

      const traderId = traders[(r1 >>> 16) % traders.length];
      const stpMode: StpMode =
        (r2 >>> 16) % 10000 < stpBps ? ((r3 & 1) === 0 ? "CANCEL_RESTING" : "CANCEL_AGGRESSING") : "NONE";

      const orderId = `B-${String(i).padStart(6, "0")}`;
      engine.process({ orderId, action: "NEW", side, type, priceTicks, quantity: qty, displayQty, traderId, stpMode });
      if (engine.hasActiveOrder(orderId) && activeIds.length < 400) {
        activeIds.push(orderId);
      }
    }

    if (i === 1 || i % sampleInterval === 0 || i === count) {
      const samplePrice = engine.getLastTradePriceTicks() ?? anchorTicks;
      trajectory.push({
        orderIndex: i,
        priceTicks: samplePrice,
        price: ticksToPrice(samplePrice),
        luldState: engine.getLuldState(),
      });
    }
  }

  const t1 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const elapsedMs = Math.max(0.05, Math.round((t1 - t0) * 1000) / 1000);
  const throughputOrdersPerSec = Math.round((count / (elapsedMs / 1000)) * 10) / 10;
  const snap = engine.snapshot(80, 80);

  return {
    symbol,
    orderCount: count,
    seed,
    flashCrashShock,
    elapsedMs,
    throughputOrdersPerSec,
    totalFills: snap.metrics.totalFills,
    totalVolume: snap.metrics.totalVolume,
    cancelledOrders: snap.metrics.cancelledOrders,
    rejectedOrders: snap.metrics.rejectedOrders,
    stpTriggers: snap.metrics.stpTriggers,
    icebergReplenishments: snap.metrics.icebergReplenishments,
    luld: snap.luld,
    metrics: snap.metrics,
    priceTrajectory: trajectory,
    topBids: snap.bids.slice(0, 8),
    topAsks: snap.asks.slice(0, 8),
    tradeTapeSha256: snap.tradeTapeSha256,
  };
}
