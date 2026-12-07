export type Locale = "en" | "vi";

export interface TranslationBundle {
  brandTitle: string;
  brandSub: string;
  badgeKernel: string;
  badgeParity: string;
  btnDeepWorkbench: string;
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
  hud: {
    modeOverview: string;
    modeXray: string;
    modeFpga: string;
    lightAurora: string;
    lightDaylight: string;
    statusHalted: string;
    statusNormal: string;
    btnPause: string;
    btnPlay: string;
    btnReset: string;
    zoomHint: string;
    legendBid: string;
    legendAsk: string;
    legendIceberg: string;
    legendFpga: string;
    clickTowerHint: string;
    livingTapeLabel: string;
    phaseMarketMake: string;
    phaseSweepBurst: string;
    phaseKillSwitch: string;
    phaseSpreadTight: string;
    autoCycleOn: string;
    autoCycleOff: string;
    tourLabel: string;
    soundOff: string;
    soundOn: string;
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
    scLuldShock: string;
    scCancelResting: string;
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
    selectedTickBanner: string;
  };
  hdrChaos: {
    sectionTitle: string;
    sectionSub: string;
    presetFpga: string;
    presetBypass: string;
    presetNeighbor: string;
    presetPartition: string;
    btnSimulateBurst: string;
    btnResetHist: string;
    baseLatency: string;
    noisyNeighbor: string;
    thermalThrottle: string;
    sloBudget: string;
    histogramTitle: string;
    sloTelemetryTitle: string;
    p50: string;
    p95: string;
    p99: string;
    p999: string;
    burnRate: string;
    budgetRem: string;
    mttr: string;
    severity: string;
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
    syncToStageBtn: string;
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
    brandTitle: "KESTREL HFT v4.0",
    brandSub: "CME Aurora L3 Liquidity Canyon & 420ns FPGA Optical Matching Twin",
    badgeKernel: ".NET 10 + TS PARITY",
    badgeParity: "SHA-256 LOCKED",
    btnDeepWorkbench: "Deep Workbench",
    tabs: {
      t01: "HDR TAIL-LATENCY & CHAOS SLO",
      t02: "FPGA vs KERNEL WATERFALL",
      t03: "10K BURST & LULD CIRCUIT",
      t04: "FIX 4.4 / ITCH 5.0 DECODER",
    },
    kpi: {
      bestBidAsk: "NBBO BID / ASK",
      spreadBps: "SPREAD",
      fillsVolume: "FILLS / VOL",
      fpgaLatency: "FPGA BRIDGE",
      luldStatus: "LULD STATE",
      tapeDigest: "TAPE SHA-256",
    },
    hud: {
      modeOverview: "Canyon Overview",
      modeXray: "Iceberg X-Ray Cutaway",
      modeFpga: "FPGA Bridge Close-Up",
      lightAurora: "Aurora Dark",
      lightDaylight: "Daylight Noon",
      statusHalted: "LULD HALTED",
      statusNormal: "LULD NORMAL",
      btnPause: "Pause",
      btnPlay: "Play",
      btnReset: "Reset",
      zoomHint: "Ctrl+Scroll Zoom",
      legendBid: "Bid Cliff",
      legendAsk: "Ask Cliff",
      legendIceberg: "Iceberg Core",
      legendFpga: "420ns Bridge",
      clickTowerHint: "Click 3D Tower",
      livingTapeLabel: "LIVE TAPE",
      phaseMarketMake: "Market Make",
      phaseSweepBurst: "Sweep Burst",
      phaseKillSwitch: "Kill-Switch",
      phaseSpreadTight: "Spread Tight",
      autoCycleOn: "Auto: ON",
      autoCycleOff: "Auto: OFF",
      tourLabel: "Tour",
      soundOff: "Sound: OFF",
      soundOn: "Sound: ON",
    },
    tab01: {
      canyonTitle: "3D L3 ORDERBOOK LIQUIDITY CANYON & 420NS FPGA BRIDGE",
      canyonSub: "Batched instanced cliff walls, Cyan Iceberg reserve cores & SerDes packet conduits",
      camCanyon: "Canyon Overview",
      camPipeline: "FPGA Bridge",
      camTop: "Iceberg X-Ray",
      btnPause: "PAUSE",
      btnPlay: "PLAY",
      btnResetCam: "RESET",
      pausedGpu: "0 FPS · PAUSED | SW",
      reducedGpu: "0 FPS · PAUSED | SW",
      ticketTitle: "DIRECT L3 ORDER TICKET",
      side: "SIDE",
      orderType: "ORDER TYPE",
      priceUsd: "PRICE ($0.01 TICK)",
      quantity: "SHARES",
      displayPeak: "ICEBERG DISPLAY TIP",
      traderId: "FIRM ID",
      stpPolicy: "STP MODE",
      submitOrder: "ROUTE ORDER",
      scenariosTitle: "MICROSTRUCTURE ACTIONS",
      scSweep: "FOK Sweep",
      scIceberg: "Iceberg Reload",
      scStp: "STP Collision",
      scFokReject: "FOK Atomic Reject",
      scPostOnlyReject: "Post-Only Reject",
      scLuldShock: "LULD Halt Shock",
      scCancelResting: "Cancel Resting",
      scReset: "Reset Book",
      ladderTitle: "L3 FIFO LADDER",
      asksLabel: "ASKS",
      bidsLabel: "BIDS",
      colPrice: "PX",
      colVisible: "VIS",
      colHidden: "ICE",
      colOrders: "FIFO",
      colAction: "OPS",
      cancelBtn: "CXL",
      trimBtn: "-25%",
      tapeTitle: "EXECUTION TAPE",
      eventsTitle: "AUDIT EVENTS",
      depthTitle: "CUMULATIVE L3 DEPTH",
      noTradesYet: "No fills printed yet. Click a 3D price tower or trigger FOK Sweep.",
      resumeHalt: "RESUME LULD",
      selectedTickBanner: "LOCKED 3D TICK",
    },
    hdrChaos: {
      sectionTitle: "GIL TENE HDR NANOSECOND HISTOGRAM & SRE CHAOS SLO ENGINE",
      sectionSub: "2,560-slot integer bitwise BigUint64Array histogram (<=0.78% quantization error, zero Math.log drift)",
      presetFpga: "FPGA 420ns Nominal",
      presetBypass: "Solarflare 1.9us",
      presetNeighbor: "Noisy Neighbor Spike",
      presetPartition: "Fiber Partition 14.4x",
      btnSimulateBurst: "+5,000 Samples",
      btnResetHist: "Reset HDR",
      baseLatency: "BASE LATENCY (NS)",
      noisyNeighbor: "QUEUE CONTENTION",
      thermalThrottle: "THERMAL THROTTLE",
      sloBudget: "P99.9 SLA BUDGET (NS)",
      histogramTitle: "8-DECADE NANOSECOND TAIL DISTRIBUTION",
      sloTelemetryTitle: "EXACT BIGINT BURN-RATE & MTTR TELEMETRY",
      p50: "P50 MEDIAN",
      p95: "P95 TAIL",
      p99: "P99 TAIL",
      p999: "P99.9 ULTRA",
      burnRate: "BURN RATE",
      budgetRem: "ERROR BUDGET",
      mttr: "EXACT MTTR",
      severity: "SLO ALERT",
    },
    tab02: {
      title: "NANOSECOND TICK-TO-TRADE PIPELINE (FPGA vs KERNEL-BYPASS vs LINUX TCP)",
      subtitle: "LMAX Disruptor 64B cache-line ring buffer comparing NIC-to-Order-Ack tail latencies",
      loadFactor: "BURST LOAD FACTOR",
      ringSize: "DISRUPTOR RING SLOTS",
      allocMode: "ALLOCATION PATH",
      zeroAlloc: "Zero-Alloc Pool",
      managedGc: "Managed GC",
      payloadBytes: "WIRE FRAME SIZE",
      cdfTitle: "LOG-SCALE LATENCY CDF (P5 TO P99.99)",
      stagesTitle: "STAGE-BY-STAGE NANOSECOND WATERFALL",
      disruptorTitle: "LMAX DISRUPTOR RING TELEMETRY",
      speedupLabel: "SPEEDUP VS KERNEL",
      throughputLabel: "PEAK OPS",
      falseSharing: "64B CACHE-LINE PADDING",
      eliminated: "FALSE SHARING ELIMINATED",
      gcPauseP999: "P99.9 GC JITTER",
    },
    tab03: {
      title: "SEC LULD CIRCUIT BREAKER & 10K DETERMINISTIC BURST STRESS",
      subtitle: "Xorshift32 seeded 10,000-order burst verifying bit-exact SHA-256 parity with .NET 10",
      burstSize: "BURST ORDER COUNT",
      prngSeed: "XORSHIFT32 SEED",
      luldBand: "LULD BAND COLLAR",
      flashCrash: "FLASH-CRASH SWEEP",
      runNormal: "10K Normal Burst",
      runFlashCrash: "Flash-Crash LULD Halt",
      syncToStageBtn: "Sync Burst to 3D Canyon",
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
      subtitle: "Live CheckSum/BodyLength validator, 36B Big-Endian ITCH parser, book injector & signed JSON dossier",
      modeFix: "FIX 4.4 WIRE",
      modeItch: "NASDAQ ITCH 5.0",
      presets: "WIRE PRESETS",
      wireInput: "RAW WIRE FRAME (PIPE / SOH / HEX)",
      decodeBtn: "DECODE FRAME",
      injectBtn: "INJECT INTO L3 BOOK",
      exportAuditBtn: "EXPORT JSON DOSSIER",
      auditExported: "Signed SHA-256 audit dossier exported.",
      statusValid: "FRAME VALID",
      statusInvalid: "VALIDATION FAILED",
      checksumOk: "CHECKSUM OK",
      checksumFail: "CHECKSUM ERR",
      bodyLenOk: "LENGTH OK",
      bodyLenFail: "LENGTH ERR",
      decodedTableTitle: "DECODED PROTOCOL FIELDS",
      hexDumpTitle: "16-BYTE CANONICAL HEX DUMP",
      colTagOffset: "TAG / OFFSET",
      colField: "FIELD",
      colRaw: "RAW",
      colDecoded: "DECODED VALUE",
    },
    shortcuts: {
      btnLabel: "Keys",
      title: "KESTREL TERMINAL SHORTCUTS",
      tabs: "Switch workbench modules",
      playPause: "Play / Pause 3D canyon loop",
      resetCam: "Reset 3D camera smoothly",
      locale: "Toggle EN / VI language",
      legend: "Toggle shortcut legend",
      close: "Close",
    },
    footer: {
      stack: "KESTREL HFT v4.0 // .NET 10 Lock-Free Kernel + Three.js WebGL2 Canyon + Gil Tene HDR Histogram",
      privacy: "100% Deterministic Twin // Strict OWASP CSP // Zero External CDN",
    },
  },
  vi: {
    brandTitle: "KESTREL HFT v4.0",
    brandSub: "Hẻm Núi Thanh Khoản Sổ Lệnh L3 & Cầu Quang Khớp Lệnh FPGA 420ns",
    badgeKernel: "ĐỒNG BỘ .NET 10 + TS",
    badgeParity: "KHÓA MÃ SHA-256",
    btnDeepWorkbench: "Phân Tích Sâu",
    tabs: {
      t01: "PHỔ ĐỘ TRỄ HDR & CHAOS SLO",
      t02: "THÁC ĐỘ TRỄ FPGA vs KERNEL",
      t03: "NGẮT MẠCH LULD & TẢI 10K",
      t04: "GIẢI MÃ FIX 4.4 / ITCH 5.0",
    },
    kpi: {
      bestBidAsk: "GIÁ MUA / BÁN",
      spreadBps: "CHÊNH LỆCH",
      fillsVolume: "KHỚP / KL",
      fpgaLatency: "CẦU QUANG FPGA",
      luldStatus: "MẠCH LULD",
      tapeDigest: "BĂM SHA-256",
    },
    hud: {
      modeOverview: "Toàn Cảnh Hẻm Núi",
      modeXray: "Cắt Lớp X-Ray Iceberg",
      modeFpga: "Cận Cảnh Cầu FPGA",
      lightAurora: "Tối Aurora",
      lightDaylight: "Sáng Phòng Sạch",
      statusHalted: "NGẮT LULD",
      statusNormal: "LULD ỔN ĐỊNH",
      btnPause: "Dừng",
      btnPlay: "Chạy",
      btnReset: "Đặt Lại",
      zoomHint: "Ctrl+Lăn Thu Phóng",
      legendBid: "Vách Mua",
      legendAsk: "Vách Bán",
      legendIceberg: "Lõi Iceberg",
      legendFpga: "Cầu 420ns",
      clickTowerHint: "Chạm Tháp 3D",
      livingTapeLabel: "BĂNG SÀN",
      phaseMarketMake: "Tạo Lập Thanh Khoản",
      phaseSweepBurst: "Quét Lệnh Tốc Độ Cao",
      phaseKillSwitch: "Kích Hoạt Cầu Dao Rủi Ro",
      phaseSpreadTight: "Khóa Spread 0.1 bps",
      autoCycleOn: "Tự Động: BẬT",
      autoCycleOff: "Tự Động: TẮT",
      tourLabel: "Tham Quan",
      soundOff: "Âm Thanh: TẮT",
      soundOn: "Âm Thanh: BẬT",
    },
    tab01: {
      canyonTitle: "HẺM NÚI THANH KHOẢN SỔ LỆNH L3 3D & CẦU QUANG FPGA 420NS",
      canyonSub: "Vách đá tinh thể gom lô InstancedMesh, lõi băng trôi Cyan ẩn & ống dẫn quang SerDes",
      camCanyon: "Toàn Cảnh",
      camPipeline: "Cầu FPGA",
      camTop: "Cắt Lớp X-Ray",
      btnPause: "DỪNG",
      btnPlay: "CHẠY",
      btnResetCam: "ĐẶT LẠI",
      pausedGpu: "0 FPS · DỪNG | SW",
      reducedGpu: "0 FPS · DỪNG | SW",
      ticketTitle: "PHIẾU ĐẶT LỆNH L3",
      side: "CHIỀU",
      orderType: "LOẠI LỆNH",
      priceUsd: "GIÁ (BƯỚC $0.01)",
      quantity: "KHỐI LƯỢNG",
      displayPeak: "ĐỈNH NỔI ICEBERG",
      traderId: "MÃ ĐỊNH DANH",
      stpPolicy: "CHẾ ĐỘ STP",
      submitOrder: "GỬI LỆNH KHỚP",
      scenariosTitle: "KỊCH BẢN VI CẤU TRÚC",
      scSweep: "Quét FOK",
      scIceberg: "Nạp Iceberg",
      scStp: "Chặn Tự Khớp STP",
      scFokReject: "Từ Chối FOK",
      scPostOnlyReject: "Từ Chối Post-Only",
      scLuldShock: "Ngắt Mạch LULD",
      scCancelResting: "Hủy Lệnh Chờ",
      scReset: "Khởi Tạo Sổ",
      ladderTitle: "THANG SỔ LỆNH L3 FIFO",
      asksLabel: "BÊN BÁN",
      bidsLabel: "BÊN MUA",
      colPrice: "GIÁ",
      colVisible: "NỔI",
      colHidden: "ẨN",
      colOrders: "HÀNG",
      colAction: "THAO TÁC",
      cancelBtn: "HỦY",
      trimBtn: "-25%",
      tapeTitle: "BĂNG KHỚP LỆNH",
      eventsTitle: "NHẬT KÝ LÕI",
      depthTitle: "ĐỘ SÂU TÍCH LŨY L3",
      noTradesYet: "Chưa phát sinh khớp lệnh. Hãy chạm tháp giá 3D hoặc bấm Quét FOK.",
      resumeHalt: "MỞ LẠI LULD",
      selectedTickBanner: "MỨC GIÁ 3D ĐÃ CHỌN",
    },
    hdrChaos: {
      sectionTitle: "BIỂU ĐỒ ĐỘ TRỄ NANO-GIÂY GIL TENE HDR & ĐỘNG CƠ CHAOS SLO",
      sectionSub: "2.560 ô BigUint64Array dịch bit nguyên (sai số <=0.78%, triệt tiêu trôi dấu phẩy động Math.log)",
      presetFpga: "FPGA 420ns Chuẩn",
      presetBypass: "Solarflare 1.9us",
      presetNeighbor: "Nhiễu Hàng Đợi",
      presetPartition: "Đứt Cáp Quang 14.4x",
      btnSimulateBurst: "+5.000 Mẫu",
      btnResetHist: "Xóa Phổ HDR",
      baseLatency: "ĐỘ TRỄ NỀN (NS)",
      noisyNeighbor: "TRANH CHẤP HÀNG ĐỢI",
      thermalThrottle: "GIẢM XUNG NHIỆT",
      sloBudget: "NGƯỠNG SLA P99.9 (NS)",
      histogramTitle: "PHÂN BỐ ĐỘ TRỄ ĐUÔI 8 BẬC NANO-GIÂY",
      sloTelemetryTitle: "CHỈ SỐ ĐỐT NGÂN SÁCH LỖI BIGINT & MTTR",
      p50: "TRUNG VỊ P50",
      p95: "ĐUÔI P95",
      p99: "ĐUÔI P99",
      p999: "CỰC ĐUÔI P99.9",
      burnRate: "TỐC ĐỘ ĐỐT",
      budgetRem: "NGÂN SÁCH CÒN",
      mttr: "MTTR CHÍNH XÁC",
      severity: "CẢNH BÁO SLO",
    },
    tab02: {
      title: "PHÂN TÍCH ĐỘ TRỄ ĐƯỜNG ỐNG (FPGA vs KERNEL-BYPASS vs LINUX TCP)",
      subtitle: "Mô hình vòng đệm LMAX Disruptor 64B so sánh độ trễ đuôi từ NIC tới xác nhận lệnh",
      loadFactor: "HỆ SỐ TẢI ĐỈNH",
      ringSize: "SỐ Ô VÒNG ĐỆM",
      allocMode: "CẤP PHÁT BỘ NHỚ",
      zeroAlloc: "Pool Không Cấp Phát",
      managedGc: "Heap Có GC",
      payloadBytes: "CỠ KHUNG TRUYỀN",
      cdfTitle: "ĐƯỜNG CONG TÍCH LŨY CDF (P5 TỚI P99.99)",
      stagesTitle: "PHÂN RÃ ĐỘ TRỄ TỪNG TẦNG NANO-GIÂY",
      disruptorTitle: "THÔNG SỐ LMAX DISRUPTOR",
      speedupLabel: "TĂNG TỐC SO VỚI KERNEL",
      throughputLabel: "ĐỈNH XỬ LÝ",
      falseSharing: "ĐỆM DÒNG CACHE 64B",
      eliminated: "TRIỆT TIÊU FALSE SHARING",
      gcPauseP999: "NHIỄU GC P99.9",
    },
    tab03: {
      title: "NGẮT MẠCH LULD & KIỂM THỬ TẢI 10.000 LỆNH TẤT ĐỊNH",
      subtitle: "Luồng lệnh Xorshift32 đối chiếu trùng khớp từng bit SHA-256 với lõi .NET 10",
      burstSize: "SỐ LƯỢNG LỆNH",
      prngSeed: "HẠT GIỐNG XORSHIFT32",
      luldBand: "BIÊN ĐỘ TRẦN/SÀN",
      flashCrash: "KỊCH BẢN SỤT SỐC",
      runNormal: "Chạy 10K Lệnh Chuẩn",
      runFlashCrash: "Kích Hoạt Flash-Crash",
      syncToStageBtn: "Đồng Bộ Lên Hẻm Núi 3D",
      chartTitle: "QUỸ ĐẠO GIÁ KHỚP & HÀNH LANG NGẮT MẠCH LULD",
      upperBand: "BIÊN TRÊN",
      refPrice: "THAM CHIẾU",
      lowerBand: "BIÊN DƯỚI",
      haltedZone: "VÙNG TẠM DỪNG",
      telemetryTitle: "CHỈ SỐ KIỂM THỬ TẢI ĐỈNH",
      throughput: "THÔNG LƯỢNG",
      fills: "TỔNG KHỚP",
      volume: "KHỐI LƯỢNG",
      cancels: "LỆNH HỦY",
      rejects: "TỪ CHỐI",
      stpTriggers: "CHẶN TỰ KHỚP",
      icebergReloads: "NẠP ICEBERG",
      luldHalts: "NGẮT MẠCH LULD",
      shaDigest: "MÃ BĂM SHA-256 BĂNG GIAO DỊCH",
    },
    tab04: {
      title: "GIẢI MÃ KHUNG TRUYỀN FIX 4.4 / NASDAQ ITCH 5.0 & HỒ SƠ KIỂM TOÁN",
      subtitle: "Xác thực CheckSum/BodyLength, giải mã nhị phân Big-Endian 36B, bơm lệnh L3 & xuất JSON",
      modeFix: "KHUNG FIX 4.4",
      modeItch: "NHỊ PHÂN ITCH 5.0",
      presets: "MẪU KHUNG TRUYỀN",
      wireInput: "CHUỖI KHUNG TRUYỀN (PIPE / SOH / HEX)",
      decodeBtn: "GIẢI MÃ",
      injectBtn: "BƠM VÀO SỔ LỆNH L3",
      exportAuditBtn: "XUẤT HỒ SƠ JSON",
      auditExported: "Đã xuất hồ sơ kiểm toán kèm chữ ký SHA-256.",
      statusValid: "KHUNG HỢP LỆ",
      statusInvalid: "LỖI XÁC THỰC",
      checksumOk: "CHECKSUM ĐẠT",
      checksumFail: "SAI CHECKSUM",
      bodyLenOk: "ĐỘ DÀI ĐẠT",
      bodyLenFail: "SAI ĐỘ DÀI",
      decodedTableTitle: "CÁC TRƯỜNG GIAO THỨC ĐÃ GIẢI MÃ",
      hexDumpTitle: "BẢNG MÃ HEX 16-BYTE CHUẨN",
      colTagOffset: "THẺ / VỊ TRÍ",
      colField: "TRƯỜNG",
      colRaw: "GIÁ TRỊ GỐC",
      colDecoded: "GIÁ TRỊ GIẢI MÃ",
    },
    shortcuts: {
      btnLabel: "Phím",
      title: "PHÍM TẮT KESTREL HFT",
      tabs: "Chuyển phân hệ phân tích sâu",
      playPause: "Tạm dừng / chạy hẻm núi 3D",
      resetCam: "Đặt lại góc nhìn 3D",
      locale: "Đổi ngôn ngữ EN / VI",
      legend: "Bật / tắt bảng phím tắt",
      close: "Đóng",
    },
    footer: {
      stack: "KESTREL HFT v4.0 // Lõi .NET 10 Không Khóa + Hẻm Núi WebGL2 Three.js + Phổ Độ Trễ Gil Tene HDR",
      privacy: "Bản Sao Số Tất Định 100% // OWASP CSP Nghiêm Ngặt // 0 CDN Ngoài",
    },
  },
};
