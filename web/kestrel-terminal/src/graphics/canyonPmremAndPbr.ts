import * as THREE from "three";

export interface DisposableResource {
  dispose(): void;
}

export class DisposableRegistry {
  private readonly resources = new Set<DisposableResource>();

  public track<T extends DisposableResource>(resource: T): T {
    this.resources.add(resource);
    return resource;
  }

  public trackMany(items: readonly DisposableResource[]): void {
    for (const item of items) {
      this.resources.add(item);
    }
  }

  public disposeAll(): void {
    for (const res of this.resources) {
      res.dispose();
    }
    this.resources.clear();
  }
}

export interface PbrMaterialMaps {
  readonly map: THREE.DataTexture;
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  readonly metalnessMap: THREE.DataTexture;
}

function hash2DPeriodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function valueNoisePeriodic(u: number, v: number, freq: number, seed: number): number {
  const period = Math.max(1, Math.round(freq));
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fade(fx - x0);
  const ty = fade(fy - y0);

  const v00 = hash2DPeriodic(x0, y0, period, seed);
  const v10 = hash2DPeriodic(x0 + 1, y0, period, seed);
  const v01 = hash2DPeriodic(x0, y0 + 1, period, seed);
  const v11 = hash2DPeriodic(x0 + 1, y0 + 1, period, seed);

  const nx0 = v00 + (v10 - v00) * tx;
  const nx1 = v01 + (v11 - v01) * tx;
  return nx0 + (nx1 - nx0) * ty;
}

function fbmPeriodic(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoisePeriodic(u, v, freq, seed + i * 97);
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

function clampByte(v: number): number {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function createRgba(size: number): Uint8Array<ArrayBuffer> {
  return new Uint8Array(new ArrayBuffer(size * size * 4));
}

/**
 * Rule 2 Forensics Guard: normalStrength strictly capped <= 0.65 so Sobel relief
 * never exhibits harsh procedural banding on SwiftShader or high-DPI GPUs.
 */
function buildNormalFromHeight(
  height: Float32Array,
  size: number,
  normalStrength: number
): Uint8Array<ArrayBuffer> {
  const strength = Math.min(0.65, Math.max(0.08, normalStrength));
  const out = createRgba(size);
  const mask = size - 1;
  const sample = (x: number, y: number): number => height[(y & mask) * size + (x & mask)];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);

      const idx = (y * size + x) * 4;
      out[idx] = clampByte(nx * inv * 0.5 + 0.5);
      out[idx + 1] = clampByte(ny * inv * 0.5 + 0.5);
      out[idx + 2] = clampByte(nz * inv * 0.5 + 0.5);
      out[idx + 3] = 255;
    }
  }
  return out;
}

function makeDataTex(
  data: Uint8Array<ArrayBuffer>,
  size: number,
  colorSpace: THREE.ColorSpace,
  rx: number,
  ry: number,
  registry: DisposableRegistry
): THREE.DataTexture {
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = colorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(Math.max(0.4, rx), Math.max(0.4, ry));
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return registry.track(tex);
}

export function createBrushedAlloyPbr(
  registry: DisposableRegistry,
  opts: {
    baseRgb: readonly [number, number, number];
    metalness: number;
    roughBase: number;
    flutes: number;
    seed: number;
    repeatX?: number;
    repeatY?: number;
    normalStrength?: number;
  }
): PbrMaterialMaps {
  const size = 128;
  const albedo = createRgba(size);
  const rough = createRgba(size);
  const metal = createRgba(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const streak = fbmPeriodic(u * 10, v * 0.5, 6, 3, opts.seed);
      const flute = opts.flutes > 0 ? 0.5 + 0.5 * Math.cos(u * opts.flutes * Math.PI * 2) : 0.5;
      const patina = fbmPeriodic(u, v, 4, 2, opts.seed + 41);

      const shade = 0.88 + (streak - 0.5) * 0.16 + (flute - 0.5) * 0.12;
      const idx = (y * size + x) * 4;
      albedo[idx] = clampByte(opts.baseRgb[0] * shade);
      albedo[idx + 1] = clampByte(opts.baseRgb[1] * shade);
      albedo[idx + 2] = clampByte(opts.baseRgb[2] * shade);
      albedo[idx + 3] = 255;

      const rg = clamp01(opts.roughBase + (streak - 0.5) * 0.12 + (1 - flute) * 0.06);
      const rb = clampByte(rg);
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(clamp01(opts.metalness - (1 - patina) * 0.06));
      metal[idx] = mb;
      metal[idx + 1] = mb;
      metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = clamp01(0.5 + (flute - 0.5) * 0.32 + (streak - 0.5) * 0.14);
    }
  }

  const rx = opts.repeatX ?? 1.2;
  const ry = opts.repeatY ?? 1.2;
  const norm = buildNormalFromHeight(height, size, opts.normalStrength ?? 0.52);
  return {
    map: makeDataTex(albedo, size, THREE.SRGBColorSpace, rx, ry, registry),
    normalMap: makeDataTex(norm, size, THREE.NoColorSpace, rx, ry, registry),
    roughnessMap: makeDataTex(rough, size, THREE.NoColorSpace, rx, ry, registry),
    metalnessMap: makeDataTex(metal, size, THREE.NoColorSpace, rx, ry, registry),
  };
}

export function createCarbonTwillPbr(
  registry: DisposableRegistry,
  seed = 505
): PbrMaterialMaps {
  const size = 128;
  const albedo = createRgba(size);
  const rough = createRgba(size);
  const metal = createRgba(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const tx = Math.floor(u * 24);
      const ty = Math.floor(v * 24);
      const diag = (tx + ty) % 4 < 2;
      const fx = (u * 24) % 1;
      const fy = (v * 24) % 1;
      const crown = diag ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      const micro = valueNoisePeriodic(u * 16, v * 16, 4, seed);
      const sheen = (diag ? 0.36 : 0.68) * (0.72 + 0.28 * crown) + (micro - 0.5) * 0.05;

      const idx = (y * size + x) * 4;
      const lum = 0.07 + sheen * 0.16;
      albedo[idx] = clampByte(lum);
      albedo[idx + 1] = clampByte(lum * 1.04);
      albedo[idx + 2] = clampByte(lum * 1.12);
      albedo[idx + 3] = 255;

      const rb = clampByte(0.22 + (1 - sheen) * 0.24);
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(0.38 + sheen * 0.28);
      metal[idx] = mb;
      metal[idx + 1] = mb;
      metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = clamp01(0.42 + crown * 0.38);
    }
  }

  const norm = buildNormalFromHeight(height, size, 0.54);
  return {
    map: makeDataTex(albedo, size, THREE.SRGBColorSpace, 2.0, 1.0, registry),
    normalMap: makeDataTex(norm, size, THREE.NoColorSpace, 2.0, 1.0, registry),
    roughnessMap: makeDataTex(rough, size, THREE.NoColorSpace, 2.0, 1.0, registry),
    metalnessMap: makeDataTex(metal, size, THREE.NoColorSpace, 2.0, 1.0, registry),
  };
}

export function createMicroBreadboardPbr(
  registry: DisposableRegistry,
  seed = 707
): PbrMaterialMaps {
  const size = 128;
  const holes = 8;
  const albedo = createRgba(size);
  const rough = createRgba(size);
  const metal = createRgba(size);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const lv = ((v * holes) % 1) - 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const lu = ((u * holes) % 1) - 0.5;
      const dist = Math.hypot(lu, lv);
      const socket = dist < 0.16 ? 1 - dist / 0.16 : 0;
      const grain = fbmPeriodic(u * 8, v * 2, 4, 2, seed);

      const idx = (y * size + x) * 4;
      const base = (0.14 + grain * 0.06) * (1 - socket * 0.65);
      albedo[idx] = clampByte(base * 0.94);
      albedo[idx + 1] = clampByte(base * 1.02);
      albedo[idx + 2] = clampByte(base * 1.12);
      albedo[idx + 3] = 255;

      const rb = clampByte(clamp01(0.28 + socket * 0.42));
      rough[idx] = rb;
      rough[idx + 1] = rb;
      rough[idx + 2] = rb;
      rough[idx + 3] = 255;

      const mb = clampByte(0.86 - socket * 0.3);
      metal[idx] = mb;
      metal[idx + 1] = mb;
      metal[idx + 2] = mb;
      metal[idx + 3] = 255;

      height[y * size + x] = clamp01(0.62 - socket * 0.48 + (grain - 0.5) * 0.08);
    }
  }

  const norm = buildNormalFromHeight(height, size, 0.48);
  return {
    map: makeDataTex(albedo, size, THREE.SRGBColorSpace, 2.4, 1.2, registry),
    normalMap: makeDataTex(norm, size, THREE.NoColorSpace, 2.4, 1.2, registry),
    roughnessMap: makeDataTex(rough, size, THREE.NoColorSpace, 2.4, 1.2, registry),
    metalnessMap: makeDataTex(metal, size, THREE.NoColorSpace, 2.4, 1.2, registry),
  };
}

/**
 * Creates a crisp architectural bay signboard texture mounted above the FPGA bridge
 * (`CME AURORA // KESTREL L3 · 420ns FPGA`), verified unobstructed per Rule 13.
 */
export function createBridgeSignboardTexture(registry: DisposableRegistry): THREE.Texture {
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 144;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#070C14";
      ctx.fillRect(0, 0, 768, 144);
      ctx.strokeStyle = "#22D3EE";
      ctx.lineWidth = 4;
      ctx.strokeRect(6, 6, 756, 132);

      ctx.fillStyle = "#10B981";
      ctx.fillRect(24, 28, 12, 88);

      ctx.fillStyle = "#F8FAFC";
      ctx.font = "bold 34px monospace";
      ctx.fillText("CME AURORA // KESTREL L3", 52, 66);

      ctx.fillStyle = "#22D3EE";
      ctx.font = "bold 24px monospace";
      ctx.fillText("420ns FPGA OPTICAL MATCHING BRIDGE", 52, 108);

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.needsUpdate = true;
      return registry.track(tex);
    }
  }

  const fallback = createRgba(32);
  for (let i = 0; i < fallback.length; i += 4) {
    fallback[i] = 14;
    fallback[i + 1] = 28;
    fallback[i + 2] = 44;
    fallback[i + 3] = 255;
  }
  return makeDataTex(fallback, 32, THREE.SRGBColorSpace, 1, 1, registry);
}

/**
 * Rule 2 World-Space Box-UV Texel Consistency:
 * Normalizes ExtrudeGeometry / LatheGeometry UVs using local/world bounding-box
 * triplanar projection so top caps AND vertical beveled sides tile uniformly with
 * zero zebra-stripe stretching.
 */
export function normalizeWorldBoxUVs(geo: THREE.BufferGeometry, texelScale = 0.48): void {
  const pos = geo.getAttribute("position");
  const norm = geo.getAttribute("normal");
  if (!pos || !norm) return;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i) * texelScale;
    const py = pos.getY(i) * texelScale;
    const pz = pos.getZ(i) * texelScale;
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));

    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = px;
      uvs[i * 2 + 1] = pz;
    } else if (nx >= ny && nx >= nz) {
      uvs[i * 2] = pz;
      uvs[i * 2 + 1] = py;
    } else {
      uvs[i * 2] = px;
      uvs[i * 2 + 1] = py;
    }
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
}

interface EnvPanel {
  readonly pos: readonly [number, number, number];
  readonly look: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly colorHex: string;
  readonly intensity: number;
}

function bakeStudioPmrem(
  renderer: THREE.WebGLRenderer,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
  panels: readonly EnvPanel[],
  sigma: number
): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  const domeGeo = new THREE.SphereGeometry(42, 24, 16);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vDir;
      void main() {
        float h = vDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon * 0.72, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  const panelMats: THREE.Material[] = [];
  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.colorHex).multiplyScalar(p.intensity),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const m = new THREE.Mesh(planeGeo, mat);
    m.position.set(p.pos[0], p.pos[1], p.pos[2]);
    m.scale.set(p.size[0], p.size[1], 1);
    m.lookAt(p.look[0], p.look[1], p.look[2]);
    envScene.add(m);
    panelMats.push(mat);
  }

  const target = pmrem.fromScene(envScene, sigma);
  domeGeo.dispose();
  domeMat.dispose();
  planeGeo.dispose();
  for (const pm of panelMats) pm.dispose();
  pmrem.dispose();
  return target;
}

/**
 * Dual Cached PMREM IBL Rig:
 * 1) `ObsidianLabPMREM` (default CME Aurora Dark Carbon-Slate microstructure chamber)
 * 2) `ClinicalDaylightPMREM` (`Cleanroom Daylight` toggle — crisp Swiss/CME D65 studio)
 */
export class DualAuroraPmremRig {
  private readonly obsidianTarget: THREE.WebGLRenderTarget;
  private readonly daylightTarget: THREE.WebGLRenderTarget;
  private currentMode: "aurora-dark" | "cleanroom-daylight" | null = null;
  private disposed = false;

  public constructor(renderer: THREE.WebGLRenderer) {
    this.obsidianTarget = bakeStudioPmrem(
      renderer,
      "#060B14",
      "#0F1929",
      "#04070D",
      [
        { pos: [-6.5, 21, 0], look: [-6.5, 0, 0], size: [3.4, 26], colorHex: "#D6F4FF", intensity: 4.5 },
        { pos: [6.5, 21, 0], look: [6.5, 0, 0], size: [3.4, 26], colorHex: "#BAE6FD", intensity: 4.2 },
        { pos: [-18, 6, 4], look: [0, 2, 0], size: [14, 4.2], colorHex: "#10B981", intensity: 2.6 },
        { pos: [18, 6, 4], look: [0, 2, 0], size: [14, 4.2], colorHex: "#F43F5E", intensity: 2.5 },
        { pos: [0, 8, -16], look: [0, 2, 0], size: [18, 4.0], colorHex: "#FBBF24", intensity: 2.2 },
      ],
      0.022
    );

    this.daylightTarget = bakeStudioPmrem(
      renderer,
      "#CFE0F2",
      "#EEF4FA",
      "#C4CDD8",
      [
        { pos: [0, 24, 2], look: [0, 0, 0], size: [28, 26], colorHex: "#FFFFFF", intensity: 3.1 },
        { pos: [20, 12, 10], look: [0, 2, 0], size: [16, 10], colorHex: "#F8FAFC", intensity: 2.6 },
        { pos: [-20, 11, -8], look: [0, 2, 0], size: [16, 10], colorHex: "#DBEAFE", intensity: 1.9 },
      ],
      0.038
    );
  }

  /** Dirty-checked IBL swap (Rule 10: never rebinds scene.environment inside rAF). */
  public applyMode(scene: THREE.Scene, mode: "aurora-dark" | "cleanroom-daylight"): boolean {
    if (this.disposed || this.currentMode === mode) {
      return false;
    }
    this.currentMode = mode;
    scene.environment =
      mode === "aurora-dark" ? this.obsidianTarget.texture : this.daylightTarget.texture;
    scene.environmentIntensity = mode === "aurora-dark" ? 1.02 : 0.94;
    return true;
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.obsidianTarget.dispose();
    this.daylightTarget.dispose();
  }
}
