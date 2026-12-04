# Kestrel HFT Matching Engine v3.0

**Ultra-Low-Latency Lock-Free L3 Order Matching Engine, 3D Liquidity Canyon & FPGA Tick-to-Trade Studio**

- **Live Terminal:** https://tvt987.github.io/kestrel-hft-matching/
- **Monorepo Stack:** `.NET 10` Minimal API (`TreatWarningsAsErrors=true`, classic `KestrelMatching.sln`) + React 18 / TypeScript / Three.js WebGL Terminal
- **Verified CI Suite:** `117` automated tests (`63` `.NET 10` xUnit + WebApplicationFactory integration tests + `54` Vitest tests, including bit-for-bit cross-runtime SHA-256 parity across 10,000 orders)

---

## Architecture Highlights

1. **Price-Time Priority L3 Order Book (`L3OrderBookEngine`):**
   - Supports `LIMIT` (GTC), `IOC`, atomic `FOK`, maker-only `POST_ONLY`, hidden-reserve `ICEBERG` (peak replenishment with FIFO time-priority demotion), `CANCEL`, and `REPLACE` (size reduction preserves FIFO priority; repricing/upsizing loses priority).
   - **Self-Trade Prevention (STP):** `CANCEL_RESTING`, `CANCEL_AGGRESSING`, and `NONE`.
   - **SEC Rule 612 LULD Circuit Breakers:** Exact integer floor/ceil upper & lower price bands (`NORMAL -> LIMIT_STATE -> HALTED`) blocking new aggressive flow during trading pauses while permitting risk-reducing cancels.
   - **Cryptographic Trade-Tape Determinism:** Canonical SHA-256 digest over every fill and resting visible/hidden book state, verified identical bit-for-bit between `.NET 10` C# and the browser TypeScript twin (`26dd6dcf33257bd4...` on the 10,000-order canonical seed `20260401`).

2. **Nanosecond Tick-to-Trade & LMAX Disruptor Profiler:**
   - Stage-by-stage breakdown and 21-point log-scale CDF (`P5` to `P99.99`):
     | Architecture | P50 Latency | P99 Latency | Speedup vs Kernel TCP |
     |---|---:|---:|---:|
     | Linux Kernel TCP (`epoll`) | `18.40 us` (`18,400 ns`) | `63.48 us` | `1.00x` |
     | Solarflare Kernel-Bypass (`ef_vi` + Disruptor) | `1.90 us` (`1,900 ns`) | `2.96 us` | `9.68x` |
     | FPGA Hardware Pipeline (RTL + BRAM) | `420 ns` | `449 ns` | `43.81x` |

3. **FIX 4.4 & NASDAQ TotalView-ITCH 5.0 Wire Codec:**
   - Full FIX 4.4 tag-value decoder/encoder with strict `BodyLength (Tag 9)` and `CheckSum (Tag 10)` validation (`|` and ASCII SOH `0x01`), Iceberg `MaxFloor (111)`, `Post-Only (18=6)`, and `STP (1094)`.
   - Big-Endian binary NASDAQ ITCH 5.0 parser/encoder (`'A'` 36B Add Order, `'E'` 31B Executed, `'X'` 23B Cancel, `'D'` 19B Delete, `'H'` 25B Trading Action `LUDP` Halt) with 16-byte canonical hex-dump and direct book injection.

4. **Interactive 3D Liquidity Canyon & Security Hardening:**
   - Three.js WebGL 3D Bid/Ask depth towers (Emerald Bids, Crimson Asks, floating Cyan Iceberg reserve caps), animated fill sparks, `CANYON / PIPELINE / TOP` cameras, `replaceChildren()` cleanup, and SVG fallback.
   - Strict OWASP Content-Security-Policy (`script-src 'self'`, `object-src 'none'`, zero `unsafe-eval`), zero SAST DOM sinks, bilingual `EN / VI` toggle, `React.lazy` + `Suspense` code splitting.

---

## Quickstart

### 1. Run `.NET 10` Matching Kernel & xUnit Tests

```bash
cd services/matching-kernel-dotnet
dotnet test KestrelMatching.sln -c Release
dotnet run --project Kestrel.Api/Kestrel.Api.csproj
```

API Endpoints (`http://localhost:8080`, documented in `openapi/openapi.yaml`):
- `GET /health`
- `POST /api/v1/book/match`
- `POST /api/v1/book/stress-burst`
- `POST /api/v1/latency/tick-to-trade`
- `POST /api/v1/fix/parse`

### 2. Run React 18 / Three.js Terminal & Vitest Suite

```bash
cd web/kestrel-terminal
npm ci
npm test
npm run build
```

### 3. Run via Docker Compose

```bash
docker compose up --build
```

---

## Architecture Decision Records

- [ADR-001: Lock-Free L3 Order Book & SHA-256 Parity](docs/ADR-001-LockFree-L3-OrderBook.md)
- [ADR-002: FPGA vs Kernel-Bypass Nanosecond Latency](docs/ADR-002-FPGA-KernelBypass-Latency.md)
- [OpenAPI 3.1.0 Specification](openapi/openapi.yaml)
