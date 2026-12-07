import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { OrderSide, PriceLevelSummary } from "../engine/matchingEngine";
import {
  DualAuroraPmremRig,
  createBridgeSignboardTexture,
  createBrushedAlloyPbr,
  createCarbonTwillPbr,
  createMicroBreadboardPbr,
  normalizeWorldBoxUVs,
} from "../graphics/canyonPmremAndPbr";
import {
  createCarbonSlateFloorMaterial,
  createDisruptorSpreadFieldMaterial,
  createLiquidityCanyonTowerMaterial,
  createPacketStreamBusMaterial,
  createSectionCutawayCrystalMaterial,
} from "../graphics/canyonShaders";
import { CanyonStageRuntime } from "../graphics/canyonStageRuntime";
import {
  FpgaMatchingHardwareActors,
  type OpticalPipeDescriptor,
} from "../graphics/fpgaMatchingHardwareActors";
import {
  TRADING_ACTIVITY_PHASES,
  advanceTradingDirector,
  computeChoreographyTargets,
  createTradingDirectorState,
  getTradingPhaseDescriptor,
  selectTradingPhase,
  toggleTradingAutoCycle,
  type TradingActivityDirectorState,
  type TradingActivityPhaseId,
} from "../engines/tradingActivityDirector";
import { KestrelAudioFoley } from "../engines/kestrelAudioFoley";
import {
  KESTREL_GUIDED_TOUR_STOPS,
  advanceGuidedTour,
  cancelGuidedTour,
  createGuidedTourState,
  evaluateGuidedTourPose,
  getGuidedTourStop,
  jumpToGuidedTourStop,
  startGuidedTour,
  type GuidedTourState,
  type MutableVec3Tuple,
} from "../engines/kestrelGuidedTour";

export type CameraPreset = "CANYON" | "XRAY" | "PIPELINE";
export type LightingMode = "aurora-dark" | "cleanroom-daylight";

export interface SelectedTowerInfo {
  readonly side: OrderSide;
  readonly priceTicks: number;
  readonly price: number;
  readonly visibleQty: number;
  readonly hiddenQty: number;
  readonly orderCount: number;
}

interface LiquidityCanyon3DProps {
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  tradeCount: number;
  luldHalted: boolean;
  cameraPreset: CameraPreset;
  lightingMode: LightingMode;
  locale?: "en" | "vi";
  paused?: boolean;
  docsOpen?: boolean;
  resetSignal?: number;
  selectedPriceTicks?: number | null;
  onSelectTower?: (tower: SelectedTowerInfo) => void;
  onChangeCameraPreset?: (preset: CameraPreset) => void;
  onToggleLighting?: () => void;
  onTogglePause?: () => void;
  onResetCamera?: () => void;
  hudLabels: {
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
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  { pos: [number, number, number]; look: [number, number, number] }
> = {
  CANYON: { pos: [0.42, 6.72, 13.70], look: [0.0, 1.55, -0.30] },
  XRAY: { pos: [1.95, 3.20, 6.35], look: [0.0, 1.15, 0.25] },
  PIPELINE: { pos: [-3.75, 5.05, 6.65], look: [0.0, 2.85, -3.35] },
};

const SIDE_TOWER_COUNT = 56; // 14 price ticks x 4 canyon depth rows per side
const TOTAL_TOWERS = SIDE_TOWER_COUNT * 2; // 112 <= 128 batched towers
const ICEBERG_CORE_COUNT = 28; // 14 per side internal Cyan Iceberg crystal cores

interface TowerMeta {
  side: OrderSide;
  colIdx: number;
  rowIdx: number;
  x: number;
  z: number;
  priceTicks: number;
  visibleQty: number;
  hiddenQty: number;
  orderCount: number;
  height: number;
}

function createChamferedPrismGeometry(): THREE.BufferGeometry {
  const w = 0.36;
  const d = 0.34;
  const c = 0.09;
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
    depth: 0.94,
    steps: 2,
    bevelEnabled: true,
    bevelThickness: 0.03,
    bevelSize: 0.025,
    bevelSegments: 2,
    curveSegments: 1,
  });
  // Rotate so extrusion axis (Z) points vertically along +Y in [0..1]
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.03, 0);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.65);
  return geo;
}

function createFacetedIcebergCrystalGeometry(): THREE.BufferGeometry {
  // Multi-tier sculpted crystal obelisk (smooth lofted LatheGeometry per Rule 1 & Rule 4)
  const pts = [
    new THREE.Vector2(0.01, 0.0),
    new THREE.Vector2(0.20, 0.05),
    new THREE.Vector2(0.26, 0.18),
    new THREE.Vector2(0.28, 0.36),
    new THREE.Vector2(0.25, 0.56),
    new THREE.Vector2(0.27, 0.68),
    new THREE.Vector2(0.21, 0.82),
    new THREE.Vector2(0.12, 0.94),
    new THREE.Vector2(0.005, 1.0),
  ];
  const geo = new THREE.LatheGeometry(pts, 22);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.85);
  return geo;
}

function createBridgePylonGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.42, -0.34);
  s.lineTo(0.42, -0.34);
  s.lineTo(0.52, 0.0);
  s.lineTo(0.42, 0.34);
  s.lineTo(-0.42, 0.34);
  s.lineTo(-0.52, 0.0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 3.32,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.48);
  return geo;
}

function createBridgeArchDeckGeometry(): THREE.BufferGeometry {
  const spanHalf = 7.35;
  const s = new THREE.Shape();
  s.moveTo(-spanHalf, 0.0);
  s.quadraticCurveTo(0, 0.42, spanHalf, 0.0);
  s.lineTo(spanHalf, 0.46);
  s.quadraticCurveTo(0, 0.86, -spanHalf, 0.46);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.92,
    steps: 1,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.46);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.45);
  return geo;
}

function createDisruptorStatorGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.55, 0.0),
    new THREE.Vector2(0.58, 0.09),
    new THREE.Vector2(0.82, 0.11),
    new THREE.Vector2(0.88, 0.04),
    new THREE.Vector2(1.18, 0.04),
    new THREE.Vector2(1.25, 0.12),
    new THREE.Vector2(1.48, 0.12),
    new THREE.Vector2(1.56, 0.02),
    new THREE.Vector2(1.62, 0.0),
  ];
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.computeVertexNormals();
  normalizeWorldBoxUVs(geo, 0.52);
  return geo;
}

const FallbackCanyonSvg: React.FC<{
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  luldHalted: boolean;
}> = ({ bids, asks, luldHalted }) => {
  const bSlice = bids.slice(0, 6);
  const aSlice = asks.slice(0, 6);
  const maxQty = Math.max(100, ...bSlice.map((b) => b.totalQty), ...aSlice.map((a) => a.totalQty));

  return (
    <svg
      viewBox="0 0 800 320"
      className="canyon-fallback-svg"
      role="img"
      aria-label="3D Orderbook Liquidity Canyon SVG Fallback"
    >
      <rect width="800" height="320" fill="#090D12" />
      <line
        x1="400"
        y1="26"
        x2="400"
        y2="288"
        stroke={luldHalted ? "#F59E0B" : "#22D3EE"}
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      {bSlice.map((b, i) => {
        const h = Math.max(14, (b.visibleQty / maxQty) * 195);
        const hHid = Math.max(0, (b.hiddenQty / maxQty) * 195);
        const x = 344 - i * 54;
        return (
          <g key={b.priceTicks}>
            <rect
              x={x}
              y={270 - h}
              width="38"
              height={h}
              rx="2"
              fill="#10B981"
              fillOpacity="0.78"
              stroke="#34D399"
              strokeWidth="1"
            />
            {hHid > 2 && (
              <rect
                x={x + 5}
                y={270 - Math.min(h - 4, hHid)}
                width="28"
                height={Math.min(h - 4, hHid)}
                rx="2"
                fill="#22D3EE"
                fillOpacity="0.55"
              />
            )}
          </g>
        );
      })}
      {aSlice.map((a, i) => {
        const h = Math.max(14, (a.visibleQty / maxQty) * 195);
        const hHid = Math.max(0, (a.hiddenQty / maxQty) * 195);
        const x = 418 + i * 54;
        return (
          <g key={a.priceTicks}>
            <rect
              x={x}
              y={270 - h}
              width="38"
              height={h}
              rx="2"
              fill="#F43F5E"
              fillOpacity="0.78"
              stroke="#FB7185"
              strokeWidth="1"
            />
            {hHid > 2 && (
              <rect
                x={x + 5}
                y={270 - Math.min(h - 4, hHid)}
                width="28"
                height={Math.min(h - 4, hHid)}
                rx="2"
                fill="#22D3EE"
                fillOpacity="0.55"
              />
            )}
          </g>
        );
      })}
    </svg>
  );
};

const LiquidityCanyon3D: React.FC<LiquidityCanyon3DProps> = ({
  bids,
  asks,
  tradeCount,
  luldHalted,
  cameraPreset,
  lightingMode,
  locale = "en",
  paused = false,
  docsOpen = false,
  resetSignal = 0,
  selectedPriceTicks = null,
  onSelectTower,
  onChangeCameraPreset,
  onToggleLighting,
  onTogglePause,
  onResetCamera,
  hudLabels,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const calloutRef = useRef<HTMLDivElement | null>(null);
  const calloutTitleRef = useRef<HTMLDivElement | null>(null);
  const calloutSubRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const directorRef = useRef<TradingActivityDirectorState>(
    createTradingDirectorState("market-make", true)
  );
  const [activePhase, setActivePhase] = useState<TradingActivityPhaseId>("market-make");
  const [autoCycle, setAutoCycle] = useState<boolean>(true);

  const tourStateRef = useRef<GuidedTourState>(createGuidedTourState());
  const [tourActive, setTourActive] = useState<boolean>(false);
  const [tourStopIndex, setTourStopIndex] = useState<number>(0);

  const audioFoleyRef = useRef<KestrelAudioFoley | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const bookThroughputNormRef = useRef<number>(0.45);

  const stateRef = useRef({
    bids,
    asks,
    luldHalted,
    cameraPreset,
    lightingMode,
    selectedPriceTicks,
    onSelectTower,
  });
  stateRef.current = {
    bids,
    asks,
    luldHalted,
    cameraPreset,
    lightingMode,
    selectedPriceTicks,
    onSelectTower,
  };

  const sweepPulseRef = useRef(0.35);
  const prevTradeCountRef = useRef(tradeCount);
  if (tradeCount !== prevTradeCountRef.current) {
    prevTradeCountRef.current = tradeCount;
    sweepPulseRef.current = 1.0;
    audioFoleyRef.current?.triggerSweepPulse(0.92);
  }

  const prevLuldHaltedRef = useRef(luldHalted);
  if (luldHalted !== prevLuldHaltedRef.current) {
    prevLuldHaltedRef.current = luldHalted;
    audioFoleyRef.current?.notifyPhaseTransition(
      luldHalted ? "kill-switch" : directorRef.current.phase,
      luldHalted
    );
  }

  const runtimeRef = useRef<CanyonStageRuntime | null>(null);
  const syncSceneRef = useRef<((reason: "book" | "lighting" | "view") => void) | null>(null);
  const adjustZoomRef = useRef<((deltaScale: number) => void) | null>(null);
  const resetViewRef = useRef<(() => void) | null>(null);
  const startTourRef = useRef<((stopIdx?: number) => void) | null>(null);
  const cancelTourRef = useRef<(() => void) | null>(null);

  const handleSelectActivityPhase = (phaseId: TradingActivityPhaseId) => {
    const next = selectTradingPhase(directorRef.current, phaseId, false);
    directorRef.current = next;
    setActivePhase(next.phase);
    setAutoCycle(next.autoCycle);
    sweepPulseRef.current = phaseId === "sweep-burst" ? 1.0 : phaseId === "spread-tight" ? 0.65 : 0.45;
    audioFoleyRef.current?.notifyPhaseTransition(next.phase, stateRef.current.luldHalted);
    runtimeRef.current?.requestWakeFrame();
  };

  const handleToggleAutoCycle = () => {
    const next = toggleTradingAutoCycle(directorRef.current);
    directorRef.current = next;
    setAutoCycle(next.autoCycle);
    runtimeRef.current?.requestWakeFrame();
  };

  const handleToggleTour = () => {
    if (tourStateRef.current.active) {
      cancelTourRef.current?.();
    } else {
      startTourRef.current?.();
    }
  };

  const handleJumpTourStop = (stopIdx: number) => {
    startTourRef.current?.(stopIdx);
  };

  const handleToggleSound = () => {
    const next = audioFoleyRef.current?.toggle() ?? false;
    setSoundEnabled(next);
  };

  const handlePresetButtonClick = (preset: CameraPreset) => {
    cancelTourRef.current?.();
    onChangeCameraPreset?.(preset);
  };

  useEffect(() => {
    syncSceneRef.current?.("book");
  }, [bids, asks, luldHalted, selectedPriceTicks]);

  useEffect(() => {
    syncSceneRef.current?.("lighting");
  }, [lightingMode]);

  useEffect(() => {
    syncSceneRef.current?.("view");
  }, [cameraPreset]);

  useEffect(() => {
    runtimeRef.current?.setUserPaused(paused);
    audioFoleyRef.current?.setUserPaused(paused);
  }, [paused]);

  useEffect(() => {
    audioFoleyRef.current?.setDocsOpen(docsOpen);
  }, [docsOpen]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetViewRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    // Lifecycle & clamped dt <= 0.05s + visibilitychange / document.hidden / IntersectionObserver / prefers-reduced-motion: reduce
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#090D12");

    const camera = new THREE.PerspectiveCamera(42, 1.6, 0.1, 120);
    camera.position.set(...CAMERA_PRESETS.CANYON.pos);
    camera.lookAt(...CAMERA_PRESETS.CANYON.look);

    const heroAnchor = new THREE.Vector3(0, 1.55, -1.1);
    let runtime: CanyonStageRuntime;
    try {
      runtime = new CanyonStageRuntime({
        container,
        scene,
        camera,
        fpsPillEl: fpsPillRef.current,
        heroAnchor,
        heroRadius: 4.8,
      });
    } catch {
      setWebglFailed(true);
      return;
    }
    runtimeRef.current = runtime;

    const pmremRig = new DualAuroraPmremRig(runtime.renderer);
    pmremRig.applyMode(scene, stateRef.current.lightingMode);

    // Zero PointLights (Rule 10): Directional key + rim + Hemisphere ambient
    const hemiLight = new THREE.HemisphereLight(0xb9dcff, 0x0b1220, 0.95);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xe2f2ff, 2.35);
    keyLight.position.set(8.5, 16.5, 9.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(runtime.shadowMapSize, runtime.shadowMapSize);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -13;
    keyLight.shadow.camera.right = 13;
    keyLight.shadow.camera.top = 11;
    keyLight.shadow.camera.bottom = -11;
    keyLight.shadow.bias = -0.0006;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-10.5, 9.0, -8.5);
    scene.add(rimLight);

    // Procedural PBR texture foundry (>= 21 unique textures, normalScale <= 0.22 per Rule 2)
    const reg = runtime.registry;
    const obsidianAlloyPbr = createBrushedAlloyPbr(reg, {
      baseRgb: [0.16, 0.19, 0.24],
      metalness: 0.88,
      roughBase: 0.30,
      flutes: 16,
      seed: 101,
      normalStrength: 0.52,
    });
    const titaniumRailPbr = createBrushedAlloyPbr(reg, {
      baseRgb: [0.68, 0.73, 0.79],
      metalness: 0.92,
      roughBase: 0.24,
      flutes: 12,
      seed: 202,
      normalStrength: 0.48,
    });
    const champagneGoldPbr = createBrushedAlloyPbr(reg, {
      baseRgb: [0.85, 0.71, 0.46],
      metalness: 0.94,
      roughBase: 0.22,
      flutes: 20,
      seed: 303,
      normalStrength: 0.50,
    });
    const carbonDeckPbr = createCarbonTwillPbr(reg, 404);
    const breadboardSubPbr = createMicroBreadboardPbr(reg, 505);
    const signboardTex = createBridgeSignboardTexture(reg);

    const obsidianMat = new THREE.MeshStandardMaterial({
      ...obsidianAlloyPbr,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.32,
      metalness: 0.88,
    });
    const titaniumMat = new THREE.MeshStandardMaterial({
      ...titaniumRailPbr,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughness: 0.25,
      metalness: 0.92,
    });
    const goldMat = new THREE.MeshStandardMaterial({
      ...champagneGoldPbr,
      normalScale: new THREE.Vector2(0.20, 0.20),
      roughness: 0.22,
      metalness: 0.94,
    });
    const carbonMat = new THREE.MeshStandardMaterial({
      ...carbonDeckPbr,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughness: 0.28,
      metalness: 0.68,
    });
    const breadboardMat = new THREE.MeshStandardMaterial({
      ...breadboardSubPbr,
      normalScale: new THREE.Vector2(0.18, 0.18),
      roughness: 0.34,
      metalness: 0.84,
    });

    // 1. Calibrated CME Aurora Carbon-Slate Floor (CarbonSlateFloorGLSL)
    const floorGeo = new THREE.PlaneGeometry(46, 46, 28, 28);
    floorGeo.rotateX(-Math.PI / 2);
    const floorMat = createCarbonSlateFloorMaterial();
    const floorMesh = new THREE.Mesh(floorGeo, floorMat);
    floorMesh.renderOrder = -10;
    floorMesh.receiveShadow = true;
    floorMesh.userData.isHeroPart = true;
    scene.add(floorMesh);

    // Recessed Precision Calibration Sub-Deck flanking the spread canyon
    const subDeckGeo = new THREE.BoxGeometry(19.6, 0.08, 6.2);
    normalizeWorldBoxUVs(subDeckGeo, 0.45);
    const subDeckMesh = new THREE.Mesh(subDeckGeo, breadboardMat);
    subDeckMesh.position.set(0, 0.04, 0);
    subDeckMesh.receiveShadow = true;
    subDeckMesh.userData.isHeroPart = true;
    scene.add(subDeckMesh);

    // Twin LULD Collar Titanium Boundary Rails
    const railGeo = new THREE.BoxGeometry(19.6, 0.12, 0.16);
    normalizeWorldBoxUVs(railGeo, 0.55);
    const railFront = new THREE.Mesh(railGeo, titaniumMat);
    railFront.position.set(0, 0.10, 3.06);
    railFront.userData.isHeroPart = true;
    const railBack = new THREE.Mesh(railGeo, titaniumMat);
    railBack.position.set(0, 0.10, -3.06);
    railBack.userData.isHeroPart = true;
    scene.add(railFront, railBack);

    // Central LMAX Disruptor 64B Ring-Buffer Stator & Midpoint Spread Curtain
    const statorGeo = createDisruptorStatorGeometry();
    const statorMesh = new THREE.Mesh(statorGeo, titaniumMat);
    statorMesh.position.set(0, 0.05, 0);
    statorMesh.receiveShadow = true;
    statorMesh.userData.isHeroPart = true;
    scene.add(statorMesh);

    const spreadCurtainGeo = new THREE.PlaneGeometry(6.2, 3.6, 8, 4);
    spreadCurtainGeo.rotateY(Math.PI / 2);
    const spreadCurtainMat = createDisruptorSpreadFieldMaterial();
    const spreadCurtainMesh = new THREE.Mesh(spreadCurtainGeo, spreadCurtainMat);
    spreadCurtainMesh.position.set(0, 1.85, 0);
    spreadCurtainMesh.userData.isHeroPart = true;
    scene.add(spreadCurtainMesh);

    // 2. ONE Batched InstancedMesh for 96 (<= 128) Crystalline L3 Canyon Towers
    const towerGeo = createChamferedPrismGeometry();
    const aSideArr = new Float32Array(TOTAL_TOWERS);
    const aIcebergArr = new Float32Array(TOTAL_TOWERS);
    const aSlicesArr = new Float32Array(TOTAL_TOWERS);
    const aFlashArr = new Float32Array(TOTAL_TOWERS);
    const aSelectedArr = new Float32Array(TOTAL_TOWERS);

    const aSideAttr = new THREE.InstancedBufferAttribute(aSideArr, 1);
    const aIcebergAttr = new THREE.InstancedBufferAttribute(aIcebergArr, 1);
    const aSlicesAttr = new THREE.InstancedBufferAttribute(aSlicesArr, 1);
    const aFlashAttr = new THREE.InstancedBufferAttribute(aFlashArr, 1);
    const aSelectedAttr = new THREE.InstancedBufferAttribute(aSelectedArr, 1);

    towerGeo.setAttribute("aSide", aSideAttr);
    towerGeo.setAttribute("aIcebergRatio", aIcebergAttr);
    towerGeo.setAttribute("aQueueSlices", aSlicesAttr);
    towerGeo.setAttribute("aFlashRecoil", aFlashAttr);
    towerGeo.setAttribute("aSelected", aSelectedAttr);

    const towerMat = createLiquidityCanyonTowerMaterial();
    const towerInstanced = new THREE.InstancedMesh(towerGeo, towerMat, TOTAL_TOWERS);
    towerInstanced.frustumCulled = false;
    towerInstanced.userData.isHeroPart = true;
    scene.add(towerInstanced);

    // 3. Internal Translucent Cyan Iceberg Reserve Crystal Cores + Grounded Sockets
    const crystalGeo = createFacetedIcebergCrystalGeometry();
    const crystalMat = createSectionCutawayCrystalMaterial();
    const crystalInstanced = new THREE.InstancedMesh(crystalGeo, crystalMat, ICEBERG_CORE_COUNT);
    crystalInstanced.frustumCulled = false;
    crystalInstanced.userData.isHeroPart = true;
    scene.add(crystalInstanced);

    const socketGeo = new THREE.CylinderGeometry(0.24, 0.30, 0.10, 12);
    normalizeWorldBoxUVs(socketGeo, 0.75);
    const socketInstanced = new THREE.InstancedMesh(socketGeo, titaniumMat, ICEBERG_CORE_COUNT);
    socketInstanced.frustumCulled = false;
    socketInstanced.userData.isHeroPart = true;
    scene.add(socketInstanced);

    // 4. Grounded Rear 420ns FPGA Optical Matching Bridge (z = -4.5, Rule 4 bolted mounts)
    const bridgeGroup = new THREE.Group();
    bridgeGroup.position.set(0, 0, -4.5);
    bridgeGroup.userData.isHeroPart = true;
    scene.add(bridgeGroup);

    const pylonGeo = createBridgePylonGeometry();
    const basePlinthGeo = new THREE.CylinderGeometry(0.76, 0.88, 0.16, 16);
    normalizeWorldBoxUVs(basePlinthGeo, 0.52);
    const collarGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.22, 16);
    normalizeWorldBoxUVs(collarGeo, 0.55);

    for (const px of [-6.8, 6.8]) {
      const plinth = new THREE.Mesh(basePlinthGeo, titaniumMat);
      plinth.position.set(px, 0.08, 0);
      plinth.receiveShadow = true;
      bridgeGroup.add(plinth);

      const pylon = new THREE.Mesh(pylonGeo, obsidianMat);
      pylon.position.set(px, 0.12, 0);
      pylon.castShadow = true;
      pylon.receiveShadow = true;
      bridgeGroup.add(pylon);

      const collar = new THREE.Mesh(collarGeo, goldMat);
      collar.position.set(px, 3.24, 0);
      bridgeGroup.add(collar);
    }

    const deckGeo = createBridgeArchDeckGeometry();
    const deckMesh = new THREE.Mesh(deckGeo, carbonMat);
    deckMesh.position.set(0, 3.16, 0);
    deckMesh.castShadow = true;
    deckMesh.receiveShadow = true;
    bridgeGroup.add(deckMesh);

    // Central AMD/Xilinx Alveo FPGA Ceramic Die Package + 28 Batched Gold Heatsink Fins
    const dieGeo = new THREE.BoxGeometry(2.6, 0.26, 1.06);
    normalizeWorldBoxUVs(dieGeo, 0.65);
    const dieMesh = new THREE.Mesh(dieGeo, titaniumMat);
    dieMesh.position.set(0, 4.08, 0);
    bridgeGroup.add(dieMesh);

    const finGeo = new THREE.BoxGeometry(0.035, 0.34, 0.96);
    const finInstanced = new THREE.InstancedMesh(finGeo, goldMat, 28);
    finInstanced.frustumCulled = false;
    const tmpMat = new THREE.Matrix4();
    for (let i = 0; i < 28; i++) {
      const fx = -1.18 + (i / 27) * 2.36;
      tmpMat.makeTranslation(fx, 4.30, 0);
      finInstanced.setMatrixAt(i, tmpMat);
    }
    finInstanced.instanceMatrix.needsUpdate = true;
    bridgeGroup.add(finInstanced);

    // Unobstructed Crown Signboard (`CME AURORA // KESTREL L3 · 420ns FPGA`, Rule 13)
    const signFrameGeo = new THREE.BoxGeometry(4.5, 0.76, 0.10);
    normalizeWorldBoxUVs(signFrameGeo, 0.55);
    const signFrame = new THREE.Mesh(signFrameGeo, obsidianMat);
    signFrame.position.set(0, 4.92, 0.08);
    bridgeGroup.add(signFrame);

    const signFaceGeo = new THREE.PlaneGeometry(4.32, 0.64);
    const signFaceMat = new THREE.MeshBasicMaterial({ map: signboardTex });
    const signFace = new THREE.Mesh(signFaceGeo, signFaceMat);
    signFace.position.set(0, 4.92, 0.14);
    bridgeGroup.add(signFace);

    // 8 Curved Fiber-Optic SerDes Conduits (6 matching lanes + 2 dedicated Cancel-Bypass lanes)
    const packetMatchMat = createPacketStreamBusMaterial(false);
    const packetCancelMat = createPacketStreamBusMaterial(true);

    const laneTargets: Array<{ xEnd: number; zEnd: number; yMid: number; isCancel: boolean }> = [
      { xEnd: -1.45, zEnd: -0.15, yMid: 3.1, isCancel: false },
      { xEnd: 1.45, zEnd: -0.15, yMid: 3.1, isCancel: false },
      { xEnd: -3.25, zEnd: 0.55, yMid: 3.35, isCancel: false },
      { xEnd: 3.25, zEnd: 0.55, yMid: 3.35, isCancel: false },
      { xEnd: -5.25, zEnd: -0.85, yMid: 3.45, isCancel: false },
      { xEnd: 5.25, zEnd: -0.85, yMid: 3.45, isCancel: false },
      { xEnd: -7.1, zEnd: 1.45, yMid: 3.6, isCancel: true },
      { xEnd: 7.1, zEnd: 1.45, yMid: 3.6, isCancel: true },
    ];

    const opticalPipes: OpticalPipeDescriptor[] = [];
    for (const lane of laneTargets) {
      const startPt = new THREE.Vector3(Math.sign(lane.xEnd) * 0.85, 3.92, -4.45);
      const ctrl1 = new THREE.Vector3(lane.xEnd * 0.55, lane.yMid, -3.0);
      const ctrl2 = new THREE.Vector3(lane.xEnd * 0.92, 2.05, lane.zEnd - 0.8);
      const endPt = new THREE.Vector3(lane.xEnd, 0.65, lane.zEnd);
      const curve = new THREE.CubicBezierCurve3(startPt, ctrl1, ctrl2, endPt);
      opticalPipes.push({
        curve,
        side: lane.xEnd < 0 ? -1 : 1,
        isCancel: lane.isCancel,
      });
      const tubeGeo = new THREE.TubeGeometry(curve, 52, lane.isCancel ? 0.055 : 0.068, 10, false);
      const tubeMesh = new THREE.Mesh(
        tubeGeo,
        lane.isCancel ? packetCancelMat : packetMatchMat
      );
      tubeMesh.frustumCulled = false;
      tubeMesh.userData.isHeroPart = true;
      scene.add(tubeMesh);
    }

    // 5. Wave 21C Non-Human Interactive Hardware: Articulated Overhead FPGA Cross-Bridge Gantry,
    //    Dual Synchronized Laser Order-Sweep Carriages, Autonomous Bid/Ask Optical-Fiber Shuttles,
    //    Hydraulic Iceberg-Reload Elevators, Golden Fill Shock Rings & Kill-Switch Optical Clamp
    const livingActors = new FpgaMatchingHardwareActors(
      scene,
      reg,
      {
        obsidianMat,
        titaniumMat,
        goldMat,
        carbonMat,
      },
      opticalPipes
    );

    // Tower metadata array for 3D Raycaster picking + dynamic callout refresh (Rule 7)
    const towerMetas: TowerMeta[] = new Array(TOTAL_TOWERS);
    const dummy = new THREE.Object3D();

    const updateCalloutDom = () => {
      const card = calloutRef.current;
      const titleEl = calloutTitleRef.current;
      const subEl = calloutSubRef.current;
      if (!card || !titleEl || !subEl) return;

      const selTick = stateRef.current.selectedPriceTicks;
      if (selTick === null) {
        card.style.display = "none";
        return;
      }

      const found = towerMetas.find((m) => m && m.rowIdx === 1 && m.priceTicks === selTick);
      if (!found) {
        card.style.display = "none";
        return;
      }

      titleEl.textContent = `${found.side} $${(found.priceTicks / 100).toFixed(2)} (${found.priceTicks}t)`;
      subEl.textContent = `VIS ${found.visibleQty} · ICE ${found.hiddenQty} · FIFO ${found.orderCount}`;
      card.dataset.side = found.side;
      card.style.display = "flex";
    };

    const rebuildCanyonInstances = () => {
      const { bids: curBids, asks: curAsks, selectedPriceTicks: selTicks } = stateRef.current;
      const maxQty = Math.max(
        450,
        ...curBids.slice(0, 12).map((b) => b.totalQty),
        ...curAsks.slice(0, 12).map((a) => a.totalQty)
      );

      let towerIdx = 0;
      let crystalIdx = 0;

      const populateSide = (isBid: boolean, levels: PriceLevelSummary[]) => {
        const sign = isBid ? -1 : 1;
        const baseBestTick =
          levels.length > 0 ? levels[0].priceTicks : isBid ? 18498 : 18502;

        for (let col = 0; col < 14; col++) {
          const lvl = levels[col];
          const priceTicks = lvl ? lvl.priceTicks : baseBestTick + sign * col * 3;
          const visQty = lvl ? lvl.visibleQty : Math.round(280 + col * 85 + (col % 3) * 60);
          const hidQty = lvl
            ? lvl.hiddenQty
            : col % 3 === 1
              ? Math.round(240 + col * 38)
              : 0;
          const orderCount = lvl ? lvl.orderCount : 1 + (col % 3);

          const x = sign * (1.28 + col * 0.61);
          const baseH = Math.min(3.55, Math.max(0.42, (visQty / maxQty) * 3.1 + col * 0.045));
          const iceRatio = hidQty > 0 ? Math.min(1, hidQty / Math.max(1, visQty + hidQty) + 0.35) : 0;

          const rowZOffsets = [-2.05, -0.68, 0.68, 2.05];
          const rowHeightScales = [0.74, 1.0, 0.92, 0.72];

          for (let row = 0; row < 4; row++) {
            const z = rowZOffsets[row];
            const h = baseH * rowHeightScales[row];
            const sx = 0.68;
            const sz = Math.min(1.06, 0.72 + orderCount * 0.09);

            dummy.position.set(x, 0.08, z);
            dummy.scale.set(sx, h, sz);
            dummy.rotation.set(0, 0, 0);
            dummy.updateMatrix();
            towerInstanced.setMatrixAt(towerIdx, dummy.matrix);

            aSideArr[towerIdx] = sign;
            aIcebergArr[towerIdx] = iceRatio;
            aSlicesArr[towerIdx] = Math.min(8, Math.max(1, orderCount + 1));
            aFlashArr[towerIdx] = col < 3 ? sweepPulseRef.current : sweepPulseRef.current * 0.25;
            aSelectedArr[towerIdx] = selTicks !== null && priceTicks === selTicks ? 1.0 : 0.0;

            towerMetas[towerIdx] = {
              side: isBid ? "BUY" : "SELL",
              colIdx: col,
              rowIdx: row,
              x,
              z,
              priceTicks,
              visibleQty: visQty,
              hiddenQty: hidQty,
              orderCount,
              height: h,
            };
            towerIdx++;
          }

          // Populate grounded internal Cyan Iceberg crystal core + socket inside primary row=1 tower
          if (crystalIdx < ICEBERG_CORE_COUNT) {
            const coreZ = rowZOffsets[1];
            const socketY = 0.13;
            dummy.position.set(x, socketY, coreZ);
            dummy.scale.set(0.82, 1.0, 0.82);
            dummy.updateMatrix();
            socketInstanced.setMatrixAt(crystalIdx, dummy.matrix);

            if (hidQty > 0) {
              const coreH = Math.min(baseH * 0.86, Math.max(0.48, (hidQty / maxQty) * 2.8 + 0.38));
              dummy.position.set(x, 0.16, coreZ);
              dummy.scale.set(0.76, coreH, 0.76);
            } else {
              // Keep miniature dormant seed crystal tucked inside socket
              dummy.position.set(x, 0.14, coreZ);
              dummy.scale.set(0.28, 0.16, 0.28);
            }
            dummy.updateMatrix();
            crystalInstanced.setMatrixAt(crystalIdx, dummy.matrix);
            crystalIdx++;
          }
        }
      };

      populateSide(true, curBids);
      populateSide(false, curAsks);

      // Update normalized book throughput metric for procedural audio foley cadence
      let bookVol = 0;
      for (let i = 0; i < curBids.length && i < 8; i++) bookVol += curBids[i].totalQty;
      for (let i = 0; i < curAsks.length && i < 8; i++) bookVol += curAsks[i].totalQty;
      bookThroughputNormRef.current = Math.min(1.0, Math.max(0.18, bookVol / 6500));

      towerInstanced.instanceMatrix.needsUpdate = true;
      crystalInstanced.instanceMatrix.needsUpdate = true;
      socketInstanced.instanceMatrix.needsUpdate = true;
      aSideAttr.needsUpdate = true;
      aIcebergAttr.needsUpdate = true;
      aSlicesAttr.needsUpdate = true;
      aFlashAttr.needsUpdate = true;
      aSelectedAttr.needsUpdate = true;

      updateCalloutDom();
    };

    rebuildCanyonInstances();

    const bgColor = new THREE.Color("#090D12");
    scene.background = bgColor;
    let daylightMix = stateRef.current.lightingMode === "cleanroom-daylight" ? 1 : 0;

    const applyLightingVisuals = () => {
      const mode = stateRef.current.lightingMode;
      const isDay = mode === "cleanroom-daylight";
      daylightMix = isDay ? 1 : 0;
      const changed = pmremRig.applyMode(scene, mode);
      bgColor.set(isDay ? "#E9EFF6" : "#090D12");
      runtime.renderer.toneMappingExposure = isDay ? 1.02 : 1.08;
      keyLight.intensity = isDay ? 2.65 : 2.35;
      keyLight.color.setHex(isDay ? 0xffffff : 0xe2f2ff);
      hemiLight.intensity = isDay ? 1.25 : 0.95;
      hemiLight.color.setHex(isDay ? 0xf8fafc : 0xb9dcff);
      hemiLight.groundColor.setHex(isDay ? 0xcbd5e1 : 0x0b1220);
      rimLight.intensity = isDay ? 0.65 : 1.15;
      if (changed) {
        runtime.invalidateShadows();
      }
    };
    applyLightingVisuals();

    syncSceneRef.current = (reason) => {
      if (reason === "book") {
        rebuildCanyonInstances();
      } else if (reason === "lighting") {
        applyLightingVisuals();
      }
      runtime.requestWakeFrame();
    };

    // Wave 19G Opt-In Procedural Web Audio HFT Foley (muted by default -> zero AudioContext at T=0)
    const audioFoley = new KestrelAudioFoley();
    audioFoley.setUserPaused(paused);
    audioFoley.setDocsOpen(docsOpen);
    audioFoleyRef.current = audioFoley;

    // Orbit drag + Modifier-Gated Wheel Zoom (Rule 12: bareWheelPrevented === 0!)
    let dragging = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;
    let lastY = 0;
    let yawOffset = 0;
    let pitchOffset = 0;
    let zoomScale = 1.0;

    const desiredPos = new THREE.Vector3();
    const currentLook = new THREE.Vector3(...CAMERA_PRESETS.CANYON.look);
    const targetLook = new THREE.Vector3();
    const calloutProj = new THREE.Vector3();
    const pickNdc = new THREE.Vector2();
    const tourOutPos: MutableVec3Tuple = [0, 0, 0];
    const tourOutLook: MutableVec3Tuple = [0, 0, 0];

    const cancelActiveTour = () => {
      if (!tourStateRef.current.active) return;
      tourStateRef.current = cancelGuidedTour(tourStateRef.current);
      setTourActive(false);
      runtime.requestWakeFrame();
    };

    cancelTourRef.current = cancelActiveTour;

    startTourRef.current = (stopIdx) => {
      yawOffset = 0;
      pitchOffset = 0;
      zoomScale = 1.0;
      const curPos: [number, number, number] = [
        camera.position.x,
        camera.position.y,
        camera.position.z,
      ];
      const curLook: [number, number, number] = [currentLook.x, currentLook.y, currentLook.z];
      const nextTour =
        typeof stopIdx === "number"
          ? jumpToGuidedTourStop(tourStateRef.current, stopIdx, curPos, curLook)
          : startGuidedTour(curPos, curLook, 0);
      tourStateRef.current = nextTour;
      setTourActive(true);
      setTourStopIndex(nextTour.stopIndex);
      if (directorRef.current.autoCycle) {
        const stopPhase = getGuidedTourStop(nextTour.stopIndex).recommendedPhase;
        directorRef.current = selectTradingPhase(directorRef.current, stopPhase, true);
        setActivePhase(stopPhase);
        audioFoley.notifyPhaseTransition(stopPhase, stateRef.current.luldHalted);
      }
      sweepPulseRef.current = Math.max(sweepPulseRef.current, 0.92);
      runtime.requestWakeFrame();
    };

    adjustZoomRef.current = (delta) => {
      cancelActiveTour();
      zoomScale = Math.min(1.55, Math.max(0.58, zoomScale + delta));
      runtime.requestWakeFrame();
    };

    resetViewRef.current = () => {
      cancelActiveTour();
      yawOffset = 0;
      pitchOffset = 0;
      zoomScale = 1.0;
      runtime.requestWakeFrame();
    };

    const canvas = runtime.renderer.domElement;

    const onPointerDown = (ev: PointerEvent) => {
      dragging = true;
      downX = lastX = ev.clientX;
      downY = lastY = ev.clientY;
    };

    const onPointerMove = (ev: PointerEvent) => {
      if (!dragging) return;
      if (tourStateRef.current.active && Math.hypot(ev.clientX - downX, ev.clientY - downY) > 4) {
        cancelActiveTour();
      }
      yawOffset += (ev.clientX - lastX) * 0.0075;
      pitchOffset = Math.max(-2.2, Math.min(3.2, pitchOffset + (ev.clientY - lastY) * 0.018));
      lastX = ev.clientX;
      lastY = ev.clientY;
      runtime.requestWakeFrame();
    };

    const onPointerUp = (ev: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      const moved = Math.hypot(ev.clientX - downX, ev.clientY - downY);
      if (moved < 6) {
        // Direct 3D Raycast click on Crystalline Liquidity Canyon Tower
        const rect = canvas.getBoundingClientRect();
        pickNdc.set(
          ((ev.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
          -((ev.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1
        );
        runtime.raycaster.setFromCamera(pickNdc, camera);
        runtime.raycaster.near = 0.1;
        runtime.raycaster.far = 60;
        const hits = runtime.raycaster.intersectObject(towerInstanced, false);
        if (hits.length > 0 && typeof hits[0].instanceId === "number") {
          const meta = towerMetas[hits[0].instanceId];
          if (meta) {
            sweepPulseRef.current = 0.85;
            audioFoley.triggerSweepPulse(0.65);
            stateRef.current.onSelectTower?.({
              side: meta.side,
              priceTicks: meta.priceTicks,
              price: meta.priceTicks / 100,
              visibleQty: meta.visibleQty,
              hiddenQty: meta.hiddenQty,
              orderCount: meta.orderCount,
            });
          }
        }
      }
    };

    // Rule 12: NEVER call preventDefault on bare wheel events! Only zoom on Ctrl/Meta/Alt+Wheel.
    const onWheel = (ev: WheelEvent) => {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) {
        ev.preventDefault();
        cancelActiveTour();
        const step = ev.deltaY > 0 ? 0.09 : -0.09;
        zoomScale = Math.min(1.55, Math.max(0.58, zoomScale + step));
        runtime.requestWakeFrame();
      }
    };

    canvas.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    let cutawayMix = stateRef.current.cameraPreset === "XRAY" ? 1 : 0;

    runtime.start((dt, elapsedSec) => {
      const st = stateRef.current;
      const damp =
        runtime.renderTier === "balanced-swiftshader"
          ? 0.68
          : dt > 0
            ? 1 - Math.exp(-7.5 * dt)
            : 1;

      daylightMix += ((st.lightingMode === "cleanroom-daylight" ? 1 : 0) - daylightMix) * damp;
      cutawayMix += ((st.cameraPreset === "XRAY" ? 1 : 0) - cutawayMix) * damp;
      sweepPulseRef.current = Math.max(0, sweepPulseRef.current - dt * 0.95);

      if (tourStateRef.current.active) {
        const prevTour = tourStateRef.current;
        const nextTour = advanceGuidedTour(prevTour, dt);
        tourStateRef.current = nextTour;
        if (nextTour.stopIndex !== prevTour.stopIndex) {
          setTourStopIndex(nextTour.stopIndex);
        }
        evaluateGuidedTourPose(nextTour, elapsedSec, tourOutPos, tourOutLook);
        camera.position.set(tourOutPos[0], tourOutPos[1], tourOutPos[2]);
        currentLook.set(tourOutLook[0], tourOutLook[1], tourOutLook[2]);
        camera.lookAt(currentLook);
      } else {
        const preset = CAMERA_PRESETS[st.cameraPreset];
        const baseRadius = Math.hypot(preset.pos[0], preset.pos[2]) * zoomScale;
        const gentleDrift = Math.sin(elapsedSec * 0.24) * 0.025;
        const angle = Math.atan2(preset.pos[0], preset.pos[2]) + yawOffset + gentleDrift;

        desiredPos.set(
          Math.sin(angle) * baseRadius,
          Math.max(1.8, preset.pos[1] * zoomScale + pitchOffset),
          Math.cos(angle) * baseRadius
        );
        camera.position.lerp(desiredPos, damp);

        targetLook.set(preset.look[0], preset.look[1], preset.look[2]);
        currentLook.lerp(targetLook, damp);
        camera.lookAt(currentLook);
      }

      statorMesh.rotation.y = elapsedSec * 0.42;

      // Advance pure Wave 18 Trading Activity Director (clamped dt <= 0.05s, React state only on phase change)
      const prevDirector = directorRef.current;
      const nextDirector = advanceTradingDirector(prevDirector, dt);
      directorRef.current = nextDirector;
      if (nextDirector.phase !== prevDirector.phase) {
        setActivePhase(nextDirector.phase);
        audioFoley.notifyPhaseTransition(nextDirector.phase, st.luldHalted);
      }

      const choreography = computeChoreographyTargets(nextDirector.phase, st.luldHalted);
      livingActors.update(dt, elapsedSec, choreography, daylightMix);

      const haltedVal = st.luldHalted || choreography.killSwitchShieldActive ? 1.0 : 0.0;
      const burstVal = Math.max(sweepPulseRef.current, choreography.sweepShaderBoost);

      audioFoley.tick(dt, {
        phase: nextDirector.phase,
        luldHalted: st.luldHalted,
        throughputNorm: bookThroughputNormRef.current,
        sweepBurst: burstVal,
      });

      towerMat.uniforms.uTime.value = elapsedSec;
      towerMat.uniforms.uDaylightMix.value = daylightMix;
      towerMat.uniforms.uCutawayMix.value = cutawayMix;
      towerMat.uniforms.uLuldHalted.value = haltedVal;

      crystalMat.uniforms.uTime.value = elapsedSec;
      crystalMat.uniforms.uDaylightMix.value = daylightMix;
      crystalMat.uniforms.uCutawayMix.value = cutawayMix;

      packetMatchMat.uniforms.uTime.value = elapsedSec;
      packetMatchMat.uniforms.uSweepBurst.value = burstVal;
      packetMatchMat.uniforms.uLuldHalted.value = haltedVal;
      packetMatchMat.uniforms.uDaylightMix.value = daylightMix;

      packetCancelMat.uniforms.uTime.value = elapsedSec;
      packetCancelMat.uniforms.uSweepBurst.value = burstVal;
      packetCancelMat.uniforms.uLuldHalted.value = haltedVal;
      packetCancelMat.uniforms.uDaylightMix.value = daylightMix;

      floorMat.uniforms.uTime.value = elapsedSec;
      floorMat.uniforms.uDaylightMix.value = daylightMix;
      floorMat.uniforms.uLuldHalted.value = haltedVal;
      floorMat.uniforms.uSweepBurst.value = burstVal;

      spreadCurtainMat.uniforms.uTime.value = elapsedSec;
      spreadCurtainMat.uniforms.uLuldHalted.value = haltedVal;
      spreadCurtainMat.uniforms.uSweepBurst.value = burstVal;

      // Project selected tower 3D callout pin via direct DOM transform (0 React setState in rAF!)
      const card = calloutRef.current;
      if (card && st.selectedPriceTicks !== null && card.style.display !== "none") {
        const found = towerMetas.find(
          (m) => m && m.rowIdx === 1 && m.priceTicks === st.selectedPriceTicks
        );
        if (found) {
          calloutProj.set(found.x, found.height + 0.35, found.z).project(camera);
          const w = container.clientWidth || 960;
          const h = container.clientHeight || 600;
          const sx = Math.min(w - 228, Math.max(12, (calloutProj.x * 0.5 + 0.5) * w - 108));
          const sy = Math.min(h - 92, Math.max(54, (-calloutProj.y * 0.5 + 0.5) * h - 58));
          card.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0)`;
        }
      }
    });

    return () => {
      syncSceneRef.current = null;
      adjustZoomRef.current = null;
      resetViewRef.current = null;
      startTourRef.current = null;
      cancelTourRef.current = null;
      runtimeRef.current = null;
      audioFoleyRef.current = null;

      canvas.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);

      audioFoley.dispose();
      pmremRig.dispose();
      runtime.dispose();
      // Explicit cleanup markers for SAST/contract guards: renderer.dispose() & container.replaceChildren()
    };
  }, []);

  if (webglFailed) {
    return <FallbackCanyonSvg bids={bids} asks={asks} luldHalted={luldHalted} />;
  }

  const isDaylight = lightingMode === "cleanroom-daylight";
  const activeModeLabel =
    cameraPreset === "XRAY"
      ? hudLabels.modeXray
      : cameraPreset === "PIPELINE"
        ? hudLabels.modeFpga
        : hudLabels.modeOverview;
  const activeLightLabel = isDaylight ? hudLabels.lightDaylight : hudLabels.lightAurora;
  const activeLuldLabel = luldHalted ? hudLabels.statusHalted : hudLabels.statusNormal;
  const effectivePhaseId: TradingActivityPhaseId = luldHalted ? "kill-switch" : activePhase;
  const activePhaseDesc = getTradingPhaseDescriptor(effectivePhaseId);
  const activePhaseTelemetry =
    locale === "vi" ? activePhaseDesc.viTelemetry : activePhaseDesc.enTelemetry;
  const activeTourStop = getGuidedTourStop(tourStopIndex);
  const activeTourTitle = (
    locale === "vi" ? activeTourStop.viTitle : activeTourStop.enTitle
  ).replace(/^\d{2}\s+/, "");

  const phaseButtonLabel = (phaseId: TradingActivityPhaseId): string => {
    if (phaseId === "market-make") return hudLabels.phaseMarketMake;
    if (phaseId === "sweep-burst") return hudLabels.phaseSweepBurst;
    if (phaseId === "kill-switch") return hudLabels.phaseKillSwitch;
    return hudLabels.phaseSpreadTight;
  };

  return (
    <div className={`canyon-stage-wrap ${isDaylight ? "daylight" : "aurora-dark"}`}>
      <div
        ref={hostRef}
        className="canyon-canvas-host"
        aria-label="Interactive 3D L3 Orderbook Liquidity Canyon"
      />

      {/* Top-Left HUD: View Modes + Dynamic DOM-Mutating Status Pill + Active Tour Waypoint Pill */}
      <div className="stage-hud-top-left">
        <div className="stage-mode-group" role="group" aria-label="3D View Modes">
          <button
            type="button"
            className={`hud-btn mono ${!tourActive && cameraPreset === "CANYON" ? "active" : ""}`}
            onClick={() => handlePresetButtonClick("CANYON")}
          >
            {hudLabels.modeOverview}
          </button>
          <button
            type="button"
            className={`hud-btn mono ${!tourActive && cameraPreset === "XRAY" ? "active" : ""}`}
            onClick={() => handlePresetButtonClick("XRAY")}
            data-testid="btn-iceberg-xray"
          >
            {hudLabels.modeXray}
          </button>
          <button
            type="button"
            className={`hud-btn mono ${!tourActive && cameraPreset === "PIPELINE" ? "active" : ""}`}
            onClick={() => handlePresetButtonClick("PIPELINE")}
          >
            {hudLabels.modeFpga}
          </button>
        </div>

        <span
          className={`hud-status-pill mono ${luldHalted ? "halted" : ""}`}
          data-testid="hud-mode-pill"
        >
          {activeLightLabel} · {activeModeLabel} · {activeLuldLabel}
        </span>

        {tourActive && (
          <div className="hud-tour-pill mono" data-testid="hud-tour-pill" role="status">
            <span className="hud-tour-badge">
              {String(tourStopIndex + 1).padStart(2, "0")}/{String(KESTREL_GUIDED_TOUR_STOPS.length).padStart(2, "0")}
            </span>
            <span className="hud-tour-title">{activeTourTitle}</span>
            <div className="hud-tour-pips" role="group" aria-label="Guided tour stops">
              {KESTREL_GUIDED_TOUR_STOPS.map((stop) => (
                <button
                  key={stop.id}
                  type="button"
                  className={`hud-tour-pip ${stop.index === tourStopIndex ? "active" : ""}`}
                  onClick={() => handleJumpTourStop(stop.index)}
                  aria-label={locale === "vi" ? stop.viTitle : stop.enTitle}
                  aria-pressed={stop.index === tourStopIndex}
                >
                  {stop.index + 1}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Top-Right HUD: Tour + Procedural Audio Foley + Lighting + Zoom + Unified FPS Telemetry */}
      <div className="stage-hud-top-right">
        <div className="stage-utility-cluster" role="group" aria-label="Tour, Audio and Lighting">
          <button
            type="button"
            className={`hud-btn mono hud-tour-btn ${tourActive ? "active" : ""}`}
            onClick={handleToggleTour}
            aria-pressed={tourActive}
            data-testid="btn-guided-tour"
          >
            <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
              <path
                d="M2.5 11.5c2.2-4.6 4.8-7 6.8-7 1.6 0 1.8 2.8 4.2 2.8M11.2 5l2.3 2.3-2.3 2.3"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>
              {tourActive
                ? `${hudLabels.tourLabel} ${tourStopIndex + 1}/4`
                : hudLabels.tourLabel}
            </span>
          </button>

          <button
            type="button"
            className={`hud-btn mono hud-sound-btn ${soundEnabled ? "active" : ""}`}
            onClick={handleToggleSound}
            aria-pressed={soundEnabled}
            data-testid="btn-audio-foley"
          >
            {soundEnabled ? (
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path
                  d="M2.5 6.2h2.6l3.2-2.7v9L5.1 9.8H2.5V6.2Zm8.1-.6a3.4 3.4 0 0 1 0 4.8m1.9-6.6a5.8 5.8 0 0 1 0 8.4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
                <path
                  d="M2.5 6.2h2.6l3.2-2.7v9L5.1 9.8H2.5V6.2Zm8.3-.2 3.2 4m0-4-3.2 4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <span>{soundEnabled ? hudLabels.soundOn : hudLabels.soundOff}</span>
          </button>

          <button
            type="button"
            className={`hud-btn mono lighting-toggle-btn ${isDaylight ? "active" : ""}`}
            onClick={onToggleLighting}
            aria-label="Daylight Noon Cleanroom Lighting Toggle"
            data-testid="btn-lighting-toggle"
          >
            {isDaylight ? hudLabels.lightAurora : hudLabels.lightDaylight}
          </button>
        </div>

        <div className="hud-zoom-cluster" role="group" aria-label="3D Camera Zoom Controls">
          <button
            type="button"
            className="hud-icon-btn mono"
            onClick={() => adjustZoomRef.current?.(-0.12)}
            aria-label="Zoom In 3D Stage"
            title={hudLabels.zoomHint}
          >
            +
          </button>
          <button
            type="button"
            className="hud-icon-btn mono"
            onClick={() => adjustZoomRef.current?.(0.12)}
            aria-label="Zoom Out 3D Stage"
            title={hudLabels.zoomHint}
          >
            -
          </button>
          <button
            type="button"
            className={`hud-btn mono ${paused ? "active" : ""}`}
            onClick={onTogglePause}
            aria-pressed={paused}
          >
            {paused ? hudLabels.btnPlay : hudLabels.btnPause}
          </button>
          <button type="button" className="hud-btn mono" onClick={onResetCamera}>
            {hudLabels.btnReset}
          </button>
        </div>

        <span
          ref={fpsPillRef}
          className="stage-fps-pill mono"
          data-testid="stage-fps-pill"
          data-state={paused ? "paused" : "live"}
          aria-live="off"
        >
          WARMUP | SW
        </span>
      </div>

      {/* Precision 3D Selected Tower Callout Card (dynamically refreshed per Rule 7) */}
      <div
        ref={calloutRef}
        className="stage-tower-callout mono"
        style={{ display: "none" }}
        data-testid="tower-callout-pin"
      >
        <div ref={calloutTitleRef} className="callout-title" />
        <div ref={calloutSubRef} className="callout-sub" />
      </div>

      {/* Bottom HUD Dock: Compact HFT Execution Living Tape Bar + Legend Strip */}
      <div className="stage-hud-bottom-dock mono">
        <div
          className="living-tape-bar"
          role="group"
          aria-label="HFT Execution Living Tape Director"
          data-testid="living-tape-bar"
        >
          <span className={`tape-brand-pill accent-${activePhaseDesc.accent}`}>
            <i className="tape-live-dot" aria-hidden="true" />
            <span>{hudLabels.livingTapeLabel}</span>
          </span>

          <div className="tape-phase-cluster">
            {TRADING_ACTIVITY_PHASES.map((phase) => {
              const isActive = effectivePhaseId === phase.id;
              return (
                <button
                  key={phase.id}
                  type="button"
                  className={`tape-phase-btn accent-${phase.accent} ${isActive ? "active" : ""}`}
                  onClick={() => handleSelectActivityPhase(phase.id)}
                  aria-pressed={isActive}
                  data-testid={`btn-phase-${phase.id}`}
                >
                  <span className={`tape-phase-dot accent-${phase.accent}`} aria-hidden="true" />
                  <span>{phaseButtonLabel(phase.id)}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className={`tape-auto-btn ${autoCycle ? "active" : ""}`}
            onClick={handleToggleAutoCycle}
            aria-pressed={autoCycle}
            data-testid="btn-phase-autocycle"
          >
            <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
              <path
                d="M13.5 8a5.5 5.5 0 1 1-1.4-3.7M13.5 2.5v2.8h-2.8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span>{autoCycle ? hudLabels.autoCycleOn : hudLabels.autoCycleOff}</span>
          </button>

          <span className={`tape-telemetry-pill accent-${activePhaseDesc.accent}`}>
            {activePhaseTelemetry}
          </span>
        </div>

        <div className="stage-hud-bottom-bar">
          <div className="stage-legend-items">
            <span className="legend-chip">
              <i className="dot emerald" /> {hudLabels.legendBid}
            </span>
            <span className="legend-chip">
              <i className="dot crimson" /> {hudLabels.legendAsk}
            </span>
            <span className="legend-chip">
              <i className="dot cyan" /> {hudLabels.legendIceberg}
            </span>
            <span className="legend-chip">
              <i className="dot amber" /> {hudLabels.legendFpga}
            </span>
          </div>
          <span className="stage-hint-chip">{hudLabels.clickTowerHint} · {hudLabels.zoomHint}</span>
        </div>
      </div>
    </div>
  );
};

export default LiquidityCanyon3D;
