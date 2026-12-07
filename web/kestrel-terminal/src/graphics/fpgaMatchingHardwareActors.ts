import * as THREE from "three";
import type { TradingChoreographyTargets } from "../engines/tradingActivityDirector";
import { DisposableRegistry, normalizeWorldBoxUVs } from "./canyonPmremAndPbr";

export interface FpgaHardwareSharedMaterials {
  readonly obsidianMat: THREE.MeshStandardMaterial;
  readonly titaniumMat: THREE.MeshStandardMaterial;
  readonly goldMat: THREE.MeshStandardMaterial;
  readonly carbonMat: THREE.MeshStandardMaterial;
}

export interface OpticalPipeDescriptor {
  readonly curve: THREE.CubicBezierCurve3;
  readonly side: -1 | 1;
  readonly isCancel: boolean;
}

interface PipeShuttleState {
  readonly curve: THREE.CubicBezierCurve3;
  readonly side: -1 | 1;
  readonly isCancel: boolean;
  readonly speedScale: number;
  phase: number;
}

interface CanyonShuttleState {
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

interface IcebergElevatorSpec {
  readonly x: number;
  readonly side: -1 | 1;
  readonly phaseOffset: number;
  readonly maxStroke: number;
}

interface LaserCarriageRig {
  readonly root: THREE.Group;
  readonly gimbal: THREE.Group;
  readonly beamCore: THREE.Mesh;
  readonly beamSheath: THREE.Mesh;
  readonly impactReticle: THREE.Mesh;
  readonly accentMat: THREE.MeshBasicMaterial;
  readonly beamCoreMat: THREE.MeshBasicMaterial;
  readonly beamSheathMat: THREE.MeshBasicMaterial;
  readonly side: -1 | 1;
}

const GANTRY_RAIL_Y = 3.82;
const GANTRY_HALF_SPAN_X = 4.55;
const GANTRY_HALF_SPAN_Z = 3.18;
const ICEBERG_FRONT_Z = 2.68;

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

  // Translucent amber safety-clamp optical glass tint
  ctx.fillStyle = "rgba(245, 158, 11, 0.24)";
  ctx.fillRect(0, 0, 512, 256);

  // Diagonal circuit-breaker hazard stripes top & bottom
  ctx.fillStyle = "rgba(251, 191, 36, 0.68)";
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
  ctx.fillStyle = "rgba(15, 10, 4, 0.72)";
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

function createGantryArchSpanGeometry(): THREE.BufferGeometry {
  const half = GANTRY_HALF_SPAN_X + 0.08;
  const shape = new THREE.Shape();
  shape.moveTo(-half, 0.0);
  shape.quadraticCurveTo(0, 0.24, half, 0.0);
  shape.lineTo(half, 0.16);
  shape.quadraticCurveTo(0, 0.44, -half, 0.16);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.44,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.025,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.22);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.55);
  return geo;
}

function createShuttlePodGeometry(): THREE.BufferGeometry {
  // Aerodynamic institutional photonic shuttle pod aligned nose-forward along +Z
  const pts = [
    new THREE.Vector2(0.004, -0.44),
    new THREE.Vector2(0.044, -0.34),
    new THREE.Vector2(0.082, -0.10),
    new THREE.Vector2(0.092, 0.10),
    new THREE.Vector2(0.068, 0.26),
    new THREE.Vector2(0.026, 0.38),
    new THREE.Vector2(0.003, 0.44),
  ];
  const geo = new THREE.LatheGeometry(pts, 10);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createIcebergCartridgeGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.108, 0.06),
    new THREE.Vector2(0.128, 0.24),
    new THREE.Vector2(0.114, 0.44),
    new THREE.Vector2(0.074, 0.56),
    new THREE.Vector2(0.006, 0.66),
  ];
  const geo = new THREE.LatheGeometry(pts, 8);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Wave 21C Context-Authentic Non-Human Interactive Hardware for Kestrel HFT Liquidity Canyon:
 * 1) Articulated Overhead FPGA Optical-Matching Cross-Bridge Gantry spanning the mid-price
 *    canyon spread with Dual Synchronized Laser Order-Sweep Carriages gliding along the price
 *    axis and firing golden sweep-burst fill shock rings whenever Bid meets Ask
 * 2) Autonomous Bid/Ask Optical-Fiber Liquidity Shuttles (batched InstancedMesh for 60 FPS SW!)
 *    darting smoothly down the 8 CME Aurora SerDes optical pipes and streaking across the canyon
 *    straight into the central optical matching crucible
 * 3) Hydraulic Iceberg-Reload Elevators (6 batched foreground vertical lift pistons + pulsing
 *    cyan Iceberg-core cartridges + 2 inner canyon lift collars) actively reloading resting depth
 * 4) Gantry-deployed Translucent Amber Kill-Switch Clamp Shield, Counter-Rotating FPGA
 *    Sub-Microsecond Halos, and Emerald Tight-Spread Verification Crown
 *
 * ZERO human figures. ZERO PointLights. ZERO per-frame heap allocations. Batched <= 45 draws.
 */
export class FpgaMatchingHardwareActors {
  public readonly root = new THREE.Group();

  // Primary Actor: Overhead Cross-Bridge Gantry + Dual Laser Order-Sweep Carriages
  private readonly gantryBridgeGroup = new THREE.Group();
  private readonly bidCarriage: LaserCarriageRig;
  private readonly askCarriage: LaserCarriageRig;
  private readonly centerPrismCore: THREE.Mesh;
  private readonly centerLockBeam: THREE.Mesh;
  private readonly centerLockBeamMat: THREE.MeshBasicMaterial;
  private readonly gantryAccentMat: THREE.MeshBasicMaterial;

  // Central Optical Matching Crucible
  private readonly crucibleGyroOuter = new THREE.Group();
  private readonly crucibleGyroInner = new THREE.Group();
  private readonly crucibleCoreMesh: THREE.Mesh;
  private readonly crucibleCoreMat: THREE.MeshBasicMaterial;

  // Batched Secondary Actors: Optical-Fiber Pipe Shuttles + Canyon Shuttles (4 InstancedMeshes total!)
  private readonly pipeShuttles: PipeShuttleState[] = [];
  private readonly pipePodInst!: THREE.InstancedMesh;
  private readonly pipeCollarInst!: THREE.InstancedMesh;
  private readonly canyonShuttles: CanyonShuttleState[] = [];
  private readonly canyonPodInst!: THREE.InstancedMesh;
  private readonly canyonWakeInst!: THREE.InstancedMesh;
  private readonly canyonCollarInst!: THREE.InstancedMesh;

  // Batched Hydraulic Iceberg-Reload Elevators (4 animated InstancedMeshes + 4 static!)
  private readonly icebergSpecs: IcebergElevatorSpec[] = [];
  private readonly elevRodInst!: THREE.InstancedMesh;
  private readonly elevGlandInst!: THREE.InstancedMesh;
  private readonly elevCrystalInst!: THREE.InstancedMesh;
  private readonly elevCrystalMat!: THREE.MeshStandardMaterial;
  private readonly elevHaloInst!: THREE.InstancedMesh;
  private readonly elevHaloMat!: THREE.MeshBasicMaterial;
  private readonly innerIcebergCollars: THREE.Mesh[] = [];

  // Golden Trade-Fill Execution Shock Rings
  private readonly shockRings: FillShockRingActor[] = [];

  // Kill-Switch Clamp Shield, FPGA Halos, Tight-Spread Verification Crown
  private readonly killShieldGroup = new THREE.Group();
  private readonly killShieldMat: THREE.MeshBasicMaterial;
  private readonly killRailGlowMat: THREE.MeshBasicMaterial;
  private readonly fpgaHaloOuter = new THREE.Group();
  private readonly fpgaHaloInner = new THREE.Group();
  private readonly statorHaloGroup = new THREE.Group();
  private readonly fpgaHaloMat: THREE.MeshBasicMaterial;
  private readonly spreadCrownGroup = new THREE.Group();
  private readonly spreadCrownMat: THREE.MeshBasicMaterial;

  // Smoothed continuous animation state (zero heap allocations in update)
  private smoothedSweepX = 1.55;
  private smoothedGantryZ = 0;
  private smoothedLaserIntensity = 0.72;
  private smoothedLiftGain = 0.72;
  private smoothedShieldDrop = 0;
  private smoothedCrownMix = 0;
  private smoothedFillIntensity = 0.56;
  private sweepPhase = 0;
  private icebergClock = 0;

  // Pre-allocated scratch math & colors
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpTan = new THREE.Vector3();
  private readonly tmpLook = new THREE.Vector3();
  private readonly tmpDummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();
  private readonly curAccentColor = new THREE.Color(0x22d3ee);
  private readonly targetAccentColor = new THREE.Color(0x22d3ee);
  private readonly bidBeamColor = new THREE.Color(0x34d399);
  private readonly askBeamColor = new THREE.Color(0xfb7185);
  private readonly colorEmerald = new THREE.Color(0x34d399);
  private readonly colorCrimson = new THREE.Color(0xfb7185);
  private readonly colorGold = new THREE.Color(0xfbbf24);
  private readonly colorAmber = new THREE.Color(0xf59e0b);
  private readonly colorCyan = new THREE.Color(0x22d3ee);
  private readonly colorCancelTeal = new THREE.Color(0x2dd4bf);
  private readonly colorWhiteGold = new THREE.Color(0xfef08a);

  public constructor(
    scene: THREE.Scene,
    registry: DisposableRegistry,
    shared: FpgaHardwareSharedMaterials,
    opticalPipes: readonly OpticalPipeDescriptor[]
  ) {
    this.root.name = "KestrelFpgaMatchingHardwareActors";
    this.root.userData.isHeroPart = true;
    scene.add(this.root);

    this.gantryAccentMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    this.centerLockBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.crucibleCoreMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.94,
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

    // 1. Overhead FPGA Optical-Matching Cross-Bridge Gantry & Dual Laser Order-Sweep Carriages
    const gantryParts = this.buildOverheadGantryAndLaserCarriages(shared);
    this.bidCarriage = gantryParts.bidCarriage;
    this.askCarriage = gantryParts.askCarriage;
    this.centerPrismCore = gantryParts.centerPrismCore;
    this.centerLockBeam = gantryParts.centerLockBeam;

    // 2. Central Mid-Price Optical Matching Crucible atop Disruptor Stator
    this.crucibleCoreMesh = this.buildCentralOpticalCrucible(shared);

    // 3. Autonomous Bid/Ask Optical-Fiber Liquidity Shuttles (InstancedMesh batched) & Fill Shock Rings
    const shuttleBatches = this.buildOpticalShuttlesAndShockRings(shared, opticalPipes);
    this.pipePodInst = shuttleBatches.pipePodInst;
    this.pipeCollarInst = shuttleBatches.pipeCollarInst;
    this.canyonPodInst = shuttleBatches.canyonPodInst;
    this.canyonWakeInst = shuttleBatches.canyonWakeInst;
    this.canyonCollarInst = shuttleBatches.canyonCollarInst;

    // 4. Hydraulic Iceberg-Reload Elevators (InstancedMesh batched)
    const elevBatches = this.buildHydraulicIcebergElevators(shared);
    this.elevRodInst = elevBatches.elevRodInst;
    this.elevGlandInst = elevBatches.elevGlandInst;
    this.elevCrystalInst = elevBatches.elevCrystalInst;
    this.elevCrystalMat = elevBatches.elevCrystalMat;
    this.elevHaloInst = elevBatches.elevHaloInst;
    this.elevHaloMat = elevBatches.elevHaloMat;

    // 5. Gantry-deployed Kill-Switch Clamp Shield, FPGA Halos & Tight-Spread Crown
    this.buildKillSwitchShieldAndHalos(shared);
  }

  private buildOverheadGantryAndLaserCarriages(shared: FpgaHardwareSharedMaterials): {
    bidCarriage: LaserCarriageRig;
    askCarriage: LaserCarriageRig;
    centerPrismCore: THREE.Mesh;
    centerLockBeam: THREE.Mesh;
  } {
    const frameGroup = new THREE.Group();
    frameGroup.name = "OverheadFpgaGantryFrame";
    this.root.add(frameGroup);

    // Batched Quad-Pylon Portal Frame bolted solidly onto front & rear LULD titanium rails
    const shoeGeo = new THREE.BoxGeometry(0.46, 0.16, 0.48);
    normalizeWorldBoxUVs(shoeGeo, 0.65);
    const stanchionGeo = new THREE.BoxGeometry(0.22, GANTRY_RAIL_Y - 0.12, 0.24);
    normalizeWorldBoxUVs(stanchionGeo, 0.55);
    const bandGeo = new THREE.BoxGeometry(0.28, 0.085, 0.30);
    const capGeo = new THREE.BoxGeometry(0.34, 0.14, 0.34);

    const shoeInst = new THREE.InstancedMesh(shoeGeo, shared.titaniumMat, 4);
    const stanchionInst = new THREE.InstancedMesh(stanchionGeo, shared.obsidianMat, 4);
    const bandInst = new THREE.InstancedMesh(bandGeo, shared.goldMat, 4);
    const capInst = new THREE.InstancedMesh(capGeo, shared.goldMat, 4);
    shoeInst.receiveShadow = true;
    stanchionInst.castShadow = true;
    stanchionInst.receiveShadow = true;

    const patchPodGeo = new THREE.BoxGeometry(0.40, 0.24, 0.30);
    const patchPodInst = new THREE.InstancedMesh(patchPodGeo, shared.obsidianMat, 2);
    const patchLedGeo = new THREE.BoxGeometry(0.28, 0.04, 0.036);
    const patchLedInst = new THREE.InstancedMesh(patchLedGeo, this.gantryAccentMat, 2);

    const longBeamGeo = new THREE.BoxGeometry(0.18, 0.18, GANTRY_HALF_SPAN_Z * 2 + 0.24);
    normalizeWorldBoxUVs(longBeamGeo, 0.55);
    const longBeamInst = new THREE.InstancedMesh(longBeamGeo, shared.carbonMat, 2);
    const longShaftGeo = new THREE.CylinderGeometry(0.036, 0.036, GANTRY_HALF_SPAN_Z * 2, 8);
    longShaftGeo.rotateX(Math.PI / 2);
    const longShaftInst = new THREE.InstancedMesh(longShaftGeo, shared.goldMat, 2);
    const longGlowGeo = new THREE.BoxGeometry(0.028, 0.034, GANTRY_HALF_SPAN_Z * 2 - 0.35);
    const longGlowInst = new THREE.InstancedMesh(longGlowGeo, this.gantryAccentMat, 2);

    let pIdx = 0;
    let fIdx = 0;
    let sideIdx = 0;
    for (const sx of [-GANTRY_HALF_SPAN_X, GANTRY_HALF_SPAN_X]) {
      for (const sz of [-GANTRY_HALF_SPAN_Z, GANTRY_HALF_SPAN_Z]) {
        this.tmpDummy.rotation.set(0, 0, 0);
        this.tmpDummy.scale.set(1, 1, 1);

        this.tmpDummy.position.set(sx, 0.16, sz);
        this.tmpDummy.updateMatrix();
        shoeInst.setMatrixAt(pIdx, this.tmpDummy.matrix);

        this.tmpDummy.position.set(sx, 0.14 + (GANTRY_RAIL_Y - 0.12) * 0.5, sz);
        this.tmpDummy.updateMatrix();
        stanchionInst.setMatrixAt(pIdx, this.tmpDummy.matrix);

        this.tmpDummy.position.set(sx, 1.85, sz);
        this.tmpDummy.updateMatrix();
        bandInst.setMatrixAt(pIdx, this.tmpDummy.matrix);

        this.tmpDummy.position.set(sx, GANTRY_RAIL_Y + 0.02, sz);
        this.tmpDummy.updateMatrix();
        capInst.setMatrixAt(pIdx, this.tmpDummy.matrix);
        pIdx++;

        if (sz > 0) {
          this.tmpDummy.position.set(sx, 0.22, sz + 0.32);
          this.tmpDummy.updateMatrix();
          patchPodInst.setMatrixAt(fIdx, this.tmpDummy.matrix);

          this.tmpDummy.position.set(sx, 0.26, sz + 0.48);
          this.tmpDummy.updateMatrix();
          patchLedInst.setMatrixAt(fIdx, this.tmpDummy.matrix);
          fIdx++;
        }
      }

      this.tmpDummy.position.set(sx, GANTRY_RAIL_Y + 0.04, 0);
      this.tmpDummy.updateMatrix();
      longBeamInst.setMatrixAt(sideIdx, this.tmpDummy.matrix);

      this.tmpDummy.position.set(sx - Math.sign(sx) * 0.13, GANTRY_RAIL_Y - 0.02, 0);
      this.tmpDummy.updateMatrix();
      longShaftInst.setMatrixAt(sideIdx, this.tmpDummy.matrix);

      this.tmpDummy.position.set(sx - Math.sign(sx) * 0.10, GANTRY_RAIL_Y + 0.07, 0);
      this.tmpDummy.updateMatrix();
      longGlowInst.setMatrixAt(sideIdx, this.tmpDummy.matrix);
      sideIdx++;
    }

    for (const im of [
      shoeInst,
      stanchionInst,
      bandInst,
      capInst,
      patchPodInst,
      patchLedInst,
      longBeamInst,
      longShaftInst,
      longGlowInst,
    ]) {
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      frameGroup.add(im);
    }

    // Mobile Articulated Overhead Cross-Bridge Gantry Truss spanning X price axis
    this.gantryBridgeGroup.name = "CrossBridgeGantryTruss";
    this.gantryBridgeGroup.position.set(0, GANTRY_RAIL_Y, 0);
    this.root.add(this.gantryBridgeGroup);

    // Cambered Obsidian-Carbon Main Overhead Arch Truss
    const archSpanGeo = createGantryArchSpanGeometry();
    const archSpanMesh = new THREE.Mesh(archSpanGeo, shared.obsidianMat);
    archSpanMesh.position.set(0, 0.08, 0);
    archSpanMesh.castShadow = true;
    archSpanMesh.receiveShadow = true;
    this.gantryBridgeGroup.add(archSpanMesh);

    // Batched End-Truck Roller Bogies + Gold Bearing Collars
    const bogieGeo = new THREE.BoxGeometry(0.46, 0.32, 0.88);
    normalizeWorldBoxUVs(bogieGeo, 0.65);
    const bogieInst = new THREE.InstancedMesh(bogieGeo, shared.titaniumMat, 2);
    const rollerCollarGeo = new THREE.CylinderGeometry(0.068, 0.068, 0.18, 8);
    rollerCollarGeo.rotateX(Math.PI / 2);
    const rollerInst = new THREE.InstancedMesh(rollerCollarGeo, shared.goldMat, 4);

    let bIdx = 0;
    let rIdx = 0;
    for (const bx of [-GANTRY_HALF_SPAN_X, GANTRY_HALF_SPAN_X]) {
      this.tmpDummy.position.set(bx, 0.02, 0);
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      bogieInst.setMatrixAt(bIdx++, this.tmpDummy.matrix);

      for (const rz of [-0.30, 0.30]) {
        this.tmpDummy.position.set(bx - Math.sign(bx) * 0.13, -0.02, rz);
        this.tmpDummy.updateMatrix();
        rollerInst.setMatrixAt(rIdx++, this.tmpDummy.matrix);
      }
    }
    bogieInst.instanceMatrix.needsUpdate = true;
    rollerInst.instanceMatrix.needsUpdate = true;
    this.gantryBridgeGroup.add(bogieInst, rollerInst);

    // Twin Precision Champagne-Gold Linear Price-Axis Guideway Shafts (batched 2 instances)
    const xShaftGeo = new THREE.CylinderGeometry(0.044, 0.044, GANTRY_HALF_SPAN_X * 2 - 0.18, 10);
    xShaftGeo.rotateZ(Math.PI / 2);
    const xShaftInst = new THREE.InstancedMesh(xShaftGeo, shared.goldMat, 2);
    this.tmpDummy.position.set(0, -0.10, 0.22);
    this.tmpDummy.updateMatrix();
    xShaftInst.setMatrixAt(0, this.tmpDummy.matrix);
    this.tmpDummy.position.set(0, -0.10, -0.22);
    this.tmpDummy.updateMatrix();
    xShaftInst.setMatrixAt(1, this.tmpDummy.matrix);
    xShaftInst.instanceMatrix.needsUpdate = true;
    this.gantryBridgeGroup.add(xShaftInst);

    // Illuminated Linear Optical Encoder Strips (front & back batched)
    const encoderStripGeo = new THREE.BoxGeometry(GANTRY_HALF_SPAN_X * 2 - 0.72, 0.036, 0.024);
    const encoderInst = new THREE.InstancedMesh(encoderStripGeo, this.gantryAccentMat, 2);
    this.tmpDummy.position.set(0, 0.14, 0.245);
    this.tmpDummy.updateMatrix();
    encoderInst.setMatrixAt(0, this.tmpDummy.matrix);
    this.tmpDummy.position.set(0, 0.14, -0.245);
    this.tmpDummy.updateMatrix();
    encoderInst.setMatrixAt(1, this.tmpDummy.matrix);
    encoderInst.instanceMatrix.needsUpdate = true;
    this.gantryBridgeGroup.add(encoderInst);

    // Calibrated Champagne-Gold Price-Tick Vernier Notches matching L3 tower columns
    const tickGeo = new THREE.BoxGeometry(0.036, 0.11, 0.48);
    const tickInst = new THREE.InstancedMesh(tickGeo, shared.goldMat, 12);
    let tIdx = 0;
    for (const sign of [-1, 1] as const) {
      for (let c = 0; c < 6; c++) {
        this.tmpDummy.position.set(sign * (0.68 + c * 0.61), 0.03, 0);
        this.tmpDummy.updateMatrix();
        tickInst.setMatrixAt(tIdx++, this.tmpDummy.matrix);
      }
    }
    tickInst.instanceMatrix.needsUpdate = true;
    this.gantryBridgeGroup.add(tickInst);

    // Central Mid-Price Optical Splitter Prism Pod at X = 0 on bridge
    const splitterHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.68, 0.34, 0.64),
      shared.obsidianMat
    );
    splitterHousing.position.set(0, 0.16, 0);
    this.gantryBridgeGroup.add(splitterHousing);

    const splitterBezel = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.034, 8, 16),
      shared.goldMat
    );
    splitterBezel.rotation.x = Math.PI / 2;
    splitterBezel.position.set(0, -0.02, 0);
    this.gantryBridgeGroup.add(splitterBezel);

    const centerPrismCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.16, 0),
      this.gantryAccentMat
    );
    centerPrismCore.position.set(0, -0.10, 0);
    this.gantryBridgeGroup.add(centerPrismCore);

    // Central Vertical Convergence Photon Beam (bridge -> central matching crucible)
    const lockBeamH = GANTRY_RAIL_Y - 0.48;
    const centerLockBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.125, lockBeamH, 10, 1, true),
      this.centerLockBeamMat
    );
    centerLockBeam.position.set(0, -0.12 - lockBeamH * 0.5, 0);
    this.gantryBridgeGroup.add(centerLockBeam);

    // Dual Synchronized Laser Order-Sweep Carriages (Bid Emerald -X, Ask Crimson +X)
    const sleeveGeo = new THREE.CylinderGeometry(0.072, 0.072, 0.16, 8);
    sleeveGeo.rotateZ(Math.PI / 2);

    const buildLaserCarriage = (side: -1 | 1): LaserCarriageRig => {
      const baseHex = side < 0 ? 0x34d399 : 0xfb7185;
      const accentMat = new THREE.MeshBasicMaterial({ color: baseHex });
      const beamCoreMat = new THREE.MeshBasicMaterial({
        color: baseHex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
      });
      const beamSheathMat = new THREE.MeshBasicMaterial({
        color: baseHex,
        transparent: true,
        opacity: 0.30,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const cGroup = new THREE.Group();
      cGroup.position.set(side * 1.55, -0.10, 0);
      this.gantryBridgeGroup.add(cGroup);

      // Machined Obsidian-Titanium Linear Slider Saddle
      const saddle = new THREE.Mesh(
        new THREE.BoxGeometry(0.58, 0.25, 0.64),
        shared.obsidianMat
      );
      saddle.castShadow = true;
      cGroup.add(saddle);

      const topPlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.058, 0.54),
        shared.titaniumMat
      );
      topPlate.position.set(0, 0.145, 0);
      cGroup.add(topPlate);

      // 4 Batched Champagne-Gold Linear Bearing Sleeves wrapping twin X guide shafts
      const sleeveInst = new THREE.InstancedMesh(sleeveGeo, shared.goldMat, 4);
      let sIdx = 0;
      for (const sx of [-0.25, 0.25]) {
        for (const sz of [-0.22, 0.22]) {
          this.tmpDummy.position.set(sx, 0, sz);
          this.tmpDummy.rotation.set(0, 0, 0);
          this.tmpDummy.scale.set(1, 1, 1);
          this.tmpDummy.updateMatrix();
          sleeveInst.setMatrixAt(sIdx++, this.tmpDummy.matrix);
        }
      }
      sleeveInst.instanceMatrix.needsUpdate = true;
      cGroup.add(sleeveInst);

      // Luminous Side-Chevron Telemetry Strip wrapping saddle front & back
      const chevronBand = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.08, 0.68),
        accentMat
      );
      chevronBand.position.set(0, 0.02, 0);
      cGroup.add(chevronBand);

      // Articulated Servo-Gimbal Optical Emitter Head hanging cleanly beneath saddle
      const gimbal = new THREE.Group();
      gimbal.position.set(0, -0.16, 0);
      cGroup.add(gimbal);

      const barrel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.058, 0.34, 10),
        shared.obsidianMat
      );
      barrel.position.set(0, -0.18, 0);
      gimbal.add(barrel);

      const lensRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.068, 0.017, 6, 14),
        shared.goldMat
      );
      lensRing.rotation.x = Math.PI / 2;
      lensRing.position.set(0, -0.35, 0);
      gimbal.add(lensRing);

      const emitterTip = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), accentMat);
      emitterTip.position.set(0, -0.36, 0);
      gimbal.add(emitterTip);

      // Coherent Laser Beam Filament + Translucent Optical Sheath (unit height pivoted at top y = 0!)
      const coreGeo = new THREE.CylinderGeometry(0.022, 0.028, 1.0, 8);
      coreGeo.translate(0, -0.5, 0);
      const beamCore = new THREE.Mesh(coreGeo, beamCoreMat);
      beamCore.position.set(0, -0.36, 0);
      gimbal.add(beamCore);

      const sheathGeo = new THREE.CylinderGeometry(0.052, 0.135, 1.0, 10, 1, true);
      sheathGeo.translate(0, -0.5, 0);
      const beamSheath = new THREE.Mesh(sheathGeo, beamSheathMat);
      beamSheath.position.set(0, -0.36, 0);
      gimbal.add(beamSheath);

      // Crisp Glowing Laser Target Reticle Ring projected onto impact zone
      const reticleGeo = new THREE.TorusGeometry(0.26, 0.024, 6, 20);
      reticleGeo.rotateX(Math.PI / 2);
      const impactReticle = new THREE.Mesh(reticleGeo, beamCoreMat);
      impactReticle.position.set(side * 0.4, 0.32, 0);
      this.root.add(impactReticle);

      return {
        root: cGroup,
        gimbal,
        beamCore,
        beamSheath,
        impactReticle,
        accentMat,
        beamCoreMat,
        beamSheathMat,
        side,
      };
    };

    const bidCarriage = buildLaserCarriage(-1);
    const askCarriage = buildLaserCarriage(1);

    return { bidCarriage, askCarriage, centerPrismCore, centerLockBeam };
  }

  private buildCentralOpticalCrucible(shared: FpgaHardwareSharedMaterials): THREE.Mesh {
    const crucibleGroup = new THREE.Group();
    crucibleGroup.name = "CentralOpticalMatchingCrucible";
    crucibleGroup.position.set(0, 0.09, 0);
    this.root.add(crucibleGroup);

    // 6 Batched Radial Obsidian-and-Gold Optical Focusing Vanes seated cleanly on Disruptor Stator
    const vaneGeo = new THREE.BoxGeometry(0.14, 0.16, 0.44);
    const tipGeo = new THREE.BoxGeometry(0.08, 0.10, 0.10);
    const vaneInst = new THREE.InstancedMesh(vaneGeo, shared.obsidianMat, 6);
    const tipInst = new THREE.InstancedMesh(tipGeo, shared.goldMat, 6);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      this.tmpDummy.rotation.set(0, a, 0);
      this.tmpDummy.scale.set(1, 1, 1);

      this.tmpDummy.position.set(Math.sin(a) * 0.88, 0.08, Math.cos(a) * 0.88);
      this.tmpDummy.updateMatrix();
      vaneInst.setMatrixAt(i, this.tmpDummy.matrix);

      this.tmpDummy.position.set(Math.sin(a) * 0.64, 0.11, Math.cos(a) * 0.64);
      this.tmpDummy.updateMatrix();
      tipInst.setMatrixAt(i, this.tmpDummy.matrix);
    }
    vaneInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;
    crucibleGroup.add(vaneInst, tipInst);

    // Counter-Rotating Precision Gyroscope Rings framing the levitating Optical Prism Core
    this.crucibleGyroOuter.position.set(0, 0.36, 0);
    crucibleGroup.add(this.crucibleGyroOuter);
    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.58, 0.030, 8, 24),
      shared.goldMat
    );
    outerRing.rotation.x = Math.PI / 2;
    this.crucibleGyroOuter.add(outerRing);

    this.crucibleGyroInner.position.set(0, 0.36, 0);
    crucibleGroup.add(this.crucibleGyroInner);
    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.42, 0.024, 8, 20),
      shared.titaniumMat
    );
    innerRing.rotation.x = Math.PI * 0.35;
    this.crucibleGyroInner.add(innerRing);

    const coreMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      this.crucibleCoreMat
    );
    coreMesh.position.set(0, 0.36, 0);
    crucibleGroup.add(coreMesh);

    return coreMesh;
  }

  private buildOpticalShuttlesAndShockRings(
    shared: FpgaHardwareSharedMaterials,
    opticalPipes: readonly OpticalPipeDescriptor[]
  ): {
    pipePodInst: THREE.InstancedMesh;
    pipeCollarInst: THREE.InstancedMesh;
    canyonPodInst: THREE.InstancedMesh;
    canyonWakeInst: THREE.InstancedMesh;
    canyonCollarInst: THREE.InstancedMesh;
  } {
    const shuttleRoot = new THREE.Group();
    shuttleRoot.name = "AutonomousOpticalLiquidityShuttles";
    this.root.add(shuttleRoot);

    const podGeo = createShuttlePodGeometry();
    const collarGeo = new THREE.BoxGeometry(0.32, 0.024, 0.14);
    const wakeGeo = new THREE.CylinderGeometry(0.012, 0.064, 0.78, 8);
    wakeGeo.rotateX(Math.PI / 2);
    wakeGeo.translate(0, 0, -0.58);

    // Luminous white base material tinted per-instance via setColorAt() -> vibrant Emerald/Crimson/Gold!
    const podGlowMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const wakeGlowMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });

    // A. 16 Pipe-Riding Autonomous Optical-Fiber Shuttles (2 per CME Aurora SerDes pipe -> ONLY 2 draws!)
    for (let pIdx = 0; pIdx < opticalPipes.length; pIdx++) {
      const pipe = opticalPipes[pIdx];
      for (let slot = 0; slot < 2; slot++) {
        this.pipeShuttles.push({
          curve: pipe.curve,
          side: pipe.side,
          isCancel: pipe.isCancel,
          speedScale: 0.88 + ((pIdx + slot) % 3) * 0.12,
          phase: (slot * 0.5 + pIdx * 0.13) % 1.0,
        });
      }
    }

    const pipeCount = Math.max(1, this.pipeShuttles.length);
    const pipePodInst = new THREE.InstancedMesh(podGeo, podGlowMat, pipeCount);
    const pipeCollarInst = new THREE.InstancedMesh(collarGeo, shared.goldMat, pipeCount);
    pipePodInst.frustumCulled = false;
    pipeCollarInst.frustumCulled = false;
    for (let i = 0; i < pipeCount; i++) {
      pipePodInst.setColorAt(i, this.colorCyan);
    }
    shuttleRoot.add(pipePodInst, pipeCollarInst);

    // B. 20 Canyon-Crossing Matching Shuttles (10 Bid Emerald + 10 Ask Crimson -> ONLY 3 draws!)
    const laneCountPerSide = 10;
    for (const side of [-1, 1] as const) {
      for (let i = 0; i < laneCountPerSide; i++) {
        this.canyonShuttles.push({
          side,
          baseZ: -1.92 + ((i * 0.44) % 3.84),
          baseY: 0.90 + ((i * 0.47) % 1.72),
          startX: side * (2.75 + (i % 3) * 0.58),
          speedScale: 0.84 + (i % 4) * 0.14,
          phase: i / laneCountPerSide + (side > 0 ? 0.05 : 0),
        });
      }
    }

    const canyonCount = this.canyonShuttles.length;
    const canyonPodInst = new THREE.InstancedMesh(podGeo, podGlowMat, canyonCount);
    const canyonWakeInst = new THREE.InstancedMesh(wakeGeo, wakeGlowMat, canyonCount);
    const canyonCollarInst = new THREE.InstancedMesh(collarGeo, shared.goldMat, canyonCount);
    canyonPodInst.frustumCulled = false;
    canyonWakeInst.frustumCulled = false;
    canyonCollarInst.frustumCulled = false;
    for (let i = 0; i < canyonCount; i++) {
      const initCol = this.canyonShuttles[i].side < 0 ? this.colorEmerald : this.colorCrimson;
      canyonPodInst.setColorAt(i, initCol);
      canyonWakeInst.setColorAt(i, initCol);
    }
    shuttleRoot.add(canyonPodInst, canyonWakeInst, canyonCollarInst);

    // C. Golden Trade-Fill Execution Shock Rings erupting along central mid-price canyon spine (X = 0)
    const horizRingGeo = new THREE.TorusGeometry(0.58, 0.040, 8, 28);
    horizRingGeo.rotateX(Math.PI / 2);
    const faceRingGeo = new THREE.TorusGeometry(0.54, 0.038, 8, 28);
    const coreGeo = new THREE.OctahedronGeometry(0.18, 0);

    const ringCount = 8;
    for (let i = 0; i < ringCount; i++) {
      const z = -1.85 + (i / (ringCount - 1)) * 3.7;
      const y = 0.96 + ((i * 0.61) % 1.60);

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
        ringMesh.rotation.x = -0.34;
      }
      shuttleRoot.add(ringMesh);

      const coreMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
      });
      const coreMesh = new THREE.Mesh(coreGeo, coreMat);
      coreMesh.position.set(0, y, z);
      shuttleRoot.add(coreMesh);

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

    return { pipePodInst, pipeCollarInst, canyonPodInst, canyonWakeInst, canyonCollarInst };
  }

  private buildHydraulicIcebergElevators(shared: FpgaHardwareSharedMaterials): {
    elevRodInst: THREE.InstancedMesh;
    elevGlandInst: THREE.InstancedMesh;
    elevCrystalInst: THREE.InstancedMesh;
    elevCrystalMat: THREE.MeshStandardMaterial;
    elevHaloInst: THREE.InstancedMesh;
    elevHaloMat: THREE.MeshBasicMaterial;
  } {
    const elevRoot = new THREE.Group();
    elevRoot.name = "HydraulicIcebergReloadElevators";
    this.root.add(elevRoot);

    // 6 Precision Hydraulic Iceberg-Reload Elevators seated cleanly in front slot z = +2.68
    const specs: IcebergElevatorSpec[] = [
      { x: -3.72, side: -1, phaseOffset: 0.0, maxStroke: 0.78 },
      { x: -2.50, side: -1, phaseOffset: 0.19, maxStroke: 0.86 },
      { x: -1.28, side: -1, phaseOffset: 0.38, maxStroke: 0.94 },
      { x: 1.28, side: 1, phaseOffset: 0.57, maxStroke: 0.94 },
      { x: 2.50, side: 1, phaseOffset: 0.76, maxStroke: 0.86 },
      { x: 3.72, side: 1, phaseOffset: 0.95, maxStroke: 0.78 },
    ];
    this.icebergSpecs.push(...specs);
    const n = specs.length;

    // Static Batched Elevator Cages (4 InstancedMeshes total instead of 36!)
    const wellInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.22, 0.26, 0.14, 8),
      shared.titaniumMat,
      n
    );
    const guideInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.018, 0.018, 1.34, 6),
      shared.titaniumMat,
      n * 2
    );
    const crownInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.36, 0.075, 0.14),
      shared.obsidianMat,
      n
    );
    const crownCapInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.24, 0.030, 0.155),
      shared.goldMat,
      n
    );

    let gIdx = 0;
    for (let i = 0; i < n; i++) {
      const bx = specs[i].x;
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(1, 1, 1);

      this.tmpDummy.position.set(bx, 0.15, ICEBERG_FRONT_Z);
      this.tmpDummy.updateMatrix();
      wellInst.setMatrixAt(i, this.tmpDummy.matrix);

      this.tmpDummy.position.set(bx, 1.50, ICEBERG_FRONT_Z);
      this.tmpDummy.updateMatrix();
      crownInst.setMatrixAt(i, this.tmpDummy.matrix);

      this.tmpDummy.position.set(bx, 1.54, ICEBERG_FRONT_Z);
      this.tmpDummy.updateMatrix();
      crownCapInst.setMatrixAt(i, this.tmpDummy.matrix);

      for (const rx of [-0.15, 0.15]) {
        this.tmpDummy.position.set(bx + rx, 0.82, ICEBERG_FRONT_Z);
        this.tmpDummy.updateMatrix();
        guideInst.setMatrixAt(gIdx++, this.tmpDummy.matrix);
      }
    }
    for (const im of [wellInst, guideInst, crownInst, crownCapInst]) {
      im.instanceMatrix.needsUpdate = true;
      im.frustumCulled = false;
      elevRoot.add(im);
    }

    // Animated Batched Piston Rams, Gland Collars, Pulsing Cyan Iceberg Cartridges & Halos (4 draws!)
    const rodGeo = new THREE.CylinderGeometry(0.052, 0.064, 1.0, 8);
    rodGeo.translate(0, 0.5, 0);
    const elevRodInst = new THREE.InstancedMesh(rodGeo, shared.goldMat, n);
    const elevGlandInst = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.115, 0.13, 0.09, 8),
      shared.obsidianMat,
      n
    );
    const elevCrystalMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: new THREE.Color(0x22d3ee),
      emissiveIntensity: 1.05,
      roughness: 0.18,
      metalness: 0.22,
    });
    const elevCrystalInst = new THREE.InstancedMesh(
      createIcebergCartridgeGeometry(),
      elevCrystalMat,
      n
    );
    const elevHaloMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.86,
      depthWrite: false,
    });
    const ringGeo = new THREE.TorusGeometry(0.168, 0.022, 6, 16);
    ringGeo.rotateX(Math.PI / 2);
    const elevHaloInst = new THREE.InstancedMesh(ringGeo, elevHaloMat, n);

    for (const im of [elevRodInst, elevGlandInst, elevCrystalInst, elevHaloInst]) {
      im.frustumCulled = false;
      elevRoot.add(im);
    }

    // 2 Inner Canyon Iceberg Core Pulsing Hydraulic Lift Collars at col=0 (visible in Overview & X-Ray)
    const innerCollarGeo = new THREE.TorusGeometry(0.32, 0.028, 6, 18);
    innerCollarGeo.rotateX(Math.PI / 2);
    for (const sx of [-1.28, 1.28]) {
      const collar = new THREE.Mesh(innerCollarGeo, this.gantryAccentMat);
      collar.position.set(sx, 0.36, -0.68);
      elevRoot.add(collar);
      this.innerIcebergCollars.push(collar);
    }

    return {
      elevRodInst,
      elevGlandInst,
      elevCrystalInst,
      elevCrystalMat,
      elevHaloInst,
      elevHaloMat,
    };
  }

  private buildKillSwitchShieldAndHalos(shared: FpgaHardwareSharedMaterials): void {
    // 1. Translucent Amber Kill-Switch Optical Clamp Shield dropping from Overhead Gantry across spread
    this.killShieldGroup.position.set(0, 4.4, 0);
    this.killShieldGroup.visible = false;
    this.root.add(this.killShieldGroup);

    const frontGateMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.25, 2.95), this.killShieldMat);
    frontGateMesh.position.set(0, 1.62, 1.35);
    this.killShieldGroup.add(frontGateMesh);

    const glassGeo = new THREE.PlaneGeometry(5.55, 3.05);
    glassGeo.rotateY(Math.PI / 2);
    const glassMesh = new THREE.Mesh(glassGeo, this.killShieldMat);
    glassMesh.position.set(0, 1.62, 0);
    this.killShieldGroup.add(glassMesh);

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

    const postGeo = new THREE.CylinderGeometry(0.068, 0.082, 3.16, 10);
    const postInst = new THREE.InstancedMesh(postGeo, shared.obsidianMat, 4);
    const postCoords: ReadonlyArray<[number, number]> = [
      [0, 2.86],
      [0, -2.86],
      [-1.14, 1.35],
      [1.14, 1.35],
    ];
    for (let i = 0; i < postCoords.length; i++) {
      this.tmpDummy.position.set(postCoords[i][0], 1.64, postCoords[i][1]);
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      postInst.setMatrixAt(i, this.tmpDummy.matrix);
    }
    postInst.instanceMatrix.needsUpdate = true;
    this.killShieldGroup.add(postInst);

    // 2. FPGA Sub-Microsecond Halo orbiting rear Alveo FPGA Die (0, 4.28, -4.5)
    const fpgaAnchor = new THREE.Group();
    fpgaAnchor.position.set(0, 4.28, -4.5);
    this.root.add(fpgaAnchor);
    fpgaAnchor.add(this.fpgaHaloOuter, this.fpgaHaloInner);

    for (let s = 0; s < 4; s++) {
      const seg = new THREE.Mesh(
        new THREE.TorusGeometry(1.78, 0.042, 6, 18, Math.PI * 0.34),
        this.fpgaHaloMat
      );
      seg.rotation.x = Math.PI / 2;
      seg.rotation.z = (s * Math.PI) / 2;
      this.fpgaHaloOuter.add(seg);
    }

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.42, 0.026, 6, 32),
      this.fpgaHaloMat
    );
    innerRing.rotation.x = Math.PI / 2;
    this.fpgaHaloInner.add(innerRing);

    const beadInst = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.095, 0), shared.goldMat, 6);
    for (let b = 0; b < 6; b++) {
      const a = (b / 6) * Math.PI * 2;
      this.tmpDummy.position.set(Math.cos(a) * 1.42, 0, Math.sin(a) * 1.42);
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      beadInst.setMatrixAt(b, this.tmpDummy.matrix);
    }
    beadInst.instanceMatrix.needsUpdate = true;
    this.fpgaHaloInner.add(beadInst);

    // Synchronized mini FPGA halo encircling central Disruptor Stator (0, 0.24, 0)
    this.statorHaloGroup.position.set(0, 0.24, 0);
    this.root.add(this.statorHaloGroup);
    for (let s = 0; s < 3; s++) {
      const arc = new THREE.Mesh(
        new THREE.TorusGeometry(1.16, 0.028, 6, 16, Math.PI * 0.45),
        this.fpgaHaloMat
      );
      arc.rotation.x = Math.PI / 2;
      arc.rotation.z = (s * Math.PI * 2) / 3;
      this.statorHaloGroup.add(arc);
    }

    // 3. Emerald Tight-Spread Verification Crown illuminating canyon spine & crucible in Phase 4
    this.spreadCrownGroup.visible = false;
    this.root.add(this.spreadCrownGroup);

    for (let i = 0; i < 3; i++) {
      const arch = new THREE.Mesh(
        new THREE.TorusGeometry(1.26, 0.036, 6, 24, Math.PI),
        this.spreadCrownMat
      );
      arch.position.set(0, 1.95, -1.7 + i * 1.7);
      this.spreadCrownGroup.add(arch);
    }

    const spineBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 5.4, 8),
      this.spreadCrownMat
    );
    spineBeam.rotation.x = Math.PI / 2;
    spineBeam.position.set(0, 3.22, 0);
    this.spreadCrownGroup.add(spineBeam);

    const crucibleCrownRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.48, 0.030, 6, 30),
      this.spreadCrownMat
    );
    crucibleCrownRing.rotation.x = Math.PI / 2;
    crucibleCrownRing.position.set(0, 0.30, 0);
    this.spreadCrownGroup.add(crucibleCrownRing);
  }

  public update(
    dt: number,
    elapsedSec: number,
    targets: TradingChoreographyTargets,
    daylightMix: number
  ): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    const smoothAlpha = safeDt > 0 ? 1 - Math.exp(-7.0 * safeDt) : 1;
    const hw = targets.hardware;

    // 1. Smoothly transition institutional hardware phase luminescence
    this.targetAccentColor.setHex(targets.accentHex);
    this.curAccentColor.lerp(this.targetAccentColor, smoothAlpha);
    this.gantryAccentMat.color.copy(this.curAccentColor);
    this.fpgaHaloMat.color.copy(this.curAccentColor);
    this.crucibleCoreMat.color.copy(this.curAccentColor);

    // 2. Primary Actor: Articulated Overhead Cross-Bridge Gantry & Dual Laser Order-Sweep Carriages
    this.sweepPhase += safeDt * hw.carriageSweepFreqHz * Math.PI * 2;
    const osc = 0.5 + 0.5 * Math.sin(this.sweepPhase);
    const targetCarriageX = hw.carriageSweepMinX + (hw.carriageSweepMaxX - hw.carriageSweepMinX) * osc;
    this.smoothedSweepX += (targetCarriageX - this.smoothedSweepX) * smoothAlpha;

    const targetGantryZ = Math.sin(elapsedSec * 0.72) * hw.gantryZScanAmp;
    this.smoothedGantryZ += (targetGantryZ - this.smoothedGantryZ) * smoothAlpha;
    this.smoothedLaserIntensity += (hw.laserBeamIntensity - this.smoothedLaserIntensity) * smoothAlpha;

    this.gantryBridgeGroup.position.z = this.smoothedGantryZ;
    this.centerPrismCore.rotation.y = elapsedSec * (1.8 + targets.fpgaHaloSpeed);
    this.centerPrismCore.rotation.x = Math.sin(elapsedSec * 2.1) * 0.28;

    const convergence01 = targets.killSwitchShieldActive
      ? 0.0
      : Math.max(0, Math.min(1, 1.0 - (this.smoothedSweepX - 0.32) / 1.15));

    const emitterWorldY = GANTRY_RAIL_Y - 0.62;
    const daylightDim = daylightMix > 0.5 ? 0.86 : 1.0;

    const updateCarriage = (rig: LaserCarriageRig) => {
      const cx = rig.side * this.smoothedSweepX;
      rig.root.position.x = cx;

      const targetX = targets.killSwitchShieldActive
        ? rig.side * 1.18
        : rig.side * Math.max(0.0, (this.smoothedSweepX - 0.85) * 0.52);
      const targetY = targets.killSwitchShieldActive
        ? 0.55
        : THREE.MathUtils.lerp(
            0.42,
            1.38,
            Math.min(1, Math.max(0, (this.smoothedSweepX - 0.9) / 2.4))
          );

      const dx = targetX - cx;
      const dy = Math.max(0.45, emitterWorldY - targetY);
      const beamLen = Math.hypot(dx, dy);
      const tiltZ = Math.atan2(dx, dy);

      rig.gimbal.rotation.z = tiltZ;
      const thickBoost = 1.0 + convergence01 * 0.48;
      rig.beamCore.scale.set(thickBoost, beamLen, thickBoost);
      rig.beamSheath.scale.set(1.0 + convergence01 * 0.7, beamLen, 1.0 + convergence01 * 0.7);

      rig.impactReticle.position.set(targetX, targetY, this.smoothedGantryZ);
      const retScale = 0.76 + convergence01 * 0.68 + 0.10 * Math.sin(elapsedSec * 9.0);
      rig.impactReticle.scale.set(retScale, retScale, retScale);

      const baseCol = rig.side < 0 ? this.colorEmerald : this.colorCrimson;
      const beamCol = rig.side < 0 ? this.bidBeamColor : this.askBeamColor;
      if (targets.killSwitchShieldActive) {
        beamCol.copy(this.colorAmber);
      } else if (targets.phase === "sweep-burst") {
        beamCol.copy(baseCol).lerp(this.colorGold, 0.35 + convergence01 * 0.65);
      } else if (targets.phase === "spread-tight") {
        beamCol.copy(baseCol).lerp(this.colorCyan, 0.30 + convergence01 * 0.35);
      } else {
        beamCol.copy(baseCol).lerp(this.colorGold, convergence01 * 0.45);
      }

      rig.accentMat.color.copy(beamCol);
      rig.beamCoreMat.color.copy(beamCol);
      rig.beamSheathMat.color.copy(beamCol);

      const pulse = 0.88 + 0.12 * Math.sin(elapsedSec * 12.0 + rig.side);
      rig.beamCoreMat.opacity = Math.min(0.98, this.smoothedLaserIntensity * pulse * daylightDim);
      rig.beamSheathMat.opacity = Math.min(
        0.46,
        (0.22 + convergence01 * 0.24) * this.smoothedLaserIntensity * daylightDim
      );
    };

    updateCarriage(this.bidCarriage);
    updateCarriage(this.askCarriage);

    // Central Convergence Photon Column
    const lockBoost =
      targets.phase === "sweep-burst"
        ? Math.max(0.36, convergence01)
        : targets.phase === "spread-tight"
          ? 0.30 + convergence01 * 0.35
          : convergence01 * 0.55;
    this.centerLockBeamMat.opacity = targets.killSwitchShieldActive
      ? 0.0
      : Math.min(0.62, lockBoost * 0.62 * daylightDim);
    this.centerLockBeamMat.color.copy(
      targets.phase === "spread-tight" ? this.colorEmerald : this.colorGold
    );
    const lockScaleXZ = 0.78 + convergence01 * 0.68;
    this.centerLockBeam.scale.set(lockScaleXZ, 1.0, lockScaleXZ);

    // 3. Central Optical Matching Crucible Gyro Animation
    this.crucibleGyroOuter.rotation.y = elapsedSec * 1.15 * targets.fpgaHaloSpeed;
    this.crucibleGyroInner.rotation.y = -elapsedSec * 1.85 * targets.fpgaHaloSpeed;
    this.crucibleGyroInner.rotation.z = Math.sin(elapsedSec * 1.7) * 0.35;
    this.crucibleCoreMesh.rotation.y = elapsedSec * 2.4;
    this.crucibleCoreMesh.position.y = 0.36 + Math.sin(elapsedSec * 3.6) * 0.04;
    this.crucibleCoreMesh.scale.setScalar(0.92 + convergence01 * 0.34);

    // 4. Batched Pipe-Riding Autonomous Optical-Fiber Liquidity Shuttles (2 draws total!)
    for (let i = 0; i < this.pipeShuttles.length; i++) {
      const ps = this.pipeShuttles[i];
      const haltSlow = targets.killSwitchShieldActive && !ps.isCancel ? 0.12 : 1.0;
      ps.phase = (ps.phase + safeDt * 0.42 * hw.shuttleSpeed * ps.speedScale * haltSlow) % 1.0;

      ps.curve.getPointAt(ps.phase, this.tmpPos);
      ps.curve.getTangentAt(ps.phase, this.tmpTan);
      this.tmpDummy.position.copy(this.tmpPos);
      this.tmpLook.copy(this.tmpPos).add(this.tmpTan);
      this.tmpDummy.lookAt(this.tmpLook);
      const stretchZ = targets.phase === "sweep-burst" ? 1.36 : 1.06;
      this.tmpDummy.scale.set(1.06, 1.06, stretchZ);
      this.tmpDummy.updateMatrix();
      this.pipePodInst.setMatrixAt(i, this.tmpDummy.matrix);
      this.pipeCollarInst.setMatrixAt(i, this.tmpDummy.matrix);

      if (ps.isCancel) {
        this.tmpColor.copy(this.colorCancelTeal);
      } else if (targets.killSwitchShieldActive) {
        this.tmpColor.copy(this.colorAmber);
      } else if (targets.phase === "sweep-burst" && ps.phase > 0.56) {
        this.tmpColor.copy(this.colorGold);
      } else {
        this.tmpColor.copy(ps.side < 0 ? this.colorEmerald : this.colorCrimson);
      }
      this.pipePodInst.setColorAt(i, this.tmpColor);
    }
    this.pipePodInst.instanceMatrix.needsUpdate = true;
    this.pipeCollarInst.instanceMatrix.needsUpdate = true;
    if (this.pipePodInst.instanceColor) this.pipePodInst.instanceColor.needsUpdate = true;

    // 5. Batched Canyon-Crossing Matching Shuttles (3 draws total!)
    const shieldTarget = targets.killSwitchShieldActive ? 1.0 : 0.0;
    this.smoothedShieldDrop += (shieldTarget - this.smoothedShieldDrop) * smoothAlpha;

    for (let i = 0; i < this.canyonShuttles.length; i++) {
      const p = this.canyonShuttles[i];
      p.phase = (p.phase + safeDt * 0.66 * hw.shuttleSpeed * p.speedScale) % 1.0;

      if (targets.rogueSweepActive && p.side > 0) {
        const impactT = 0.60;
        if (p.phase < impactT) {
          const u = p.phase / impactT;
          const x = THREE.MathUtils.lerp(p.startX, 0.24, u);
          this.tmpDummy.position.set(x, p.baseY + Math.sin(elapsedSec * 5 + i) * 0.05, p.baseZ);
          this.tmpDummy.rotation.set(0, -Math.PI / 2, 0);
          this.tmpDummy.scale.set(1.12, 1.12, 1.38);
          this.tmpColor.copy(this.colorCrimson);
        } else {
          const u = (p.phase - impactT) / (1 - impactT);
          const x = THREE.MathUtils.lerp(0.24, 2.05, u);
          const arcY = p.baseY + Math.sin(u * Math.PI) * 0.58;
          const shrink = Math.max(0.05, 1 - u);
          this.tmpDummy.position.set(x, arcY, p.baseZ);
          this.tmpDummy.rotation.set(0, Math.PI / 2, 0);
          this.tmpDummy.scale.set(0.92 * shrink, 0.92 * shrink, 0.95 * shrink);
          this.tmpColor.copy(this.colorAmber);
        }
      } else if (targets.rogueSweepActive && p.side < 0) {
        const x = THREE.MathUtils.lerp(p.startX, -1.20, p.phase);
        const fade = Math.max(0.05, 1 - p.phase);
        this.tmpDummy.position.set(x, p.baseY, p.baseZ);
        this.tmpDummy.rotation.set(0, Math.PI / 2, 0);
        this.tmpDummy.scale.set(0.75 * fade, 0.75 * fade, 0.85 * fade);
        this.tmpColor.copy(this.colorEmerald);
      } else {
        const endX = p.side * 0.06;
        const x = THREE.MathUtils.lerp(p.startX, endX, p.phase);
        const arcY = p.baseY + Math.sin(p.phase * Math.PI) * 0.16;
        const env = Math.min(1, p.phase * 7) * Math.min(1, (1 - p.phase) * 6);
        const stretch = targets.phase === "sweep-burst" ? 1.48 : 1.08;
        this.tmpDummy.position.set(x, arcY, p.baseZ);
        this.tmpDummy.rotation.set(0, p.side < 0 ? Math.PI / 2 : -Math.PI / 2, 0);
        this.tmpDummy.scale.set(env, env, env * stretch);

        if (targets.phase === "sweep-burst" && p.phase > 0.64) {
          this.tmpColor.copy(this.colorGold);
        } else if (targets.phase === "spread-tight" && p.phase > 0.70) {
          this.tmpColor.copy(this.colorCyan);
        } else {
          this.tmpColor.copy(p.side < 0 ? this.colorEmerald : this.colorCrimson);
        }
      }

      this.tmpDummy.updateMatrix();
      this.canyonPodInst.setMatrixAt(i, this.tmpDummy.matrix);
      this.canyonWakeInst.setMatrixAt(i, this.tmpDummy.matrix);
      this.canyonCollarInst.setMatrixAt(i, this.tmpDummy.matrix);
      this.canyonPodInst.setColorAt(i, this.tmpColor);
      this.canyonWakeInst.setColorAt(i, this.tmpColor);
    }
    this.canyonPodInst.instanceMatrix.needsUpdate = true;
    this.canyonWakeInst.instanceMatrix.needsUpdate = true;
    this.canyonCollarInst.instanceMatrix.needsUpdate = true;
    if (this.canyonPodInst.instanceColor) this.canyonPodInst.instanceColor.needsUpdate = true;
    if (this.canyonWakeInst.instanceColor) this.canyonWakeInst.instanceColor.needsUpdate = true;

    // 6. Batched Hydraulic Iceberg-Reload Elevators (4 animated draws total!)
    this.icebergClock += safeDt * hw.icebergPistonSpeed;
    this.smoothedLiftGain += (hw.icebergLiftGain - this.smoothedLiftGain) * smoothAlpha;

    const elevPulse = 0.80 + 0.20 * Math.sin(elapsedSec * 5.2);
    if (targets.killSwitchShieldActive) {
      this.elevCrystalMat.emissive.copy(this.colorAmber);
      this.elevCrystalMat.emissiveIntensity = 0.45 * elevPulse;
      this.elevHaloMat.color.copy(this.colorAmber);
      this.elevHaloMat.opacity = 0.45;
    } else {
      this.elevCrystalMat.emissive.copy(this.colorCyan);
      this.elevCrystalMat.emissiveIntensity =
        (targets.phase === "sweep-burst" ? 1.42 : 1.05) * elevPulse;
      this.elevHaloMat.color.copy(
        targets.phase === "sweep-burst" ? this.colorWhiteGold : this.colorCyan
      );
      this.elevHaloMat.opacity = 0.82;
    }

    for (let i = 0; i < this.icebergSpecs.length; i++) {
      const spec = this.icebergSpecs[i];
      const cyc = (this.icebergClock * 0.78 + spec.phaseOffset) % 1.0;
      const liftWave = Math.pow(0.5 - 0.5 * Math.cos(cyc * Math.PI * 2), 0.75);
      const liftY = 0.24 + liftWave * spec.maxStroke * this.smoothedLiftGain;

      // Piston ram rod
      this.tmpDummy.position.set(spec.x, 0.20, ICEBERG_FRONT_Z);
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(1, Math.max(0.10, liftY - 0.16), 1);
      this.tmpDummy.updateMatrix();
      this.elevRodInst.setMatrixAt(i, this.tmpDummy.matrix);

      // Gland collar
      this.tmpDummy.position.set(spec.x, liftY, ICEBERG_FRONT_Z);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      this.elevGlandInst.setMatrixAt(i, this.tmpDummy.matrix);

      // Rotating cyan Iceberg cartridge
      this.tmpDummy.position.set(spec.x, liftY + 0.04, ICEBERG_FRONT_Z);
      this.tmpDummy.rotation.set(0, elapsedSec * (1.4 + hw.icebergPistonSpeed * 0.6) + i, 0);
      this.tmpDummy.scale.set(1, 1, 1);
      this.tmpDummy.updateMatrix();
      this.elevCrystalInst.setMatrixAt(i, this.tmpDummy.matrix);

      // Pulsing halo ring
      const ringS = 0.88 + liftWave * 0.34;
      this.tmpDummy.position.set(spec.x, liftY + 0.36, ICEBERG_FRONT_Z);
      this.tmpDummy.rotation.set(0, 0, 0);
      this.tmpDummy.scale.set(ringS, ringS, ringS);
      this.tmpDummy.updateMatrix();
      this.elevHaloInst.setMatrixAt(i, this.tmpDummy.matrix);
    }
    this.elevRodInst.instanceMatrix.needsUpdate = true;
    this.elevGlandInst.instanceMatrix.needsUpdate = true;
    this.elevCrystalInst.instanceMatrix.needsUpdate = true;
    this.elevHaloInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < this.innerIcebergCollars.length; i++) {
      const col = this.innerIcebergCollars[i];
      const innerLift = 0.5 + 0.5 * Math.sin(this.icebergClock * 3.8 + i * Math.PI);
      col.position.y = 0.24 + innerLift * 0.88 * this.smoothedLiftGain;
    }

    // 7. Golden Trade-Fill Execution Shock Rings erupting along mid-price gap
    this.smoothedFillIntensity += (targets.fillRingIntensity - this.smoothedFillIntensity) * smoothAlpha;
    const convergenceBoost = 1.0 + convergence01 * 0.35;

    for (let i = 0; i < this.shockRings.length; i++) {
      const r = this.shockRings[i];
      const u = (elapsedSec * 0.62 * targets.fillRingSpeed + r.phaseOffset) % 1.0;
      const maxScale =
        targets.phase === "sweep-burst" ? 2.02 : targets.phase === "spread-tight" ? 1.36 : 1.22;
      const s = 0.18 + u * maxScale;
      r.ringMesh.scale.set(s, s, s);
      r.ringMesh.position.y = r.baseY + Math.sin(elapsedSec * 2.2 + i) * 0.05;

      const ringOpacity = Math.min(
        0.96,
        Math.sin(u * Math.PI) * this.smoothedFillIntensity * 0.92 * convergenceBoost
      );
      r.ringMat.opacity = Math.max(0, ringOpacity);
      r.ringMat.color.copy(targets.phase === "spread-tight" ? this.colorEmerald : this.colorGold);

      const coreScale = Math.max(
        0.01,
        (1 - u * 1.15) * (targets.phase === "sweep-burst" ? 1.48 : 0.98)
      );
      r.coreMesh.scale.set(coreScale, coreScale, coreScale);
      r.coreMesh.rotation.y = elapsedSec * 3.8 + i;
      r.coreMesh.rotation.x = elapsedSec * 2.4 + i;
      r.coreMat.opacity = Math.max(0, (1 - u) * this.smoothedFillIntensity * 0.95);
      r.coreMat.color.copy(targets.phase === "spread-tight" ? this.colorCyan : this.colorGold);
    }

    // 8. Kill-Switch Circuit-Breaker Optical Clamp Shield vertical drop from Overhead Gantry
    if (this.smoothedShieldDrop > 0.015) {
      this.killShieldGroup.visible = true;
      const easeOut = 1 - Math.pow(1 - this.smoothedShieldDrop, 3);
      this.killShieldGroup.position.y = THREE.MathUtils.lerp(3.75, 0.04, easeOut);
      this.killShieldGroup.scale.y = Math.max(0.05, easeOut);
      const pulse = 0.85 + 0.15 * Math.sin(elapsedSec * 9.5);
      this.killShieldMat.opacity = 0.44 * easeOut * pulse;
      this.killRailGlowMat.opacity = 0.92 * easeOut;
    } else {
      this.killShieldGroup.visible = false;
    }

    // 9. Counter-Rotating FPGA Sub-Microsecond Halos
    this.fpgaHaloOuter.rotation.y = elapsedSec * 0.72 * targets.fpgaHaloSpeed;
    this.fpgaHaloInner.rotation.y = -elapsedSec * 1.18 * targets.fpgaHaloSpeed;
    this.fpgaHaloInner.rotation.z = Math.sin(elapsedSec * 1.4) * 0.08;
    this.statorHaloGroup.rotation.y = -elapsedSec * 0.95 * targets.fpgaHaloSpeed;
    this.fpgaHaloMat.opacity =
      targets.phase === "sweep-burst" ? 0.94 : 0.76 + 0.14 * Math.sin(elapsedSec * 4.0);

    // 10. Emerald Tight-Spread Verification Crown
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
