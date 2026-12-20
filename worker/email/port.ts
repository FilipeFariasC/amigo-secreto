import type { Env } from '../env'
import type { NotificationEmailKind } from '../../shared/types'
import type { SendEmailRequest, SendEmailResult } from './fmail-contract'
import {
  buildAssignmentEmailMessage,
  buildInvitationEmailMessage,
  buildNotificationEmailMessage,
  EMAIL_FROM_DISPLAY_NAME,
} from './messages'

export interface InvitationEmail {
  idempotencyKey: string
  to: string
  eventTitle: string
  organizerName: string
  inviteUrl: string
  deadline: string
  timezone: string
}

export interface AssignmentEmail {
  idempotencyKey: string
  to: string
  giverName: string
  eventTitle: string
  receiverName: string
  eventUrl: string
  startsAt: string
  timezone: string
}

export type AssignmentEmailOutcome = 'sent' | 'pending' | 'failed' | 'unknown'

export interface AssignmentEmailSendResult {
  outcome: AssignmentEmailOutcome
  errorCode?: string
}

/** A lifecycle notice delivered through the same FMail RPC surface. */
export interface NotificationEmail {
  idempotencyKey: string
  to: string
  kind: NotificationEmailKind
  recipientName: string
  subjectName: string | null
  eventTitle: string
  actionUrl: string
  startsAt: string
  timezone: string
}

export interface EmailTransport {
  sendInvitation(email: InvitationEmail): Promise<'sent' | 'failed'>
  sendAssignment(email: AssignmentEmail): Promise<AssignmentEmailSendResult>
  sendNotification(email: NotificationEmail): Promise<AssignmentEmailSendResult>
}

const logEmailOutcome = (event: string, result: SendEmailResult): void => {
  console.warn(
    JSON.stringify({
      level: 'warn',
      event,
      status: result.status,
      errorCode: result.errorCode ?? null,
      requestId: result.requestId,
    }),
  )
}

const buildRequest = (
  env: Env & { EMAIL_FROM: string },
  input: {
    idempotencyKey: string
    to: string
    message: { subject: string; content: string; contentType: 'text/html' }
  },
): SendEmailRequest => ({
  idempotencyKey: input.idempotencyKey,
  from: env.EMAIL_FROM,
  fromDisplayName: EMAIL_FROM_DISPLAY_NAME,
  to: input.to,
  subject: input.message.subject,
  content: input.message.content,
  contentType: input.message.contentType,
})

const classifyAssignmentResult = (result: SendEmailResult): AssignmentEmailSendResult => {
  switch (result.status) {
    case 'SENT':
      return { outcome: 'sent' }
    case 'PENDING':
      return { outcome: 'pending', errorCode: result.errorCode ?? 'PENDING' }
    case 'FAILED':
    case 'ERROR':
      return { outcome: 'failed', errorCode: result.errorCode ?? result.status }
    case 'UNKNOWN':
      return { outcome: 'unknown', errorCode: result.errorCode ?? 'UNKNOWN' }
  }
}

/**
 * FMail is reached through the environment Service Binding RPC surface
 * (`sendEmail`). Missing binding or sender configuration disables delivery
 * without throwing; the caller decides whether a pending/failed state is
 * recorded. The application sends direct branded HTML content built with
 * escaped values, so no stored template is involved.
 */
const isDeployedEnvironment = (env: Env): boolean =>
  env.APP_ENV === 'staging' || env.APP_ENV === 'production'

const logEmailDisabled = (env: Env, hasBinding: boolean, hasSender: boolean): void => {
  if (!isDeployedEnvironment(env)) return
  console.warn(
    JSON.stringify({
      level: 'warn',
      event: 'email_transport_disabled',
      environment: env.APP_ENV,
      hasBinding,
      hasSender,
    }),
  )
}

export const createEmailTransport = (env: Env): EmailTransport | null => {
  const binding = env.EMAIL
  const sender = env.EMAIL_FROM?.trim()
  if (!binding || !sender) {
    logEmailDisabled(env, Boolean(binding), Boolean(sender))
    return null
  }

  const configuredEnv = { ...env, EMAIL_FROM: sender } as Env & { EMAIL_FROM: string }

  return {
    async sendInvitation(email: InvitationEmail): Promise<'sent' | 'failed'> {
      const message = buildInvitationEmailMessage({
        eventTitle: email.eventTitle,
        organizerName: email.organizerName,
        inviteUrl: email.inviteUrl,
        deadline: email.deadline,
        timezone: email.timezone,
      })
      const request = buildRequest(configuredEnv, {
        idempotencyKey: email.idempotencyKey,
        to: email.to,
        message,
      })

      try {
        const result = await binding.sendEmail(request)
        if (result.status === 'SENT') return 'sent'
        logEmailOutcome('invitation_email_rejected', result)
        return 'failed'
      } catch {
        console.warn(JSON.stringify({ level: 'warn', event: 'invitation_email_unreachable' }))
        return 'failed'
      }
    },

    async sendAssignment(email: AssignmentEmail): Promise<AssignmentEmailSendResult> {
      const message = buildAssignmentEmailMessage({
        giverName: email.giverName,
        eventTitle: email.eventTitle,
        receiverName: email.receiverName,
        eventUrl: email.eventUrl,
        startsAt: email.startsAt,
        timezone: email.timezone,
      })
      const request = buildRequest(configuredEnv, {
        idempotencyKey: email.idempotencyKey,
        to: email.to,
        message,
      })

      try {
        const result = await binding.sendEmail(request)
        const classified = classifyAssignmentResult(result)
        if (classified.outcome !== 'sent') {
          logEmailOutcome('assignment_email_not_sent', result)
        }
        return classified
      } catch {
        // A transport-level rejection is an unknown outcome in FMail terms:
        // retry with the same idempotency key and payload.
        console.warn(JSON.stringify({ level: 'warn', event: 'assignment_email_unreachable' }))
        return { outcome: 'pending', errorCode: 'TRANSPORT_ERROR' }
      }
    },

    async sendNotification(email: NotificationEmail): Promise<AssignmentEmailSendResult> {
      const message = buildNotificationEmailMessage({
        kind: email.kind,
        recipientName: email.recipientName,
        subjectName: email.subjectName,
        eventTitle: email.eventTitle,
        actionUrl: email.actionUrl,
        startsAt: email.startsAt,
        timezone: email.timezone,
      })
      const request = buildRequest(configuredEnv, {
        idempotencyKey: email.idempotencyKey,
        to: email.to,
        message,
      })

      try {
        const result = await binding.sendEmail(request)
        const classified = classifyAssignmentResult(result)
        if (classified.outcome !== 'sent') {
          logEmailOutcome('notification_email_not_sent', result)
        }
        return classified
      } catch {
        console.warn(JSON.stringify({ level: 'warn', event: 'notification_email_unreachable' }))
        return { outcome: 'pending', errorCode: 'TRANSPORT_ERROR' }
      }
    },
  }
}
