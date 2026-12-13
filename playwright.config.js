import { defineConfig } from '@playwright/test';

const port = 8799;
const state = '--persist-to .wrangler/e2e'; // banco separado do `npm run dev`
export default defineConfig({
  testDir: 'e2e',
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${port}`, channel: process.env.CI ? undefined : 'chrome',
    viewport: { width: 375, height: 812 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo', actionTimeout: 5000,
  },
  webServer: {
    command: `npx wrangler d1 migrations apply ceia --local ${state} && npx wrangler dev --port ${port} ${state}`,
    url: `http://localhost:${port}`, env: { CI: '1' }, timeout: 60_000,
  },
});
