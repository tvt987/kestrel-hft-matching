import * as THREE from "three";
import type { TradingChoreographyTargets } from "../engines/tradingActivityDirector";
import { DisposableRegistry, normalizeWorldBoxUVs } from "./canyonPmremAndPbr";

export interface LivingDeskSharedMaterials {
  readonly obsidianMat: THREE.MeshStandardMaterial;
  readonly titaniumMat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly carbonMat: THREE.MeshStandardMaterial;
}

interface OrderProjectileActor {
  readonly group: THREE.Group;
  readonly bodyMat: THREE.MeshBasicMaterial;
  readonly side: -1 | 1; // -1 = Bid (Emerald, -X -> 0), +1 = Ask (Crimson, +X -> 0)
  readonly baseZ: number;
  readonly baseY: number;
  readonly startX: number;
  readonly speedScale: number;
  phase: number;
}

interface FillShockRingActor {
  readonly ringMesh: THREE.Mesh;
  readonly ringMat: THREE.MeshBasicMaterial;
  readonly coreMesh: THREE.Mesh;
  readonly coreMat: THREE.MeshBasicMaterial;
  readonly baseZ: number;
  readonly baseY: number;
  readonly phaseOffset: number;
}

function createMonitorCanvasTexture(
  registry: DisposableRegistry,
  kind: "depth" | "tape" | "fpga"
): THREE.Texture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([12, 24, 38, 255]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return registry.track(fallback);
  }

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = kind === "tape" ? 256 : 320;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    const tex = new THREE.CanvasTexture(canvas);
    return registry.track(tex);
  }

  const w = canvas.width;
  const h = canvas.height;

  // Deep institutional dark terminal background
  ctx.fillStyle = "#060B12";
  ctx.fillRect(0, 0, w, h);

  // Subtle grid lines
  ctx.strokeStyle = "rgba(34, 211, 238, 0.14)";
  ctx.lineWidth = 1;
  for (let gx = 32; gx < w; gx += 48) {
    ctx.beginPath();
    ctx.moveTo(gx, 38);
    ctx.lineTo(gx, h - 14);
    ctx.stroke();
  }
  for (let gy = 48; gy < h; gy += 36) {
    ctx.beginPath();
    ctx.moveTo(14, gy);
    ctx.lineTo(w - 14, gy);
    ctx.stroke();
  }

  // Header strip
  ctx.fillStyle = "#0D1726";
  ctx.fillRect(0, 0, w, 38);
  ctx.strokeStyle = "#22D3EE";
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, w - 8, h - 8);

  ctx.font = "bold 18px monospace";
  ctx.fillStyle = "#67E8F9";

  if (kind === "depth") {
    ctx.fillText("L3 ORDER BOOK DEPTH // NVDA-X", 18, 25);

    // Bid emerald bars (left) & Ask crimson bars (right)
    const levels = 7;
    for (let i = 0; i < levels; i++) {
      const y = 56 + i * 33;
      const bidLen = 58 + ((i * 37 + 29) % 145);
      const askLen = 62 + ((i * 43 + 19) % 142);

      ctx.fillStyle = "rgba(16, 185, 129, 0.85)";
      ctx.fillRect(244 - bidLen, y, bidLen, 20);

      ctx.fillStyle = "rgba(244, 63, 94, 0.85)";
      ctx.fillRect(268, y, askLen, 20);

      if (i % 2 === 1) {
        ctx.fillStyle = "#22D3EE";
        ctx.fillRect(244 - Math.min(bidLen, 36), y + 4, 24, 12);
        ctx.fillRect(274, y + 4, 24, 12);
      }

      ctx.font = "bold 13px monospace";
      ctx.fillStyle = "#D1FAE5";
      ctx.fillText((184.98 - i * 0.02).toFixed(2), 20, y + 15);
      ctx.fillStyle = "#FFE4E6";
      ctx.fillText((185.02 + i * 0.02).toFixed(2), w - 76, y + 15);
    }

    // Mid-spread vertical line
    ctx.strokeStyle = "#FBBF24";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(256, 46);
    ctx.lineTo(256, h - 18);
    ctx.stroke();
  } else if (kind === "tape") {
    ctx.fillText("KESTREL L3 EXECUTION TURRET // 420ns", 18, 25);

    const rows: ReadonlyArray<[string, string, string, string]> = [
      ["BUY  FOK", "$185.02", "320 SH", "#34D399"],
      ["SELL IOC", "$184.98", "480 SH", "#FB7185"],
      ["BUY  ICE", "$185.00", "260 SH", "#22D3EE"],
      ["FILL SWP", "$185.03", "640 SH", "#FBBF24"],
      ["LOCK SPD", "0.1 BPS", "420 NS", "#34D399"],
    ];
    ctx.font = "bold 17px monospace";
    for (let i = 0; i < rows.length; i++) {
      const y = 72 + i * 34;
      const [tag, px, qty, col] = rows[i];
      ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx.fillRect(16, y - 20, w - 32, 26);
      ctx.fillStyle = col;
      ctx.fillText(tag, 26, y);
      ctx.fillStyle = "#F8FAFC";
      ctx.fillText(px, 180, y);
      ctx.fillStyle = "#94A3B8";
      ctx.fillText(qty, 340, y);
    }
  } else {
    ctx.fillText("FPGA SERDES LATENCY // RISK MATRIX", 18, 25);

    // Latency histogram bars
    const bars = [18, 42, 96, 152, 134, 88, 54, 32, 22, 14, 9, 6];
    for (let i = 0; i < bars.length; i++) {
      const bx = 26 + i * 38;
      const bh = bars[i];
      ctx.fillStyle = i < 5 ? "#22D3EE" : i < 9 ? "#10B981" : "#FBBF24";
      ctx.fillRect(bx, 222 - bh, 26, bh);
    }

    // Bottom KPI badges
    ctx.fillStyle = "#0F1B2D";
    ctx.fillRect(18, 240, 148, 58);
    ctx.fillRect(182, 240, 148, 58);
    ctx.fillRect(346, 240, 148, 58);

    ctx.font = "bold 14px monospace";
    ctx.fillStyle = "#94A3B8";
    ctx.fillText("P99 FPGA", 30, 262);
    ctx.fillText("LULD COLLAR", 194, 262);
    ctx.fillText("RISK GATE", 358, 262);

    ctx.font = "bold 20px monospace";
    ctx.fillStyle = "#22D3EE";
    ctx.fillText("420 ns", 30, 288);
    ctx.fillStyle = "#10B981";
    ctx.fillText("ARMED", 194, 288);
    ctx.fillStyle = "#FBBF24";
    ctx.fillText("0.1 BPS", 358, 288);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return registry.track(tex);
}

function createKillSwitchShieldTexture(registry: DisposableRegistry): THREE.Texture {
  if (typeof document === "undefined") {
    const data = new Uint8Array([245, 158, 11, 128]);
    const fallback = new THREE.DataTexture(data, 1, 1, THREE.RGBAFormat);
    fallback.needsUpdate = true;
    return registry.track(fallback);
  }

  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return registry.track(new THREE.CanvasTexture(canvas));
  }

  ctx.clearRect(0, 0, 512, 256);

  // Translucent amber safety glass tint
  ctx.fillStyle = "rgba(245, 158, 11, 0.24)";
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal circuit-breaker hazard stripes top & bottom
  ctx.fillStyle = "rgba(251, 191, 36, 0.65)";
  for (let x = -256; x < 768; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 20, 0);
    ctx.lineTo(x + 4, 24);
    ctx.lineTo(x - 16, 24);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(x, 232);
    ctx.lineTo(x + 20, 232);
    ctx.lineTo(x + 4, 256);
    ctx.lineTo(x - 16, 256);
    ctx.closePath();
    ctx.fill();
  }

  // Horizontal precision optical laser grid lines
  ctx.strokeStyle = "rgba(253, 224, 71, 0.45)";
  ctx.lineWidth = 2;
  for (let y = 44; y < 220; y += 28) {
    ctx.beginPath();
    ctx.moveTo(12, y);
    ctx.lineTo(500, y);
    ctx.stroke();
  }

  // Central banner
  ctx.fillStyle = "rgba(15, 10, 4, 0.68)";
  ctx.fillRect(68, 96, 376, 62);
  ctx.strokeStyle = "#FBBF24";
  ctx.lineWidth = 3;
  ctx.strokeRect(68, 96, 376, 62);

  ctx.font = "bold 24px monospace";
  ctx.fillStyle = "#FEF08A";
  ctx.textAlign = "center";
  ctx.fillText("FPGA KILL-SWITCH CLAMP", 256, 124);
  ctx.font = "bold 16px monospace";
  ctx.fillStyle = "#F59E0B";
  ctx.fillText("LULD CIRCUIT BREAKER // ACTIVE", 256, 148);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return registry.track(tex);
}

function createCurvedDeskTopGeometry(): THREE.BufferGeometry {
  // Crescent executive trading desk slab in XZ plane, extruded vertically
  const shape = new THREE.Shape();
  const outerR = 1.48;
  const innerR = 0.72;
  const startA = -Math.PI * 0.40;
  const endA = Math.PI * 0.40;
  const segs = 24;

  for (let i = 0; i <= segs; i++) {
    const a = startA + (i / segs) * (endA - startA);
    const x = Math.sin(a) * outerR;
    const y = Math.cos(a) * outerR - 0.52;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segs; i >= 0; i--) {
    const a = startA + (i / segs) * (endA - startA);
    const x = Math.sin(a) * innerR;
    const y = Math.cos(a) * innerR - 0.52;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.085,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.018,
    bevelSegments: 2,
  });
  // ExtrudeGeometry builds in XY and extrudes +Z; rotate +PI/2 around X so shape +Y maps to +Z and depth maps to -Y
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.085, 0);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.75);
  return geo;
}

function createPlinthGeometry(): THREE.BufferGeometry {
  const w = 1.62;
  const d = 1.10;
  const c = 0.28;
  const shape = new THREE.Shape();
  shape.moveTo(-w + c, -d);
  shape.lineTo(w - c, -d);
  shape.lineTo(w, -d + c);
  shape.lineTo(w, d - c);
  shape.lineTo(w - c, d);
  shape.lineTo(-w + c, d);
  shape.lineTo(-w, d - c);
  shape.lineTo(-w, -d + c);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.14,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.02, 0);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.55);
  return geo;
}

/**
 * Wave 18 Living World Builder for Kestrel HFT Liquidity Canyon:
 * 1) Sculpted expressive 3D Head Quantitative Trader seated at a curved obsidian
 *    3-Monitor FPGA Order-Book Execution Desk overlooking the canyon
 * 2) Supersonic Emerald Bid & Crimson Ask order projectiles + Golden Trade-Fill
 *    Execution Shock Rings along the central mid-price ravine
 * 3) Translucent Amber Kill-Switch Circuit-Breaker Glass Shield, counter-rotating
 *    FPGA Sub-Microsecond Halos, and Emerald Tight-Spread Verification Crown
 *
 * ZERO PointLights. ZERO per-frame heap allocations. Full GPU resource disposal.
 */
export class LivingTradingDeskActors {
  public readonly root = new THREE.Group();

  // Articulated Trader pivots
  private readonly torsoPivot = new THREE.Group();
  private readonly headPivot = new THREE.Group();
  private readonly leftEyeGroup = new THREE.Group();
  private readonly rightEyeGroup = new THREE.Group();
  private readonly leftArmPivot = new THREE.Group();
  private readonly rightArmPivot = new THREE.Group();
  private readonly leftForearmPivot = new THREE.Group();
  private readonly rightForearmPivot = new THREE.Group();

  // Dynamic glowing accent materials (mutated in-place, zero PointLights)
  private readonly deskAccentMat: THREE.MeshBasicMaterial;
  private readonly headsetLedMat: THREE.MeshBasicMaterial;
  private readonly killButtonMat: THREE.MeshStandardMaterial;
  private readonly screenMaterials: THREE.MeshStandardMaterial[] = [];

  // Supersonic projectiles & golden trade-fill execution shock rings
  private readonly projectiles: OrderProjectileActor[] = [];
  private readonly shockRings: FillShockRingActor[] = [];

  // Kill-Switch Glass Shield, FPGA Halos, Tight-Spread Verification Crown
  private readonly killShieldGroup = new THREE.Group();
  private readonly killShieldMat: THREE.MeshBasicMaterial;
  private readonly killRailGlowMat: THREE.MeshBasicMaterial;
  private readonly fpgaHaloOuter = new THREE.Group();
  private readonly fpgaHaloInner = new THREE.Group();
  private readonly statorHaloGroup = new THREE.Group();
  private readonly fpgaHaloMat: THREE.MeshBasicMaterial;
  private readonly spreadCrownGroup = new THREE.Group();
  private readonly spreadCrownMat: THREE.MeshBasicMaterial;

  // Smoothed continuous animation state (zero allocations in update)
  private smoothedLean = 0.045;
  private smoothedKillReach = 0;
  private smoothedShieldDrop = 0;
  private smoothedCrownMix = 0;
  private smoothedFillIntensity = 0.5;
  private blinkTimer = 0;
  private readonly curAccentColor = new THREE.Color(0x22d3ee);
  private readonly targetAccentColor = new THREE.Color(0x22d3ee);
  private readonly colorEmerald = new THREE.Color(0x34d399);
  private readonly colorCrimson = new THREE.Color(0xfb7185);
  private readonly colorGold = new THREE.Color(0xfbbf24);
  private readonly colorAmber = new THREE.Color(0xf59e0b);
  private readonly colorCyan = new THREE.Color(0x22d3ee);

  public constructor(
    scene: THREE.Scene,
    registry: DisposableRegistry,
    shared: LivingDeskSharedMaterials
  ) {
    this.root.name = "KestrelLivingTradingDeskActors";
    this.root.userData.isHeroPart = true;
    scene.add(this.root);

    this.deskAccentMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    this.headsetLedMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    this.killButtonMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: new THREE.Color(0xf59e0b),
      emissiveIntensity: 0.45,
      roughness: 0.3,
      metalness: 0.25,
    });
    this.fpgaHaloMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    this.spreadCrownMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.killShieldMat = new THREE.MeshBasicMaterial({
      map: createKillSwitchShieldTexture(registry),
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.killRailGlowMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.9,
    });

    this.buildQuantCommandDeskAndTrader(registry, shared);
    this.buildSupersonicProjectilesAndShockRings();
    this.buildKillSwitchShieldAndHalos(shared);
  }

  private buildQuantCommandDeskAndTrader(
    registry: DisposableRegistry,
    shared: LivingDeskSharedMaterials
  ): void {
    // Positioned at Front-Left Overlook cleanly in front of railFront (z = +3.14),
    // angled 3/4 toward both the camera and the central Bid/Ask Liquidity Canyon.
    const deskIsland = new THREE.Group();
    deskIsland.position.set(-3.95, 0.0, 4.05);
    deskIsland.rotation.y = 0.54;
    deskIsland.userData.isHeroPart = true;
    this.root.add(deskIsland);

    // 1. Chamfered Obsidian Command Plinth + Glowing Phase Perimeter Rim
    const plinthGeo = createPlinthGeometry();
    const plinthMesh = new THREE.Mesh(plinthGeo, shared.obsidianMat);
    plinthMesh.receiveShadow = true;
    plinthMesh.castShadow = true;
    deskIsland.add(plinthMesh);

    const rimGeo = new THREE.BoxGeometry(2.74, 0.044, 0.055);
    const rimFront = new THREE.Mesh(rimGeo, this.deskAccentMat);
    rimFront.position.set(0, 0.145, 1.09);
    deskIsland.add(rimFront);

    const rimSideGeo = new THREE.BoxGeometry(0.055, 0.044, 1.62);
    const rimLeft = new THREE.Mesh(rimSideGeo, this.deskAccentMat);
    rimLeft.position.set(-1.60, 0.145, 0);
    const rimRight = new THREE.Mesh(rimSideGeo, this.deskAccentMat);
    rimRight.position.set(1.60, 0.145, 0);
    deskIsland.add(rimLeft, rimRight);

    // 2. Curved Obsidian FPGA Execution Desk + Curved Modesty Skirt + Swept Titanium Pedestals
    const deskTopGeo = createCurvedDeskTopGeometry();
    const deskTopMesh = new THREE.Mesh(deskTopGeo, shared.carbonMat);
    deskTopMesh.position.set(0, 0.88, 0.04);
    deskTopMesh.castShadow = true;
    deskTopMesh.receiveShadow = true;
    deskIsland.add(deskTopMesh);

    // Curved obsidian executive modesty apron beneath front arc of desk
    const modestyGeo = new THREE.CylinderGeometry(
      1.42,
      1.36,
      0.56,
      24,
      1,
      true,
      -Math.PI * 0.36,
      Math.PI * 0.72
    );
    const modestyMesh = new THREE.Mesh(modestyGeo, shared.obsidianMat);
    modestyMesh.position.set(0, 0.60, -0.48);
    deskIsland.add(modestyMesh);

    // Glowing front arc trim along outer edge of curved desk (top + lower louver accent)
    const deskArcTrimGeo = new THREE.TorusGeometry(1.50, 0.024, 8, 28, Math.PI * 0.78);
    deskArcTrimGeo.rotateX(Math.PI / 2);
    deskArcTrimGeo.rotateY(-Math.PI * 0.11);
    const deskArcTrim = new THREE.Mesh(deskArcTrimGeo, this.deskAccentMat);
    deskArcTrim.position.set(0, 0.935, -0.48);
    deskIsland.add(deskArcTrim);

    const deskLowerTrimGeo = new THREE.TorusGeometry(1.38, 0.016, 8, 24, Math.PI * 0.70);
    deskLowerTrimGeo.rotateX(Math.PI / 2);
    deskLowerTrimGeo.rotateY(-Math.PI * 0.15);
    const deskLowerTrim = new THREE.Mesh(deskLowerTrimGeo, this.deskAccentMat);
    deskLowerTrim.position.set(0, 0.36, -0.48);
    deskIsland.add(deskLowerTrim);

    // Twin cantilevered brushed-titanium desk legs bolted to plinth
    const legGeo = new THREE.BoxGeometry(0.14, 0.76, 0.34);
    normalizeWorldBoxUVs(legGeo, 0.7);
    for (const lx of [-1.02, 1.02]) {
      const leg = new THREE.Mesh(legGeo, shared.titaniumMat);
      leg.position.set(lx, 0.52, 0.36);
      leg.rotation.z = lx < 0 ? 0.14 : -0.14;
      leg.castShadow = true;
      deskIsland.add(leg);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.48), shared.obsidianMat);
      foot.position.set(lx * 1.04, 0.18, 0.36);
      deskIsland.add(foot);
    }

    // 3. Mechanical HFT Macro Keypad + Guarded Amber Kill-Switch Dome on Desk Surface
    const keypadBase = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.036, 0.24),
      shared.obsidianMat
    );
    keypadBase.position.set(-0.08, 0.985, 0.30);
    deskIsland.add(keypadBase);

    const buyKeyStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.016, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x10b981 })
    );
    buyKeyStrip.position.set(-0.26, 1.008, 0.30);
    const midKeyStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.016, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee })
    );
    midKeyStrip.position.set(-0.06, 1.008, 0.30);
    const sellKeyStrip = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.016, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xf43f5e })
    );
    sellKeyStrip.position.set(0.12, 1.008, 0.30);
    deskIsland.add(buyKeyStrip, midKeyStrip, sellKeyStrip);

    // Physical Kill-Switch Risk-Breaker Pod on trader's right hand side (-X in local since trader faces +Z!)
    // Note: trader faces +Z, so trader's RIGHT hand is at local -X, trader's LEFT hand is at local +X!
    const killPodBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.13, 0.06, 16),
      shared.titaniumMat
    );
    killPodBase.position.set(-0.56, 0.99, 0.28);
    deskIsland.add(killPodBase);

    const killDome = new THREE.Mesh(
      new THREE.SphereGeometry(0.075, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55),
      this.killButtonMat
    );
    killDome.position.set(-0.56, 1.015, 0.28);
    deskIsland.add(killDome);

    // 4. Three Curved FPGA Order-Book Monitors (All 3 screens clearly legible to camera, ZERO face occlusion!)
    const depthTex = createMonitorCanvasTexture(registry, "depth");
    const tapeTex = createMonitorCanvasTexture(registry, "tape");
    const fpgaTex = createMonitorCanvasTexture(registry, "fpga");

    const buildWingMonitor = (
      x: number,
      y: number,
      z: number,
      rotY: number,
      rotX: number,
      width: number,
      height: number,
      tex: THREE.Texture
    ) => {
      const mGroup = new THREE.Group();
      mGroup.position.set(x, y, z);
      mGroup.rotation.set(rotX, rotY, 0);
      deskIsland.add(mGroup);

      const bezel = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.07, height + 0.07, 0.045),
        shared.obsidianMat
      );
      bezel.castShadow = true;
      mGroup.add(bezel);

      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(width + 0.09, 0.018, 0.052),
        shared.titaniumMat
      );
      trim.position.set(0, -height * 0.5 - 0.036, 0);
      mGroup.add(trim);

      const screenMat = new THREE.MeshStandardMaterial({
        map: tex,
        emissiveMap: tex,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.78,
        roughness: 0.18,
        metalness: 0.06,
      });
      this.screenMaterials.push(screenMat);

      const screen = new THREE.Mesh(new THREE.PlaneGeometry(width, height), screenMat);
      screen.position.set(0, 0, 0.025);
      mGroup.add(screen);

      // Articulated titanium stand column into desk surface
      const postH = Math.max(0.18, y - 0.94);
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.028, 0.036, postH, 10),
        shared.titaniumMat
      );
      post.position.set(0, -height * 0.5 - postH * 0.42, -0.04);
      mGroup.add(post);
    };

    // Left Wing Panoramic Monitor (angled inward toward trader & 3/4 camera)
    buildWingMonitor(-1.06, 1.38, 0.06, 0.62, -0.08, 0.86, 0.52, depthTex);
    // Right Wing Panoramic Monitor (angled inward toward trader & 3/4 camera)
    buildWingMonitor(1.06, 1.38, 0.06, -0.62, -0.08, 0.86, 0.52, fpgaTex);

    // Center Low-Profile Tilted Glass-Cockpit Order-Book Turret Display (sits cleanly on desk top, below shoulders!)
    const centerConsole = new THREE.Group();
    centerConsole.position.set(0.0, 1.09, 0.68);
    centerConsole.rotation.x = -0.92; // Tilted smoothly upward toward elevated camera & trader glance
    deskIsland.add(centerConsole);

    const centerBezel = new THREE.Mesh(
      new THREE.BoxGeometry(0.94, 0.36, 0.038),
      shared.obsidianMat
    );
    centerConsole.add(centerBezel);

    const centerScreenMat = new THREE.MeshStandardMaterial({
      map: tapeTex,
      emissiveMap: tapeTex,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 0.82,
      roughness: 0.16,
      metalness: 0.08,
    });
    this.screenMaterials.push(centerScreenMat);
    const centerScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.30), centerScreenMat);
    centerScreen.position.set(0, 0, 0.022);
    centerConsole.add(centerScreen);

    // 5. Ergonomic Carbon-Leather Executive Trading Chair grounded on plinth
    const chairGroup = new THREE.Group();
    chairGroup.position.set(0, 0.16, -0.38);
    deskIsland.add(chairGroup);

    const chairLeatherMat = new THREE.MeshStandardMaterial({
      color: 0x161d29,
      roughness: 0.48,
      metalness: 0.16,
    });

    const baseHub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.065, 0.36, 12),
      shared.titaniumMat
    );
    baseHub.position.set(0, 0.18, 0);
    chairGroup.add(baseHub);

    for (let s = 0; s < 5; s++) {
      const a = (s / 5) * Math.PI * 2;
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.34), shared.titaniumMat);
      spoke.position.set(Math.sin(a) * 0.16, 0.035, Math.cos(a) * 0.16);
      spoke.rotation.y = a;
      chairGroup.add(spoke);
    }

    const seatCushion = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.50), chairLeatherMat);
    seatCushion.position.set(0, 0.39, 0.04);
    chairGroup.add(seatCushion);

    const backrest = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.72, 0.08), chairLeatherMat);
    backrest.position.set(0, 0.78, -0.22);
    backrest.rotation.x = -0.10;
    chairGroup.add(backrest);

    const headrestPad = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.16, 0.07), shared.obsidianMat);
    headrestPad.position.set(0, 1.22, -0.26);
    chairGroup.add(headrestPad);

    // 6. Sculpted Expressive 3D Head Quantitative Trader
    this.buildQuantTraderHuman(deskIsland, shared);
  }

  private buildQuantTraderHuman(
    deskIsland: THREE.Group,
    shared: LivingDeskSharedMaterials
  ): void {
    const traderRoot = new THREE.Group();
    traderRoot.position.set(0, 0.60, -0.34);
    deskIsland.add(traderRoot);

    // Tailored institutional materials
    const skinMat = new THREE.MeshStandardMaterial({
      color: 0xf2c29d,
      emissive: new THREE.Color(0x3a1c0d),
      emissiveIntensity: 0.16,
      roughness: 0.52,
      metalness: 0.02,
    });
    const hairMat = new THREE.MeshStandardMaterial({
      color: 0x1b1614,
      roughness: 0.58,
      metalness: 0.08,
    });
    const oxfordShirtMat = new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      emissive: new THREE.Color(0x1e293b),
      emissiveIntensity: 0.08,
      roughness: 0.62,
      metalness: 0.02,
    });
    const navyGiletMat = new THREE.MeshStandardMaterial({
      color: 0x152c52,
      emissive: new THREE.Color(0x0a1628),
      emissiveIntensity: 0.12,
      roughness: 0.44,
      metalness: 0.10,
    });
    const giletSeamMat = new THREE.MeshStandardMaterial({
      color: 0x0d1f3d,
      roughness: 0.55,
      metalness: 0.12,
    });
    const trouserMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.66,
      metalness: 0.05,
    });
    const shoeMat = new THREE.MeshStandardMaterial({
      color: 0x0f131a,
      roughness: 0.30,
      metalness: 0.25,
    });

    // Lower body seated cleanly on chair cushion
    const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.34), trouserMat);
    pelvis.position.set(0, 0.04, 0.02);
    traderRoot.add(pelvis);

    const thighGeo = new THREE.CapsuleGeometry(0.095, 0.30, 6, 12);
    thighGeo.rotateX(Math.PI / 2);
    const calfGeo = new THREE.CapsuleGeometry(0.075, 0.32, 6, 12);
    const shoeGeo = new THREE.BoxGeometry(0.11, 0.07, 0.22);

    for (const sx of [-0.135, 0.135]) {
      const thigh = new THREE.Mesh(thighGeo, trouserMat);
      thigh.position.set(sx, 0.04, 0.24);
      traderRoot.add(thigh);

      const calf = new THREE.Mesh(calfGeo, trouserMat);
      calf.position.set(sx, -0.18, 0.42);
      traderRoot.add(calf);

      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(sx, -0.39, 0.48);
      traderRoot.add(shoe);
    }

    // Articulated Torso Pivot (breathing + leaning forward during Sweep Burst)
    this.torsoPivot.position.set(0, 0.14, 0.0);
    traderRoot.add(this.torsoPivot);

    // Tailored Navy Performance Gilet body
    const giletCore = new THREE.Mesh(
      new THREE.CylinderGeometry(0.24, 0.21, 0.58, 18),
      navyGiletMat
    );
    giletCore.scale.set(1.16, 1.0, 0.78);
    giletCore.position.set(0, 0.30, 0.0);
    giletCore.castShadow = true;
    this.torsoPivot.add(giletCore);

    // Subtle quilted horizontal baffle bands across navy gilet
    for (const by of [0.14, 0.26, 0.38, 0.49]) {
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.235, 0.010, 6, 22),
        giletSeamMat
      );
      band.rotation.x = Math.PI / 2;
      band.scale.set(1.14, 0.78, 1.0);
      band.position.set(0, by, 0.0);
      this.torsoPivot.add(band);
    }

    // Metallic front zipper line & stand-up navy gilet collar
    const zipLine = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.48, 0.025),
      shared.titaniumMat
    );
    zipLine.position.set(0, 0.29, 0.185);
    this.torsoPivot.add(zipLine);

    const giletCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.155, 0.175, 0.11, 16, 1, true, Math.PI * 0.25, Math.PI * 1.5),
      navyGiletMat
    );
    giletCollar.position.set(0, 0.61, -0.01);
    giletCollar.rotation.y = Math.PI;
    this.torsoPivot.add(giletCollar);

    // Crisp White Oxford Shirt V-chest placket & crisp folded collar points
    const shirtChest = new THREE.Mesh(
      new THREE.BoxGeometry(0.15, 0.16, 0.06),
      oxfordShirtMat
    );
    shirtChest.position.set(0, 0.55, 0.14);
    this.torsoPivot.add(shirtChest);

    const collarPointGeo = new THREE.BoxGeometry(0.085, 0.065, 0.028);
    const collarL = new THREE.Mesh(collarPointGeo, oxfordShirtMat);
    collarL.position.set(0.065, 0.605, 0.155);
    collarL.rotation.z = -0.34;
    const collarR = new THREE.Mesh(collarPointGeo, oxfordShirtMat);
    collarR.position.set(-0.065, 0.605, 0.155);
    collarR.rotation.z = 0.34;
    this.torsoPivot.add(collarL, collarR);

    // Subtle Kestrel emerald-cyan embroidered crest on left chest (+X)
    const crest = new THREE.Mesh(
      new THREE.BoxGeometry(0.055, 0.024, 0.015),
      this.deskAccentMat
    );
    crest.position.set(0.12, 0.44, 0.185);
    this.torsoPivot.add(crest);

    // Neck
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.084, 0.16, 14), skinMat);
    neck.position.set(0, 0.66, 0.01);
    this.torsoPivot.add(neck);

    // Articulated Arms & Hands (Crisp White Oxford Shirt Sleeves + Hands over HFT Console)
    // Note: facing +Z -> trader's LEFT arm is +X, trader's RIGHT arm is -X
    const buildArm = (
      sideSign: 1 | -1,
      shoulderPivot: THREE.Group,
      forearmPivot: THREE.Group
    ) => {
      shoulderPivot.position.set(sideSign * 0.30, 0.54, 0.02);
      this.torsoPivot.add(shoulderPivot);

      const shoulderCap = new THREE.Mesh(new THREE.SphereGeometry(0.095, 14, 12), oxfordShirtMat);
      shoulderPivot.add(shoulderCap);

      const upperArm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.074, 0.22, 6, 12),
        oxfordShirtMat
      );
      upperArm.position.set(0, -0.15, 0.04);
      upperArm.rotation.x = -0.22;
      upperArm.castShadow = true;
      shoulderPivot.add(upperArm);

      forearmPivot.position.set(0, -0.28, 0.08);
      shoulderPivot.add(forearmPivot);

      const forearm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.060, 0.24, 6, 12),
        oxfordShirtMat
      );
      forearm.rotation.x = Math.PI * 0.44;
      forearm.position.set(0, -0.02, 0.16);
      forearmPivot.add(forearm);

      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(0.062, 0.062, 0.05, 12),
        oxfordShirtMat
      );
      cuff.rotation.x = Math.PI * 0.44;
      cuff.position.set(0, -0.04, 0.30);
      forearmPivot.add(cuff);

      if (sideSign === 1) {
        // Brushed steel watch on left wrist
        const watch = new THREE.Mesh(
          new THREE.TorusGeometry(0.058, 0.011, 8, 16),
          shared.titaniumMat
        );
        watch.position.set(0, -0.042, 0.33);
        forearmPivot.add(watch);
      }

      const hand = new THREE.Mesh(new THREE.BoxGeometry(0.095, 0.044, 0.125), skinMat);
      hand.position.set(0, -0.05, 0.39);
      forearmPivot.add(hand);
    };

    buildArm(1, this.leftArmPivot, this.leftForearmPivot);
    buildArm(-1, this.rightArmPivot, this.rightForearmPivot);

    // Base relaxed arm alignment over mechanical keypad
    this.leftArmPivot.rotation.set(-0.22, 0.0, 0.12);
    this.leftForearmPivot.rotation.set(-0.08, -0.28, 0.0);
    this.rightArmPivot.rotation.set(-0.22, 0.0, -0.12);
    this.rightForearmPivot.rotation.set(-0.08, 0.28, 0.0);

    // 7. Sculpted Expressive 3D Head (OPEN, BRIGHT, SMILING FACE + BACK-TILTED HAIR!)
    this.headPivot.position.set(0, 0.87, 0.02);
    this.torsoPivot.add(this.headPivot);

    // Head Cranium & Jaw
    const headCranium = new THREE.Mesh(new THREE.SphereGeometry(0.245, 26, 20), skinMat);
    headCranium.scale.set(0.94, 1.07, 0.98);
    headCranium.castShadow = true;
    this.headPivot.add(headCranium);

    const chinBlend = new THREE.Mesh(new THREE.SphereGeometry(0.145, 16, 12), skinMat);
    chinBlend.scale.set(0.88, 0.82, 0.92);
    chinBlend.position.set(0, -0.135, 0.048);
    this.headPivot.add(chinBlend);

    // Sculpted Left & Right Ears
    const earGeo = new THREE.SphereGeometry(0.052, 12, 10);
    earGeo.scale(0.48, 1.15, 0.82);
    const earL = new THREE.Mesh(earGeo, skinMat);
    earL.position.set(0.224, -0.005, -0.01);
    const earR = new THREE.Mesh(earGeo, skinMat);
    earR.position.set(-0.224, -0.005, -0.01);
    this.headPivot.add(earL, earR);

    // 3D Expressive Eyes (White Sclera + Dark Iris + Pupil + Bright White Catchlight!)
    const scleraMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xe2e8f0),
      emissiveIntensity: 0.22,
      roughness: 0.15,
    });
    const irisMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.2,
      metalness: 0.1,
    });
    const pupilMat = new THREE.MeshBasicMaterial({ color: 0x020617 });
    const catchlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const lashMat = new THREE.MeshStandardMaterial({ color: 0x1c1411, roughness: 0.5 });

    const buildEye = (x: number, eyeGroup: THREE.Group) => {
      eyeGroup.position.set(x, 0.032, 0.205);
      this.headPivot.add(eyeGroup);

      const sclera = new THREE.Mesh(new THREE.SphereGeometry(0.038, 14, 12), scleraMat);
      sclera.scale.set(1.05, 0.92, 0.78);
      eyeGroup.add(sclera);

      const iris = new THREE.Mesh(new THREE.SphereGeometry(0.023, 12, 10), irisMat);
      iris.scale.set(1.0, 1.0, 0.45);
      iris.position.set(0, 0, 0.025);
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), pupilMat);
      pupil.scale.set(1.0, 1.0, 0.45);
      pupil.position.set(0, 0, 0.033);
      eyeGroup.add(pupil);

      const catchlight = new THREE.Mesh(new THREE.SphereGeometry(0.0075, 8, 6), catchlightMat);
      catchlight.position.set(0.009, 0.010, 0.037);
      eyeGroup.add(catchlight);

      const upperLash = new THREE.Mesh(
        new THREE.TorusGeometry(0.039, 0.0055, 6, 14, Math.PI * 0.82),
        lashMat
      );
      upperLash.rotation.z = Math.PI * 0.09;
      upperLash.position.set(0, 0.005, 0.020);
      eyeGroup.add(upperLash);
    };

    buildEye(0.084, this.leftEyeGroup);
    buildEye(-0.084, this.rightEyeGroup);

    // Arched Expressive Eyebrows (cleanly above eyes on open forehead)
    const browGeo = new THREE.TorusGeometry(0.046, 0.010, 8, 14, Math.PI * 0.68);
    const browL = new THREE.Mesh(browGeo, hairMat);
    browL.position.set(0.086, 0.056, 0.218);
    browL.rotation.set(-0.10, 0.14, Math.PI * 0.14);

    const browR = new THREE.Mesh(browGeo, hairMat);
    browR.position.set(-0.086, 0.056, 0.218);
    browR.rotation.set(-0.10, -0.14, Math.PI * 0.18);
    this.headPivot.add(browL, browR);

    // Sculpted Nose
    const noseBridge = new THREE.Mesh(new THREE.CapsuleGeometry(0.017, 0.048, 6, 10), skinMat);
    noseBridge.position.set(0, -0.010, 0.236);
    noseBridge.rotation.x = -0.18;
    const noseTip = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), skinMat);
    noseTip.position.set(0, -0.036, 0.244);
    this.headPivot.add(noseBridge, noseTip);

    // Warm Confident Smiling Mouth (upward arc, cleanly proud of cranium!)
    const smileMat = new THREE.MeshStandardMaterial({
      color: 0xc56258,
      emissive: new THREE.Color(0x3a120f),
      emissiveIntensity: 0.15,
      roughness: 0.45,
    });
    const smileArc = new THREE.Mesh(
      new THREE.TorusGeometry(0.052, 0.011, 8, 16, Math.PI * 0.74),
      smileMat
    );
    smileArc.position.set(0, -0.066, 0.224);
    smileArc.rotation.set(0.10, 0, Math.PI * 1.13);
    this.headPivot.add(smileArc);

    const smileHighlight = new THREE.Mesh(
      new THREE.TorusGeometry(0.044, 0.0055, 6, 12, Math.PI * 0.56),
      scleraMat
    );
    smileHighlight.position.set(0, -0.070, 0.228);
    smileHighlight.rotation.set(0.10, 0, Math.PI * 1.22);
    this.headPivot.add(smileHighlight);

    // BACK-TILTED STYLISH HAIR CAP — STRICTLY NEVER COVERING THE FRONT FACE (+Z)!
    // thetaLength = Math.PI * 0.46 <= Math.PI * 0.5, rotation.x = -0.64, z = -0.088
    const hairCrownGeo = new THREE.SphereGeometry(
      0.264,
      24,
      16,
      0,
      Math.PI * 2,
      0,
      Math.PI * 0.46
    );
    const hairCrown = new THREE.Mesh(hairCrownGeo, hairMat);
    hairCrown.scale.set(0.97, 1.05, 1.02);
    hairCrown.position.set(0, 0.038, -0.088);
    hairCrown.rotation.x = -0.64;
    this.headPivot.add(hairCrown);

    // Rear nape hair volume strictly behind head center (z <= -0.10)
    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.228, 18, 14), hairMat);
    hairBack.scale.set(0.95, 0.96, 0.78);
    hairBack.position.set(0, 0.01, -0.105);
    this.headPivot.add(hairBack);

    // Sleek temple sweeps strictly at sides behind forehead (z = -0.055)
    const sideHairGeo = new THREE.CapsuleGeometry(0.042, 0.12, 6, 10);
    const sideHairL = new THREE.Mesh(sideHairGeo, hairMat);
    sideHairL.position.set(0.215, 0.06, -0.055);
    sideHairL.rotation.z = 0.16;
    const sideHairR = new THREE.Mesh(sideHairGeo, hairMat);
    sideHairR.position.set(-0.215, 0.06, -0.055);
    sideHairR.rotation.z = -0.16;
    this.headPivot.add(sideHairL, sideHairR);

    // Sleek Institutional Trading Turret Headset (headband over crown + right earcup + cheek boom mic)
    const headband = new THREE.Mesh(
      new THREE.TorusGeometry(0.278, 0.014, 10, 28, Math.PI),
      shared.titaniumMat
    );
    headband.position.set(0, 0.02, -0.015);
    this.headPivot.add(headband);

    const earcup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.068, 0.062, 0.042, 16),
      shared.obsidianMat
    );
    earcup.rotation.z = Math.PI / 2;
    earcup.position.set(-0.258, -0.005, -0.01);
    this.headPivot.add(earcup);

    const earcupLed = new THREE.Mesh(
      new THREE.TorusGeometry(0.048, 0.007, 8, 18),
      this.headsetLedMat
    );
    earcupLed.rotation.y = Math.PI / 2;
    earcupLed.position.set(-0.281, -0.005, -0.01);
    this.headPivot.add(earcupLed);

    // Curved boom microphone strictly along lower right jawline (NEVER crossing eyes/mouth)
    const boomCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.265, -0.03, 0.01),
      new THREE.Vector3(-0.245, -0.095, 0.115),
      new THREE.Vector3(-0.145, -0.115, 0.215),
      new THREE.Vector3(-0.088, -0.105, 0.238),
    ]);
    const boomGeo = new THREE.TubeGeometry(boomCurve, 14, 0.007, 6, false);
    const boomMesh = new THREE.Mesh(boomGeo, shared.titaniumMat);
    this.headPivot.add(boomMesh);

    const micTip = new THREE.Mesh(new THREE.CapsuleGeometry(0.013, 0.022, 6, 8), shared.obsidianMat);
    micTip.rotation.z = Math.PI / 2;
    micTip.position.set(-0.082, -0.105, 0.240);
    this.headPivot.add(micTip);
  }

  private buildSupersonicProjectilesAndShockRings(): void {
    const projectileGroup = new THREE.Group();
    projectileGroup.name = "SupersonicOrderProjectiles";
    this.root.add(projectileGroup);

    const dartHeadGeo = new THREE.ConeGeometry(0.088, 0.34, 8);
    dartHeadGeo.rotateZ(-Math.PI / 2); // Points along +X by default
    const tailGeo = new THREE.CylinderGeometry(0.018, 0.062, 0.78, 8);
    tailGeo.rotateZ(Math.PI / 2);

    const laneCountPerSide = 14;
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < laneCountPerSide; i++) {
        const g = new THREE.Group();
        const bodyMat = new THREE.MeshBasicMaterial({
          color: side < 0 ? 0x34d399 : 0xfb7185,
          transparent: true,
          opacity: 0.96,
        });

        const head = new THREE.Mesh(dartHeadGeo, bodyMat);
        head.position.set(0.18, 0, 0);
        const tail = new THREE.Mesh(tailGeo, bodyMat);
        tail.position.set(-0.34, 0, 0);
        g.add(head, tail);

        // Ask projectiles travel -X, Bid projectiles travel +X
        if (side > 0) {
          g.rotation.y = Math.PI;
        }

        const zRow = -2.0 + ((i * 0.63) % 4.0);
        const yLane = 0.85 + ((i * 0.51) % 2.05);
        const startX = side * (2.65 + (i % 3) * 0.58);

        g.position.set(startX, yLane, zRow);
        projectileGroup.add(g);

        this.projectiles.push({
          group: g,
          bodyMat,
          side,
          baseZ: zRow,
          baseY: yLane,
          startX,
          speedScale: 0.84 + (i % 4) * 0.14,
          phase: (i / laneCountPerSide) + (side > 0 ? 0.04 : 0),
        });
      }
    }

    // Golden Trade-Fill Execution Shock Rings along central mid-price canyon spine (X = 0)
    // Alternating Horizontal Canyon-Spanning Shockwave Rings + Camera-Facing 3D Impact Halos!
    const horizRingGeo = new THREE.TorusGeometry(0.54, 0.038, 10, 32);
    horizRingGeo.rotateX(Math.PI / 2);
    const faceRingGeo = new THREE.TorusGeometry(0.50, 0.036, 10, 32);
    const coreGeo = new THREE.OctahedronGeometry(0.18, 0);

    const ringCount = 10;
    for (let i = 0; i < ringCount; i++) {
      const z = -1.95 + (i / (ringCount - 1)) * 3.9;
      const y = 0.95 + ((i * 0.57) % 1.65);

      const ringMat = new THREE.MeshBasicMaterial({
        color: 0xfbbf24,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const isHorizontalWave = i % 2 === 0;
      const ringMesh = new THREE.Mesh(isHorizontalWave ? horizRingGeo : faceRingGeo, ringMat);
      ringMesh.position.set(0, y, z);
      if (!isHorizontalWave) {
        // Tilt slightly upward so elevated overview camera sees full crisp golden circle!
        ringMesh.rotation.x = -0.34;
      }
      projectileGroup.add(ringMesh);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.set(0, y, z);
      projectileGroup.add(coreMesh);

      this.shockRings.push({
        ringMesh,
        ringMat,
        coreMesh,
        coreMat,
        baseZ: z,
        baseY: y,
        phaseOffset: i / ringCount,
      });
    }
  }

  private buildKillSwitchShieldAndHalos(shared: LivingDeskSharedMaterials): void {
    // 1. Translucent Amber Kill-Switch Circuit-Breaker Glass Shield spanning mid-price channel (X = 0)
    //    Includes BOTH camera-facing risk gate across the canyon gap + longitudinal spine baffle!
    this.killShieldGroup.position.set(0, 4.8, 0);
    this.killShieldGroup.visible = false;
    this.root.add(this.killShieldGroup);

    // Front camera-facing translucent amber circuit-breaker glass gate spanning canyon gap (width 2.25)
    const frontGateGeo = new THREE.PlaneGeometry(2.25, 2.95);
    const frontGateMesh = new THREE.Mesh(frontGateGeo, this.killShieldMat);
    frontGateMesh.position.set(0, 1.62, 1.35);
    this.killShieldGroup.add(frontGateMesh);

    // Longitudinal mid-channel translucent containment plane separating Bid (-X) & Ask (+X) cliffs
    const glassGeo = new THREE.PlaneGeometry(5.55, 3.05);
    glassGeo.rotateY(Math.PI / 2);
    const glassMesh = new THREE.Mesh(glassGeo, this.killShieldMat);
    glassMesh.position.set(0, 1.62, 0);
    this.killShieldGroup.add(glassMesh);

    // Top & Bottom Brushed-Titanium + Amber Laser Clamp Beams (longitudinal + transverse front portal!)
    const beamGeo = new THREE.BoxGeometry(0.18, 0.14, 5.75);
    const topBeam = new THREE.Mesh(beamGeo, shared.titaniumMat);
    topBeam.position.set(0, 3.16, 0);
    const botBeam = new THREE.Mesh(beamGeo, shared.titaniumMat);
    botBeam.position.set(0, 0.12, 0);
    this.killShieldGroup.add(topBeam, botBeam);

    const crossBeamGeo = new THREE.BoxGeometry(2.38, 0.15, 0.18);
    const crossTop = new THREE.Mesh(crossBeamGeo, shared.titaniumMat);
    crossTop.position.set(0, 3.14, 1.35);
    const crossBot = new THREE.Mesh(crossBeamGeo, shared.titaniumMat);
    crossBot.position.set(0, 0.14, 1.35);
    this.killShieldGroup.add(crossTop, crossBot);

    const glowStripGeo = new THREE.BoxGeometry(0.22, 0.055, 5.68);
    const topGlow = new THREE.Mesh(glowStripGeo, this.killRailGlowMat);
    topGlow.position.set(0, 3.07, 0);
    const botGlow = new THREE.Mesh(glowStripGeo, this.killRailGlowMat);
    botGlow.position.set(0, 0.21, 0);
    this.killShieldGroup.add(topGlow, botGlow);

    const crossGlowGeo = new THREE.BoxGeometry(2.34, 0.06, 0.22);
    const crossTopGlow = new THREE.Mesh(crossGlowGeo, this.killRailGlowMat);
    crossTopGlow.position.set(0, 3.04, 1.35);
    const crossBotGlow = new THREE.Mesh(crossGlowGeo, this.killRailGlowMat);
    crossBotGlow.position.set(0, 0.22, 1.35);
    this.killShieldGroup.add(crossTopGlow, crossBotGlow);

    // Corner guide posts at canyon gate & spine endpoints
    const postGeo = new THREE.CylinderGeometry(0.068, 0.082, 3.16, 12);
    const postF = new THREE.Mesh(postGeo, shared.obsidianMat);
    postF.position.set(0, 1.64, 2.86);
    const postB = new THREE.Mesh(postGeo, shared.obsidianMat);
    postB.position.set(0, 1.64, -2.86);
    const postGateL = new THREE.Mesh(postGeo, shared.obsidianMat);
    postGateL.position.set(-1.14, 1.64, 1.35);
    const postGateR = new THREE.Mesh(postGeo, shared.obsidianMat);
    postGateR.position.set(1.14, 1.64, 1.35);
    this.killShieldGroup.add(postF, postB, postGateL, postGateR);

    // 2. FPGA Sub-Microsecond Halo orbiting rear Alveo FPGA Die (0, 4.28, -4.5)
    const fpgaAnchor = new THREE.Group();
    fpgaAnchor.position.set(0, 4.28, -4.5);
    this.root.add(fpgaAnchor);

    fpgaAnchor.add(this.fpgaHaloOuter, this.fpgaHaloInner);

    for (let s = 0; s < 4; s++) {
      const seg = new THREE.Mesh(
        new THREE.TorusGeometry(1.78, 0.042, 8, 20, Math.PI * 0.34),
        this.fpgaHaloMat
      );
      seg.rotation.x = Math.PI / 2;
      seg.rotation.z = (s * Math.PI) / 2;
      this.fpgaHaloOuter.add(seg);
    }

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.026, 8, 40),
      this.fpgaHaloMat
    );
    innerRing.rotation.x = Math.PI / 2;
    this.fpgaHaloInner.add(innerRing);

    const innerBeadGeo = new THREE.OctahedronGeometry(0.095, 0);
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2;
      const bead = new THREE.Mesh(innerBeadGeo, shared.goldMat);
      bead.position.set(Math.cos(a) * 1.42, 0, Math.sin(a) * 1.42);
      this.fpgaHaloInner.add(bead);
    }

    // Synchronized mini FPGA sub-microsecond halo encircling central Disruptor Stator (0, 0.24, 0)
    this.statorHaloGroup.position.set(0, 0.24, 0);
    this.root.add(this.statorHaloGroup);
    for (let s = 0; s < 3; s++) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(1.06, 0.026, 8, 18, Math.PI * 0.45),
        this.fpgaHaloMat
      );
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = (s * Math.PI * 2) / 3;
      this.statorHaloGroup.add(arc);
    }

    // 3. Emerald Tight-Spread Verification Crown illuminating canyon spine in Phase 4
    this.spreadCrownGroup.visible = false;
    this.root.add(this.spreadCrownGroup);

    for (let i = 0; i < 3; i++) {
      const z = -1.7 + i * 1.7;
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.26, 0.036, 8, 28, Math.PI),
        this.spreadCrownMat
      );
      arch.position.set(0, 1.95, z);
      this.spreadCrownGroup.add(arch);
    }

    const spineBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 5.1, 10),
      this.spreadCrownMat
    );
    spineBeam.rotation.x = Math.PI / 2;
    spineBeam.position.set(0, 3.22, 0);
    this.spreadCrownGroup.add(spineBeam);

    // Desk verification crown ring framing the Quant Trader command dais
    const deskCrownRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.76, 0.026, 8, 36),
      this.spreadCrownMat
    );
    deskCrownRing.rotation.x = Math.PI / 2;
    deskCrownRing.position.set(-3.95, 0.22, 4.05);
    this.spreadCrownGroup.add(deskCrownRing);
  }

  public update(
    dt: number,
    elapsedSec: number,
    targets: TradingChoreographyTargets,
    daylightMix: number
  ): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const smoothAlpha = safeDt > 0 ? 1 - Math.exp(-7.0 * safeDt) : 1;

    // 1. Smoothly transition accent colors & monitor luminescence
    this.targetAccentColor.setHex(targets.accentHex);
    this.curAccentColor.lerp(this.targetAccentColor, smoothAlpha);
    this.deskAccentMat.color.copy(this.curAccentColor);
    this.headsetLedMat.color.copy(this.curAccentColor);
    this.fpgaHaloMat.color.copy(this.curAccentColor);

    const screenBoost = daylightMix > 0.5 ? 0.62 : 0.86;
    for (let i = 0; i < this.screenMaterials.length; i++) {
      this.screenMaterials[i].emissiveIntensity =
        screenBoost + 0.08 * Math.sin(elapsedSec * 3.4 + i * 1.1);
    }

    // Kill-Switch dome button glow
    this.killButtonMat.emissiveIntensity = targets.killSwitchShieldActive
      ? 1.15 + 0.45 * Math.sin(elapsedSec * 10.0)
      : 0.35;

    // 2. Expressive Head Quantitative Trader Animation (breathing, leaning, typing, blinking, nodding)
    this.smoothedLean += (targets.trader.leanForwardRad - this.smoothedLean) * smoothAlpha;
    this.smoothedKillReach += (targets.trader.killSwitchReach - this.smoothedKillReach) * smoothAlpha;

    const breath = Math.sin(elapsedSec * 2.1) * 0.012;
    this.torsoPivot.rotation.x = this.smoothedLean + breath;
    this.torsoPivot.position.y = 0.14 + Math.sin(elapsedSec * 2.1) * 0.008;

    // Head scanning monitors & canyon + confident approving nod in Spread Tight
    const scanYaw =
      targets.trader.headTurnBiasRad +
      Math.sin(elapsedSec * targets.trader.gazeScanSpeed) * 0.22;
    const approveNod =
      Math.sin(elapsedSec * 4.2) * targets.trader.approveNodAmpRad;
    this.headPivot.rotation.y = scanYaw;
    this.headPivot.rotation.x = -this.smoothedLean * 0.48 + approveNod;
    this.headPivot.rotation.z = Math.sin(elapsedSec * 1.3) * 0.035;

    // Natural eye blink every ~3.8s
    this.blinkTimer = (this.blinkTimer + safeDt) % 3.8;
    const blinkScale =
      this.blinkTimer > 3.66 && this.blinkTimer < 3.78
        ? Math.max(0.12, Math.abs(Math.cos(((this.blinkTimer - 3.66) / 0.12) * Math.PI)))
        : 1.0;
    this.leftEyeGroup.scale.y = blinkScale;
    this.rightEyeGroup.scale.y = blinkScale;

    // Animated typing / rapid sweep tapping / reaching for Kill-Switch
    const tapL = Math.sin(elapsedSec * targets.trader.typingFreqHz * Math.PI) * targets.trader.typingAmp;
    const tapR =
      Math.sin(elapsedSec * targets.trader.typingFreqHz * Math.PI + 1.4) * targets.trader.typingAmp;

    this.leftArmPivot.rotation.x = -0.24 - this.smoothedLean * 0.45 + tapL * 0.65;
    this.leftForearmPivot.rotation.x = -0.10 + tapL;

    // Right arm (-X side): taps keypad OR reaches cleanly out toward Kill-Switch dome!
    this.rightArmPivot.rotation.x =
      -0.24 - this.smoothedLean * 0.45 + tapR * 0.65 - this.smoothedKillReach * 0.24;
    this.rightArmPivot.rotation.z = -0.12 - this.smoothedKillReach * 0.28;
    this.rightForearmPivot.rotation.x = -0.10 + tapR * (1 - this.smoothedKillReach * 0.7) - this.smoothedKillReach * 0.12;
    this.rightForearmPivot.rotation.y = 0.28 - this.smoothedKillReach * 0.42;

    // 3. Supersonic Order-Book Projectiles colliding mid-channel (or rebounding off Kill-Switch shield!)
    const shieldTarget = targets.killSwitchShieldActive ? 1.0 : 0.0;
    this.smoothedShieldDrop += (shieldTarget - this.smoothedShieldDrop) * smoothAlpha;

    for (let i = 0; i < this.projectiles.length; i++) {
      const p = this.projectiles[i];
      p.phase = (p.phase + safeDt * 0.68 * targets.projectileSpeed * p.speedScale) % 1.0;

      if (targets.rogueSweepActive && p.side > 0) {
        // Rogue crimson fat-finger Ask sweeps rush toward mid-price and DEFLECT off the Amber Kill-Switch Shield!
        const impactT = 0.62;
        if (p.phase < impactT) {
          const u = p.phase / impactT;
          const x = THREE.MathUtils.lerp(p.startX, 0.22, u);
          p.group.position.set(x, p.baseY + Math.sin(elapsedSec * 5 + i) * 0.06, p.baseZ);
          p.group.rotation.y = Math.PI;
          p.group.scale.set(1.35, 1.15, 1.15);
          p.bodyMat.color.copy(this.colorCrimson);
          p.bodyMat.opacity = 0.96;
        } else {
          // Deflected rebound back toward Ask cliff flaring amber!
          const u = (p.phase - impactT) / (1 - impactT);
          const x = THREE.MathUtils.lerp(0.22, 1.95, u);
          const arcY = p.baseY + Math.sin(u * Math.PI) * 0.55;
          p.group.position.set(x, arcY, p.baseZ);
          p.group.rotation.y = 0;
          p.group.scale.set(0.95, 0.9, 0.9);
          p.bodyMat.color.copy(this.colorAmber);
          p.bodyMat.opacity = Math.max(0, (1 - u) * 0.9);
        }
      } else if (targets.rogueSweepActive && p.side < 0) {
        // Protected Bid liquidity stays calmly queued behind emerald cliff during halt
        const x = THREE.MathUtils.lerp(p.startX, -1.15, p.phase);
        p.group.position.set(x, p.baseY, p.baseZ);
        p.group.rotation.y = 0;
        p.group.scale.set(0.75, 0.8, 0.8);
        p.bodyMat.color.copy(this.colorEmerald);
        p.bodyMat.opacity = 0.45 * (1 - p.phase);
      } else {
        // Normal / Sweep-Burst / Spread-Tight supersonic bid-ask convergence into mid-price!
        const endX = p.side * 0.05;
        const x = THREE.MathUtils.lerp(p.startX, endX, p.phase);
        const arcY = p.baseY + Math.sin(p.phase * Math.PI) * 0.16;
        p.group.position.set(x, arcY, p.baseZ);
        p.group.rotation.y = p.side > 0 ? Math.PI : 0;

        const streakStretch = targets.phase === "sweep-burst" ? 1.55 : 1.05;
        p.group.scale.set(streakStretch, 1.0, 1.0);

        if (targets.phase === "sweep-burst" && p.phase > 0.72) {
          p.bodyMat.color.copy(this.colorGold);
        } else if (targets.phase === "spread-tight" && p.phase > 0.75) {
          p.bodyMat.color.copy(this.colorCyan);
        } else {
          p.bodyMat.color.copy(p.side < 0 ? this.colorEmerald : this.colorCrimson);
        }

        const fadeIn = Math.min(1, p.phase * 6);
        const fadeOut = Math.min(1, (1 - p.phase) * 5);
        p.bodyMat.opacity = fadeIn * fadeOut * 0.94;
      }
    }

    // 4. Golden Trade-Fill Execution Shock Rings erupting along mid-price gap
    this.smoothedFillIntensity += (targets.fillRingIntensity - this.smoothedFillIntensity) * smoothAlpha;

    for (let i = 0; i < this.shockRings.length; i++) {
      const r = this.shockRings[i];
      const u = (elapsedSec * 0.62 * targets.fillRingSpeed + r.phaseOffset) % 1.0;
      const maxScale = targets.phase === "sweep-burst" ? 1.92 : targets.phase === "spread-tight" ? 1.32 : 1.18;
      const s = 0.18 + u * maxScale;
      r.ringMesh.scale.set(s, s, s);
      r.ringMesh.position.y = r.baseY + Math.sin(elapsedSec * 2.2 + i) * 0.05;

      const ringOpacity = Math.sin(u * Math.PI) * this.smoothedFillIntensity * 0.92;
      r.ringMat.opacity = Math.max(0, ringOpacity);
      r.ringMat.color.copy(targets.phase === "spread-tight" ? this.colorEmerald : this.colorGold);

      const coreScale = Math.max(0.01, (1 - u * 1.15) * (targets.phase === "sweep-burst" ? 1.45 : 0.95));
      r.coreMesh.scale.set(coreScale, coreScale, coreScale);
      r.coreMesh.rotation.y = elapsedSec * 3.8 + i;
      r.coreMesh.rotation.x = elapsedSec * 2.4 + i;
      r.coreMat.opacity = Math.max(0, (1 - u) * this.smoothedFillIntensity * 0.95);
      r.coreMat.color.copy(targets.phase === "spread-tight" ? this.colorCyan : this.colorGold);
    }

    // 5. Kill-Switch Circuit-Breaker Glass Shield smooth vertical slam & clamp
    if (this.smoothedShieldDrop > 0.015) {
      this.killShieldGroup.visible = true;
      const easeOut = 1 - Math.pow(1 - this.smoothedShieldDrop, 3);
      this.killShieldGroup.position.y = THREE.MathUtils.lerp(4.4, 0.04, easeOut);
      this.killShieldGroup.scale.y = Math.max(0.05, easeOut);
      const pulse = 0.85 + 0.15 * Math.sin(elapsedSec * 9.5);
      this.killShieldMat.opacity = 0.44 * easeOut * pulse;
      this.killRailGlowMat.opacity = 0.92 * easeOut;
    } else {
      this.killShieldGroup.visible = false;
    }

    // 6. Counter-Rotating FPGA Sub-Microsecond Halo
    this.fpgaHaloOuter.rotation.y = elapsedSec * 0.72 * targets.fpgaHaloSpeed;
    this.fpgaHaloInner.rotation.y = -elapsedSec * 1.18 * targets.fpgaHaloSpeed;
    this.fpgaHaloInner.rotation.z = Math.sin(elapsedSec * 1.4) * 0.08;
    this.statorHaloGroup.rotation.y = -elapsedSec * 0.95 * targets.fpgaHaloSpeed;
    this.fpgaHaloMat.opacity =
      targets.phase === "sweep-burst"
        ? 0.92
        : 0.74 + 0.14 * Math.sin(elapsedSec * 4.0);

    // 7. Emerald Tight-Spread Verification Crown
    const crownTarget = targets.spreadCrownActive ? 1.0 : 0.0;
    this.smoothedCrownMix += (crownTarget - this.smoothedCrownMix) * smoothAlpha;
    if (this.smoothedCrownMix > 0.02) {
      this.spreadCrownGroup.visible = true;
      this.spreadCrownMat.opacity =
        this.smoothedCrownMix * (0.68 + 0.18 * Math.sin(elapsedSec * 5.2));
      this.spreadCrownGroup.position.y = Math.sin(elapsedSec * 2.4) * 0.045;
    } else {
      this.spreadCrownGroup.visible = false;
    }
  }
}
