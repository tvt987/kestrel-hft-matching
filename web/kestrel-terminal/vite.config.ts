import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    target: "es2022",
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    modulePreload: {
      resolveDependencies(_filename, deps) {
        return deps.filter((dep) => {
          const norm = dep.split("\\").join("/");
          return !/(ProjectDocsDrawer|workbench-deep|postprocessing|three-postprocessing)/i.test(
            norm
          );
        });
      },
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          const norm = id.split("\\").join("/");
          if (
            norm.includes("node_modules/three/examples/jsm/postprocessing") ||
            norm.includes("node_modules/three/examples/jsm/shaders") ||
            norm.includes("/src/graphics/canyonPostprocessing")
          ) {
            return "three-postprocessing";
          }
          if (norm.includes("node_modules/three")) {
            return "vendor-three";
          }
          if (
            norm.includes("vite/preload-helper") ||
            norm.includes("/src/engine/matchingEngine") ||
            norm.includes("node_modules/react/") ||
            norm.includes("node_modules/react-dom/") ||
            norm.includes("node_modules/scheduler/")
          ) {
            return "vendor-react";
          }
          if (
            norm.includes("/src/components/DeepWorkbench") ||
            norm.includes("/src/components/LatencyTab") ||
            norm.includes("/src/components/StressLuldTab") ||
            norm.includes("/src/components/ProtocolAuditTab") ||
            norm.includes("/src/engine/chaosSloStressEngine") ||
            norm.includes("/src/engine/latencyEngine") ||
            norm.includes("/src/engine/protocolCodec")
          ) {
            return "workbench-deep";
          }
          return undefined;
        },
      },
    },
  },
});
