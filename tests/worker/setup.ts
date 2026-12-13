import { applyD1Migrations } from 'cloudflare:test'
import { env } from 'cloudflare:workers'
import { beforeAll } from 'vitest'

import type { D1Migration } from '@cloudflare/vitest-plugin'

import type { Env } from '../../worker/env'

export const testEnv = env as unknown as Env & { TEST_MIGRATIONS: D1Migration[] }

beforeAll(async () => {
  await applyD1Migrations(testEnv.DB, testEnv.TEST_MIGRATIONS)
})
