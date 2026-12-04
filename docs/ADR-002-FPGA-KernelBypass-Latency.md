# ADR-002: LMAX Disruptor Ring-Buffer & FPGA vs Kernel-Bypass Tick-to-Trade Model

- **Status:** Accepted
- **Date:** 2026-12-04
- **Context:** Modeling NIC-to-Order-Ack tail latencies across Linux TCP, Solarflare `ef_vi`, and FPGA hardware pipelines.

## Decision

1. **Calibrated Reference Baselines (P50 at 65% Load, 128-Byte Frame):**
   - **Linux Kernel TCP (`KERNEL_TCP` — `18.40 us` / `18,400 ns`):** Dominated by NIC interrupts, SoftIRQ, `sk_buff` allocation, kernel TCP/IP stack traversal, `epoll_wait` wakeups, and user-space context switches.
   - **Solarflare Kernel-Bypass + LMAX Disruptor (`SOLARFLARE_BYPASS` — `1.90 us` / `1,900 ns`, `9.68x` speedup):** Eliminates kernel networking and interrupts via `ef_vi` / OpenOnload user-space polling DMA, CTPIO cut-through TX, and a single-writer cache-line-padded LMAX Disruptor ring buffer (`65,536` slots, `128 B` stride avoiding 64-byte L1/L2 false sharing).
   - **FPGA Hardware Pipeline (`FPGA_HARDWARE` — `420 ns`, `43.81x` speedup vs Kernel):** Executes SFP28 SerDes PHY, Hard-MAC, RTL ITCH/FIX decode, BRAM/UltraRAM L3 matching lookup, parallel hardware LULD/STP risk gate, and cut-through TX frame injection with deterministic near-zero tail jitter (`P99.9 / P50 = 1.12x`).

2. **Zero-Allocation Hot Path vs Managed Heap GC Modeling:**
   - Pre-allocated struct pools on the hot path yield `0 ns` GC pause jitter at P99.9.
   - Toggling managed heap allocation injects realistic Gen0/Gen1 pause spikes (`+42 us` P99.9), making the business cost of heap allocations on low-latency order paths immediately visible on the log-scale CDF chart.

3. **21-Point Log-Scale CDF:**
   - Latency distributions are emitted from `P5` through `P99.99` so institutional engineers can inspect tail-latency cliffs rather than misleading averages.

## Consequences

- Provides transparent, inspectable stage-by-stage attribution for architectural trade-offs between commodity Linux servers, kernel-bypass NICs, and custom RTL/FPGA acceleration.
