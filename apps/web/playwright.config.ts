import { defineConfig } from "@playwright/test";

const testPort = process.env.PLAYWRIGHT_PORT || "5173";
if (
  !/^\d{1,5}$/.test(testPort) ||
  Number(testPort) < 1 ||
  Number(testPort) > 65535
) {
  throw new Error("PLAYWRIGHT_PORT debe ser un puerto válido.");
}
const baseURL = `http://localhost:${testPort}`;

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL,
    browserName: "chromium",
    launchOptions: { channel: "chrome" },
    screenshot: "only-on-failure",
  },
  webServer: [
    ...(process.env.EVENTFLOW_TEST_DATABASE_URL
      ? [
          {
            command: "npm run dev --workspace=@eventflow/api",
            url: "http://localhost:3001/api/health",
            reuseExistingServer: false,
            timeout: 60000,
          },
        ]
      : []),
    {
      command: `npm run dev -- --host localhost --port ${testPort}`,
      url: baseURL,
      reuseExistingServer: process.env.PLAYWRIGHT_REUSE_SERVER === "1",
      timeout: 60000,
    },
  ],
});
