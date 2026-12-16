/**
 * Local mirror of the FMail Worker RPC contract (version 1.3.0).
 *
 * Upstream sources:
 *   - cloudflare/fmail/src/domain/types.ts (SendEmailRequest / SendEmailResult)
 *   - cloudflare/fmail/src/index.ts (FmailWorker.sendEmail)
 *
 * The app currently sends direct branded HTML `SendEmailRequest` messages.
 * FMail validates the request authoritatively; callers must never send unknown
 * fields or parse error message text for control flow.
 */
export type ContentType = 'text/plain' | 'text/html'

export type SendStatus = 'PENDING' | 'SENT' | 'FAILED' | 'UNKNOWN' | 'ERROR'

export type FmailErrorCode =
  | 'VALIDATION_ERROR'
  | 'TEMPLATE_VALIDATION_ERROR'
  | 'TEMPLATE_NOT_FOUND'
  | 'SENDER_NOT_ALLOWED'
  | 'RECIPIENT_NOT_ALLOWED'
  | 'RECIPIENT_SYNTAX'
  | 'MX_LOOKUP_FAILED'
  | 'SUPPRESSION_LOOKUP_ERROR'
  | 'SUPPRESSED_RECIPIENT'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'QUOTA_EXHAUSTED'
  | 'PROVIDER_REJECTED'
  | 'PROVIDER_UNAVAILABLE'
  | 'IDEMPOTENCY_CONFLICT'
  | 'ACCESS_UNAUTHORIZED'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFIGURATION_ERROR'
  | 'INTERNAL_ERROR'

export interface SendEmailRequest {
  idempotencyKey: string
  from: string
  fromDisplayName?: string
  to: string
  subject: string
  content: string
  contentType: ContentType
}

export interface SendEmailResult {
  sendId: string | null
  status: SendStatus
  broker: 'aws-ses' | 'cloudflare-email' | null
  providerMessageId?: string
  errorCode?: FmailErrorCode
  requestId: string
  duplicate: boolean
}

/** Service Binding RPC surface exposed by the environment FMail Worker. */
export interface FmailWorkerBinding {
  sendEmail(input: SendEmailRequest): Promise<SendEmailResult>
}
