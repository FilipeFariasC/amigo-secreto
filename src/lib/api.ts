import type { EventRescheduleInput } from '@shared/contracts'
import type {
  AcceptInvitationResponse,
  ApiProblem,
  AppConfig,
  AssignmentEmailSummary,
  CreateInvitationResponse,
  EventDetail,
  EventListResponse,
  InvitationKind,
  InvitationLinkResponse,
  InvitationsResponse,
  InvitationPreview,
  PublicUser,
  ResendInvitationEmailResponse,
} from '@shared/types'

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string>

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
  }
}

let unauthorizedHandler: (() => void) | null = null

export const onUnauthorized = (handler: () => void): void => {
  unauthorizedHandler = handler
}

const request = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
  const headers: Record<string, string> = { accept: 'application/json' }
  // The Worker requires JSON content type for every mutation, including
  // bodyless DELETE requests.
  if (body !== undefined || method !== 'GET') headers['content-type'] = 'application/json'

  const response = await fetch(path, {
    method,
    credentials: 'same-origin',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  if (response.status === 204) return undefined as T

  const contentType = response.headers.get('content-type') ?? ''
  const payload: unknown = contentType.includes('json') ? await response.json() : null

  if (!response.ok) {
    const problem = payload as ApiProblem | null
    const error = new ApiError(
      response.status,
      problem?.code ?? 'request_failed',
      problem?.detail ?? 'Não foi possível concluir a solicitação.',
      problem?.fields,
    )
    if (response.status === 401) unauthorizedHandler?.()
    throw error
  }

  return payload as T
}

export const googleLoginUrl = (returnTo: string): string =>
  `/api/auth/google/start?returnTo=${encodeURIComponent(returnTo)}`

export const api = {
  config: () => request<AppConfig>('GET', '/api/config'),
  me: () => request<{ user: PublicUser }>('GET', '/api/me'),
  devLogin: (body: { email: string; name: string }) =>
    request<{ user: PublicUser }>('POST', '/api/auth/dev', body),
  logout: () => request<void>('POST', '/api/auth/logout', {}),

  listEvents: () => request<EventListResponse>('GET', '/api/events'),
  createEvent: (body: unknown) => request<{ event: EventDetail }>('POST', '/api/events', body),
  getEvent: (eventId: string) =>
    request<{ event: EventDetail }>('GET', `/api/events/${encodeURIComponent(eventId)}`),
  cancelEvent: (eventId: string) =>
    request<{ event: EventDetail }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/cancel`,
      {},
    ),
  updateSettings: (
    eventId: string,
    body: {
      revealToOrganizer?: boolean
      showGroupHints?: boolean
      budget?: { minMinor: number; maxMinor: number } | null
    },
  ) =>
    request<{ event: EventDetail }>(
      'PATCH',
      `/api/events/${encodeURIComponent(eventId)}/settings`,
      body,
    ),
  rescheduleEvent: (eventId: string, body: EventRescheduleInput) =>
    request<{ event: EventDetail }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/reschedule`,
      body,
    ),
  updateWishlist: (eventId: string, content: string) =>
    request<{ event: EventDetail }>('PUT', `/api/events/${encodeURIComponent(eventId)}/wishlist`, {
      content,
    }),
  createInvitation: (eventId: string, email: string, kind: InvitationKind = 'personal') =>
    request<CreateInvitationResponse>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/invitations`,
      { email, kind },
    ),
  resendInvitationEmail: (eventId: string, invitationId: string) =>
    request<ResendInvitationEmailResponse>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/invitations/${encodeURIComponent(invitationId)}/email`,
      {},
    ),
  rotateInvitationLink: (eventId: string, invitationId: string) =>
    request<InvitationLinkResponse>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/invitations/${encodeURIComponent(invitationId)}/link`,
      {},
    ),
  listInvitations: (eventId: string) =>
    request<InvitationsResponse>('GET', `/api/events/${encodeURIComponent(eventId)}/invitations`),
  revokeInvitation: (eventId: string, invitationId: string) =>
    request<void>(
      'DELETE',
      `/api/events/${encodeURIComponent(eventId)}/invitations/${encodeURIComponent(invitationId)}`,
    ),
  removeParticipant: (eventId: string, participantId: string) =>
    request<void>(
      'DELETE',
      `/api/events/${encodeURIComponent(eventId)}/participants/${encodeURIComponent(participantId)}`,
    ),
  removeParticipants: (eventId: string, participantIds: string[], strategy?: 'redraw' | 'repair') =>
    request<{ event: EventDetail }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/participants/remove`,
      { participantIds, ...(strategy ? { strategy } : {}) },
    ),
  leaveEvent: (eventId: string) =>
    request<void>('POST', `/api/events/${encodeURIComponent(eventId)}/leave`, {}),
  drawNames: (eventId: string) =>
    request<{ draw: { drawnAt: string; participantCount: number } }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/draw`,
      {},
    ),
  resolveDraw: (eventId: string, strategy: 'redraw' | 'repair') =>
    request<{ event: EventDetail }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/draw/resolve`,
      { strategy },
    ),
  confirmDraw: (eventId: string) =>
    request<{ event: EventDetail }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/confirm`,
      {},
    ),
  retryAssignmentEmails: (eventId: string) =>
    request<{ assignmentEmails: AssignmentEmailSummary }>(
      'POST',
      `/api/events/${encodeURIComponent(eventId)}/assignment-emails/retry`,
      {},
    ),
  previewInvitation: (token: string) =>
    request<InvitationPreview>('GET', `/api/invitations/${encodeURIComponent(token)}`),
  acceptInvitation: (token: string) =>
    request<AcceptInvitationResponse>(
      'POST',
      `/api/invitations/${encodeURIComponent(token)}/accept`,
      {},
    ),
}
