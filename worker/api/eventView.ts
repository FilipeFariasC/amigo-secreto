import { INVITATION_EMAIL_RESEND_COOLDOWN_MS } from '../../shared/contracts'
import type { EventDetail, EventInvitation, EventParticipant } from '../../shared/types'
import { findAssignmentEmailSummary } from '../data/assignmentEmails'
import type { EventRow } from '../data/events'
import {
  findDrawByEvent,
  findAssignmentForParticipant,
  listAssignmentPairs,
  listAssignments,
} from '../data/draws'
import { findEventBudget, listWishlistsForEvent, toEventBudget } from '../data/gifts'
import type { InvitationRow } from '../data/invitations'
import { listEventInvitations } from '../data/invitations'
import type { ParticipantWithUser } from '../data/participants'
import { listAcceptedParticipants } from '../data/participants'
import { hasParticipantOutsideDraw, isValidSingleCycle } from '../domain/draw'
import { effectiveEventStatus } from '../domain/eventLifecycle'
import { drawBlocker, invitationStatusLabel, MIN_DRAW_PARTICIPANTS } from '../domain/rules'
import type { Env } from '../env'

export const toEventParticipant = (
  participant: ParticipantWithUser,
  wishlist: string | null,
): EventParticipant => ({
  id: participant.id,
  userId: participant.user_id,
  name: participant.name,
  pictureUrl: participant.picture_url,
  role: participant.role,
  joinedAt: participant.joined_at,
  wishlist,
})

export const toEventInvitation = (row: InvitationRow, now: Date): EventInvitation => {
  // Only a delivered email can be resent; a rejected one needs a new link instead.
  const canResend =
    row.kind === 'personal' &&
    Boolean(row.email) &&
    !row.consumed_at &&
    !row.revoked_at &&
    row.email_status === 'sent' &&
    row.email_last_attempt_at !== null

  return {
    id: row.id,
    kind: row.kind,
    email: row.email,
    createdAt: row.created_at,
    expiresAt: row.expires_at,
    status: invitationStatusLabel(
      {
        consumedAt: row.consumed_at,
        revokedAt: row.revoked_at,
        expiresAt: row.expires_at,
      },
      now,
    ),
    emailDelivery: row.email_status,
    emailResendAvailableAt: canResend
      ? new Date(
          new Date(row.email_last_attempt_at as string).getTime() +
            INVITATION_EMAIL_RESEND_COOLDOWN_MS,
        ).toISOString()
      : null,
  }
}

export const buildEventDetail = async (options: {
  env: Env
  event: EventRow
  membership: ParticipantWithUser
  now: Date
}): Promise<EventDetail> => {
  const { env, event, membership, now } = options
  const isOrganizer = membership.role === 'organizer'

  const [participants, budgetRow, wishlists] = await Promise.all([
    listAcceptedParticipants(env.DB, event.id),
    findEventBudget(env.DB, event.id),
    listWishlistsForEvent(env.DB, event.id),
  ])
  const organizer = participants.find((participant) => participant.role === 'organizer')
  // Cancellation and confirmation are stored as timestamp overlays; everything
  // below reasons about the effective status.
  const status = effectiveEventStatus(event)

  const blocker = drawBlocker({
    status,
    acceptedCount: participants.length,
  })

  const draw = await findDrawByEvent(env.DB, event.id)
  const drawVisible = status === 'drawn' || status === 'confirmed'
  const deadlinePassed = new Date(event.invitation_deadline).getTime() <= now.getTime()
  const startsAtPassed = new Date(event.starts_at).getTime() <= now.getTime()

  // Staleness is only meaningful while the draw is provisional: joining,
  // leaving, or removing participants invalidates the assignment structure
  // until the organizer redraws or repairs it.
  const pairs =
    status === 'drawn' && draw
      ? (await listAssignmentPairs(env.DB, event.id)).map((pair) => ({
          giver: pair.giver,
          receiver: pair.receiver,
        }))
      : []
  const acceptedIds = participants.map((participant) => participant.id)
  const assignmentsStale =
    status === 'drawn' && draw !== null && !isValidSingleCycle(pairs, acceptedIds)
  const hasJoiner =
    status === 'drawn' && draw !== null && hasParticipantOutsideDraw(pairs, acceptedIds)

  const myAssignmentRow = drawVisible
    ? await findAssignmentForParticipant(env.DB, event.id, membership.id)
    : null
  const myAssignment = myAssignmentRow
    ? {
        receiverName: myAssignmentRow.receiver_name,
        receiverPictureUrl: myAssignmentRow.receiver_picture_url,
        receiverWishlist: myAssignmentRow.receiver_wishlist,
      }
    : null

  const assignmentRows =
    isOrganizer && event.reveal_to_organizer === 1 && drawVisible
      ? await listAssignments(env.DB, event.id)
      : null
  const assignments = assignmentRows
    ? assignmentRows.map((row) => ({
        giverName: row.giver_name,
        giverPictureUrl: row.giver_picture_url,
        receiverName: row.receiver_name,
        receiverPictureUrl: row.receiver_picture_url,
      }))
    : null

  const invitations = isOrganizer ? await listEventInvitations(env.DB, event.id) : null
  // Assignment emails are only released after confirmation, so the organizer
  // only sees delivery counts from then on.
  const assignmentEmails =
    isOrganizer && status === 'confirmed'
      ? await findAssignmentEmailSummary(env.DB, event.id)
      : null

  return {
    id: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    timezone: event.timezone,
    startsAt: event.starts_at,
    deadline: event.invitation_deadline,
    status,
    confirmedAt: event.confirmed_at,
    revealToOrganizer: event.reveal_to_organizer === 1,
    showGroupHints: event.show_group_hints === 1,
    budget: toEventBudget(budgetRow),
    role: membership.role,
    organizer: {
      name: organizer?.name ?? membership.name,
      pictureUrl: organizer?.picture_url ?? null,
    },
    participants: participants.map((participant) =>
      toEventParticipant(
        participant,
        // Group hints are opt-in: without it only the viewer's own hint is sent.
        event.show_group_hints === 1 || participant.id === membership.id
          ? (wishlists.get(participant.id) ?? null)
          : null,
      ),
    ),
    invitations: invitations ? invitations.map((row) => toEventInvitation(row, now)) : null,
    draw: draw
      ? {
          drawnAt: draw.created_at,
          participantCount: draw.participant_count,
          revision: draw.revision,
          strategy: draw.strategy,
        }
      : null,
    assignmentsStale,
    assignmentEmails,
    myAssignment,
    assignments,
    permissions: {
      canInvite:
        isOrganizer &&
        ((status === 'collecting' && !deadlinePassed) || (status === 'drawn' && !startsAtPassed)),
      canDraw: isOrganizer && blocker === null,
      canRemoveParticipants: isOrganizer && (status === 'collecting' || status === 'drawn'),
      canChangeSettings: isOrganizer && status === 'collecting',
      canReschedule: isOrganizer && status === 'collecting',
      canConfirm: isOrganizer && status === 'drawn' && draw !== null && !assignmentsStale,
      canResolveAssignments: isOrganizer && status === 'drawn' && draw !== null,
      canRepairAssignments:
        isOrganizer &&
        status === 'drawn' &&
        draw !== null &&
        !hasJoiner &&
        participants.length >= 2,
      canRevealAssignments: isOrganizer && drawVisible && event.reveal_to_organizer === 1,
      canCancel: isOrganizer && event.cancelled_at === null,
      canLeave: !isOrganizer && (status === 'collecting' || status === 'drawn'),
    },
    drawReadiness: {
      acceptedCount: participants.length,
      minParticipants: MIN_DRAW_PARTICIPANTS,
      deadlinePassed,
      blockedReason: blocker,
    },
    now: now.toISOString(),
  }
}
