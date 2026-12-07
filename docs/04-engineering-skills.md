# 04 — Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix

> **Tiếng Việt:** Ma trận năng lực kỹ thuật cấp **Solution Architect & Principal/Senior Engineer** được chứng minh trực tiếp bằng mã nguồn thực thi, quyết định kiến trúc (ADR) và bộ kiểm thử tự động trong dự án **Kestrel HFT Matching Engine v4.0**.
>
> **English:** Concrete **Solution Architect & Principal/Senior Engineering** competency matrix grounded directly in production code, Architecture Decision Records (ADRs), and automated verification suites implemented in **Kestrel HFT Matching Engine v4.0**.

---

## 1. Ma Trận Năng Lực Kỹ Thuật / Core Engineering Competency Matrix

| Lĩnh Vực Năng Lực / Domain | Bằng Chứng Thực Thi Trong Mã Nguồn / Codebase Proof | Cấp Độ / Architectural Impact |
| :--- | :--- | :--- |
| **1. Kiến Trúc Hệ Thống Tài Chính & Vi Cấu Trúc Sàn (Financial Microstructure)** | `L3OrderBookEngine.cs` & `matchingEngine.ts`: sổ lệnh L3 Price-Time FIFO, Iceberg replenishment mất ưu tiên thời gian, tiền kiểm nguyên tử `FOK` / `POST_ONLY`, chống tự khớp `STP`, máy trạng thái ngắt mạch `SEC Rule 612 LULD`, tài liệu `ADR-001` & `ADR-002`, đặc tả `OpenAPI 3.1.0`. | **Solution Architect:** Chuyển hóa quy tắc sàn CME/NASDAQ thành hợp đồng miền rõ ràng, có thể kiểm toán. |
| **2. Tính Tất Định Xuyên Ngôn Ngữ & Mật Mã Học (Cross-Runtime Determinism)** | `tests/golden_vectors.json`, `CrossRuntimeParityTests.cs`, `goldenVectorsParity.test.ts`, `sha256.ts`: trùng khớp từng bit giữa `.NET 10` C# và TypeScript/V8 qua số học tick nguyên (`100 ticks = $1.00`), `xorshift32` PRNG và mã băm FIPS 180-4 SHA-256 trên `10,000` lệnh. | **Principal / Master:** Triệt tiêu hoàn toàn sai số dấu phẩy động và độ lệch trạng thái giữa backend và frontend. |
| **3. Kỹ Thuật Độ Trễ Thấp & Mechanical Sympathy (Low-Latency Systems)** | `TickToTradeLatencyEngine.cs` & `latencyEngine.ts`: mô hình hóa LMAX Disruptor đệm dòng cache 64-byte (`128 B` stride triệt tiêu false sharing), so sánh `Zero-Alloc Pool` (`0 ns`) vs `Managed GC` (`+42 us` P99.9), đối chiếu Linux `epoll`, Solarflare `ef_vi` và FPGA RTL (`420 ns`). | **Solution Architect:** Gắn trực tiếp quyết định cấp phát bộ nhớ và kiến trúc mạng với chỉ số đuôi `P99`/`P99.99` và ROI kinh doanh. |
| **4. Thống Kê Độ Trễ Đuôi & SRE Chaos Engineering** | `chaosSloStressEngine.ts`: cài đặt từ đầu biểu đồ Gil Tene HDR `2,560` ô `BigUint64Array` dùng dịch bit `Math.clz32` (sai số `<= 0.78125%`, `0` dùng `Math.log`), gộp nguyên tử chống tràn `uint64`, tính `Burn Rate` bằng `BigInt` PPM (`2x / 6x / 14.4x`), `MTTR` đơn điệu và tiêm lỗi `SplitMix32`. | **Principal / SRE:** Xây dựng công cụ đo đạc SLO cấp sản xuất chính xác tuyệt đối, chịu được lỗi đầu vào và chống tràn số học. |
| **5. Giao Thức Mạng & Nhị Phân Tài Chính (Wire Protocols)** | `FixItchCodec.cs` & `protocolCodec.ts`: bộ phân tích/mã hóa FIX 4.4 (SOH/pipe, kiểm tra `BodyLength Tag 9`, `CheckSum Tag 10`) và bộ giải mã nhị phân Big-Endian NASDAQ TotalView-ITCH 5.0 (`36B` Add, `31B` Exec, `23B` Cancel, `19B` Delete, `25B` Halt) kèm hex-dump 16-byte. | **Senior / Master:** Xử lý thành thạo byte-level framing, endianness và kiểm định tính toàn vẹn gói tin. |
| **6. Đồ Họa 3D Thời Gian Thực, GLSL Shaders & Procedural PBR** | `LiquidityCanyon3D.tsx`, `canyonShaders.ts`, `canyonPmremAndPbr.ts`, `fpgaMatchingHardwareActors.ts`: 5 custom GLSL shaders, `InstancedMesh` gom lô 112 tháp, cắt lớp X-Ray cutaway, ống dẫn quang `CubicBezierCurve3`, tạo texture PBR FBM + Sobel bằng thuật toán, 2 bộ môi trường PMREM, cầu trục FPGA với cặp xe laser quét giá, tàu con thoi quang và thang pít-tông Iceberg sống động. | **Graphics Architect:** Tự chủ toàn bộ pipeline đồ họa WebGL2 không phụ thuộc asset nặng từ ngoài, giữ tải khởi tạo gọn nhẹ. |
| **7. Kỹ Thuật Tối Ưu Hiệu Năng & Chống Lag (60 FPS Runtime Engineering)** | `canyonStageRuntime.ts`, `studioMotion.ts`, `clientPerfTelemetryGuard.ts`: bước thời gian kẹp `dt <= 0.05s`, nội suy hàm mũ bất biến 60Hz/120Hz, `0 PointLight`, WebGL2 `fenceSync`, tự thích ứng SwiftShader/GPU, kiểm tra 5 tia tầm nhìn Hero (Rule 13), `tvt:pause-bg-webgl`, vòng đệm telemetry `Float32Array` và dọn dẹp GPU triệt để. | **Performance Specialist:** Đảm bảo trải nghiệm mượt trên cả máy có GPU rời lẫn môi trường headless SwiftShader. |
| **8. Bảo Mật Ứng Dụng (OWASP), DevSecOps & Kiểm Thử Tự Động** | `index.html`, `securityAndContract.test.ts`, `ProjectDocsDrawer.tsx`, `Dockerfile`, `docker-compose.yml`, `ci-and-deploy.yml`: OWASP Strict CSP, 0 SAST DOM sink, trình đọc Markdown JSX thuần không `dangerouslySetInnerHTML`, container `read_only` + `no-new-privileges`, `TreatWarningsAsErrors=true`, CI song song `.NET 10` + `Node 22`, kiểm chứng thị giác Playwright `1440x900` & `390x844`. | **DevSecOps / Lead:** Đóng gói kỷ luật an toàn và tự động hóa kiểm định thành cổng chất lượng bắt buộc ở mọi bản build. |

---

## 2. Tư Duy Kiến Trúc & Mẫu Thiết Kế Áp Dụng / Architectural Patterns Applied

### A. Dual-Runtime Deterministic Twin Pattern
Thay vì xây dựng giao diện minh họa giả lập dữ liệu ngẫu nhiên, dự án thiết kế một **bản sao số tất định song hành**:
- Mọi quy tắc nghiệp vụ trọng yếu (`L3OrderBookEngine`, `TickToTradeLatencyEngine`, `FixItchCodec`) tồn tại song song bằng C# `.NET 10` và TypeScript thuần.
- Một tập hợp chân lý duy nhất (`tests/golden_vectors.json`) định nghĩa các vector kiểm tra giá trị tick, Iceberg tail-loss, atomic FOK, Post-Only, STP, trạng thái LULD `HALTED`, chuỗi `xorshift32`, mã băm SHA-256 cho `10,000` lệnh và các mẫu khung FIX/ITCH.
- Bất kỳ thay đổi logic nào làm lệch dù chỉ 1 bit giữa C# và TypeScript sẽ làm hỏng bộ test CI ngay lập tức.

### B. State-Driven Living World Choreography (`tradingActivityDirector.ts`)
- Tách biệt hoàn toàn **máy trạng thái thuần túy** (`tradingActivityDirector.ts` — không phụ thuộc Three.js, kiểm thử đơn vị 100% trong Node) khỏi **lớp diễn hoạt phần cứng 3D** (`fpgaMatchingHardwareActors.ts`).
- Mọi đích chuyển động (tần số quét cặp xe laser trên cầu trục, biên độ quét giá, cường độ tia quang hội tụ, tốc độ tàu con thoi cáp quang, hành trình pít-tông thủy lực nạp Iceberg và trạng thái khóa cầu dao) được tính thuần hàm bởi `computeChoreographyTargets(phase, luldHalted)` rồi nội suy mượt bằng hệ số hàm mũ `1 - Math.exp(-7.0 * safeDt)` không cấp phát bộ nhớ tạm trong vòng lặp dựng hình.

### C. Zero-Waste Bundle & Lifecycle Engineering
- **Code Splitting chủ động:** Tách rõ `vendor-react`, `vendor-three`, gói trì hoãn `workbench-deep` (chỉ nạp khi cuộn trang, bấm `Deep Workbench` hoặc phím `1`–`4`), và gói lười `ProjectDocsDrawer` (chỉ nạp khi người dùng mở tài liệu).
- **Kỷ luật vòng đời WebGL2:** Luôn tự động dừng vòng lặp GPU khi ẩn tab, cuộn khuất màn hình, người dùng bật giảm chuyển động hoặc đang đọc hộp thoại tài liệu (`tvt:pause-bg-webgl`), và thu hồi 100% tài nguyên GPU qua `DisposableRegistry` khi rời trang.

---

## 3. Tiêu Chuẩn Kiểm Thử & Đảm Bảo Chất Lượng / Testing & Quality Rigor

1. **Tầng Backend `.NET 10` (`Kestrel.Tests`):**
   - `L3OrderBookTests.cs`: kiểm tra toàn bộ quy tắc khớp lệnh, ưu tiên FIFO, Iceberg, STP và LULD.
   - `LatencyEngineTests.cs` & `FixItchCodecTests.cs`: kiểm chứng bảng độ trễ và giải mã giao thức dây.
   - `ApiIntegrationTests.cs`: kiểm thử đầu-cuối HTTP qua `WebApplicationFactory<Program>`.
   - `CrossRuntimeParityTests.cs`: đối chiếu từng bit với `tests/golden_vectors.json`.
2. **Tầng Frontend TypeScript (`web/kestrel-terminal` — Vitest):**
   - `matchingEngine.test.ts` (24 tests), `goldenVectorsParity.test.ts` (11 tests), `protocolCodec.test.ts` (11 tests), `latencyEngine.test.ts` (9 tests).
   - `securityAndContract.test.ts` (10 tests): bảo vệ OWASP CSP, 0 SAST sinks, 0 emoji, `preserveDrawingBuffer: false`, 0 `PointLight`, 0 `backdrop-filter`, và 100% đồng nhất khóa dịch song ngữ `EN / VI`.
   - `wave9Smoothness.test.ts` (6 tests): bảo vệ bước thời gian bất biến 60Hz/120Hz, kẹp `dt <= 0.05s`, tạm dừng rAF và phím tắt VIP.
   - `tradingActivityDirector.test.ts` (6 tests): bảo vệ 4 pha Living World, cưỡng bức LULD `HALTED`, và kỷ luật hình học 3D.
   - `projectDocs.test.ts`: kiểm định toàn vẹn 4 tài liệu độc lập, tiêu đề song ngữ, không chứa emoji hay thẻ HTML nguy hiểm.
3. **Tầng Kiểm Chứng Thị Giác (Zero-Proxy Visual QA — Playwright):**
   - Kiểm chứng thực thi trực tiếp trên bản build production (`dist/`) ở cả desktop (`1440x900`) và mobile (`390x844`) với `0` lỗi console/pageerror, `0px` tràn ngang, kiểm tra tương tác mở trình đọc tài liệu, chuyển đủ 4 tab tài liệu và nghiệm thu ảnh chụp màn hình trực tiếp.
