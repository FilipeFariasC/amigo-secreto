import { describe, expect, it } from 'vitest'

import type { RequestContext } from '../../worker/context'
import type { EmailPreview, EmailPreviewSummary } from '../../worker/email/dev-preview'
import {
  getDevEmailPreviewHandler,
  listDevEmailPreviewsHandler,
} from '../../worker/dev/emailPreview'
import type { Env } from '../../worker/env'
import { ApiError } from '../../worker/http/errors'
import { fetchApp, failure } from './helpers'

const preview: EmailPreview = {
  id: 'stub-1',
  from: 'noreply@example.com',
  to: 'friend@example.com',
  subject: 'Convite <script>alert(1)</script>',
  createdAt: '2026-12-15T12:00:00.000Z',
  contentType: 'text/html',
  content: '<!doctype html><html><body style="color:#1B3B2B">hi</body></html>',
}

const binding = {
  emails: [preview] satisfies EmailPreview[],
  async sendEmail(): Promise<never> {
    throw new Error('not used')
  },
  async listEmailPreviews(): Promise<EmailPreviewSummary[]> {
    return this.emails.map(({ id, from, to, subject, createdAt }) => ({
      id,
      from,
      to,
      subject,
      createdAt,
    }))
  },
  async getEmailPreview(id: string): Promise<EmailPreview | null> {
    return this.emails.find((email) => email.id === id) ?? null
  },
}

const contextFor = (overrides: Partial<RequestContext> = {}): RequestContext => {
  const request = new Request('http://localhost:8787/api/dev/email-previews')
  return {
    request,
    url: new URL(request.url),
    env: {
      DB: {} as D1Database,
      ARCHIVE: {} as R2Bucket,
      ASSETS: {} as Fetcher,
      APP_ENV: 'development',
      APP_ORIGIN: 'http://localhost:8787',
      EMAIL: binding as unknown as Env['EMAIL'],
    } as Env,
    params: {},
    user: null,
    executionCtx: {} as ExecutionContext,
    ...overrides,
  }
}

describe('development email preview', () => {
  it('is not exposed through the app when not in development', async () => {
    await failure(await fetchApp('/api/dev/email-previews'), 404, 'not_found')

    await expect(
      listDevEmailPreviewsHandler(contextFor({ env: { ...contextFor().env, APP_ENV: 'staging' } })),
    ).rejects.toMatchObject({ status: 404, code: 'not_found' })
  })

  it('lists captured emails with escaped metadata', async () => {
    const response = await listDevEmailPreviewsHandler(contextFor())
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(response.headers.get('content-security-policy')).toContain("style-src 'unsafe-inline'")

    const html = await response.text()
    expect(html).toContain('/api/dev/email-previews/stub-1')
    expect(html).toContain('Convite &lt;script&gt;alert(1)&lt;/script&gt;')
    expect(html).not.toContain('<script>alert(1)</script>')
  })

  it('returns the raw HTML preview with an inline-style-safe CSP', async () => {
    const response = await getDevEmailPreviewHandler(
      contextFor({ params: { previewId: 'stub-1' } }),
    )
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/html')
    expect(response.headers.get('content-security-policy')).toContain("style-src 'unsafe-inline'")
    expect(await response.text()).toBe(preview.content)

    await expect(
      getDevEmailPreviewHandler(contextFor({ params: { previewId: 'missing' } })),
    ).rejects.toBeInstanceOf(ApiError)
  })
})
