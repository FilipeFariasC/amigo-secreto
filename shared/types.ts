export type EventStatus =
  'collecting' | 'drawing' | 'drawn' | 'confirmed' | 'archived' | 'cancelled'
export type ParticipantRole = 'organizer' | 'participant'
export type ParticipantStatus = 'accepted' | 'removed'
export type InvitationStatus = 'pending' | 'accepted' | 'revoked' | 'expired'
export type InvitationKind = 'personal' | 'open'
export type EmailDeliveryStatus = 'not_requested' | 'sent' | 'failed' | 'disabled'

/** Kinds of lifecycle notifications queued in the notification outbox. */
export type NotificationEmailKind = 'participant_left' | 'participant_removed' | 'event_cancelled'

export interface PublicUser {
  id: string
  name: string
  email: string
  pictureUrl: string | null
}

export interface AppConfig {
  environment: string
  devLoginEnabled: boolean
  googleLoginEnabled: boolean
  minParticipants: number
  maxParticipants: number
}

export interface EventSummary {
  id: string
  title: string
  startsAt: string
  timezone: string
  status: EventStatus
  role: ParticipantRole
}

export interface EventParticipant {
  id: string
  userId: string
  name: string
  pictureUrl: string | null
  role: ParticipantRole
  joinedAt: string
  wishlist: string | null
}

export interface EventBudget {
  currency: 'BRL'
  minMinor: number
  maxMinor: number
}

export interface EventInvitation {
  id: string
  kind: InvitationKind
  email: string | null
  createdAt: string
  expiresAt: string
  status: InvitationStatus
  emailDelivery: EmailDeliveryStatus
  /** Null when no resend is possible; otherwise six hours after the last send attempt. */
  emailResendAvailableAt: string | null
}

export interface DrawSummary {
  drawnAt: string
  participantCount: number
  /** 1 for the first draw, incremented by each post-draw redraw or repair. */
  revision: number
  strategy: 'initial' | 'redraw' | 'repair'
}

export interface AssignmentEmailSummary {
  total: number
  pending: number
  sent: number
  failed: number
  unknown: number
}

export interface AssignmentView {
  giverName: string
  giverPictureUrl: string | null
  receiverName: string
  receiverPictureUrl: string | null
}

export interface MyAssignment {
  receiverName: string
  receiverPictureUrl: string | null
  receiverWishlist: string | null
}

export interface DrawReadiness {
  acceptedCount: number
  minParticipants: number
  deadlinePassed: boolean
  blockedReason: DrawBlockedReason | null
}

export type DrawBlockedReason = 'not_enough_participants' | 'already_drawn' | 'event_not_collecting'

export interface EventDetail {
  id: string
  title: string
  description: string | null
  location: string
  timezone: string
  startsAt: string
  deadline: string
  status: EventStatus
  /** Set when the organizer confirmed the draw; the status becomes `confirmed`. */
  confirmedAt: string | null
  revealToOrganizer: boolean
  showGroupHints: boolean
  budget: EventBudget | null
  role: ParticipantRole
  organizer: { name: string; pictureUrl: string | null }
  participants: EventParticipant[]
  invitations: EventInvitation[] | null
  draw: DrawSummary | null
  /** True when the current assignments no longer cover the accepted participants. */
  assignmentsStale: boolean
  assignmentEmails: AssignmentEmailSummary | null
  myAssignment: MyAssignment | null
  assignments: AssignmentView[] | null
  permissions: {
    canInvite: boolean
    canDraw: boolean
    canRemoveParticipants: boolean
    canChangeSettings: boolean
    canRevealAssignments: boolean
    canCancel: boolean
    /** The organizer may change the schedule while the event is collecting. */
    canReschedule: boolean
    /** The organizer may confirm the provisional draw. */
    canConfirm: boolean
    /** The organizer may redraw or repair the provisional draw. */
    canResolveAssignments: boolean
    /** `repair` can reconnect the current cycle without dropping anyone who joined. */
    canRepairAssignments: boolean
    /** A non-organizer may leave while the event is collecting or drawn. */
    canLeave: boolean
  }
  drawReadiness: DrawReadiness
  now: string
}

export interface EventListResponse {
  events: EventSummary[]
}

export interface EventResponse {
  event: EventDetail
}

export interface CreateInvitationResponse {
  invitation: EventInvitation
  token: string
  url: string
  emailDelivery: EmailDeliveryStatus
}

/** A freshly rotated invitation link; the raw token is returned exactly once. */
export interface InvitationLinkResponse {
  invitation: EventInvitation
  token: string
  url: string
}

export type ResendInvitationEmailResponse = InvitationLinkResponse

export interface InvitationsResponse {
  invitations: EventInvitation[]
}

export interface InvitationPreview {
  status:
    | 'open'
    | 'already_participant'
    | 'removed'
    | 'expired'
    | 'revoked'
    | 'consumed'
    | 'closed'
    | 'cancelled'
  eventId: string
  eventTitle: string
  organizerName: string
  startsAt: string
  timezone: string
  deadline: string
  eventStatus: EventStatus
  budget: EventBudget | null
}

export interface AcceptInvitationResponse {
  eventId: string
  participantId: string
  alreadyParticipant: boolean
}

export interface ApiProblem {
  type: string
  title: string
  status: number
  detail: string
  code: string
  fields?: Record<string, string>
}
