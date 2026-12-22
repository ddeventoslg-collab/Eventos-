import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // La configuración global de registro se modifica únicamente en pruebas aisladas.
    fileParallelism: false,
    include: ["tests/**/*.test.ts"],
  },
});
