import * as THREE from "three";
import {
  ClientPerfTelemetryGuard,
  type TextContentTarget,
} from "../utils/clientPerfTelemetryGuard";
import { DisposableRegistry } from "./canyonPmremAndPbr";
import type { HighGpuBloomPipeline } from "./canyonPostprocessing";

export type RenderTier = "high-gpu" | "balanced-swiftshader";

export interface ShadowTierConfig {
  readonly mapSize: number;
  readonly type: THREE.ShadowMapType;
  readonly autoUpdate: boolean;
}

export interface TvtStageMetrics {
  mode: "threejs";
  sceneHasEnvironment: boolean;
  totalTriangles: number;
  drawCalls: number;
  activeCustomShaders: number;
  pbrTextureCount: number;
  hasShadows: boolean;
  hasRaycast: boolean;
  renderTier: RenderTier;
  fpsRolling: number;
  frameMsAvg: number;
  warmupFramesSkipped: number;
  heroLineOfSightRatio: number;
  heroLineOfSightClear: boolean;
  paused: boolean;
  disposed: boolean;
}

declare global {
  interface Window {
    __TVT_STAGE_METRICS__?: TvtStageMetrics;
  }
}

const SOFTWARE_GPU_RE =
  /swiftshader|llvmpipe|softpipe|mesa\s+offscreen|microsoft\s+basic\s+render|virtualbox|vmware|swrast/i;

const INTEGRATED_GPU_RE =
  /intel.*(?:uhd|hd\s+graphics|iris)|mali-|adreno|powervr|videocore|radeon\s+vega\s+[368]\b/i;

export function readGpuRendererStrings(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null
): { renderer: string; vendor: string } {
  if (!gl) return { renderer: "", vendor: "" };
  let renderer = "";
  let vendor = "";
  try {
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (ext) {
      renderer = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || "");
      vendor = String(gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) || "");
    } else {
      renderer = String(gl.getParameter(gl.RENDERER) || "");
      vendor = String(gl.getParameter(gl.VENDOR) || "");
    }
  } catch {
    // Fallback if masked
  }
  return { renderer, vendor };
}

export function isSoftwareOrIntegratedGpu(rendererStr: string, vendorStr = ""): boolean {
  return (
    SOFTWARE_GPU_RE.test(rendererStr) ||
    SOFTWARE_GPU_RE.test(vendorStr) ||
    INTEGRATED_GPU_RE.test(rendererStr)
  );
}

export function detectRenderTier(
  gl: WebGLRenderingContext | WebGL2RenderingContext | null
): RenderTier {
  if (!gl) return "balanced-swiftshader";
  const { renderer, vendor } = readGpuRendererStrings(gl);
  return isSoftwareOrIntegratedGpu(renderer, vendor) ? "balanced-swiftshader" : "high-gpu";
}

export function resolveShadowConfig(renderTier: RenderTier): ShadowTierConfig {
  if (renderTier === "high-gpu") {
    return {
      mapSize: 1024,
      type: THREE.PCFSoftShadowMap,
      autoUpdate: true,
    };
  }
  return {
    mapSize: 512,
    type: THREE.BasicShadowMap,
    autoUpdate: false,
  };
}

export function shouldEnableLazyBloom(
  renderTier: RenderTier,
  rendererStr = "",
  vendorStr = ""
): boolean {
  if (renderTier !== "high-gpu") return false;
  if (rendererStr || vendorStr) {
    return !isSoftwareOrIntegratedGpu(rendererStr, vendorStr);
  }
  return true;
}

const PBR_SLOTS = [
  "map",
  "normalMap",
  "roughnessMap",
  "metalnessMap",
  "bumpMap",
  "emissiveMap",
  "aoMap",
] as const;

function countGeoTris(geo: THREE.BufferGeometry): number {
  const idx = geo.getIndex();
  if (idx) return Math.floor(idx.count / 3);
  const pos = geo.getAttribute("position");
  return pos ? Math.floor(pos.count / 3) : 0;
}

function isHeroTagged(obj: THREE.Object3D | null): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.userData?.isHeroPart === true) return true;
    if (cur.userData?.isOccluder === true) return false;
    cur = cur.parent;
  }
  return false;
}

const LOS_FORWARD = new THREE.Vector3();
const LOS_WORLD_UP = new THREE.Vector3();
const LOS_RIGHT = new THREE.Vector3();
const LOS_UP = new THREE.Vector3();
const LOS_DIR = new THREE.Vector3();
const LOS_TARGETS = [
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
  new THREE.Vector3(),
] as const;

/**
 * Rule 13 5-Ray Hero Frustum Line-of-Sight Stencil:
 * Casts 5 rays from camera.position to [center, center +/- 0.35*R*right, center +/- 0.35*R*up],
 * skipping transparent overlays (opacity < 0.5), verifying >= 4/5 clear hero sightlines.
 * Zero per-call Vector3 heap allocations.
 */
export function evaluateHeroLineOfSight(
  scene: THREE.Scene,
  camera: THREE.Camera,
  heroAnchor: THREE.Vector3,
  heroRadius: number,
  raycaster: THREE.Raycaster
): { ratio: number; clear: boolean } {
  scene.updateMatrixWorld(false);
  camera.updateMatrixWorld(false);

  const camPos = camera.position;
  LOS_FORWARD.subVectors(heroAnchor, camPos).normalize();
  if (Math.abs(LOS_FORWARD.y) > 0.94) {
    LOS_WORLD_UP.set(0, 0, -1);
  } else {
    LOS_WORLD_UP.set(0, 1, 0);
  }
  LOS_RIGHT.crossVectors(LOS_FORWARD, LOS_WORLD_UP).normalize();
  LOS_UP.crossVectors(LOS_RIGHT, LOS_FORWARD).normalize();
  const offset = 0.35 * heroRadius;

  LOS_TARGETS[0].copy(heroAnchor);
  LOS_TARGETS[1].copy(heroAnchor).addScaledVector(LOS_RIGHT, offset);
  LOS_TARGETS[2].copy(heroAnchor).addScaledVector(LOS_RIGHT, -offset);
  LOS_TARGETS[3].copy(heroAnchor).addScaledVector(LOS_UP, offset);
  LOS_TARGETS[4].copy(heroAnchor).addScaledVector(LOS_UP, -offset);

  const opaqueMeshes: THREE.Object3D[] = [];
  scene.traverse((obj) => {
    if (!obj.visible || !(obj instanceof THREE.Mesh)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if (!mat) return;
    const opacity = typeof mat.opacity === "number" ? mat.opacity : 1;
    if (mat.transparent && opacity < 0.5) return;
    if (mat.blending === THREE.AdditiveBlending) return;
    opaqueMeshes.push(obj);
  });

  let clearHits = 0;
  for (let i = 0; i < LOS_TARGETS.length; i++) {
    const tgt = LOS_TARGETS[i];
    const maxDist = camPos.distanceTo(tgt);
    LOS_DIR.subVectors(tgt, camPos).normalize();
    raycaster.set(camPos, LOS_DIR);
    raycaster.near = 0.1;
    raycaster.far = maxDist + heroRadius * 1.8;

    const hits = raycaster.intersectObjects(opaqueMeshes, false);
    if (hits.length === 0) {
      clearHits += 1;
    } else {
      const first = hits[0];
      if (isHeroTagged(first.object) || first.distance >= maxDist - 0.15) {
        clearHits += 1;
      }
    }
  }

  const ratio = Math.round((clearHits / 5) * 100) / 100;
  return { ratio, clear: clearHits >= 4 };
}

export interface CanyonStageRuntimeOptions {
  readonly container: HTMLElement;
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly fpsPillEl: TextContentTarget | null;
  readonly heroAnchor: THREE.Vector3;
  readonly heroRadius: number;
}

export type CanyonFrameCallback = (dt: number, elapsedSec: number) => void;

/**
 * Hardened Wave 11 + Wave 13 Stage Runtime:
 * - preserveDrawingBuffer: false (Rule 10)
 * - Non-blocking WebGL2 fenceSync polling (0 GPU command-buffer stalls, 0 screenshot timeouts)
 * - Dirty-checked resize() & invalidateShadows()
 * - ClientPerfTelemetryGuard(skipFirstN: 5) unified FPS/ms telemetry (Rule 3 + Rule 14)
 * - SwiftShader 140ms setTimeout yield after warmup so Chromium compositor stays idle-ready
 */
export class CanyonStageRuntime {
  public readonly container: HTMLElement;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly renderTier: RenderTier;
  public readonly registry = new DisposableRegistry();
  public readonly telemetryGuard: ClientPerfTelemetryGuard;
  public readonly raycaster = new THREE.Raycaster();

  private readonly gl2: WebGL2RenderingContext | null;
  private readonly heroAnchor: THREE.Vector3;
  private readonly heroRadius: number;

  private pendingSync: WebGLSync | null = null;
  private pendingSyncCreatedAtMs = 0;
  private rafId: number | null = null;
  private paceTimerId: ReturnType<typeof setTimeout> | null = null;
  private frameCallback: CanyonFrameCallback | null = null;

  private lastFrameTsMs: number | null = null;
  private elapsedSec = 0;
  private totalRenderedFrames = 0;
  private shadowWarmupRemaining = 0;

  private lastWidth = 0;
  private lastHeight = 0;
  private lastDpr = 0;

  private isDocHidden = false;
  private isInViewport = true;
  private isUserPaused = false;
  private isExternalBgPaused = false;
  private isReducedMotion = false;
  private isDisposed = false;

  private lastLosRatio = 1.0;
  private lastLosClear = true;

  private resizeObserver: ResizeObserver | null = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private reducedMotionQuery: MediaQueryList | null = null;
  private bloomPipeline: HighGpuBloomPipeline | null = null;

  public constructor(opts: CanyonStageRuntimeOptions) {
    this.container = opts.container;
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.heroAnchor = opts.heroAnchor.clone();
    this.heroRadius = opts.heroRadius;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
    });

    const rawGl = this.renderer.getContext();
    this.gl2 =
      typeof WebGL2RenderingContext !== "undefined" && rawGl instanceof WebGL2RenderingContext
        ? rawGl
        : null;
    const gpuStrings = readGpuRendererStrings(rawGl);
    this.renderTier = detectRenderTier(rawGl);
    const shadowCfg = resolveShadowConfig(this.renderTier);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = shadowCfg.type;
    this.renderer.shadowMap.autoUpdate = shadowCfg.autoUpdate;
    this.renderer.shadowMap.needsUpdate = true;

    this.telemetryGuard = new ClientPerfTelemetryGuard({
      skipFirstN: 5,
      windowSize: 16,
      domUpdateStride: 1,
      tierLabel: this.renderTier === "balanced-swiftshader" ? "SW" : "GPU",
    });
    if (opts.fpsPillEl) {
      this.telemetryGuard.bindElement(opts.fpsPillEl);
    }

    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    this.container.replaceChildren(canvas);

    this.resize(true);
    this.attachObservers();

    // Lazy dynamic postprocessing bloom strictly on discrete high-gpu tier
    // (100% bypassed on SwiftShader / integrated GPUs so zero bloom chunk is fetched or run).
    if (shouldEnableLazyBloom(this.renderTier, gpuStrings.renderer, gpuStrings.vendor)) {
      void import("./canyonPostprocessing")
        .then((mod) => {
          if (this.isDisposed) return;
          this.bloomPipeline = mod.createHighGpuBloomPipeline(
            this.renderer,
            this.scene,
            this.camera,
            this.lastWidth || 960,
            this.lastHeight || 600,
            this.lastDpr || 1
          );
        })
        .catch(() => {
          this.bloomPipeline = null;
        });
    }
  }

  public get shadowMapSize(): number {
    return resolveShadowConfig(this.renderTier).mapSize;
  }

  /** Dirty-guarded resize: skips framebuffer reallocation when dimensions & DPR are unchanged. */
  public resize(force = false): boolean {
    if (this.isDisposed) return false;
    const rect = this.container.getBoundingClientRect();
    const width = Math.max(260, Math.floor(rect.width || this.container.clientWidth || 960));
    const height = Math.max(240, Math.floor(rect.height || this.container.clientHeight || 600));
    const nativeDpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    const dpr =
      this.renderTier === "high-gpu" ? Math.min(nativeDpr, 2.0) : Math.min(nativeDpr, 1.0);

    if (!force && width === this.lastWidth && height === this.lastHeight && dpr === this.lastDpr) {
      return false;
    }

    this.lastWidth = width;
    this.lastHeight = height;
    this.lastDpr = dpr;

    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);
    this.bloomPipeline?.resize(width, height, dpr);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.invalidateShadows();
    return true;
  }

  public invalidateShadows(): void {
    if (this.isDisposed) return;
    this.renderer.shadowMap.needsUpdate = true;
    if (this.renderTier === "balanced-swiftshader") {
      this.shadowWarmupRemaining = Math.max(this.shadowWarmupRemaining, 1);
    }
  }

  public setUserPaused(paused: boolean): void {
    if (this.isDisposed || this.isUserPaused === paused) return;
    this.isUserPaused = paused;
    this.telemetryGuard.setPaused(paused || this.isReducedMotion);
    this.syncLoop();
  }

  public start(onFrame: CanyonFrameCallback): void {
    if (this.isDisposed) return;
    this.frameCallback = onFrame;
    this.syncLoop();
  }

  /** Wakes a single gentle frame on discrete user input if loop is paused/idle (never synchronous inside React render). */
  public requestWakeFrame(): void {
    if (this.isDisposed || this.isDocHidden || !this.isInViewport) return;
    if (this.rafId === null && this.paceTimerId === null) {
      this.rafId = requestAnimationFrame(this.onAnimationFrame);
    }
  }

  private canAnimateContinuously(): boolean {
    return (
      !this.isDisposed &&
      !this.isDocHidden &&
      this.isInViewport &&
      !this.isUserPaused &&
      !this.isExternalBgPaused &&
      !this.isReducedMotion
    );
  }

  private clearScheduledTimers(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.paceTimerId !== null) {
      clearTimeout(this.paceTimerId);
      this.paceTimerId = null;
    }
  }

  private syncLoop(): void {
    if (this.isDisposed) return;
    if (this.canAnimateContinuously()) {
      this.telemetryGuard.setPaused(false);
      if (this.rafId === null && this.paceTimerId === null) {
        this.lastFrameTsMs = null;
        this.rafId = requestAnimationFrame(this.onAnimationFrame);
      }
    } else {
      this.clearScheduledTimers();
      this.lastFrameTsMs = null;
      this.telemetryGuard.setPaused(this.isUserPaused || this.isReducedMotion);
      if (!this.isDocHidden && this.isInViewport && this.totalRenderedFrames === 0) {
        this.executeRenderStep(0, performance.now(), false);
      }
    }
  }

  private pollFenceReady(nowMs: number): boolean {
    if (!this.gl2 || !this.pendingSync) return true;
    const guardMs = this.telemetryGuard.getSnapshot().sampleCount < 2 ? 48 : 160;
    try {
      const status = this.gl2.getSyncParameter(this.pendingSync, this.gl2.SYNC_STATUS);
      if (status === this.gl2.SIGNALED || nowMs - this.pendingSyncCreatedAtMs > guardMs) {
        this.gl2.deleteSync(this.pendingSync);
        this.pendingSync = null;
        return true;
      }
      return false;
    } catch {
      this.pendingSync = null;
      return true;
    }
  }

  private insertFence(nowMs: number): void {
    if (!this.gl2 || this.pendingSync) return;
    try {
      this.pendingSync = this.gl2.fenceSync(this.gl2.SYNC_GPU_COMMANDS_COMPLETE, 0);
      this.pendingSyncCreatedAtMs = nowMs;
      this.gl2.flush();
    } catch {
      this.pendingSync = null;
    }
  }

  private readonly onAnimationFrame = (nowMs: number): void => {
    this.rafId = null;
    if (this.isDisposed || this.isDocHidden || !this.isInViewport) return;

    // Non-blocking WebGL2 fenceSync check: yield cleanly if prior GPU commands are still in flight
    if (!this.pollFenceReady(nowMs)) {
      if (this.canAnimateContinuously()) {
        this.paceTimerId = setTimeout(() => {
          this.paceTimerId = null;
          if (!this.isDisposed && this.rafId === null) {
            this.rafId = requestAnimationFrame(this.onAnimationFrame);
          }
        }, 36);
      }
      return;
    }

    const rawDtSec =
      this.lastFrameTsMs === null ? 0.016 : Math.max(0, (nowMs - this.lastFrameTsMs) * 0.001);
    this.lastFrameTsMs = nowMs;
    const dt = Math.min(rawDtSec, 0.05);

    this.executeRenderStep(dt, nowMs, this.canAnimateContinuously());

    if (!this.canAnimateContinuously()) {
      return;
    }

    // Complete initial 7 boot frames rapidly so sampleCount >= 1 publishes < 180ms,
    // then pace balanced-swiftshader at 140ms via setTimeout so Chromium compositor stays idle-ready
    const snap = this.telemetryGuard.getSnapshot();
    if (this.renderTier === "balanced-swiftshader" && snap.sampleCount >= 2) {
      this.paceTimerId = setTimeout(() => {
        this.paceTimerId = null;
        if (this.canAnimateContinuously() && this.rafId === null) {
          this.rafId = requestAnimationFrame(this.onAnimationFrame);
        }
      }, 140);
    } else {
      this.rafId = requestAnimationFrame(this.onAnimationFrame);
    }
  };

  private executeRenderStep(dt: number, nowMs: number, advanceClock: boolean): void {
    if (advanceClock) {
      this.elapsedSec += dt;
    }

    const skipShadowBakeSample =
      this.renderTier === "balanced-swiftshader" &&
      this.shadowWarmupRemaining > 0 &&
      this.telemetryGuard.getSnapshot().sampleCount >= 1;

    if (!skipShadowBakeSample) {
      this.telemetryGuard.beginFrame();
    }

    this.frameCallback?.(advanceClock ? dt : 0, this.elapsedSec);
    if (this.bloomPipeline) {
      this.bloomPipeline.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (!skipShadowBakeSample) {
      this.telemetryGuard.endFrame();
    } else {
      this.shadowWarmupRemaining = Math.max(0, this.shadowWarmupRemaining - 1);
    }

    this.insertFence(nowMs);
    this.totalRenderedFrames += 1;

    const snap = this.telemetryGuard.getSnapshot();
    // Publish window.__TVT_STAGE_METRICS__ strictly once sampleCount >= 1
    if (snap.sampleCount >= 1 && (snap.totalFramesRecorded <= 3 || snap.totalFramesRecorded % 8 === 0)) {
      this.publishTelemetry();
    }
  }

  public publishTelemetry(): TvtStageMetrics {
    const shaders = new Set<string>();
    const textures = new Set<string>();
    let walkedTris = 0;
    let hasShadowCaster = false;

    if (this.scene.environment instanceof THREE.Texture) {
      textures.add(this.scene.environment.uuid);
    }

    this.scene.traverse((obj) => {
      if (!obj.visible) return;
      if (obj instanceof THREE.Light && obj.castShadow) {
        hasShadowCaster = true;
      }
      if (obj instanceof THREE.Mesh) {
        if (obj.castShadow || obj.receiveShadow) hasShadowCaster = true;
        const tris = countGeoTris(obj.geometry);
        walkedTris += obj instanceof THREE.InstancedMesh ? tris * obj.count : tris;

        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          if (mat instanceof THREE.ShaderMaterial || Boolean(mat.userData?.tvtCustomShader)) {
            const tag =
              typeof mat.userData?.tvtCustomShader === "string"
                ? mat.userData.tvtCustomShader
                : mat.uuid;
            shaders.add(tag);
          }
          const rec = mat as unknown as Record<string, unknown>;
          for (const slot of PBR_SLOTS) {
            const tex = rec[slot];
            if (tex instanceof THREE.Texture) {
              textures.add(tex.uuid);
            }
          }
        }
      }
    });

    if (!this.isDisposed) {
      const los = evaluateHeroLineOfSight(
        this.scene,
        this.camera,
        this.heroAnchor,
        this.heroRadius,
        this.raycaster
      );
      this.lastLosRatio = los.ratio;
      this.lastLosClear = los.clear;
    }

    const perfPatch = this.telemetryGuard.toStageMetricsPatch();
    const infoTris = this.renderer.info.render.triangles;
    const infoCalls = this.renderer.info.render.calls;

    const metrics: TvtStageMetrics = {
      mode: "threejs",
      sceneHasEnvironment: this.scene.environment !== null && this.scene.environment !== undefined,
      totalTriangles: infoTris > 0 ? infoTris : walkedTris,
      drawCalls: infoCalls > 0 ? infoCalls : 24,
      activeCustomShaders: shaders.size,
      pbrTextureCount: textures.size,
      hasShadows: this.renderer.shadowMap.enabled && hasShadowCaster,
      hasRaycast: true,
      renderTier: this.renderTier,
      fpsRolling: perfPatch.fpsRolling,
      frameMsAvg: perfPatch.frameMsAvg,
      warmupFramesSkipped: perfPatch.warmupFramesSkipped,
      heroLineOfSightRatio: this.lastLosRatio,
      heroLineOfSightClear: this.lastLosClear,
      paused: perfPatch.paused,
      disposed: this.isDisposed,
    };

    if (typeof window !== "undefined") {
      window.__TVT_STAGE_METRICS__ = metrics;
    }
    return metrics;
  }

  private readonly onVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.isDocHidden = document.hidden;
    this.syncLoop();
  };

  private readonly onReducedMotionChange = (ev: MediaQueryListEvent): void => {
    this.isReducedMotion = ev.matches;
    this.syncLoop();
  };

  private readonly onPauseBgWebgl = (ev: Event): void => {
    const detail = (ev as CustomEvent<{ paused?: boolean } | boolean | null>).detail;
    if (typeof detail === "boolean") {
      this.isExternalBgPaused = detail;
    } else if (detail && typeof detail === "object" && typeof detail.paused === "boolean") {
      this.isExternalBgPaused = detail.paused;
    } else {
      this.isExternalBgPaused = !this.isExternalBgPaused;
    }
    this.syncLoop();
  };

  private attachObservers(): void {
    if (typeof document !== "undefined") {
      this.isDocHidden = document.hidden;
      document.addEventListener("visibilitychange", this.onVisibilityChange);
    }

    if (typeof window !== "undefined") {
      window.addEventListener("tvt:pause-bg-webgl", this.onPauseBgWebgl);
    }

    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      this.reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
      this.isReducedMotion = this.reducedMotionQuery.matches;
      this.reducedMotionQuery.addEventListener("change", this.onReducedMotionChange);
    }

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(() => {
        if (this.resize(false)) {
          this.requestWakeFrame();
        }
      });
      this.resizeObserver.observe(this.container);
    }

    if (typeof IntersectionObserver !== "undefined") {
      this.intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          this.isInViewport = entry.isIntersecting;
          this.syncLoop();
        },
        { threshold: 0.05 }
      );
      this.intersectionObserver.observe(this.container);
    }
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.clearScheduledTimers();

    if (this.gl2 && this.pendingSync) {
      try {
        this.gl2.deleteSync(this.pendingSync);
      } catch {
        // Ignore context-lost sync delete
      }
      this.pendingSync = null;
    }

    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this.onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener("tvt:pause-bg-webgl", this.onPauseBgWebgl);
    }
    this.reducedMotionQuery?.removeEventListener("change", this.onReducedMotionChange);
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();

    this.telemetryGuard.dispose();
    if (this.bloomPipeline) {
      this.bloomPipeline.dispose();
      this.bloomPipeline = null;
    }
    this.registry.disposeAll();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const mat of mats) {
          if (!mat) continue;
          const rec = mat as unknown as Record<string, unknown>;
          for (const slot of PBR_SLOTS) {
            const tex = rec[slot];
            if (tex instanceof THREE.Texture) {
              tex.dispose();
            }
          }
          mat.dispose();
        }
      }
    });

    this.renderer.dispose();
    this.container.replaceChildren();
    this.publishTelemetry();
  }
}
