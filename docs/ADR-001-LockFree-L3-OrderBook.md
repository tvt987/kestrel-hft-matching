# ADR-001: Deterministic Lock-Free L3 Order Book & Cross-Runtime SHA-256 Parity

- **Status:** Accepted
- **Date:** 2026-12-04
- **Context:** Kestrel HFT Matching Engine v3.0 (`.NET 10` Kernel + TypeScript Browser Twin)

## Decision

1. **Integer Tick Pricing (`long` / 53-bit Safe Integer):**
   All order prices are stored as integer ticks (`100 ticks = $1.00`, 1 tick = `$0.01`). SEC LULD bands are computed using exact integer floor/ceil arithmetic (`upper = floor(ref * (10000 + bps) / 10000)`, `lower = ceil(ref * (10000 - bps) / 10000)`). This eliminates IEEE-754 floating-point drift across C# `.NET 10` and TypeScript/V8 runtimes.

2. **Strict Price-Time Priority (L3 FIFO Queues):**
   - Bids are ordered descending by `priceTicks`; Asks ascending by `priceTicks`.
   - Each price level maintains a FIFO queue of resting `L3` orders.
   - **Iceberg Replenishment:** When a resting Iceberg order's visible peak hits `0` with remaining hidden reserve, it replenishes `min(displayQty, remainingQty)` and moves to the **tail** of its price-level FIFO queue (losing time priority, matching NASDAQ/CME rules).
   - **Cancel/Replace Priority Rule:** Quantity decrease at an unchanged price mutates in place (preserving FIFO priority). Price change or quantity increase cancels priority and re-enters matching/queue tail.
   - **Atomic FOK & Maker Post-Only:** Both perform non-mutating pre-checks before touching book structures. FOK accounts for hidden Iceberg reserves and STP skip/abort rules.

3. **Self-Trade Prevention (STP) & SEC Rule 612 LULD Circuit Breakers:**
   - STP supports `CANCEL_RESTING`, `CANCEL_AGGRESSING`, and `NONE` per order.
   - LULD tracks `NORMAL -> LIMIT_STATE -> HALTED`. During `HALTED`, aggressive/new/replace submissions are deterministically rejected (`LULD_HALTED`) while `CANCEL` remains permitted so market makers can pull resting risk.

4. **Canonical SHA-256 Trade-Tape Digest & Seeded Burst Parity:**
   - Every trade execution and final resting book snapshot (visible + hidden quantities) is serialized into a canonical newline-delimited string and hashed with SHA-256.
   - Both runtimes use an identical unsigned 32-bit `xorshift32` PRNG for 10,000-order burst stress runs, verified bit-for-bit in both xUnit (`CrossRuntimeParityTests`) and Vitest (`matchingEngine.test.ts`).

## Consequences

- Zero divergence between the server-side `.NET 10` kernel and the client-side zero-server interactive terminal.
- Every simulation can be cryptographically audited via its 64-character SHA-256 trade-tape digest.
