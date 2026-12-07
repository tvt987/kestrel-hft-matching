# 03 — Công Nghệ Bên Trong / Tech Stack & System Architecture

> **Tiếng Việt:** Đặc tả kỹ thuật toàn diện về ngăn xếp công nghệ, kiến trúc monorepo `.NET 10` + React 18 / Three.js WebGL2, các động cơ toán học & khớp lệnh không trôi dấu phẩy động, pipeline 5 custom GLSL shader, chiến lược chống lag 60 FPS trên SwiftShader (0 PointLights) và bảo mật OWASP Strict CSP của **Kestrel HFT Matching Engine**.
>
> **English:** Comprehensive technical blueprint covering the verified technology stack, `.NET 10` + React 18 / Three.js WebGL2 monorepo architecture, deterministic matching & HDR telemetry engines, 5 custom GLSL shaders, 60 FPS SwiftShader anti-lag strategy (`0 PointLights`), and OWASP Strict CSP hardening of **Kestrel HFT Matching Engine**.

---

## 1. Danh Mục Công Nghệ Chính Xác / Verified Tech Stack

Toàn bộ phiên bản dưới đây được đối chiếu trực tiếp từ `web/kestrel-terminal/package.json`, `Kestrel.Api.csproj`, `Kestrel.Tests.csproj` và `.github/workflows/ci-and-deploy.yml`:

| Tầng / Layer | Công Nghệ & Phiên Bản | Vai Trò & Cấu Hình Thực Tế |
| :--- | :--- | :--- |
| **Frontend UI** | `React ^18.3.1`, `React DOM ^18.3.1`, `TypeScript ^5.7.2` | `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`, `noFallthroughCasesInSwitch: true`, `ES2022`, `react-jsx`. |
| **3D Graphics Engine** | `Three.js ^0.170.0` (`WebGL2`) | `InstancedMesh` batching (112 towers), 5 custom GLSL `ShaderMaterial`s, procedural FBM/Sobel PBR, `PMREMGenerator`, `ACESFilmicToneMapping`. |
| **Build & Bundler** | `Vite ^6.0.6`, `@vitejs/plugin-react ^4.3.4` | `base: "./"`, Windows path normalization (`split("\\").join("/")`), manual chunks: `vendor-react`, `vendor-three`, deferred `workbench-deep`, lazy `ProjectDocsDrawer`. |
| **Frontend Tests** | `Vitest ^2.1.8` (`v2.1.9` runtime) | Unit tests for L3 matching, cross-runtime golden vectors, latency CDF, FIX/ITCH codec, Wave 9 smoothness, Wave 18 Living World director, OWASP security & Docs dossier. |
| **Backend Matching Kernel** | `.NET 10.0` (`net10.0`) ASP.NET Core Minimal API | `TreatWarningsAsErrors=true`, `AnalysisLevel=latest`, `Nullable=enable`, CamelCase JSON, classic `KestrelMatching.sln`. |
| **Backend Tests** | `xUnit 2.9.3`, `Microsoft.AspNetCore.Mvc.Testing 10.0.0`, `Microsoft.NET.Test.Sdk 17.12.0` | Unit + `WebApplicationFactory` integration tests + bit-exact `CrossRuntimeParityTests` against `tests/golden_vectors.json`. |
| **API Contract & Runtime** | `OpenAPI 3.1.0` (`openapi/openapi.yaml`), `Docker` + `docker-compose.yml` | Hardened read-only container (`read_only: true`, `no-new-privileges:true`, `/tmp` tmpfs, HTTP `/health` healthcheck). |
| **CI/CD Pipeline** | GitHub Actions (`ci-and-deploy.yml`) | Parallel jobs: `.NET 10` Release tests + Node 22 `npm ci` / `npm test` / `npm run build` -> GitHub Pages artifact deployment. |

---

## 2. Kiến Trúc Phân Tầng Monorepo / Modular Monorepo Architecture

```text
kestrel-hft-matching/
|-- services/matching-kernel-dotnet/
|   |-- Kestrel.Api/
|   |   |-- Program.cs                       # .NET 10 Minimal API (5 endpoints)
|   |   |-- Engine/L3OrderBookEngine.cs      # Lock-free L3 FIFO, Iceberg, STP, LULD, SHA-256
|   |   |-- Engine/TickToTradeLatencyEngine.cs # 21-pt CDF, Disruptor 64B, FPGA vs Bypass vs TCP
|   |   |-- Engine/FixItchCodec.cs           # FIX 4.4 + Big-Endian NASDAQ ITCH 5.0 codec
|   |   `-- Models/MatchingModels.cs         # Strongly typed request/response DTOs
|   `-- Kestrel.Tests/                       # xUnit + WebApplicationFactory + Parity tests
|-- tests/golden_vectors.json                # Shared cross-runtime parity contract (v4.0)
|-- openapi/openapi.yaml                     # OpenAPI 3.1.0 REST specification
|-- docs/                                    # ADR-001, ADR-002 + 01..04 bilingual dossier
`-- web/kestrel-terminal/
    |-- index.html                           # Strict OWASP CSP meta tag, zero external CDN
    |-- docs/                                # Mirrored 01..04 bilingual markdown dossier
    `-- src/
        |-- App.tsx                          # Masthead, Hero 3D Desk, Execution Rail, Lazy mounts
        |-- engine/
        |   |-- matchingEngine.ts            # Exact TS twin of L3OrderBookEngine.cs
        |   |-- sha256.ts                    # Pure TS FIPS 180-4 SHA-256 implementation
        |   |-- latencyEngine.ts             # Exact TS twin of TickToTradeLatencyEngine.cs
        |   |-- protocolCodec.ts             # Exact TS twin of FixItchCodec.cs
        |   `-- chaosSloStressEngine.ts      # 2,560-slot Gil Tene HDR Histogram + SplitMix32 Chaos
        |-- engines/
        |   `-- tradingActivityDirector.ts   # 4-phase deterministic Living World state machine
        |-- graphics/
        |   |-- canyonStageRuntime.ts        # WebGL2 fenceSync, SwiftShader tiering, LOS stencil
        |   |-- canyonShaders.ts             # 5 custom GLSL shaders
        |   |-- canyonPmremAndPbr.ts         # Procedural FBM/Sobel PBR foundry & Dual PMREM
        |   `-- fpgaMatchingHardwareActors.ts # Overhead gantry, laser carriages, optical shuttles, Iceberg lifts
        |-- components/
        |   |-- LiquidityCanyon3D.tsx        # Three.js WebGL2 stage + SVG fallback + HUD
        |   |-- DeepWorkbench.tsx            # Deferred 4-tab telemetry workbench
        |   |-- LatencyTab.tsx / StressLuldTab.tsx / ProtocolAuditTab.tsx / DepthChartSvg.tsx
        |   `-- ProjectDocsDrawer.tsx        # Lazy pure-JSX Docs Reader (tvt:pause-bg-webgl)
        `-- utils/
            |-- clientPerfTelemetryGuard.ts  # Ring-buffer FPS/ms telemetry (Rule 3 + Rule 14)
            `-- studioMotion.ts              # Clamped dt, exponential damping, VIP shortcuts
```

### Các Điểm Cuối REST API (`.NET 10` Minimal API — Cổng `8080`)
- `GET /health` — Trả về trạng thái kernel, số slot vòng đệm Disruptor (`65,536`), giao thức hỗ trợ (`FIX 4.4`, `NASDAQ ITCH 5.0`) và danh sách năng lực.
- `POST /api/v1/book/match` — Khớp lô lệnh L3 và trả về sổ lệnh, danh sách khớp lệnh, trạng thái LULD cùng chữ ký SHA-256.
- `POST /api/v1/book/stress-burst` — Chạy tải đỉnh tất định từ `100` đến `50,000` lệnh bằng `xorshift32`.
- `POST /api/v1/latency/tick-to-trade` — Phân tích phân phối độ trễ CDF 21 điểm cho hệ số tải `0.05..0.99`.
- `POST /api/v1/fix/parse` — Giải mã và xác thực khung truyền FIX 4.4 hoặc chuỗi hex NASDAQ ITCH 5.0.

---

## 3. Các Động Cơ Khớp Lệnh, Độ Trễ & Hỗn Loạn / Core Engines

### A. Sổ Lệnh L3 & Tính Đồng Nhất Xuyên Runtime (`L3OrderBookEngine`)
- **Số học tick nguyên (`100 ticks = $1.00`):** Lưu giá bằng `long` (C#) và số nguyên an toàn 53-bit (TS). Biên độ LULD tính bằng số học nguyên `upper = floor(ref * (10000 + bps) / 10000)` và `lower = ceil(ref * (10000 - bps) / 10000)`.
- **Quy tắc L3 FIFO:** Giá Mua sắp xếp giảm dần, giá Bán sắp xếp tăng dần; mỗi mức giá là hàng đợi FIFO. Lệnh `ICEBERG` khi cạn phần nổi nạp lại `min(displayQty, remainingQty)` và bị đẩy xuống **cuối hàng đợi FIFO**. Lệnh `REPLACE` giảm khối lượng tại cùng mức giá giữ nguyên thứ tự FIFO; đổi giá hoặc tăng khối lượng mất ưu tiên.
- **Kiểm tra nguyên tử không đột biến:** Cả `FOK` (tính cả khối lượng ẩn Iceberg và quy tắc STP) lẫn `POST_ONLY` đều kiểm tra trước khi chạm vào cấu trúc sổ lệnh.
- **Băm SHA-256 tất định:** Chuỗi chuẩn hóa gồm từng bản ghi trade và toàn bộ sổ lệnh còn lại (nổi + ẩn) được băm bằng SHA-256 (FIPS 180-4 trong `sha256.ts` và `System.Security.Cryptography.SHA256` trong C#), kiểm chứng trùng khớp tuyệt đối qua `xorshift32` PRNG trên `10,000` lệnh.

### B. Phổ Độ Trễ Gil Tene HDR & Động Cơ Chaos SLO (`chaosSloStressEngine.ts`)
- **Biểu đồ logarit dịch bit nguyên (`HdrLatencyHistogram`):** Bao phủ dải `0 .. 60,000,000 ns` (`60 ms`) bằng đúng `2,560` ô `BigUint64Array` (`SUB_BUCKET_HALF_BITS = 7`, `SUB_BUCKET_COUNT = 256`, `MAX_BUCKET_INDEX = 18`). Ánh xạ giá trị sang chỉ số bằng `Math.clz32` thuần số nguyên — **0 phép gọi `Math.log`**, sai số lượng tử tương đối `<= 0.78125%`.
- **Gộp nguyên tử chống tràn UINT64:** Hàm `merge()` quét hai pha kiểm tra `UINT64_MAX - counts[i] < other.counts[i]` trước khi ghi, không bao giờ làm hỏng dữ liệu khi tràn.
- **Cảnh báo đốt ngân sách lỗi BigInt & MTTR nguyên:** Chuyển đổi tỷ lệ lỗi sang PPM `BigInt` để tránh trôi số thực khi so sánh ngưỡng `TICKET_2X` (`2x`), `PAGE_6X` (`6x`), và `CRITICAL_14.4X` (`14.4x`). Bộ tiêm hỗn loạn `SplitMix32` mô phỏng đồng thời 4 nhiễu thực tế: độ trễ nền + jitter, nhiễu hàng đợi `M/M/1` (`rho = noisyNeighborIntensity * 0.94`), giảm xung nhiệt (`thermalThrottlePct`), mất gói thử lại lũy thừa (`1 << retries`) và phân mảnh mạng (`networkPartitionActive`).

### C. Bộ Giải Mã Giao Thức Wire (`protocolCodec.ts` / `FixItchCodec.cs`)
- **FIX 4.4:** Hỗ trợ cả dấu phân tách `|` và ASCII SOH `0x01`, tự kiểm tra `Tag 9 (BodyLength)` và `Tag 10 (CheckSum mod 256)`, giải mã `MaxFloor (111)` cho Iceberg, `ExecInst (18=6)` cho Post-Only và `Tag 1094` cho STP.
- **NASDAQ TotalView-ITCH 5.0:** Giải mã khung nhị phân Big-Endian cho 5 bản tin chuẩn: `'A'` Add Order (`36B`), `'E'` Order Executed (`31B`), `'X'` Order Cancel (`23B`), `'D'` Order Delete (`19B`), và `'H'` Stock Trading Action (`25B`, mã nguyên nhân `LUDP` Halt).

---

## 4. Pipeline WebGL2, 5 Custom GLSL Shaders & Chiến Lược 60 FPS Anti-Lag

### 5 Custom GLSL Shaders (`src/graphics/canyonShaders.ts`)
1. **`LiquidityCanyonTowerGLSL`:** Tô bóng toàn bộ 112 tháp giá (`14` mức giá x `4` hàng chiều sâu x `2` chiều Mua/Bán) trong **1 lệnh vẽ `InstancedMesh` duy nhất** với 5 instanced attributes (`aSide`, `aIcebergRatio`, `aQueueSlices`, `aFlashRecoil`, `aSelected`), tạo vân tầng FIFO, phát sáng ngầm lõi Iceberg, chớp giật khi khớp lệnh và mặt cắt X-Ray mượt (`uCutawayMix`).
2. **`SectionCutawayGLSL`:** Dựng 28 lõi tinh thể Cyan Iceberg bên trong (hình học `LatheGeometry` 22 đoạn) lộ diện rõ ràng khi bật chế độ `Iceberg X-Ray Cutaway`.
3. **`PacketStreamBusGLSL`:** Tạo xung gói tin chạy dọc 8 đường ống quang học `CubicBezierCurve3` (6 làn khớp lệnh + 2 làn hủy lệnh bypass) nối cầu FPGA với các cụm tháp thanh khoản.
4. **`CarbonSlateFloorGLSL`:** Mặt sàn phiến carbon CME Aurora chống răng cưa thích ứng cả chế độ tối lẫn ban ngày.
5. **`DisruptorSpreadFieldGLSL`:** Màn năng lượng khe spread trung tâm phản ứng theo xung quét lệnh và đổi sang cảnh báo hổ phách khi ngắt mạch LULD.

### Chiến Lược 60 FPS Anti-Lag & Thích Ứng SwiftShader (`canyonStageRuntime.ts`)
- **0 PointLights (Rule 10):** Toàn bộ cảnh 3D và cụm tác nhân Living World chỉ sử dụng 1 `HemisphereLight` + 1 Key `DirectionalLight` (đổ bóng) + 1 Rim `DirectionalLight`. Loại bỏ hoàn toàn `PointLight` để tránh bùng nổ chi phí tính chiếu sáng per-fragment trên CPU/SwiftShader.
- **Tự động phân tầng GPU vs SwiftShader (`detectRenderTier`):** Kiểm tra `WEBGL_debug_renderer_info`; khi phát hiện software rasterizer (`swiftshader`, `llvmpipe`, `softpipe`, `swrast`), hệ thống tự hạ bản đồ bóng từ `2048px PCFSoftShadowMap` xuống `512px PCFShadowMap`, giới hạn `dpr <= 1.0`, tắt `shadowMap.autoUpdate` và dùng nhịp nhường luồng `140ms` (`setTimeout`) sau giai đoạn warmup để Chromium compositor luôn phản hồi tức thì.
- **Đồng bộ GPU không khóa (`fenceSync`):** Dùng `preserveDrawingBuffer: false` kết hợp `gl2.fenceSync(SYNC_GPU_COMMANDS_COMPLETE, 0)` kiểm tra trạng thái `SIGNALED` không chặn luồng chính, loại trừ hoàn toàn nghẽn hàng đợi lệnh GPU.
- **Bước thời gian bất biến 60Hz/120Hz (`studioMotion.ts`):** Kẹp `dt <= 0.05s` khi chuyển tab trở lại và dùng nội suy hàm mũ `1 - Math.exp(-lambda * dt)` nên tốc độ chuyển động của camera, cặp xe laser cầu trục FPGA, tàu con thoi quang học và thang pít-tông Iceberg hoàn toàn đồng nhất trên màn hình 60Hz lẫn 120Hz; vòng lặp `FpgaMatchingHardwareActors.update()` cấp phát `0` đối tượng mới trên heap mỗi khung hình.
- **Ngắt GPU thông minh (Zero-GPU Pause):** Dừng ngay `requestAnimationFrame` khi `document.hidden`, cuộn ra ngoài khung nhìn (`IntersectionObserver`), người dùng bật `prefers-reduced-motion: reduce`, bấm `Pause`, hoặc mở trình đọc tài liệu (`window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }))`).
- **Đo đạc hiệu năng & Giải phóng tài nguyên:** `ClientPerfTelemetryGuard` bỏ qua 5 khung warmup đầu tiên (`skipFirstN: 5`), dùng vòng đệm `Float32Array(16)` và đảm bảo bất biến Rule 14 (`fps <= min(60, ceil(1000 / ms))`). Khi unmount, `DisposableRegistry` + duyệt cây cảnh giải phóng toàn bộ geometry, material, texture, `renderer.dispose()` và làm sạch DOM bằng `container.replaceChildren()`.

---

## 5. Bảo Mật OWASP Strict CSP & Tối Ưu Bundle

- **Strict OWASP CSP (`index.html`):**
  ```text
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self';
  object-src 'none'; base-uri 'self'; form-action 'self';
  ```
  Không sử dụng `unsafe-eval`, không nhúng CDN bên ngoài (`fonts.googleapis.com` bị cấm bởi unit test), không `frame-ancestors` sai ngữ cảnh meta.
- **Zero SAST DOM Sinks:** Bộ test `securityAndContract.test.ts` quét toàn bộ mã nguồn `src/` đảm bảo **0** lần xuất hiện `.innerHTML`, `dangerouslySetInnerHTML`, `eval(`, `new Function`, và **0** emoji/dingbat giao diện. Trình đọc Markdown nhúng `ProjectDocsDrawer.tsx` chuyển đổi trực tiếp tài liệu sang phần tử React JSX thuần túy.
- **Rule 5 TCP-Burst Cap & Rule 11/12 CSS:** Chia gói chủ động trong `vite.config.ts` (`vendor-react`, `vendor-three`, gói trì hoãn `workbench-deep`, gói lười `ProjectDocsDrawer`), `0` dùng `backdrop-filter` trên nền WebGL, dùng `overflow-x: clip` chống tràn ngang và `content-visibility: auto` tối ưu bố cục ngoài màn hình.
