# 02 — Hướng Dẫn Sử Dụng / Interactive User Guide

> **Tiếng Việt:** Tài liệu hướng dẫn từng bước cách vận hành **Kestrel HFT Terminal v4.0**: từ điều khiển sân khấu 3D Liquidity Canyon, kích hoạt 4 pha Living World, đặt lệnh L3 FIFO cho tới phân tích độ trễ đuôi Gil Tene HDR, kiểm thử ngắt mạch LULD 10.000 lệnh và giải mã khung truyền FIX 4.4 / NASDAQ ITCH 5.0.
>
> **English:** Step-by-step operational walkthrough of **Kestrel HFT Terminal v4.0**, covering the 3D Liquidity Canyon stage, Living World choreography phases, direct L3 FIFO order execution, Gil Tene HDR chaos analysis, 10K LULD burst stress tests, and FIX 4.4 / NASDAQ ITCH 5.0 wire decoding.

---

## 1. Khởi Chạy Nhanh / Quickstart & Top Masthead

### Thanh Tiêu Đề Điều Khiển (Top Masthead)
Ngay phía trên sân khấu 3D là thanh masthead nhỏ gọn (`<= 52px` trên màn hình `1440x900`) cung cấp thông số thị trường tức thời:

- **Chỉ báo NBBO & LULD trực tiếp:** Hiển thị giá mua/bán tốt nhất (`NBBO BID / ASK`), độ rộng bước giá (`SPREAD` tính bằng tick `t`), độ trễ cầu quang `FPGA BRIDGE 420ns` và trạng thái mạch `NORMAL / HALTED`.
- **Chọn mã giao dịch (Symbol Selector):** Nhấn `NVDA-X`, `AAPL-X`, hoặc `ESZ6` để khởi tạo lại sổ lệnh mẫu tương ứng cho mã đó.
- **Nút `Deep Workbench` (`Phân Tích Sâu`):** Mở cụm 4 phân hệ phân tích chuyên sâu bên dưới sân khấu 3D và kích hoạt một nhịp xung trực tiếp trên hẻm núi 3D mà không bao giờ tháo rời (unmount) khung WebGL2.
- **Nút `Docs` (`Tài Liệu`):** Mở trình đọc tài liệu dự án 4 phần ngay trong ứng dụng; khi mở, hệ thống tự động phát sự kiện `tvt:pause-bg-webgl` để tạm dừng vòng lặp 3D giúp tiêu thụ `0%` GPU trong lúc đọc.
- **Nút `? Keys` (`? Phím`) & `EN / VI`:** Bật bảng phím tắt nhanh và chuyển đổi ngôn ngữ song ngữ Anh/Việt tức thì trên toàn bộ giao diện.

---

## 2. Điều Khiển Sân Khấu 3D Liquidity Canyon / 3D Stage Controls

### Góc Nhìn Camera (Camera Presets — Góc Trên Trái)
1. **`Canyon Overview` (`Toàn Cảnh Hẻm Núi` — Preset `CANYON`):** Góc nhìn tổng thể cân đối thấy rõ vách đá lệnh Mua màu ngọc lục bảo bên trái, vách đá lệnh Bán màu đỏ thẫm bên phải, cầu trục khớp lệnh FPGA với cặp xe quét laser vắt ngang khe spread, 6 thang pít-tông nạp Iceberg ở tiền cảnh và cầu quang học CME Aurora phía sau.
2. **`Iceberg X-Ray Cutaway` (`Cắt Lớp X-Ray Iceberg` — Preset `XRAY`):** Kích hoạt shader cắt lớp (`uCutawayMix`), bóc tách vỏ tinh thể bên ngoài của các tháp thanh khoản để lộ rõ **lõi tinh thể Cyan Iceberg** chứa khối lượng ẩn nằm bên trong.
3. **`FPGA Bridge Close-Up` (`Cận Cảnh Cầu FPGA` — Preset `PIPELINE`):** Đưa camera áp sát cầu quang học phía sau (`z = -4.5`), quan sát chip gốm AMD/Xilinx Alveo với 28 lá tản nhiệt vàng kim, biển hiệu `CME AURORA // KESTREL L3 · 420ns FPGA` và 8 ống dẫn quang SerDes uốn cong.

### Ánh Sáng, Thu Phóng & Chọn Tháp Giá 3D (Góc Trên Phải & Tương Tác Chuột)
- **Chuyển ánh sáng (`Aurora Dark` / `Daylight Noon`):** Chuyển tức thì giữa chế độ phòng máy tối CME Aurora và chế độ phòng sạch ban ngày (`cleanroom-daylight`), tự động đổi bản đồ môi trường PMREM và tông màu UI tương ứng.
- **Điều khiển góc nhìn:**
  - **Kéo chuột trái (Drag):** Xoay quỹ đạo camera quanh hẻm núi thanh khoản.
  - **`Ctrl + Cuộn chuột` hoặc nút `+` / `-`:** Thu phóng camera mượt mà (cuộn chuột thường vẫn cuộn trang tự nhiên không bị kẹt).
  - **`Pause` / `Play` (`Dừng` / `Chạy`):** Tạm dừng hoặc tiếp tục vòng lặp WebGL2 (FPS pill chuyển sang `0 FPS · PAUSED`).
  - **`Reset` (`Đặt Lại`):** Đưa camera trượt êm bằng nội suy hàm mũ về góc nhìn mặc định `CANYON`.
- **Chạm tháp giá 3D (3D Raycaster Picking):** Nhấp trực tiếp vào bất kỳ cột giá 3D nào trong hẻm núi để khóa mức giá đó (`LOCKED 3D TICK`). Thẻ callout nổi trên 3D sẽ hiện rõ chiều (`BUY/SELL`), giá, khối lượng nổi (`VIS`), khối lượng ẩn (`ICE`), số lệnh trong hàng đợi (`FIFO`) và tự động điền giá đối ứng vào Phiếu Đặt Lệnh bên phải.

---

## 3. Băng Sàn Sống Động (Living Tape) — 4 Pha Điều Phối

Ở thanh dock phía dưới sân khấu 3D (`LIVE TAPE` / `BĂNG SÀN`), bạn có thể chọn thủ công từng pha hoặc bật/tắt vòng lặp tự động **`Auto: ON / OFF`**:

| Pha / Phase ID | Nhãn EN / VI | Thời Lượng | Diễn Biến 3D & Tác Nhân Living World |
| :--- | :--- | :---: | :--- |
| `market-make` | **Market Make** / *Tạo Lập Thanh Khoản* | `7.5s` | Luồng tàu con thoi quang học Mua/Bán cân bằng (`0.4 bps`), cặp xe laser cầu trục lướt quét ổn định dọc trục giá, thang pít-tông thủy lực nạp lõi Cyan Iceberg nhịp nhàng và vòng hào quang FPGA quay tốc độ chuẩn `1.0x`. |
| `sweep-burst` | **Sweep Burst** / *Quét Lệnh Tốc Độ Cao* | `6.5s` | Tốc độ tàu con thoi quang tăng mạnh (`2.35x`), cặp xe laser cầu trục hội tụ tốc độ cao bắn cột photon vàng kim và sóng xung khớp lệnh bùng nổ tại nồi trung tâm (`1.8M OPS/S`), pít-tông Iceberg tăng tốc nạp bù (`2.25x`). |
| `kill-switch` | **Kill-Switch** / *Kích Hoạt Cầu Dao Rủi Ro* | `6.5s` | Cầu trục FPGA khóa chốt an toàn và hạ lá chắn quang học `FPGA KILL-SWITCH CLAMP` xuống khe trung tâm đánh bật các tàu con thoi quét lỗi màu đỏ văng ngược trở lại, trong khi 2 ống bypass hủy lệnh vẫn thông suốt. |
| `spread-tight` | **Spread Tight** / *Khóa Spread 0.1 bps* | `6.5s` | Cặp xe laser cầu trục khóa đối xứng sát tâm NBBO (`0.1 bps`), vòm ánh sáng xác nhận màu ngọc lục bảo (`Spread Crown`) thắp sáng dọc sống hẻm núi và thang pít-tông Iceberg giữ cân bằng thanh khoản chuẩn `420ns`. |

> **Lưu ý:** Khi bạn kích hoạt kịch bản **LULD Halt Shock** hoặc **Flash-Crash** khiến sổ lệnh thực chuyển sang `HALTED`, hệ thống tự động ưu tiên kích hoạt hoạt cảnh phòng thủ `Kill-Switch` cho tới khi bạn nhấn **`RESUME LULD`**.

---

## 4. Phiếu Đặt Lệnh L3 & Thang Sổ Lệnh FIFO (Thanh Bên Phải)

### Bước 1: Gửi Lệnh Tùy Chỉnh (Direct L3 Order Ticket)
1. Chọn chiều **`BUY` (MUA)** hoặc **`SELL` (BÁN)**.
2. Chọn loại lệnh (`ORDER TYPE`):
   - `LIMIT (GTC)`: Khớp ngay phần chạm đối ứng, phần dư nằm chờ vào hàng đợi FIFO.
   - `IOC`: Khớp tức thì phần có thể khớp, tự động hủy ngay phần còn lại.
   - `FOK (Atomic)`: Kiểm tra trước không làm thay đổi sổ lệnh; chỉ khớp nếu đủ thanh khoản toàn bộ (bao gồm cả phần ẩn Iceberg), ngược lại từ chối nguyên tử.
   - `POST_ONLY`: Lệnh tạo lập thuần túy; bị từ chối ngay nếu giá vượt chạm đối ứng gây khớp lệnh tức thì.
   - `ICEBERG`: Mở thêm ô **`ICEBERG DISPLAY TIP`** (khối lượng đỉnh nổi) và **`FIRM ID`**. Phần vượt quá đỉnh nổi sẽ nằm trong kho ẩn (`ICE`) và tự động nạp lại xuống cuối hàng FIFO khi đỉnh nổi cạn.
3. Nhập giá (`PRICE`, bước `$0.01`), khối lượng (`SHARES`) và chính sách chống tự khớp **`STP MODE`** (`CXL_REST`, `CXL_AGG`, hoặc `NONE`), rồi nhấn **`ROUTE ORDER`**.

### Bước 2: Thử Nghiệm 6 Kịch Bản Vi Cấu Trúc 1 Nhấp Chuột
- **`FOK Sweep` (`Quét FOK`):** Gửi lệnh quét `320` cổ phiếu vào mức giá đang chọn.
- **`Iceberg Reload` (`Nạp Iceberg`):** Đặt một lệnh bán `ICEBERG` (`480` cổ phiếu, đỉnh nổi `120`) ở `$185.02` rồi gửi lệnh mua `IOC` `260` cổ phiếu để quan sát đỉnh nổi cạn và nạp lại theo quy tắc mất ưu tiên FIFO.
- **`STP Collision` (`Chặn Tự Khớp STP`):** Gửi lệnh mua `TRD-ALPHA` ở `$185.05` với chế độ `CANCEL_RESTING` để chứng kiến lệnh bán đối ứng của chính `TRD-ALPHA` bị hủy bảo vệ chống wash trading.
- **`Post-Only Reject` (`Từ Chối Post-Only`):** Gửi lệnh `POST_ONLY` chạm giá bán tốt nhất để xem cơ chế từ chối trước khi ghi sổ.
- **`LULD Halt Shock` (`Ngắt Mạch LULD`):** Gửi lệnh bán phá vỡ biên độ sàn (`$162.00`), đẩy trạng thái mạch sang `HALTED`. Khi đang `HALTED`, nhấn **`Cancel Resting`** để thấy lệnh hủy vẫn được phép đi qua, sau đó nhấn **`RESUME LULD`** (hoặc **`Reset Book`**) để mở lại giao dịch.

### Bước 3: Theo Dõi Thang FIFO, Độ Sâu & Băng Khớp Lệnh SHA-256
- Nhấn nút **`CXL` (`HỦY`)** trên từng hàng của bảng **L3 FIFO Ladder** để hủy trực tiếp lệnh đứng đầu hàng đợi tại mức giá đó.
- Ngay dưới sân khấu 3D là biểu đồ **Cumulative L3 Depth** và bảng **Execution Tape** kèm mã băm **`SHA-256`** cập nhật tức thời sau mỗi sự kiện khớp/hủy.

---

## 5. Khám Phá 4 Phân Hệ Phân Tích Sâu / Deep Workbench (`01` .. `04`)

Cuộn trang xuống (hoặc nhấn `Deep Workbench` / phím `1`–`4`) để vận hành 4 phân hệ chuyên sâu:

1. **`01 // HDR TAIL-LATENCY & CHAOS SLO`:**
   - Chọn 1 trong 4 kịch bản mẫu: `FPGA 420ns Nominal`, `Solarflare 1.9us`, `Noisy Neighbor Spike`, hoặc `Fiber Partition 14.4x`.
   - Điều chỉnh 4 thanh trượt: `BASE LATENCY (NS)` (`250..20,000 ns`), `QUEUE CONTENTION` (`0%..92%`), `THERMAL THROTTLE` (`0%..75%`), `P99.9 SLA BUDGET (NS)` (`800..25,000 ns`).
   - Nhấn **`+5,000 Samples`** để tích lũy thêm mẫu vào biểu đồ 8 bậc logarit nano-giây và quan sát `P50 / P95 / P99 / P99.9`, `BURN RATE`, `ERROR BUDGET`, mức cảnh báo (`OK / TICKET_2X / PAGE_6X / CRITICAL_14.4X`) và `MTTR`.
2. **`02 // FPGA vs KERNEL WATERFALL`:**
   - Kéo thanh trượt `BURST LOAD FACTOR` (`15%..98%`), đổi kích thước vòng đệm `DISRUPTOR RING SLOTS` (`4,096` tới `262,144`), bật/tắt **`Zero-Alloc Pool`** vs **`Managed GC`** (`0 ns` so với `+42 us` nhiễu GC P99.9) và cỡ khung truyền (`WIRE FRAME SIZE`).
   - Nhấn chọn từng thẻ cấu hình (`KERNEL_TCP`, `SOLARFLARE_BYPASS`, `FPGA_HARDWARE`) để xem thác độ trễ từng tầng từ PHY/NIC tới matching kernel trên đường cong CDF 21 điểm (`P5`–`P99.99`).
3. **`03 // 10K BURST & LULD CIRCUIT`:**
   - Chọn số lượng lệnh (`1,000`, `2,000`, `10,000`, `25,000`), hạt giống `XORSHIFT32 SEED` (mặc định `20260401`) và biên độ `LULD BAND COLLAR`.
   - Nhấn **`10K Normal Burst`** để đối chiếu mã SHA-256 chuẩn `26dd6dcf33257bd4...` (`8,193` fills), nhấn **`Flash-Crash LULD Halt`** để xem quỹ đạo giá chạm hành lang ngắt mạch, hoặc nhấn **`Sync Burst to 3D Canyon`** để phản chiếu xung lực lên sân khấu 3D.
4. **`04 // FIX 4.4 / ITCH 5.0 DECODER`:**
   - Chuyển đổi giữa **`FIX 4.4 WIRE`** (`NewOrderSingle`, `Iceberg + STP`, `Post-Only`, và mẫu lỗi `Bad CheckSum`) và **`NASDAQ ITCH 5.0`** (`Add Order 36B`, `Executed 31B`, `Trading Action Halt 25B`).
   - Sửa trực tiếp chuỗi khung truyền để kiểm tra bộ xác thực `BodyLength` / `CheckSum` theo thời gian thực, đối chiếu bảng `16-BYTE CANONICAL HEX DUMP`, nhấn **`INJECT INTO L3 BOOK`** để bơm lệnh trực tiếp vào sổ lệnh sống, hoặc nhấn **`EXPORT JSON DOSSIER`** để tải về hồ sơ kiểm toán có chữ ký SHA-256.

---

## 6. Phím Tắt Nhanh / VIP Keyboard Shortcuts

| Phím / Key | Chức Năng (VI) | Action (EN) |
| :---: | :--- | :--- |
| `1` – `4` | Chuyển nhanh giữa 4 phân hệ trong Deep Workbench | Switch Deep Workbench modules (`01`..`04`) |
| `Space` | Tạm dừng / Tiếp tục vòng lặp 3D Liquidity Canyon | Play / Pause the 3D Canyon render loop |
| `R` | Đặt lại góc nhìn camera 3D về mặc định `CANYON` | Smoothly reset the 3D camera to `CANYON` |
| `L` | Chuyển đổi ngôn ngữ song ngữ `EN / VI` | Toggle bilingual `EN / VI` locale |
| `?` | Mở / Đóng bảng chú giải phím tắt | Toggle the shortcut legend popover |
| `Esc` | Đóng bảng phím tắt hoặc trình đọc tài liệu dự án | Close active popover or Docs Reader modal |

> Phím tắt tự động bỏ qua khi con trỏ đang nhập liệu trong `INPUT`, `TEXTAREA`, `SELECT` hoặc phần tử `contentEditable`.
