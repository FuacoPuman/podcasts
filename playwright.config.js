const { defineConfig, devices } = require('@playwright/test');

module.exports = defineConfig({
  testDir: 'tests',
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  timeout: 20000,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { baseURL: 'http://127.0.0.1:8123', serviceWorkers: 'block', locale: 'es-ES', timezoneId: 'Europe/Madrid', trace: 'retain-on-failure' },
  webServer: { command: 'python3 -m http.server 8123 --bind 127.0.0.1', url: 'http://127.0.0.1:8123/index.html', reuseExistingServer: false, stdout: 'ignore', stderr: 'ignore' },
  projects: [
    // Los gestos necesitan toques de verdad, y eso solo se puede en Chromium
    { name: 'chromium', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
    { name: 'webkit', testIgnore: /gestos/, use: { ...devices['iPhone 14'] } }
  ]
});
