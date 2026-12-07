import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

export interface HighGpuBloomPipeline {
  render(): void;
  resize(width: number, height: number, dpr: number): void;
  dispose(): void;
}

/**
 * Lazy-loaded discrete-GPU-only institutional bloom pipeline.
 * Strictly excluded from T=0 modulePreload and never imported on
 * SwiftShader or integrated GPU tiers (`balanced-swiftshader`).
 */
export function createHighGpuBloomPipeline(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  dpr: number
): HighGpuBloomPipeline {
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(dpr);
  composer.setSize(width, height);

  const renderPass = new RenderPass(scene, camera);
  const resolution = new THREE.Vector2(Math.max(1, width), Math.max(1, height));
  const bloomPass = new UnrealBloomPass(resolution, 0.22, 0.34, 0.91);
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  return {
    render() {
      composer.render();
    },
    resize(nextW: number, nextH: number, nextDpr: number) {
      composer.setPixelRatio(nextDpr);
      composer.setSize(Math.max(1, nextW), Math.max(1, nextH));
      bloomPass.resolution.set(Math.max(1, nextW), Math.max(1, nextH));
    },
    dispose() {
      bloomPass.dispose();
      outputPass.dispose();
      renderPass.dispose();
      composer.dispose();
    },
  };
}
