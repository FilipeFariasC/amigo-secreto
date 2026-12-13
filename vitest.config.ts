import { fileURLToPath } from 'node:url'

import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin'
import { defineConfig } from 'vitest/config'

const migrationsDirectory = fileURLToPath(new URL('./migrations', import.meta.url))
const migrations = await readD1Migrations(migrationsDirectory)

// 64-character hex key (32 bytes). Test-only; never reuse outside the local test runtime.
const TEST_SSEC_KEY = '0000000000000000000000000000000000000000000000000000000000000000'

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: './wrangler.jsonc' },
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: migrations,
          APP_ENV: 'test',
          APP_ORIGIN: 'http://localhost:8787',
          EXTRA_ALLOWED_ORIGINS: 'http://localhost:5173',
          ALLOW_DEV_LOGIN: 'true',
          ARCHIVE_ENABLED: 'false',
          ARCHIVE_SSEC_KEY: TEST_SSEC_KEY,
          SESSION_TTL_DAYS: '30',
        },
      },
    }),
  ],
  test: {
    include: ['tests/worker/**/*.test.ts'],
    setupFiles: ['./tests/worker/setup.ts'],
  },
})
