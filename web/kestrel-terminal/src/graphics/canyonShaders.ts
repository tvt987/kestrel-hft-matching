import * as THREE from "three";

// ---------------------------------------------------------------------------
// 1. LiquidityCanyonTowerGLSL
// Instanced volumetric crystalline cliff-wall shader for <= 128 Bid/Ask towers:
// - Opposing Emerald (#10B981) Bid & Crimson-Rose (#F43F5E) Ask glass monoliths
// - L3 FIFO queue order-slice horizontal stratification bands
// - Subsurface Cyan (#22D3EE) Iceberg reserve core transmission
// - Hit-flash recoil pulse on fills + champagne-gold selection rim
// - Smooth X-Ray cutaway slicing (`uCutawayMix`) with solid brushed-titanium poche
// ---------------------------------------------------------------------------

const CANYON_TOWER_VERT = /* glsl */ `
  attribute float aSide;
  attribute float aIcebergRatio;
  attribute float aQueueSlices;
  attribute float aFlashRecoil;
  attribute float aSelected;

  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vSide;
  varying float vIcebergRatio;
  varying float vQueueSlices;
  varying float vFlashRecoil;
  varying float vSelected;

  void main() {
    vUv = uv;
    vLocalPos = position;
    vSide = aSide;
    vIcebergRatio = aIcebergRatio;
    vQueueSlices = aQueueSlices;
    vFlashRecoil = aFlashRecoil;
    vSelected = aSelected;

    vec4 instPos = vec4(position, 1.0);
    vec3 instNorm = normal;
    #ifdef USE_INSTANCING
      instPos = instanceMatrix * instPos;
      instNorm = mat3(instanceMatrix) * instNorm;
    #endif

    vec4 wp = modelMatrix * instPos;
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * instNorm);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CANYON_TOWER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDaylightMix;
  uniform float uCutawayMix;
  uniform float uLuldHalted;
  uniform vec3 uSunDir;

  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;
  varying float vSide;
  varying float vIcebergRatio;
  varying float vQueueSlices;
  varying float vFlashRecoil;
  varying float vSelected;

  void main() {
    // Interactive Iceberg X-Ray Cutaway: peel away front/upper crystalline shell
    // on Iceberg-bearing & inner canyon towers to expose internal Cyan Iceberg cores
    float cutPlane = (0.38 - vLocalPos.z) + (1.02 - vLocalPos.y) * 0.42;
    float cutThreshold = mix(-0.08, 0.58, uCutawayMix);
    if (uCutawayMix > 0.04 && cutPlane < cutThreshold && vLocalPos.y > 0.16) {
      discard;
    }

    vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    float NdotV = max(dot(N, V), 0.001);
    float diff = max(dot(N, L), 0.0);
    vec3 H = normalize(V + L);
    float spec = pow(max(dot(N, H), 0.0), 64.0);
    float fresnel = 0.08 + 0.92 * pow(1.0 - NdotV, 3.6);

    // Emerald Bid (-1) vs Crimson-Rose Ask (+1) institutional CME palette
    vec3 bidDeep = mix(vec3(0.03, 0.24, 0.18), vec3(0.06, 0.38, 0.28), uDaylightMix);
    vec3 bidRim = vec3(0.12, 0.85, 0.60);
    vec3 askDeep = mix(vec3(0.28, 0.04, 0.10), vec3(0.42, 0.08, 0.16), uDaylightMix);
    vec3 askRim = vec3(0.98, 0.30, 0.44);

    bool isBid = vSide < 0.0;
    vec3 bodyCol = isBid ? bidDeep : askDeep;
    vec3 rimCol = isBid ? bidRim : askRim;

    // LULD HALTED amber collar tint on top crest
    if (uLuldHalted > 0.5) {
      float crest = smoothstep(0.72, 1.0, vLocalPos.y);
      rimCol = mix(rimCol, vec3(0.98, 0.72, 0.14), crest * 0.65);
    }

    // Horizontal L3 FIFO queue order-slice stratification lines
    float slices = max(1.0, vQueueSlices);
    float bandPhase = fract(vLocalPos.y * slices);
    float fifoLine = smoothstep(0.90, 0.98, bandPhase) + smoothstep(0.06, 0.0, bandPhase);
    float topCap = smoothstep(0.92, 0.99, vLocalPos.y);

    // Internal Cyan Iceberg reserve glow transmitted through translucent crystal wall
    vec3 cyanIce = vec3(0.13, 0.83, 0.93);
    float coreMask = smoothstep(0.55, 0.08, vLocalPos.y) * (1.0 - fresnel * 0.55);
    float icePulse = 0.78 + 0.22 * sin(uTime * 3.1 + vWorldPos.x * 0.9);
    vec3 icebergGlow = cyanIce * vIcebergRatio * coreMask * (0.65 + uCutawayMix * 0.75) * icePulse;

    // Solid architectural poche & bevel rim along cutaway slice edge
    float cutEdge = 0.0;
    if (uCutawayMix > 0.04) {
      cutEdge = 1.0 - smoothstep(cutThreshold, cutThreshold + 0.11, cutPlane);
    }

    vec3 col;
    if (!gl_FrontFacing && uCutawayMix > 0.08) {
      // Interior crystal chamber wall poche
      vec3 poche = mix(vec3(0.06, 0.12, 0.18), vec3(0.16, 0.24, 0.34), uDaylightMix);
      col = mix(poche + cyanIce * vIcebergRatio * 0.35, vec3(0.20, 0.90, 0.98), cutEdge * 0.85);
    } else {
      float vertGrad = 0.48 + 0.52 * clamp(vLocalPos.y, 0.0, 1.0);
      col = bodyCol * vertGrad * (0.62 + diff * 0.72);
      col += rimCol * (fresnel * 0.78 + fifoLine * 0.22 + topCap * 0.42);
      col += icebergGlow;
      col += vec3(0.95, 0.98, 1.0) * spec * (0.45 + 0.35 * uDaylightMix);
      col = mix(col, vec3(0.22, 0.92, 0.98), cutEdge * 0.82);
    }

    // Hit-flash recoil & click-to-select champagne-gold highlight
    col += vec3(0.99, 0.78, 0.24) * vFlashRecoil * (0.55 + fresnel * 0.65);
    if (vSelected > 0.5) {
      col = mix(col, vec3(0.98, 0.84, 0.42), 0.32 + 0.38 * fresnel);
    }

    float alpha = mix(0.92, 0.76, uCutawayMix * 0.65);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createLiquidityCanyonTowerMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: true,
    vertexShader: CANYON_TOWER_VERT,
    fragmentShader: CANYON_TOWER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDaylightMix: { value: 0 },
      uCutawayMix: { value: 0 },
      uLuldHalted: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
    },
  });
  mat.userData.tvtCustomShader = "LiquidityCanyonTowerGLSL";
  return mat;
}

// ---------------------------------------------------------------------------
// 2. SectionCutawayGLSL
// Translucent Cyan Iceberg Reserve Crystal Cores & Cutaway Retaining Bulkheads:
// Reveals internal hidden Iceberg liquidity (#22D3EE) recessed cleanly inside
// Iceberg price levels with upward FIFO replenishment waves & solid bevel rim.
// ---------------------------------------------------------------------------

const ICEBERG_CUTAWAY_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;

  void main() {
    vLocalPos = position;
    vec4 instPos = vec4(position, 1.0);
    vec3 instNorm = normal;
    #ifdef USE_INSTANCING
      instPos = instanceMatrix * instPos;
      instNorm = mat3(instanceMatrix) * instNorm;
    #endif
    vec4 wp = modelMatrix * instPos;
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * instNorm);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const ICEBERG_CUTAWAY_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uCutawayMix;
  uniform float uDaylightMix;
  uniform vec3 uSunDir;

  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDir);

    float NdotV = max(dot(N, V), 0.001);
    float fresnel = pow(1.0 - NdotV, 2.5);
    float diff = max(dot(N, L), 0.0);
    vec3 H = normalize(V + L);
    float spec = pow(max(dot(N, H), 0.0), 80.0);

    // Upward FIFO Iceberg slice replenishment wave
    float wave = 0.5 + 0.5 * sin(vLocalPos.y * 9.0 - uTime * 3.8 + vWorldPos.x * 0.7);
    float facetFacet = 0.65 + 0.35 * abs(N.x - N.z);

    vec3 deepCyan = mix(vec3(0.04, 0.42, 0.58), vec3(0.06, 0.52, 0.72), uDaylightMix);
    vec3 brightCyan = vec3(0.22, 0.92, 0.99);
    vec3 brassBevel = vec3(0.96, 0.80, 0.38);

    float xrayBoost = 1.0 + uCutawayMix * 0.68;
    vec3 col = mix(deepCyan, brightCyan, fresnel * 0.72 + wave * 0.38) * facetFacet * xrayBoost;
    col += brightCyan * diff * 0.35 + vec3(1.0) * spec * 0.75;
    col = mix(col, brassBevel, uCutawayMix * smoothstep(0.75, 0.98, fresnel) * 0.35);

    float alpha = clamp(0.76 + uCutawayMix * 0.20, 0.65, 0.96);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSectionCutawayCrystalMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    vertexShader: ICEBERG_CUTAWAY_VERT,
    fragmentShader: ICEBERG_CUTAWAY_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uCutawayMix: { value: 0 },
      uDaylightMix: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.42).normalize() },
    },
  });
  mat.userData.tvtCustomShader = "SectionCutawayGLSL";
  return mat;
}

// ---------------------------------------------------------------------------
// 3. PacketStreamBusGLSL
// 420ns FPGA Optical Matching Bridge fiber-optic SerDes conduits:
// - Sub-microsecond golden-amber (#FBBF24) & cyan (#22D3EE) directional packets
// - LULD HALTED amber-crimson lockdown strobe on match lanes while preserving
//   the outer emerald-cyan resting-cancel bypass lane!
// ---------------------------------------------------------------------------

const PACKET_BUS_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const PACKET_BUS_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uSweepBurst;
  uniform float uLuldHalted;
  uniform float uCancelBypassLane;
  uniform float uDaylightMix;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float rim = pow(1.0 - max(dot(N, V), 0.001), 2.2);

    float speed = (2.2 + uSweepBurst * 2.8) * (uLuldHalted > 0.5 && uCancelBypassLane < 0.5 ? 0.15 : 1.0);
    float p1 = fract(vUv.x * 5.0 - uTime * speed);
    float p2 = fract(vUv.x * 5.0 + uTime * speed * 0.88 + 0.37);

    float packetA = smoothstep(0.68, 0.96, p1) * smoothstep(1.0, 0.96, p1);
    float packetB = smoothstep(0.72, 0.96, p2) * smoothstep(1.0, 0.96, p2);
    float packets = max(packetA, packetB * 0.85);

    vec3 baseTube = mix(vec3(0.06, 0.12, 0.20), vec3(0.18, 0.25, 0.36), uDaylightMix);
    vec3 pulseGold = vec3(0.99, 0.76, 0.16);
    vec3 pulseCyan = vec3(0.14, 0.84, 0.95);
    vec3 col;

    if (uLuldHalted > 0.5 && uCancelBypassLane < 0.5) {
      // LULD HALTED lockdown strobe on aggressive matching conduits
      float strobe = 0.55 + 0.45 * sin(uTime * 7.5 + vWorldPos.x * 1.4);
      vec3 haltAmber = mix(vec3(0.92, 0.22, 0.26), vec3(0.98, 0.65, 0.10), strobe);
      col = mix(baseTube, haltAmber, 0.58 + rim * 0.35);
    } else if (uCancelBypassLane > 0.5) {
      // Dedicated resting-order CANCEL bypass lane stays LIVE even during LULD HALTED
      vec3 cancelEmerald = vec3(0.10, 0.88, 0.64);
      col = baseTube + cancelEmerald * (0.35 + packets * 1.65 + rim * 0.45);
    } else {
      vec3 activeTint = mix(pulseCyan, pulseGold, 0.55 + uSweepBurst * 0.42);
      col = baseTube + activeTint * (0.28 + packets * (1.55 + uSweepBurst * 1.1) + rim * 0.42);
    }

    gl_FragColor = vec4(col, 0.95);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPacketStreamBusMaterial(isCancelBypassLane = false): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    vertexShader: PACKET_BUS_VERT,
    fragmentShader: PACKET_BUS_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uSweepBurst: { value: 0 },
      uLuldHalted: { value: 0 },
      uCancelBypassLane: { value: isCancelBypassLane ? 1.0 : 0.0 },
      uDaylightMix: { value: 0 },
    },
  });
  mat.userData.tvtCustomShader = "PacketStreamBusGLSL";
  return mat;
}

// ---------------------------------------------------------------------------
// 4. CarbonSlateFloorGLSL
// Calibrated CME Aurora dark brushed-anodized rack floor (#090D12 default,
// Cleanroom Daylight brushed platinum-slate #DCE4EE toggle) with $0.01 tick
// micro-markings, spread ravine glow, and grounded contact-shadow AO.
// ---------------------------------------------------------------------------

const CARBON_FLOOR_VERT = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const CARBON_FLOOR_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uDaylightMix;
  uniform float uLuldHalted;
  uniform float uSweepBurst;

  varying vec3 vWorldPos;
  varying vec2 vUv;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    // Lightweight 2-octave brushed carbon micro-grain (Rule 10 SwiftShader fast path)
    float g1 = vnoise(vWorldPos.xz * vec2(2.8, 0.65));
    float g2 = vnoise(vWorldPos.xz * vec2(7.5, 1.8));
    float grain = g1 * 0.65 + g2 * 0.35;

    vec3 darkSlate = vec3(0.036, 0.052, 0.074) + (grain - 0.5) * 0.018;
    vec3 lightSlate = vec3(0.84, 0.88, 0.93) + (grain - 0.5) * 0.035;
    vec3 base = mix(darkSlate, lightSlate, uDaylightMix);

    // Calibrated integer price-tick grid ($0.01 canyon spacing)
    vec2 gridMajor = abs(fract(vWorldPos.xz * 0.5 - 0.5) - 0.5) / fwidth(vWorldPos.xz * 0.5);
    float majorLine = 1.0 - min(min(gridMajor.x, gridMajor.y), 1.0);

    vec2 gridMinor = abs(fract(vWorldPos.xz * 2.0 - 0.5) - 0.5) / fwidth(vWorldPos.xz * 2.0);
    float minorLine = 1.0 - min(min(gridMinor.x, gridMinor.y), 1.0);

    vec3 gridCol = mix(vec3(0.12, 0.24, 0.36), vec3(0.56, 0.65, 0.76), uDaylightMix);
    base = mix(base, gridCol, clamp(majorLine * 0.42 + minorLine * 0.14, 0.0, 0.55));

    // Central NBBO midpoint spread ravine luminescence along X = 0
    float spreadChannel = exp(-abs(vWorldPos.x) * 1.45) * smoothstep(9.0, 1.5, abs(vWorldPos.z));
    vec3 spreadCol = uLuldHalted > 0.5
      ? vec3(0.96, 0.62, 0.08)
      : mix(vec3(0.08, 0.74, 0.88), vec3(0.99, 0.76, 0.18), uSweepBurst * 0.55);
    base += spreadCol * spreadChannel * mix(0.28, 0.14, uDaylightMix);

    // Subtle emerald/rose ambient floor reflection under Bid (-X) & Ask (+X) cliffs
    float cliffBandZ = smoothstep(5.8, 1.2, abs(vWorldPos.z));
    float bidBounce = exp(-pow((vWorldPos.x + 4.2) * 0.36, 2.0)) * cliffBandZ;
    float askBounce = exp(-pow((vWorldPos.x - 4.2) * 0.36, 2.0)) * cliffBandZ;
    base += vec3(0.06, 0.72, 0.50) * bidBounce * mix(0.14, 0.06, uDaylightMix);
    base += vec3(0.94, 0.24, 0.36) * askBounce * mix(0.14, 0.06, uDaylightMix);

    // Contact-shadow AO under rear FPGA bridge pylons (x = +/- 6.8, z = -4.6) & cliff footprints
    float pylonL = length(vWorldPos.xz - vec2(-6.8, -4.6));
    float pylonR = length(vWorldPos.xz - vec2(6.8, -4.6));
    float ao = smoothstep(0.35, 1.65, min(pylonL, pylonR));
    base *= 0.68 + 0.32 * ao;

    // Soft radial studio horizon fade directly into scene.background (zero tonemap seam)
    float distCenter = max(
      length((vWorldPos.xz - vec2(0.0, -2.0)) * vec2(0.82, 1.0)),
      max(abs(vWorldPos.x) * 0.82, abs(vWorldPos.z + 2.0))
    );
    float edgeFade = smoothstep(9.2, 15.6, distCenter);

    gl_FragColor = vec4(base, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor.a = 1.0 - edgeFade;
  }
`;

export function createCarbonSlateFloorMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    vertexShader: CARBON_FLOOR_VERT,
    fragmentShader: CARBON_FLOOR_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDaylightMix: { value: 0 },
      uLuldHalted: { value: 0 },
      uSweepBurst: { value: 0 },
    },
  });
  mat.userData.tvtCustomShader = "CarbonSlateFloorGLSL";
  return mat;
}

// ---------------------------------------------------------------------------
// 5. DisruptorSpreadFieldGLSL
// Central LMAX Disruptor 64B cache-line ring-buffer & NBBO spread optical plane
// (kept < 0.42 opacity so Rule 13 5-ray LoS stencil passes cleanly through it).
// ---------------------------------------------------------------------------

const SPREAD_FIELD_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const SPREAD_FIELD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uLuldHalted;
  uniform float uSweepBurst;

  varying vec2 vUv;
  varying vec3 vWorldPos;

  void main() {
    float scan = 0.5 + 0.5 * sin(vUv.y * 28.0 - uTime * 4.2);
    float edgeFade = sin(vUv.x * 3.14159) * (1.0 - smoothstep(0.65, 1.0, vUv.y));
    vec3 tint = uLuldHalted > 0.5
      ? vec3(0.98, 0.65, 0.12)
      : mix(vec3(0.13, 0.83, 0.93), vec3(0.99, 0.78, 0.22), uSweepBurst * 0.6);
    float alpha = clamp((0.10 + scan * 0.16 + uSweepBurst * 0.12) * edgeFade, 0.0, 0.36);
    gl_FragColor = vec4(tint * 1.25, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createDisruptorSpreadFieldMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: SPREAD_FIELD_VERT,
    fragmentShader: SPREAD_FIELD_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uLuldHalted: { value: 0 },
      uSweepBurst: { value: 0 },
    },
  });
  mat.userData.tvtCustomShader = "DisruptorSpreadFieldGLSL";
  return mat;
}
