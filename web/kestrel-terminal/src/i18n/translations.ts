export type Locale = "en" | "vi";

export interface TranslationBundle {
  brandTitle: string;
  brandSub: string;
  badgeKernel: string;
  badgeParity: string;
  tabs: {
    t01: string;
    t02: string;
    t03: string;
    t04: string;
  };
  kpi: {
    bestBidAsk: string;
    spreadBps: string;
    fillsVolume: string;
    fpgaLatency: string;
    luldStatus: string;
    tapeDigest: string;
  };
  tab01: {
    canyonTitle: string;
    canyonSub: string;
    camCanyon: string;
    camPipeline: string;
    camTop: string;
    btnPause: string;
    btnPlay: string;
    btnResetCam: string;
    pausedGpu: string;
    reducedGpu: string;
    ticketTitle: string;
    side: string;
    orderType: string;
    priceUsd: string;
    quantity: string;
    displayPeak: string;
    traderId: string;
    stpPolicy: string;
    submitOrder: string;
    scenariosTitle: string;
    scSweep: string;
    scIceberg: string;
    scStp: string;
    scFokReject: string;
    scPostOnlyReject: string;
    scReset: string;
    ladderTitle: string;
    asksLabel: string;
    bidsLabel: string;
    colPrice: string;
    colVisible: string;
    colHidden: string;
    colOrders: string;
    colAction: string;
    cancelBtn: string;
    trimBtn: string;
    tapeTitle: string;
    eventsTitle: string;
    depthTitle: string;
    noTradesYet: string;
    resumeHalt: string;
  };
  tab02: {
    title: string;
    subtitle: string;
    loadFactor: string;
    ringSize: string;
    allocMode: string;
    zeroAlloc: string;
    managedGc: string;
    payloadBytes: string;
    cdfTitle: string;
    stagesTitle: string;
    disruptorTitle: string;
    speedupLabel: string;
    throughputLabel: string;
    falseSharing: string;
    eliminated: string;
    gcPauseP999: string;
  };
  tab03: {
    title: string;
    subtitle: string;
    burstSize: string;
    prngSeed: string;
    luldBand: string;
    flashCrash: string;
    runNormal: string;
    runFlashCrash: string;
    chartTitle: string;
    upperBand: string;
    refPrice: string;
    lowerBand: string;
    haltedZone: string;
    telemetryTitle: string;
    throughput: string;
    fills: string;
    volume: string;
    cancels: string;
    rejects: string;
    stpTriggers: string;
    icebergReloads: string;
    luldHalts: string;
    shaDigest: string;
  };
  tab04: {
    title: string;
    subtitle: string;
    modeFix: string;
    modeItch: string;
    presets: string;
    wireInput: string;
    decodeBtn: string;
    injectBtn: string;
    exportAuditBtn: string;
    auditExported: string;
    statusValid: string;
    statusInvalid: string;
    checksumOk: string;
    checksumFail: string;
    bodyLenOk: string;
    bodyLenFail: string;
    decodedTableTitle: string;
    hexDumpTitle: string;
    colTagOffset: string;
    colField: string;
    colRaw: string;
    colDecoded: string;
  };
  shortcuts: {
    btnLabel: string;
    title: string;
    tabs: string;
    playPause: string;
    resetCam: string;
    locale: string;
    legend: string;
    close: string;
  };
  footer: {
    stack: string;
    privacy: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationBundle> = {
  en: {
    brandTitle: "KESTREL HFT v3.0",
    brandSub: "Lock-Free L3 Matching Engine & FPGA Nanosecond Tick-to-Trade Twin",
    badgeKernel: ".NET 10 + TS PARITY",
    badgeParity: "SHA-256 VERIFIED",
    tabs: {
      t01: "01 // 3D L3 BOOK & MATCHING",
      t02: "02 // NANOSECOND TICK-TO-TRADE (FPGA vs KERNEL)",
      t03: "03 // LULD CIRCUIT BREAKER & 10K BURST STRESS",
      t04: "04 // FIX 4.4 / ITCH 5.0 DECODER & AUDIT EXPORT",
    },
    kpi: {
      bestBidAsk: "NBBO BID / ASK",
      spreadBps: "SPREAD",
      fillsVolume: "FILLS / VOLUME",
      fpgaLatency: "FPGA TICK-TO-TRADE",
      luldStatus: "LULD CIRCUIT",
      tapeDigest: "SHA-256 TRADE TAPE",
    },
    tab01: {
      canyonTitle: "3D L3 ORDERBOOK LIQUIDITY CANYON & MATCHING PIPELINE",
      canyonSub: "Live WebGL depth towers (Emerald Bids / Crimson Asks / Cyan Iceberg Reserve) with fill sparks",
      camCanyon: "CANYON",
      camPipeline: "PIPELINE",
      camTop: "TOP",
      btnPause: "PAUSE",
      btnPlay: "PLAY",
      btnResetCam: "RESET",
      pausedGpu: "PAUSED | 0 GPU",
      reducedGpu: "REDUCED | 0 GPU",
      ticketTitle: "ORDER ENTRY TICKET",
      side: "SIDE",
      orderType: "ORDER TYPE",
      priceUsd: "PRICE (USD)",
      quantity: "QUANTITY",
      displayPeak: "ICEBERG PEAK",
      traderId: "TRADER ID",
      stpPolicy: "SELF-TRADE PREVENTION",
      submitOrder: "EXECUTE ORDER",
      scenariosTitle: "INSTITUTIONAL QUICK SCENARIOS",
      scSweep: "Sweep Ask (Limit)",
      scIceberg: "Iceberg Reload",
      scStp: "STP Cancel-Resting",
      scFokReject: "FOK Atomic Reject",
      scPostOnlyReject: "Post-Only Reject",
      scReset: "Reset Book",
      ladderTitle: "L3 ORDER BOOK LADDER (PRICE-TIME FIFO)",
      asksLabel: "ASKS (OFFERS)",
      bidsLabel: "BIDS",
      colPrice: "PRICE",
      colVisible: "VISIBLE",
      colHidden: "HIDDEN",
      colOrders: "L3 QUEUE",
      colAction: "OPS",
      cancelBtn: "CXL",
      trimBtn: "-25%",
      tapeTitle: "DETERMINISTIC EXECUTION TAPE",
      eventsTitle: "ENGINE AUDIT LOG",
      depthTitle: "CUMULATIVE MARKET DEPTH CURVE",
      noTradesYet: "No fills executed yet. Submit a crossing order or click Sweep Ask.",
      resumeHalt: "RESUME LULD HALT",
    },
    tab02: {
      title: "NANOSECOND TICK-TO-TRADE PIPELINE (FPGA vs KERNEL-BYPASS vs LINUX TCP)",
      subtitle: "LMAX Disruptor cache-line ring buffer model comparing NIC-to-Order-Ack tail latencies",
      loadFactor: "BURST LOAD FACTOR",
      ringSize: "DISRUPTOR RING SLOTS",
      allocMode: "MEMORY ALLOCATION PATH",
      zeroAlloc: "Zero-Alloc Struct Pool",
      managedGc: "Managed Heap (GC Pauses)",
      payloadBytes: "WIRE FRAME SIZE",
      cdfTitle: "LOG-SCALE LATENCY CDF (P5 TO P99.99)",
      stagesTitle: "STAGE-BY-STAGE NANOSECOND WATERFALL",
      disruptorTitle: "LMAX DISRUPTOR RING-BUFFER TELEMETRY",
      speedupLabel: "SPEEDUP VS KERNEL",
      throughputLabel: "PEAK THROUGHPUT",
      falseSharing: "64B CACHE-LINE PADDING",
      eliminated: "FALSE SHARING ELIMINATED",
      gcPauseP999: "P99.9 GC JITTER",
    },
    tab03: {
      title: "SEC LULD CIRCUIT BREAKER & 10K DETERMINISTIC BURST STRESS",
      subtitle: "Xorshift32 seeded order burst verifying bit-for-bit SHA-256 tape parity with .NET 10 kernel",
      burstSize: "BURST ORDER COUNT",
      prngSeed: "XORSHIFT32 SEED",
      luldBand: "LULD BAND COLLAR",
      flashCrash: "FLASH-CRASH SWEEP",
      runNormal: "RUN 10K NORMAL BURST",
      runFlashCrash: "TRIGGER FLASH-CRASH LULD HALT",
      chartTitle: "EXECUTION PRICE TRAJECTORY & LULD HALT BANDS",
      upperBand: "UPPER BAND",
      refPrice: "REFERENCE",
      lowerBand: "LOWER BAND",
      haltedZone: "HALTED PAUSE",
      telemetryTitle: "BURST EXECUTION TELEMETRY",
      throughput: "THROUGHPUT",
      fills: "TOTAL FILLS",
      volume: "EXECUTED VOL",
      cancels: "CANCELS",
      rejects: "REJECTS",
      stpTriggers: "STP TRIGGERS",
      icebergReloads: "ICEBERG RELOADS",
      luldHalts: "LULD HALTS",
      shaDigest: "DETERMINISTIC SHA-256 TAPE DIGEST",
    },
    tab04: {
      title: "FIX 4.4 & NASDAQ TOTALVIEW-ITCH 5.0 WIRE DECODER & AUDIT EXPORT",
      subtitle: "Live checksum/body-length validator, Big-Endian binary parser, book injector, and signed audit dossier",
      modeFix: "FIX 4.4 WIRE",
      modeItch: "NASDAQ ITCH 5.0 BINARY",
      presets: "WIRE PRESETS",
      wireInput: "RAW WIRE FRAME (PIPE / SOH / HEX)",
      decodeBtn: "DECODE FRAME",
      injectBtn: "INJECT ORDER INTO L3 BOOK",
      exportAuditBtn: "EXPORT JSON AUDIT DOSSIER",
      auditExported: "Audit dossier downloaded with SHA-256 digest.",
      statusValid: "FRAME VALID",
      statusInvalid: "VALIDATION FAILED",
      checksumOk: "CHECKSUM OK",
      checksumFail: "CHECKSUM ERROR",
      bodyLenOk: "LENGTH OK",
      bodyLenFail: "LENGTH ERROR",
      decodedTableTitle: "DECODED PROTOCOL FIELDS",
      hexDumpTitle: "16-BYTE CANONICAL HEX DUMP",
      colTagOffset: "TAG / OFFSET",
      colField: "FIELD",
      colRaw: "RAW",
      colDecoded: "DECODED VALUE",
    },
    shortcuts: {
      btnLabel: "KEYS",
      title: "TERMINAL KEYBOARD SHORTCUTS",
      tabs: "Switch terminal workbenches",
      playPause: "Play / Pause 3D canyon loop",
      resetCam: "Reset 3D camera smoothly",
      locale: "Toggle EN / VI language",
      legend: "Toggle shortcut legend",
      close: "Close legend",
    },
    footer: {
      stack: "KESTREL HFT v3.0 // .NET 10 Lock-Free Kernel + React 18 Three.js Terminal + Deterministic SHA-256 Parity",
      privacy: "100% Client-Side Deterministic Twin // Strict OWASP CSP // Zero Server Dependency",
    },
  },
  vi: {
    brandTitle: "KESTREL HFT v3.0",
    brandSub: "Lõi Khớp Lệnh L3 Không Khóa & Mô Phỏng FPGA Tick-to-Trade Cấp Nano-Giây",
    badgeKernel: "ĐỒNG BỘ .NET 10 + TS",
    badgeParity: "XÁC THỰC SHA-256",
    tabs: {
      t01: "01 // SỔ LỆNH L3 3D & KHỚP LỆNH",
      t02: "02 // ĐỘ TRỄ NANO-GIÂY (FPGA vs KERNEL)",
      t03: "03 // NGẮT MẠCH LULD & STRESS 10K LỆNH",
      t04: "04 // GIẢI MÃ FIX 4.4 / ITCH 5.0 & KIỂM TOÁN",
    },
    kpi: {
      bestBidAsk: "GIÁ MUA / BÁN TỐT NHẤT",
      spreadBps: "CHÊNH LỆCH",
      fillsVolume: "KHỚP / KHỐI LƯỢNG",
      fpgaLatency: "ĐỘ TRỄ FPGA",
      luldStatus: "MẠCH NGẮT LULD",
      tapeDigest: "MÃ BĂM SHA-256 BĂNG LỆNH",
    },
    tab01: {
      canyonTitle: "HẺM NÚI THANH KHOẢN L3 3D & ĐƯỜNG ỐNG KHỚP LỆNH",
      canyonSub: "Tháp độ sâu WebGL trực tiếp (Màu Ngọc Mua / Đỏ Bán / Lam Băng Trôi Ẩn) cùng tia khớp lệnh",
      camCanyon: "HẺM NÚI",
      camPipeline: "ĐƯỜNG ỐNG",
      camTop: "NHÌN ĐỈNH",
      btnPause: "TẠM DỪNG",
      btnPlay: "CHẠY",
      btnResetCam: "ĐẶT LẠI",
      pausedGpu: "TẠM DỪNG | 0 GPU",
      reducedGpu: "GIẢM CHUYỂN ĐỘNG | 0 GPU",
      ticketTitle: "PHIẾU ĐẶT LỆNH",
      side: "CHIỀU",
      orderType: "LOẠI LỆNH",
      priceUsd: "GIÁ (USD)",
      quantity: "KHỐI LƯỢNG",
      displayPeak: "ĐỈNH HIỂN THỊ ICEBERG",
      traderId: "MÃ TRADER",
      stpPolicy: "CHỐNG TỰ KHỚP (STP)",
      submitOrder: "THỰC THI LỆNH",
      scenariosTitle: "KỊCH BẢN MÔ PHỎNG NHANH",
      scSweep: "Quét Giá Bán (Limit)",
      scIceberg: "Nạp Lại Iceberg",
      scStp: "Chặn Tự Khớp STP",
      scFokReject: "Từ Chối Nguyên Tử FOK",
      scPostOnlyReject: "Từ Chối Post-Only",
      scReset: "Khởi Tạo Lại Sổ",
      ladderTitle: "BẢNG GIÁ L3 (ƯU TIÊN GIÁ - THỜI GIAN FIFO)",
      asksLabel: "BÊN BÁN (ASKS)",
      bidsLabel: "BÊN MUA (BIDS)",
      colPrice: "GIÁ",
      colVisible: "HIỂN THỊ",
      colHidden: "ẨN (ICEBERG)",
      colOrders: "HÀNG ĐỢI L3",
      colAction: "THAO TÁC",
      cancelBtn: "HỦY",
      trimBtn: "-25%",
      tapeTitle: "BĂNG KHỚP LỆNH TẤT ĐỊNH",
      eventsTitle: "NHẬT KÝ KIỂM TOÁN LÕI",
      depthTitle: "ĐƯỜNG CONG ĐỘ SÂU THANH KHOẢN TÍCH LŨY",
      noTradesYet: "Chưa có giao dịch khớp. Hãy đặt lệnh cắt spread hoặc bấm Quét Giá Bán.",
      resumeHalt: "MỞ LẠI GIAO DỊCH LULD",
    },
    tab02: {
      title: "PHÂN TÍCH ĐỘ TRỄ TICK-TO-TRADE (FPGA vs KERNEL-BYPASS vs LINUX TCP)",
      subtitle: "Mô hình hàng đợi vòng LMAX Disruptor so sánh độ trễ đuôi từ NIC tới xác nhận lệnh",
      loadFactor: "HỆ SỐ TẢI ĐỈNH",
      ringSize: "SỐ Ô RING BUFFER",
      allocMode: "CƠ CHẾ CẤP PHÁT BỘ NHỚ",
      zeroAlloc: "Struct Pool Không Cấp Phát",
      managedGc: "Heap Quản Lý (Dừng GC)",
      payloadBytes: "KÍCH THƯỚC GÓI TIN",
      cdfTitle: "BIỂU ĐỒ PHÂN PHỐI TÍCH LŨY CDF (THANG LOG P5 - P99.99)",
      stagesTitle: "BẢNG PHÂN RÃ ĐỘ TRỄ TỪNG TẦNG (NANO-GIÂY)",
      disruptorTitle: "THÔNG SỐ VÒNG ĐỆM LMAX DISRUPTOR",
      speedupLabel: "TĂNG TỐC SO VỚI KERNEL",
      throughputLabel: "THÔNG LƯỢNG ĐỈNH",
      falseSharing: "ĐỆM CACHE-LINE 64B",
      eliminated: "TRIỆT TIÊU FALSE SHARING",
      gcPauseP999: "NHIỄU GC P99.9",
    },
    tab03: {
      title: "MẠCH NGẮT LULD & KIỂM THỬ TẢI 10,000 LỆNH TẤT ĐỊNH",
      subtitle: "Luồng lệnh giả lập Xorshift32 chứng minh trùng khớp từng bit SHA-256 với lõi .NET 10",
      burstSize: "SỐ LỆNH ĐỢT TẢI",
      prngSeed: "HẠT GIỐNG XORSHIFT32",
      luldBand: "BIÊN ĐỘ TRẦN/SÀN LULD",
      flashCrash: "KÍCH HOẠT SỤT GIẢM SỐC",
      runNormal: "CHẠY 10K LỆNH CHUẨN",
      runFlashCrash: "KÍCH HOẠT NGẮT MẠCH FLASH-CRASH",
      chartTitle: "QUỸ ĐẠO GIÁ KHỚP & BIÊN ĐỘ NGẮT MẠCH LULD",
      upperBand: "BIÊN TRÊN",
      refPrice: "GIÁ THAM CHIẾU",
      lowerBand: "BIÊN DƯỚI",
      haltedZone: "VÙNG NGỪNG GIAO DỊCH",
      telemetryTitle: "CHỈ SỐ KIỂM THỬ TẢI ĐỈNH",
      throughput: "THÔNG LƯỢNG",
      fills: "SỐ LỆNH KHỚP",
      volume: "KHỐI LƯỢNG KHỚP",
      cancels: "LỆNH HỦY",
      rejects: "LỆNH TỪ CHỐI",
      stpTriggers: "CHẶN TỰ KHỚP",
      icebergReloads: "NẠP ICEBERG",
      luldHalts: "SỐ LẦN NGẮT LULD",
      shaDigest: "MÃ BĂM SHA-256 BĂNG GIAO DỊCH",
    },
    tab04: {
      title: "BỘ GIẢI MÃ FIX 4.4 / NASDAQ ITCH 5.0 & XUẤT HỒ SƠ KIỂM TOÁN",
      subtitle: "Kiểm tra CheckSum/BodyLength trực tiếp, giải mã nhị phân Big-Endian, bơm lệnh vào sổ L3 và xuất JSON",
      modeFix: "KHUNG FIX 4.4",
      modeItch: "NHỊ PHÂN NASDAQ ITCH 5.0",
      presets: "MẪU GÓI TIN",
      wireInput: "DỮ LIỆU KHUNG TRUYỀN (PIPE / SOH / HEX)",
      decodeBtn: "GIẢI MÃ KHUNG",
      injectBtn: "BƠM LỆNH VÀO SỔ L3",
      exportAuditBtn: "XUẤT HỒ SƠ KIỂM TOÁN JSON",
      auditExported: "Đã tải xuống hồ sơ kiểm toán kèm mã băm SHA-256.",
      statusValid: "KHUNG HỢP LỆ",
      statusInvalid: "LỖI XÁC THỰC",
      checksumOk: "CHECKSUM ĐẠT",
      checksumFail: "SAI CHECKSUM",
      bodyLenOk: "ĐỘ DÀI ĐẠT",
      bodyLenFail: "SAI ĐỘ DÀI",
      decodedTableTitle: "CÁC TRƯỜNG GIAO THỨC ĐÃ GIẢI MÃ",
      hexDumpTitle: "MÃ HEX CHUẨN 16-BYTE",
      colTagOffset: "THẺ / VỊ TRÍ",
      colField: "TÊN TRƯỜNG",
      colRaw: "GIÁ TRỊ GỐC",
      colDecoded: "GIÁ TRỊ GIẢI MÃ",
    },
    shortcuts: {
      btnLabel: "PHÍM TẮT",
      title: "PHÍM TẮT STUDIO KESTREL",
      tabs: "Chuyển đổi 4 tab giao dịch",
      playPause: "Tạm dừng / tiếp tục hẻm núi 3D",
      resetCam: "Đặt lại góc camera 3D mượt",
      locale: "Chuyển đổi ngôn ngữ EN / VI",
      legend: "Bật / tắt bảng phím tắt",
      close: "Đóng bảng phím tắt",
    },
    footer: {
      stack: "KESTREL HFT v3.0 // Lõi .NET 10 Không Khóa + Giao Diện React 18 Three.js + Đồng Bộ SHA-256",
      privacy: "Chạy 100% Tại Trình Duyệt // Chính Sách OWASP CSP Nghiêm Ngặt // Không Phụ Thuộc Máy Chủ",
    },
  },
};
