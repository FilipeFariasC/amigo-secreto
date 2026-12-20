import { describe, expect, it } from 'vitest'

import type { PublicUser } from '../../shared/types'
import { consumeOAuthState, createOAuthState } from '../../worker/auth/oauth-state'
import { upsertUser } from '../../worker/data/users'
import type { VerifiedIdentity } from '../../worker/domain/identity'
import { sha256Hex } from '../../worker/domain/tokens'
import { ApiError } from '../../worker/http/errors'
import { anonymous, signIn } from './helpers'
import { testEnv } from './setup'

const identity = (overrides: Partial<VerifiedIdentity> = {}): VerifiedIdentity => ({
  provider: 'google',
  subject: `google-${crypto.randomUUID()}`,
  email: `person-${crypto.randomUUID()}@example.com`,
  emailVerified: true,
  name: 'Google Person',
  pictureUrl: 'https://example.com/photo.png',
  ...overrides,
})

const expectInvalidState = async (promise: Promise<unknown>): Promise<void> => {
  try {
    await promise
    expect.unreachable('expected rejection')
  } catch (error) {
    expect(error).toBeInstanceOf(ApiError)
    expect((error as ApiError).code).toBe('invalid_state')
  }
}

describe('provider-neutral identities', () => {
  it('stores development logins in auth_identities and dual-writes google_sub', async () => {
    const response = await anonymous.post('/api/auth/dev', {
      email: 'Dev.User@Example.com',
      name: 'Dev User',
    })
    expect(response.status).toBe(200)
    const payload = (await response.json()) as { user: PublicUser }

    const identities = await testEnv.DB.prepare(
      `SELECT provider, provider_subject, user_id FROM auth_identities WHERE user_id = ?`,
    )
      .bind(payload.user.id)
      .all<{ provider: string; provider_subject: string; user_id: string }>()
    expect(identities.results).toEqual([
      { provider: 'dev', provider_subject: 'dev.user@example.com', user_id: payload.user.id },
    ])

    const user = await testEnv.DB.prepare('SELECT google_sub FROM users WHERE id = ?')
      .bind(payload.user.id)
      .first<{ google_sub: string }>()
    expect(user?.google_sub).toBe('dev:dev.user@example.com')
  })

  it('reuses the same user and identity on repeated development logins', async () => {
    const first = await signIn('repeat-login@example.com', 'Repeat Login')
    const second = await signIn('repeat-login@example.com', 'Repeat Login')

    expect(second.user.id).toBe(first.user.id)

    const row = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS total FROM auth_identities WHERE provider = ? AND provider_subject = ?`,
    )
      .bind('dev', 'repeat-login@example.com')
      .first<{ total: number }>()
    expect(row?.total).toBe(1)
  })

  it('treats provider + subject as the unique login key and updates the profile', async () => {
    const subject = `google-${crypto.randomUUID()}`
    const created = await upsertUser(
      testEnv.DB,
      identity({ subject, email: 'first@example.com', name: 'First Name' }),
    )
    const updated = await upsertUser(
      testEnv.DB,
      identity({ subject, email: 'second@example.com', name: 'Second Name', pictureUrl: null }),
    )

    expect(updated.id).toBe(created.id)
    expect(updated.email).toBe('second@example.com')
    expect(updated.name).toBe('Second Name')
    expect(updated.picture_url).toBeNull()
    expect(updated.google_sub).toBe(subject)

    const count = await testEnv.DB.prepare(
      `SELECT COUNT(*) AS total FROM auth_identities WHERE provider = ? AND provider_subject = ?`,
    )
      .bind('google', subject)
      .first<{ total: number }>()
    expect(count?.total).toBe(1)
  })

  it('does not merge accounts by email across providers', async () => {
    const email = `shared-${crypto.randomUUID()}@example.com`
    const googleSubject = `google-${crypto.randomUUID()}`
    const devUser = await upsertUser(
      testEnv.DB,
      identity({ provider: 'dev', subject: email, email, name: 'Dev' }),
    )
    const googleUser = await upsertUser(
      testEnv.DB,
      identity({ provider: 'google', subject: googleSubject, email, name: 'Google' }),
    )

    expect(googleUser.id).not.toBe(devUser.id)
    expect(devUser.google_sub).toBe(`dev:${email}`)
    expect(googleUser.google_sub).toBe(googleSubject)
  })

  it('links a legacy user row that has no auth_identities row yet', async () => {
    const subject = `legacy-${crypto.randomUUID()}`
    const legacyUserId = crypto.randomUUID()
    const now = new Date().toISOString()

    await testEnv.DB.prepare(
      `INSERT INTO users (id, google_sub, email, email_verified, name, picture_url, created_at, updated_at)
       VALUES (?, ?, 'legacy@example.com', 1, 'Legacy', NULL, ?, ?)`,
    )
      .bind(legacyUserId, subject, now, now)
      .run()

    const user = await upsertUser(
      testEnv.DB,
      identity({ subject, email: 'updated@example.com', name: 'Updated' }),
    )

    expect(user.id).toBe(legacyUserId)
    expect(user.email).toBe('updated@example.com')

    const link = await testEnv.DB.prepare(
      `SELECT user_id FROM auth_identities WHERE provider = ? AND provider_subject = ?`,
    )
      .bind('google', subject)
      .first<{ user_id: string }>()
    expect(link?.user_id).toBe(legacyUserId)
  })
})

describe('OAuth state provider and browser binding', () => {
  it('binds state to its provider and consumes it once', async () => {
    const { state, browserBinding } = await createOAuthState(testEnv.DB, {
      provider: 'google',
      nonce: 'nonce-1',
      codeVerifier: 'verifier-1',
      returnTo: '/events/1',
    })

    const row = await testEnv.DB.prepare('SELECT provider FROM oauth_states WHERE state_hash = ?')
      .bind(await sha256Hex(state))
      .first<{ provider: string }>()
    expect(row?.provider).toBe('google')

    const consumed = await consumeOAuthState(testEnv.DB, {
      provider: 'google',
      state,
      browserBinding,
    })
    expect(consumed).toEqual({
      nonce: 'nonce-1',
      codeVerifier: 'verifier-1',
      returnTo: '/events/1',
    })

    await expectInvalidState(
      consumeOAuthState(testEnv.DB, { provider: 'google', state, browserBinding }),
    )
  })

  it('rejects and invalidates a state consumed by a different provider', async () => {
    const { state, browserBinding } = await createOAuthState(testEnv.DB, {
      provider: 'google',
      nonce: 'nonce-2',
      codeVerifier: 'verifier-2',
      returnTo: '/',
    })

    await expectInvalidState(
      consumeOAuthState(testEnv.DB, { provider: 'dev', state, browserBinding }),
    )
    await expectInvalidState(
      consumeOAuthState(testEnv.DB, { provider: 'google', state, browserBinding }),
    )
  })

  it('rejects a callback from a browser that did not start the flow without burning the state', async () => {
    const { state, browserBinding } = await createOAuthState(testEnv.DB, {
      provider: 'google',
      nonce: 'nonce-4',
      codeVerifier: 'verifier-4',
      returnTo: '/dashboard',
    })

    await expectInvalidState(
      consumeOAuthState(testEnv.DB, {
        provider: 'google',
        state,
        browserBinding: 'forged-binding',
      }),
    )

    const consumed = await consumeOAuthState(testEnv.DB, {
      provider: 'google',
      state,
      browserBinding,
    })
    expect(consumed.returnTo).toBe('/dashboard')
  })

  it('rejects a legacy state row that has no browser binding', async () => {
    const state = 'legacy-state'
    await testEnv.DB.prepare(
      `INSERT INTO oauth_states
         (state_hash, provider, nonce, code_verifier, return_to, created_at, expires_at)
       VALUES (?, 'google', 'nonce', 'verifier', '/', ?, ?)`,
    )
      .bind(
        await sha256Hex(state),
        new Date().toISOString(),
        new Date(Date.now() + 60_000).toISOString(),
      )
      .run()

    await expectInvalidState(
      consumeOAuthState(testEnv.DB, {
        provider: 'google',
        state,
        browserBinding: 'anything',
      }),
    )
  })

  it('rejects an expired state', async () => {
    const { state, browserBinding } = await createOAuthState(testEnv.DB, {
      provider: 'google',
      nonce: 'nonce-3',
      codeVerifier: 'verifier-3',
      returnTo: '/',
    })

    const later = new Date(Date.now() + 11 * 60 * 1000)
    await expect(
      consumeOAuthState(testEnv.DB, { provider: 'google', state, browserBinding, now: later }),
    ).rejects.toMatchObject({ code: 'expired_state' })
  })
})
