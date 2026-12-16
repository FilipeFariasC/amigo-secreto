import { WorkerEntrypoint } from 'cloudflare:workers'

import type { EmailPreview, EmailPreviewSummary } from '../../worker/email/dev-preview'
import type {
  FmailWorkerBinding,
  SendEmailRequest,
  SendEmailResult,
} from '../../worker/email/fmail-contract'

interface StubEnv {
  APP_ORIGIN?: string
}

interface CapturedEmail extends EmailPreview {
  idempotencyKey: string
  result: SendEmailResult
}

// Local dev only: keep recent messages in memory for the preview route. A
// Worker restart or file reload clears the inbox; nothing is sent or stored on disk.
const MAX_CAPTURED_EMAILS = 50
const inbox: CapturedEmail[] = []

export default class FmailDevStub extends WorkerEntrypoint<StubEnv> implements FmailWorkerBinding {
  override async fetch(): Promise<Response> {
    return new Response(
      'FMail local stub is running. Open the app at http://localhost:8787 and use /api/dev/email-previews.\n',
      { headers: { 'content-type': 'text/plain; charset=utf-8' } },
    )
  }

  async sendEmail(input: SendEmailRequest): Promise<SendEmailResult> {
    const existing = inbox.find((email) => email.idempotencyKey === input.idempotencyKey)
    if (existing) return { ...existing.result, duplicate: true }

    const id = `stub-${crypto.randomUUID()}`
    const result: SendEmailResult = {
      sendId: id,
      status: 'SENT',
      broker: null,
      requestId: `stub-request-${crypto.randomUUID()}`,
      duplicate: false,
    }

    inbox.unshift({
      id,
      idempotencyKey: input.idempotencyKey,
      from: input.from,
      to: input.to,
      subject: input.subject,
      createdAt: new Date().toISOString(),
      contentType: input.contentType,
      content: input.content,
      result,
    })
    if (inbox.length > MAX_CAPTURED_EMAILS) inbox.length = MAX_CAPTURED_EMAILS

    const origin = this.env.APP_ORIGIN ?? 'http://localhost:8787'
    console.log(
      JSON.stringify({
        level: 'info',
        event: 'fmail_dev_stub_captured',
        previewUrl: `${origin}/api/dev/email-previews/${encodeURIComponent(id)}`,
      }),
    )

    return result
  }

  async listEmailPreviews(): Promise<EmailPreviewSummary[]> {
    return inbox.map(({ id, from, to, subject, createdAt }) => ({
      id,
      from,
      to,
      subject,
      createdAt,
    }))
  }

  async getEmailPreview(id: string): Promise<EmailPreview | null> {
    const email = inbox.find((item) => item.id === id)
    if (!email) return null
    return {
      id: email.id,
      from: email.from,
      to: email.to,
      subject: email.subject,
      createdAt: email.createdAt,
      contentType: email.contentType,
      content: email.content,
    }
  }
}
