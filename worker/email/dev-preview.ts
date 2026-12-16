import type { ContentType } from './fmail-contract'

export interface EmailPreviewSummary {
  id: string
  from: string
  to: string
  subject: string
  createdAt: string
}

export interface EmailPreview extends EmailPreviewSummary {
  contentType: ContentType
  content: string
}

/** Extra RPC methods exposed only by the local development FMail stub. */
export interface DevEmailPreviewBinding {
  listEmailPreviews(): Promise<EmailPreviewSummary[]>
  getEmailPreview(id: string): Promise<EmailPreview | null>
}
