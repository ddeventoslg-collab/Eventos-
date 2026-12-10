import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  const environment = loadEnv(mode, "../..", "");

  return {
    plugins: [react(), tailwindcss()],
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
