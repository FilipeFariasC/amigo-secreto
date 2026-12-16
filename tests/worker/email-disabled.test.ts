import { afterEach, describe, expect, it, vi } from 'vitest'

import type { Env } from '../../worker/env'
import { createEmailTransport } from '../../worker/email/port'

const envFor = (overrides: Partial<Env> = {}): Env =>
  ({
    DB: {} as D1Database,
    ARCHIVE: {} as R2Bucket,
    ASSETS: {} as Fetcher,
    APP_ENV: 'staging',
    APP_ORIGIN: 'https://staging.amigosecreto.filipefariasc.dev',
    ...overrides,
  }) as Env

describe('disabled email transport logging', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('warns in staging and production when binding or sender is missing', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(createEmailTransport(envFor())).toBeNull()
    const binding = {
      async sendEmail() {
        throw new Error('not used')
      },
    }
    expect(createEmailTransport(envFor({ APP_ENV: 'production', EMAIL: binding }))).toBeNull()

    expect(warn).toHaveBeenCalledTimes(2)
    expect(JSON.parse(String(warn.mock.calls[0]?.[0]))).toEqual({
      level: 'warn',
      event: 'email_transport_disabled',
      environment: 'staging',
      hasBinding: false,
      hasSender: false,
    })
    expect(JSON.parse(String(warn.mock.calls[1]?.[0]))).toEqual({
      level: 'warn',
      event: 'email_transport_disabled',
      environment: 'production',
      hasBinding: true,
      hasSender: false,
    })
  })

  it('stays quiet in local development and tests', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(createEmailTransport(envFor({ APP_ENV: 'development' }))).toBeNull()
    expect(createEmailTransport(envFor({ APP_ENV: 'test' }))).toBeNull()
    expect(warn).not.toHaveBeenCalled()
  })
})
