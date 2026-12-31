import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, "../..", "");

  return {
    plugins: [react(), tailwindcss()],
    build: {
      chunkSizeWarningLimit: 500,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) return;
            if (/node_modules\/(react|react-dom|scheduler)\//.test(id)) return "react-vendor";
            if (/node_modules\/react-router/.test(id)) return "router-vendor";
            if (/node_modules\/(recharts|d3-)/.test(id)) return "charts-vendor";
            if (/node_modules\/(pdf-lib|@pdf-lib|fflate|qrcode|jsqr)\//.test(id)) return "document-vendor";
            if (/node_modules\/(lucide-react|lucide)\//.test(id)) return "icons-vendor";
          },
        },
      },
    },
    server: {
      port: 5173,
      strictPort: true,
      proxy: {
        "/api": {
          target:
            process.env.VITE_API_PROXY_TARGET ||
            environment.VITE_API_PROXY_TARGET ||
            "http://localhost:3000",
          changeOrigin: true,
        },
      },
    },
  };
});
