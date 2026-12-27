import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/browser', fullyParallel: true, workers: 4, timeout: 45_000, reporter: 'line', outputDir: 'test-results',
  use: { browserName: 'webkit', viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, baseURL: 'http://localhost:4179', locale: 'en-GB', actionTimeout: 6000 },
  webServer: { command: 'npx vite preview --port 4179 --strictPort', port: 4179, reuseExistingServer: false },
})
