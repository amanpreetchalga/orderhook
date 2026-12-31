import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 15_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1, // Keep DB state predictable across test files
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report", open: "never" }],
  ],
  use: {
    baseURL: process.env.API_BASE_URL ?? "http://localhost:3000",
    screenshot: "only-on-failure",
    trace: "on-first-retry",
    extraHTTPHeaders: {
      "Content-Type": "application/json",
    },
  },
});