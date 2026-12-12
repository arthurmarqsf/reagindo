// Testes automáticos do Reagindo: roda o app de verdade num "iPhone" (WebKit = motor do Safari) e num tablet Android (Chrome),
// com câmera e microfone falsos. Rodar:  cd D:\Reagindo\testes ; npm test
import { defineConfig, devices } from '@playwright/test';
process.env.PLAYWRIGHT_BROWSERS_PATH ||= 'D:\\Tools\\ms-playwright';

export default defineConfig({
  testDir: '.',
  timeout: 60000,
  retries: 1,
  workers: 2,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:8799', serviceWorkers: 'block' },
  webServer: { command: 'python -m http.server 8799 --directory ..', url: 'http://localhost:8799/index.html', reuseExistingServer: true, stdout: 'ignore', stderr: 'ignore' },
  projects: [
    { name: 'iPhone (Safari/WebKit)', use: { ...devices['iPhone 13'] } },
    { name: 'Tablet Android (Chrome)', use: { ...devices['Galaxy Tab S4'], channel: 'chrome', launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] } } },
  ],
});
