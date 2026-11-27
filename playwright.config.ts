import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests: real browsers playing a real game.
 *   npm run e2e                                   # local dev server (in-memory rooms)
 *   E2E_URL=https://clue.tylercollins.me npm run e2e   # the live site (real Redis)
 *
 * Every player in a test uses the project's device, so each project is a full
 * game played on that kind of device. Phones/tablets run with touch.
 */
const live = process.env.E2E_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: live ? 4 : 3,
  retries: 0,
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e-report" }]],
  use: {
    baseURL: live ?? "http://localhost:3100",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "iphone-se", use: { ...devices["iPhone SE"] } },
    { name: "ipad", use: { ...devices["iPad (gen 7)"] } },
    { name: "ipad-landscape", use: { ...devices["iPad (gen 7) landscape"] } },
    { name: "android", use: { ...devices["Pixel 7"], channel: "chrome" } },
    { name: "desktop-chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } },
    { name: "desktop-safari", use: { ...devices["Desktop Safari"] } },
    { name: "tv-1080p", use: { browserName: "chromium", channel: "chrome", viewport: { width: 1920, height: 1080 } } },
  ],
  webServer: live
    ? undefined
    : { command: "npx next build && npx next start -p 3100", url: "http://localhost:3100", reuseExistingServer: true, timeout: 300_000 },
});
