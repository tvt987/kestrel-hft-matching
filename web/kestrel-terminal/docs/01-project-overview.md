# 01 — Tổng Quan Dự Án / Project Overview: Kestrel HFT Matching Engine v4.0

> **Tiếng Việt:** Hệ thống mô phỏng và thực thi sổ lệnh **L3 Price-Time Priority** độ trễ siêu thấp (Ultra-Low-Latency), kết hợp **Hẻm Núi Thanh Khoản 3D (CME Aurora 3D Liquidity Canyon)**, **Cầu Quang Khớp Lệnh FPGA 420ns**, **Thế Giới Sống Động (Living World)** và bộ kiểm toán **SHA-256** trùng khớp từng bit giữa lõi `.NET 10` và bản sao số TypeScript trên trình duyệt.
>
> **English:** An ultra-low-latency **L3 Price-Time Priority** order matching engine and interactive institutional terminal combining a **CME Aurora 3D Liquidity Canyon**, a **420ns FPGA Optical Matching Bridge**, **Wave 18 Living World** choreography, and bit-for-bit **SHA-256** cryptographic parity between the `.NET 10` matching kernel and the browser TypeScript twin.

---

## 1. Bài Toán Thực Tế / Real-World Domain Problem

### Tiếng Việt
Trong giao dịch tài chính tần suất cao (High-Frequency Trading — HFT) và sàn giao dịch phái sinh/cổ phiếu cấp tổ chức (CME, NASDAQ), chỉ vài micro-giây trễ đuôi (tail latency) hoặc một sai lệch nhỏ trong quy tắc ưu tiên khớp lệnh có thể gây tổn thất hàng triệu USD hoặc dẫn tới sự cố đổ vỡ dây chuyền (flash crash):

1. **Sai số dấu phẩy động (IEEE-754 Floating-Point Drift):** Tính giá bằng `double`/`float` giữa server C# và client Web gây lệch giá trị khớp lệnh khi quy đổi mức bước giá `$0.01`, phá vỡ khả năng kiểm toán giao dịch.
2. **Công bằng hàng đợi L3 FIFO & Thanh khoản ẩn (Iceberg Liquidity):** Các tổ chức lớn thường chia nhỏ khối lượng hiển thị (display tip) và giấu phần dự trữ ẩn (hidden reserve). Quy tắc sàn chuẩn (NASDAQ/CME) bắt buộc khi phần nổi cạn về `0`, phần nạp lại phải **mất quyền ưu tiên thời gian** và đẩy xuống cuối hàng đợi FIFO tại mức giá đó.
3. **Rủi ro tự khớp lệnh (Wash Trading) & Sập thanh khoản (Flash Crash):** Lệnh đối ứng từ cùng một mã định danh tổ chức (Firm ID) phải bị chặn qua **Self-Trade Prevention (STP)**, đồng thời hệ thống cần cơ chế ngắt mạch tự động theo **SEC Rule 612 Limit Up-Limit Down (LULD)** khi giá vượt hành lang biên độ, nhưng vẫn cho phép nhà tạo lập thị trường gửi lệnh `CANCEL` để rút rủi ro khi đang tạm dừng (`HALTED`).
4. **Vách đá độ trễ đuôi (Tail-Latency Cliffs):** Giá trị trung bình (average latency) che giấu các đỉnh đột biến ở `P99` / `P99.99` do ngắt cứng NIC, chuyển ngữ cảnh Linux Kernel TCP (`epoll`), chia sẻ giả trên dòng cache 64-byte (false sharing) và tạm dừng thu gom rác GC (`+42 us` P99.9).

### English
In institutional electronic exchanges (CME, NASDAQ) and High-Frequency Trading (HFT), microsecond tail-latency spikes or subtle order-matching priority bugs translate directly into adverse selection, regulatory breaches, or systemic flash crashes:

1. **Cross-Runtime Floating-Point Drift:** Representing tick prices in IEEE-754 floating point causes rounding discrepancies between backend matching kernels and browser analytics terminals, breaking audit reproducibility.
2. **Strict L3 FIFO Fairness & Hidden Iceberg Reserves:** Institutional execution requires non-mutating pre-checks for atomic `FOK` and maker-only `POST_ONLY` orders, plus compliant `ICEBERG` peak replenishment that demotes reloaded peaks to the **tail** of the price-level FIFO queue.
3. **Self-Trade Prevention & Flash-Crash Containment:** Exchanges must prevent internal wash trades via deterministic per-order `STP` policies (`CANCEL_RESTING`, `CANCEL_AGGRESSING`) and enforce **SEC Rule 612 LULD** price collars (`NORMAL -> LIMIT_STATE -> HALTED`) that reject aggressive order flow during halts while preserving risk-reducing `CANCEL` channels.
4. **Tail-Latency Blind Spots:** Mean latency masks `P99` and `P99.99` cliffs caused by Linux kernel TCP stack traversal, `sk_buff` allocations, 64-byte L1/L2 cache-line false sharing, and managed heap GC pauses.

---

## 2. Mục Tiêu Hệ Thống / System Goals

- **Tất định tuyệt đối 100% (Bit-for-Bit Determinism):** Mọi mức giá được tính bằng số nguyên tick (`100 ticks = $1.00`, `1 tick = $0.01`), biên độ LULD tính bằng phép chia nguyên floor/ceil chính xác, và toàn bộ băng khớp lệnh + trạng thái sổ lệnh (nổi + ẩn) được băm bằng **SHA-256** (`26dd6dcf33257bd4a2166ec2dbfd525a20d02709be2022756ca2cc9f8316c7ce` cho kịch bản chuẩn `10,000` lệnh hạt giống `20260401`, `8,193` khớp lệnh, khối lượng `466,119` cổ phiếu).
- **Kiến trúc song sinh (Dual-Runtime Twin):** Lõi backend `.NET 10` Minimal API (`services/matching-kernel-dotnet`) và bản sao TypeScript thuần trên trình duyệt (`web/kestrel-terminal`) cùng vượt qua bộ vector vàng dùng chung `tests/golden_vectors.json`.
- **Trực quan hóa 3D 60 FPS không giật lag:** Sân khấu WebGL2 Three.js dựng hình hẻm núi sổ lệnh L3, lõi tinh thể Iceberg bên trong (X-Ray Cutaway), cầu quang FPGA 420ns và các tác nhân giao dịch sống động với `0` `PointLight`, `preserveDrawingBuffer: false` và kiểm soát hiệu năng thích ứng SwiftShader/GPU.
- **Sẵn sàng kiểm toán và bảo mật cấp doanh nghiệp:** Xuất hồ sơ JSON ký mã SHA-256, giải mã khung truyền dây **FIX 4.4** và nhị phân **NASDAQ TotalView-ITCH 5.0**, áp dụng chính sách **OWASP Strict CSP** không CDN ngoài và `0` lỗ hổng SAST DOM sink.

---

## 3. Các Năng Lực Nổi Bật / Flagship Capabilities

| Module / Phân Hệ | Chức Năng Cốt Lõi (VI) | Core Capabilities (EN) | Tệp Nguồn Chính / Source Files |
| :--- | :--- | :--- | :--- |
| **L3 Matching Engine** | Khớp lệnh ưu tiên Giá-Thời gian (`LIMIT`, `IOC`, `FOK`, `POST_ONLY`, `ICEBERG`, `CANCEL`, `REPLACE`), chặn tự khớp `STP`, ngắt mạch `LULD` và băm `SHA-256`. | Deterministic Price-Time L3 order book (`LIMIT`, `IOC`, `FOK`, `POST_ONLY`, `ICEBERG`, `CANCEL`, `REPLACE`), `STP`, `SEC Rule 612 LULD`, and canonical `SHA-256` tape digest. | `L3OrderBookEngine.cs`, `matchingEngine.ts`, `sha256.ts` |
| **3D Liquidity Canyon & Living World** | Hẻm núi 112 tháp giá `InstancedMesh`, lõi băng trôi X-Ray, cầu trục khớp lệnh FPGA 420ns với 2 xe laser quét giá, tàu con thoi quang SerDes, pít-tông nạp Iceberg và 4 pha hoạt cảnh khớp lệnh sống động. | Batched 112-tower `InstancedMesh` cliff walls, Cyan Iceberg X-Ray cutaway cores, 420ns FPGA cross-bridge gantry with dual laser carriages, optical-fiber liquidity shuttles, hydraulic Iceberg elevators, and 4-phase Living World choreography. | `LiquidityCanyon3D.tsx`, `canyonShaders.ts`, `fpgaMatchingHardwareActors.ts`, `tradingActivityDirector.ts` |
| **Gil Tene HDR & Chaos SLO** | Biểu đồ độ trễ nano-giây 2.560 ô `BigUint64Array` dịch bit nguyên (sai số `<= 0.78125%`), tiêm lỗi hỗn loạn `SplitMix32` 4 trục, tính tốc độ đốt lỗi `BigInt` và `MTTR`. | 2,560-slot bitwise integer `BigUint64Array` HDR histogram (`0..60,000,000 ns`), 4-vector `SplitMix32` chaos fault injector, exact `BigInt` PPM burn-rate alerting & integer-ms MTTR. | `chaosSloStressEngine.ts`, `DeepWorkbench.tsx` |
| **Tick-to-Trade Latency Profiler** | So sánh đường cong tích lũy CDF 21 điểm (`P5` đến `P99.99`) và thác độ trễ từng tầng giữa Linux Kernel TCP, Solarflare `ef_vi` + LMAX Disruptor và FPGA RTL. | 21-point log-scale latency CDF (`P5..P99.99`) and stage waterfall comparing Linux Kernel TCP, Solarflare `ef_vi` + LMAX Disruptor (64B padded), and FPGA RTL hardware. | `TickToTradeLatencyEngine.cs`, `latencyEngine.ts`, `LatencyTab.tsx` |
| **10K Deterministic Stress & LULD** | Chạy tải đỉnh 1.000 đến 25.000 lệnh từ bộ sinh `xorshift32`, mô phỏng kịch bản Flash-Crash kích hoạt ngắt mạch LULD và đồng bộ lên hẻm núi 3D. | Seeded `xorshift32` burst stress runner (`1,000..25,000` orders), Flash-Crash LULD halt trajectory plotter, and direct sync back to the 3D Canyon stage. | `StressLuldTab.tsx`, `matchingEngine.ts`, `golden_vectors.json` |
| **FIX 4.4 / ITCH 5.0 Wire Codec** | Giải mã khung FIX 4.4 (kiểm tra `Tag 9 BodyLength` & `Tag 10 CheckSum`), giải mã nhị phân Big-Endian ITCH 5.0 (`A`, `E`, `X`, `D`, `H`), hex-dump 16-byte và bơm trực tiếp vào sổ lệnh L3. | FIX 4.4 tag-value validator (`BodyLength` & modulo-256 `CheckSum`), Big-Endian binary ITCH 5.0 parser/encoder (`36B` Add, `31B` Exec, `23B` Cancel, `19B` Delete, `25B` Halt), hex dump, book injection, and signed JSON export. | `FixItchCodec.cs`, `protocolCodec.ts`, `ProtocolAuditTab.tsx` |

---

## 4. Thế Giới Sống Động 3D / Living World Non-Human Hardware Actors

Sân khấu 3D là một hệ thống phần cứng khớp lệnh quang học CME Aurora sống động do bộ điều phối `tradingActivityDirector.ts` dẫn nhịp theo 4 pha liên tục (hoặc tự động cưỡng bức sang pha phòng thủ khi lõi khớp lệnh rơi vào trạng thái `LULD HALTED`):

1. **Cầu Trục Quang Học FPGA & Cặp Xe Quét Laser Đôi (Articulated Overhead FPGA Cross-Bridge Gantry & Dual Laser Order-Sweep Carriages):** Khung cầu trục obsidian-vàng kim vắt ngang khe spread trung tâm trên hai ray tuyến tính chính xác. Cặp xe trượt quang học bên Mua (Ngọc Lục Bảo) và bên Bán (Đỏ Thẫm) lướt đồng bộ dọc trục giá, nghiêng đầu phát gimbal laser hội tụ thẳng xuống nồi khớp lệnh trung tâm và kích nổ các vòng sóng khớp lệnh màu vàng kim mỗi khi Mua chạm Bán.
2. **Tàu Con Thoi Thanh Khoản Cáp Quang (Autonomous Bid/Ask Optical-Fiber Liquidity Shuttles):** 16 tàu con thoi quang học lướt bám chuẩn xác theo 8 đường cong `CubicBezierCurve3` của ống quang CME Aurora SerDes kết hợp 20 tàu con thoi băng ngang hẻm núi đổ thẳng vào nồi khớp lệnh trung tâm. Hai ống bypass hủy lệnh ngoài cùng luôn thông suốt kể cả khi ngắt mạch LULD.
3. **Thang Pít-Tông Thủy Lực Nạp Iceberg (Hydraulic Iceberg-Reload Elevators):** 6 cụm pít-tông thủy lực với thanh dẫn titan và lõi tinh thể Cyan Iceberg phát xung dọc hành lang trước, nhịp nhàng đẩy thanh khoản ẩn nạp lại vào các mức giá chờ cùng vòng nâng lõi bên trong tháp.
4. **Lá Chắn Cầu Dao Quang Học, Vòng Hào Quang FPGA & Vương Miện Khóa Spread:** Trong pha `Kill-Switch` hoặc khi kích hoạt `LULD HALTED`, cầu trục thả lá chắn kính bảo vệ `FPGA KILL-SWITCH CLAMP` xuống khe trung tâm đánh bật các tàu con thoi quét lỗi; hai vòng hào quang quay ngược chiều quanh chip gốm AMD/Xilinx Alveo FPGA (`z = -4.5`) và vòng stator trung tâm biểu thị tốc độ `420ns`, trong khi pha `Spread Tight` thắp sáng vòm ngọc lục bảo xác nhận spread `0.1 bps`.

---

## 5. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật / Business & Engineering ROI

| Chỉ Số Đo Lường / Metric | Linux Kernel TCP (`epoll`) | Solarflare Kernel-Bypass + Disruptor | FPGA Hardware Pipeline (RTL + BRAM) |
| :--- | ---: | ---: | ---: |
| **Độ trễ trung vị P50 (65% load, 128B)** | `18.40 us` (`18,400 ns`) | `1.90 us` (`1,900 ns`) | `420 ns` |
| **Độ trễ đuôi P99** | `63.48 us` | `2.96 us` | `449 ns` |
| **Tốc độ tăng tốc vs Kernel TCP** | `1.00x` | `9.68x` | `43.81x` |
| **Nhiễu GC P99.9 (Zero-Alloc vs Managed)** | `+42 us` nếu dùng Heap GC | `0 ns` với Zero-Alloc Pool | `0 ns` (phần cứng BRAM/RTL) |

- **Triệt tiêu sai lệch vận hành:** Bộ kiểm thử tự động song ngữ (`xUnit` `.NET 10` + `Vitest` TypeScript) khóa chặt tính đồng nhất qua `tests/golden_vectors.json`, đảm bảo mọi kết quả mô phỏng trên trình duyệt khớp 100% với dịch vụ backend triển khai qua Docker.
- **Giảm chi phí hạ tầng trình diễn & đào tạo:** Toàn bộ terminal vận hành mượt mà trên GitHub Pages mà không cần máy chủ luôn bật, đồng thời kết nối liền mạch với cụm `.NET 10` qua OpenAPI 3.1.0 khi triển khai nội bộ.
