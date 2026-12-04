import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { PriceLevelSummary } from "../engine/matchingEngine";
import {
  clampFrameDelta,
  createFpsWindow,
  recordFpsFrame,
  shouldRunRenderLoop,
} from "../utils/studioMotion";

export type CameraPreset = "CANYON" | "PIPELINE" | "TOP";

interface LiquidityCanyon3DProps {
  bids: PriceLevelSummary[];
  asks: PriceLevelSummary[];
  tradeCount: number;
  luldHalted: boolean;
  cameraPreset: CameraPreset;
  paused?: boolean;
  resetSignal?: number;
  pausedLabel?: string;
  reducedLabel?: string;
}

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; look: [number, number, number] }> = {
  CANYON: { pos: [0.4, 7.6, 13.4], look: [0, 1.5, 0] },
  PIPELINE: { pos: [12.5, 5.4, 8.8], look: [0, 1.6, 0] },
  TOP: { pos: [0, 16.2, 2.2], look: [0, 0, 0] },
};

const FallbackCanyonSvg: React.FC<{ bids: PriceLevelSummary[]; asks: PriceLevelSummary[]; luldHalted: boolean }> = ({
  bids,
  asks,
  luldHalted,
}) => {
  const bSlice = bids.slice(0, 6);
  const aSlice = asks.slice(0, 6);
  const maxQty = Math.max(100, ...bSlice.map((b) => b.totalQty), ...aSlice.map((a) => a.totalQty));

  return (
    <svg viewBox="0 0 800 320" className="canyon-fallback-svg" role="img" aria-label="3D Orderbook Liquidity Canyon SVG Fallback">
      <rect width="800" height="320" fill="#05080D" />
      <line x1="400" y1="26" x2="400" y2="288" stroke={luldHalted ? "#F59E0B" : "#06B6D4"} strokeWidth="1.5" strokeDasharray="4 4" />
      {bSlice.map((b, i) => {
        const h = Math.max(14, (b.visibleQty / maxQty) * 195);
        const hHid = Math.max(0, (b.hiddenQty / maxQty) * 195);
        const x = 344 - i * 54;
        return (
          <g key={b.priceTicks}>
            <rect x={x} y={270 - h} width="38" height={h} rx="2" fill="#10B981" fillOpacity="0.72" stroke="#34D399" strokeWidth="1" />
            {hHid > 2 && (
              <rect x={x} y={270 - h - hHid - 3} width="38" height={hHid} rx="2" fill="#06B6D4" fillOpacity="0.38" stroke="#22D3EE" strokeDasharray="2 2" />
            )}
            <text x={x + 19} y="290" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {b.price.toFixed(2)}
            </text>
          </g>
        );
      })}
      {aSlice.map((a, i) => {
        const h = Math.max(14, (a.visibleQty / maxQty) * 195);
        const hHid = Math.max(0, (a.hiddenQty / maxQty) * 195);
        const x = 418 + i * 54;
        return (
          <g key={a.priceTicks}>
            <rect x={x} y={270 - h} width="38" height={h} rx="2" fill="#F43F5E" fillOpacity="0.72" stroke="#FB7185" strokeWidth="1" />
            {hHid > 2 && (
              <rect x={x} y={270 - h - hHid - 3} width="38" height={hHid} rx="2" fill="#06B6D4" fillOpacity="0.38" stroke="#22D3EE" strokeDasharray="2 2" />
            )}
            <text x={x + 19} y="290" textAnchor="middle" fill="#94A3B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
              {a.price.toFixed(2)}
            </text>
          </g>
        );
      })}
      <text x="400" y="20" textAnchor="middle" fill={luldHalted ? "#F59E0B" : "#06B6D4"} fontSize="11" fontFamily="JetBrains Mono, monospace">
        {luldHalted ? "LULD CIRCUIT BREAKER HALTED" : "L3 LIQUIDITY CANYON // MATCHING PIPELINE"}
      </text>
    </svg>
  );
};

const LiquidityCanyon3D: React.FC<LiquidityCanyon3DProps> = ({
  bids,
  asks,
  tradeCount,
  luldHalted,
  cameraPreset,
  paused = false,
  resetSignal = 0,
  pausedLabel = "PAUSED | 0 GPU",
  reducedLabel = "REDUCED | 0 GPU",
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fpsPillRef = useRef<HTMLSpanElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  const dataRef = useRef({ bids, asks, luldHalted });
  dataRef.current = { bids, asks, luldHalted };

  const targetCamRef = useRef(CAMERA_PRESETS[cameraPreset]);
  targetCamRef.current = CAMERA_PRESETS[cameraPreset];

  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  const labelsRef = useRef({ paused: pausedLabel, reduced: reducedLabel });
  labelsRef.current = { paused: pausedLabel, reduced: reducedLabel };

  const sparkPulseRef = useRef(0);
  const prevTradeRef = useRef(tradeCount);
  if (tradeCount !== prevTradeRef.current) {
    prevTradeRef.current = tradeCount;
    sparkPulseRef.current = 1.0;
  }

  const rebuildBookRef = useRef<(() => void) | null>(null);
  const syncLoopRef = useRef<(() => void) | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const resetOrbitRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    rebuildBookRef.current?.();
    renderOnceRef.current?.();
  }, [bids, asks, luldHalted]);

  useEffect(() => {
    renderOnceRef.current?.();
  }, [cameraPreset]);

  useEffect(() => {
    if (resetSignal > 0) {
      resetOrbitRef.current?.();
    }
  }, [resetSignal]);

  useEffect(() => {
    syncLoopRef.current?.();
  }, [paused, pausedLabel, reducedLabel]);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch {
      setWebglFailed(true);
      return;
    }

    const width = Math.max(300, container.clientWidth || 720);
    const height = Math.max(260, container.clientHeight || 330);

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.setClearColor(0x05080d, 1);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x05080d, 0.032);

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.CANYON.pos);
    camera.lookAt(...CAMERA_PRESETS.CANYON.look);

    // Lighting
    scene.add(new THREE.AmbientLight(0x94a3b8, 0.85));
    const keyLight = new THREE.DirectionalLight(0x06b6d4, 1.3);
    keyLight.position.set(5, 14, 9);
    scene.add(keyLight);

    const bidGlow = new THREE.PointLight(0x10b981, 2.2, 20);
    bidGlow.position.set(-5.5, 4.5, 2.5);
    scene.add(bidGlow);

    const askGlow = new THREE.PointLight(0xf43f5e, 2.2, 20);
    askGlow.position.set(5.5, 4.5, 2.5);
    scene.add(askGlow);

    // Obsidian grid floor
    const grid = new THREE.GridHelper(24, 24, 0x1e293b, 0x0f172a);
    grid.position.y = 0;
    scene.add(grid);

    // LMAX Disruptor Ring-Buffer floor halo
    const ringGeo = new THREE.RingGeometry(1.55, 1.85, 64);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
    });
    const disruptorRing = new THREE.Mesh(ringGeo, ringMat);
    disruptorRing.rotation.x = -Math.PI / 2;
    disruptorRing.position.y = 0.03;
    scene.add(disruptorRing);

    // Central spread corridor beam
    const beamGeo = new THREE.BoxGeometry(0.1, 5.4, 8.8);
    const beamMat = new THREE.MeshBasicMaterial({ color: 0x06b6d4, transparent: true, opacity: 0.14 });
    const spreadBeam = new THREE.Mesh(beamGeo, beamMat);
    spreadBeam.position.set(0, 2.7, 0);
    scene.add(spreadBeam);

    // Order book towers group
    const bookGroup = new THREE.Group();
    scene.add(bookGroup);

    const bidMat = new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x059669,
      emissiveIntensity: 0.36,
      roughness: 0.25,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    const askMat = new THREE.MeshStandardMaterial({
      color: 0xf43f5e,
      emissive: 0xe11d48,
      emissiveIntensity: 0.36,
      roughness: 0.25,
      metalness: 0.35,
      transparent: true,
      opacity: 0.88,
    });
    const icebergMat = new THREE.MeshStandardMaterial({
      color: 0x06b6d4,
      emissive: 0x0891b2,
      emissiveIntensity: 0.55,
      roughness: 0.15,
      metalness: 0.2,
      transparent: true,
      opacity: 0.52,
    });
    const edgeBidMat = new THREE.LineBasicMaterial({ color: 0x6ee7b7, transparent: true, opacity: 0.7 });
    const edgeAskMat = new THREE.LineBasicMaterial({ color: 0xfda4af, transparent: true, opacity: 0.7 });

    const towerGeos: THREE.BufferGeometry[] = [];

    const clearBookGroup = () => {
      while (bookGroup.children.length > 0) {
        bookGroup.remove(bookGroup.children[0]);
      }
      for (const g of towerGeos) g.dispose();
      towerGeos.length = 0;
    };

    const rebuildBook = () => {
      clearBookGroup();
      const { bids: curBids, asks: curAsks, luldHalted: halted } = dataRef.current;
      const bLevels = curBids.slice(0, 7);
      const aLevels = curAsks.slice(0, 7);
      const maxTotal = Math.max(
        200,
        ...bLevels.map((l) => l.totalQty),
        ...aLevels.map((l) => l.totalQty)
      );

      beamMat.color.setHex(halted ? 0xf59e0b : 0x06b6d4);
      ringMat.color.setHex(halted ? 0xf59e0b : 0x06b6d4);

      const addSideTowers = (levels: PriceLevelSummary[], isBid: boolean) => {
        levels.forEach((lvl, idx) => {
          const x = isBid ? -(1.35 + idx * 1.15) : 1.35 + idx * 1.15;
          const visH = Math.max(0.28, (lvl.visibleQty / maxTotal) * 5.2);
          const hidH = lvl.hiddenQty > 0 ? Math.max(0.22, (lvl.hiddenQty / maxTotal) * 5.2) : 0;

          // Render visible slices along Z (representing L3 FIFO queue depth)
          const queueDepth = Math.min(3.4, 1.0 + lvl.orderCount * 0.55);
          const geo = new THREE.BoxGeometry(0.84, visH, queueDepth);
          towerGeos.push(geo);

          const mesh = new THREE.Mesh(geo, isBid ? bidMat : askMat);
          mesh.position.set(x, visH / 2, 0);
          bookGroup.add(mesh);

          const edgeGeo = new THREE.EdgesGeometry(geo);
          towerGeos.push(edgeGeo);
          const wire = new THREE.LineSegments(edgeGeo, isBid ? edgeBidMat : edgeAskMat);
          wire.position.copy(mesh.position);
          bookGroup.add(wire);

          // Iceberg hidden reserve cyan cap floating cleanly above visible cliff
          if (hidH > 0) {
            const capGeo = new THREE.BoxGeometry(0.76, hidH, queueDepth * 0.85);
            towerGeos.push(capGeo);
            const cap = new THREE.Mesh(capGeo, icebergMat);
            cap.position.set(x, visH + hidH / 2 + 0.14, 0);
            bookGroup.add(cap);
          }
        });
      };

      addSideTowers(bLevels, true);
      addSideTowers(aLevels, false);
    };

    rebuildBookRef.current = rebuildBook;
    rebuildBook();

    // Animated fill sparks / matching pipeline photons
    const sparkCount = 48;
    const sparkPositions = new Float32Array(sparkCount * 3);
    const sparkSeeds = new Float32Array(sparkCount);
    for (let i = 0; i < sparkCount; i++) {
      sparkSeeds[i] = i / sparkCount;
      sparkPositions[i * 3] = 0;
      sparkPositions[i * 3 + 1] = 0.5;
      sparkPositions[i * 3 + 2] = 0;
    }
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPositions, 3));
    const sparkMat = new THREE.PointsMaterial({
      color: 0x38bdf8,
      size: 0.24,
      transparent: true,
      opacity: 0.92,
    });
    const sparks = new THREE.Points(sparkGeo, sparkMat);
    scene.add(sparks);

    // Pointer drag orbit offset
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let yawOffset = 0;
    let pitchOffset = 0;

    const onPointerDown = (e: PointerEvent) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
    };
    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      yawOffset += (e.clientX - lastX) * 0.008;
      pitchOffset = Math.max(-2.5, Math.min(3.5, pitchOffset + (e.clientY - lastY) * 0.02));
      lastX = e.clientX;
      lastY = e.clientY;
      if (rafId === null) renderFrame(0, false);
    };
    const onPointerUp = () => {
      dragging = false;
    };

    renderer.domElement.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        const h = Math.max(240, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        if (rafId === null) renderFrame(0, false);
      }
    });
    resizeObserver.observe(container);

    // Wave 9 P0 Fix: real clamped dt (60Hz/120Hz invariant), visibilitychange + IntersectionObserver + reduced-motion
    const reducedMotionQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let prefersReducedMotion = reducedMotionQuery?.matches ?? false;
    let isDocHidden = typeof document !== "undefined" ? document.hidden : false;
    let isInViewport = true;
    let rafId: number | null = null;
    let lastFrameTs: number | null = null;
    let simTime = 0;
    const fpsWindow = createFpsWindow(performance.now());
    const desiredPos = new THREE.Vector3();
    const lookTarget = new THREE.Vector3();

    const setFpsPillState = (text: string, state: "live" | "paused") => {
      const el = fpsPillRef.current;
      if (!el) return;
      el.textContent = text;
      el.dataset.state = state;
    };

    const renderFrame = (dt: number, advanceAnim: boolean) => {
      if (advanceAnim) {
        simTime += dt;
        sparkPulseRef.current = Math.max(0, sparkPulseRef.current - dt * 1.12);
      }

      // Animate camera smoothly toward preset + user orbit (frame-rate-independent exponential damping)
      const preset = targetCamRef.current;
      const baseR = Math.hypot(preset.pos[0], preset.pos[2]);
      const sway = prefersReducedMotion ? 0 : Math.sin(simTime * 0.25) * 0.04;
      const baseAngle = Math.atan2(preset.pos[0], preset.pos[2]) + yawOffset + sway;
      desiredPos.set(
        Math.sin(baseAngle) * baseR,
        Math.max(2.2, preset.pos[1] + pitchOffset),
        Math.cos(baseAngle) * baseR
      );
      const camAlpha = advanceAnim ? 1 - Math.exp(-5.2 * dt) : 1;
      camera.position.lerp(desiredPos, camAlpha);
      lookTarget.set(...preset.look);
      camera.lookAt(lookTarget);

      // Pulse LMAX Disruptor ring
      const ringScale = 1.0 + Math.sin(simTime * 3.0) * 0.05 + sparkPulseRef.current * 0.28;
      disruptorRing.scale.set(ringScale, ringScale, 1);
      disruptorRing.rotation.z = simTime * 0.8;

      // Update fill sparks arcing across central matching canyon
      const posAttr = sparkGeo.getAttribute("position") as THREE.BufferAttribute;
      const pulseBoost = 1.0 + sparkPulseRef.current * 2.2;
      for (let i = 0; i < sparkCount; i++) {
        const phase = (simTime * 0.55 * pulseBoost + sparkSeeds[i]) % 1.0;
        const lane = ((i % 7) - 3) * 0.72;
        if (i % 2 === 0) {
          // Pipeline ingress streaming into central matching ring
          const z = -5.5 + phase * 11.0;
          const arcY = 0.55 + Math.sin(phase * Math.PI) * (1.4 + sparkPulseRef.current * 2.2);
          posAttr.setXYZ(i, Math.sin(phase * 6.28 + i) * 0.35, arcY, z);
        } else {
          // Fill burst radiating from center matching core to bid/ask cliffs
          const dir = i % 4 === 1 ? -1 : 1;
          const x = dir * phase * 4.4;
          const y = 0.6 + Math.sin(phase * Math.PI) * (2.6 + sparkPulseRef.current * 1.8);
          posAttr.setXYZ(i, x, y, lane * 0.5);
        }
      }
      posAttr.needsUpdate = true;
      sparkMat.color.setHex(sparkPulseRef.current > 0.25 ? 0xfbbf24 : dataRef.current.luldHalted ? 0xf59e0b : 0x38bdf8);

      renderer.render(scene, camera);
    };

    const animate = (now: number) => {
      if (
        !shouldRunRenderLoop({
          hidden: isDocHidden,
          inViewport: isInViewport,
          userPaused: pausedRef.current,
          reducedMotion: prefersReducedMotion,
        })
      ) {
        rafId = null;
        lastFrameTs = null;
        return;
      }
      rafId = requestAnimationFrame(animate);
      const dt = lastFrameTs === null ? 0 : Math.min(clampFrameDelta(now, lastFrameTs, 0.05), 0.05);
      lastFrameTs = now;

      renderFrame(dt, true);

      const fpsText = recordFpsFrame(fpsWindow, now, 500);
      if (fpsText) {
        setFpsPillState(fpsText, "live");
      }
    };

    const syncLoop = () => {
      const active = shouldRunRenderLoop({
        hidden: isDocHidden,
        inViewport: isInViewport,
        userPaused: pausedRef.current,
        reducedMotion: prefersReducedMotion,
      });
      if (active) {
        if (rafId === null) {
          lastFrameTs = null;
          fpsWindow.frames = 0;
          fpsWindow.windowStartMs = performance.now();
          setFpsPillState(`${fpsWindow.lastFps} FPS | ${fpsWindow.lastFrameMs.toFixed(1)} ms`, "live");
          rafId = requestAnimationFrame(animate);
        }
      } else {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        lastFrameTs = null;
        setFpsPillState(prefersReducedMotion ? labelsRef.current.reduced : labelsRef.current.paused, "paused");
        if (!isDocHidden && isInViewport) {
          renderFrame(0, false);
        }
      }
    };

    syncLoopRef.current = syncLoop;
    renderOnceRef.current = () => {
      if (rafId === null && !isDocHidden && isInViewport) {
        renderFrame(0, false);
      }
    };
    resetOrbitRef.current = () => {
      yawOffset = 0;
      pitchOffset = 0;
      if (rafId === null && !isDocHidden && isInViewport) {
        renderFrame(0, false);
      }
    };

    const onVisibilityChange = () => {
      isDocHidden = document.hidden;
      syncLoop();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let intersectionObserver: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== "undefined") {
      intersectionObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          if (!entry) return;
          isInViewport = entry.isIntersecting;
          syncLoop();
        },
        { threshold: 0.05 }
      );
      intersectionObserver.observe(container);
    }

    const onReducedMotionChange = (ev: MediaQueryListEvent) => {
      prefersReducedMotion = ev.matches;
      syncLoop();
    };
    reducedMotionQuery?.addEventListener("change", onReducedMotionChange);

    renderFrame(0, false);
    syncLoop();

    return () => {
      syncLoopRef.current = null;
      renderOnceRef.current = null;
      resetOrbitRef.current = null;
      if (rafId !== null) cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      intersectionObserver?.disconnect();
      reducedMotionQuery?.removeEventListener("change", onReducedMotionChange);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      clearBookGroup();
      grid.geometry.dispose();
      if (Array.isArray(grid.material)) {
        grid.material.forEach((m) => m.dispose());
      } else {
        grid.material.dispose();
      }
      ringGeo.dispose();
      ringMat.dispose();
      beamGeo.dispose();
      beamMat.dispose();
      sparkGeo.dispose();
      sparkMat.dispose();
      bidMat.dispose();
      askMat.dispose();
      icebergMat.dispose();
      edgeBidMat.dispose();
      edgeAskMat.dispose();
      renderer.dispose();
      container.replaceChildren();
    };
  }, []);

  if (webglFailed) {
    return <FallbackCanyonSvg bids={bids} asks={asks} luldHalted={luldHalted} />;
  }

  return (
    <div className="canyon-stage-wrap">
      <div ref={hostRef} className="canyon-canvas-host" aria-label="Interactive 3D L3 Orderbook Liquidity Canyon" />
      <span
        ref={fpsPillRef}
        className="stage-fps-pill mono"
        data-testid="stage-fps-pill"
        data-state="live"
        aria-live="off"
      >
        60 FPS | 16.7 ms
      </span>
    </div>
  );
};

export default LiquidityCanyon3D;
