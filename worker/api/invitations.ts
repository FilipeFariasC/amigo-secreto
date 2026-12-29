import type { AcceptInvitationResponse, InvitationPreview } from '../../shared/types'
import { requireUser, type RequestContext } from '../context'
import { findEvent, type EventRow } from '../data/events'
import { findEventBudget, toEventBudget } from '../data/gifts'
import { consumeInvitation, findInvitationByTokenHash, revokeInvitation } from '../data/invitations'
import type { InvitationRow } from '../data/invitations'
import {
  findMembership,
  insertParticipant,
  listAcceptedParticipants,
  reactivateParticipant,
  type ParticipantWithUser,
} from '../data/participants'
import { effectiveEventStatus } from '../domain/eventLifecycle'
import { invitationState } from '../domain/rules'
import { newId, sha256Hex } from '../domain/tokens'
import { conflict, gone, notFound } from '../http/errors'
import { enforceIpRateLimit, RATE_LIMITS } from '../http/rate-limit'
import { json } from '../http/responses'

interface LoadedInvitation {
  invitation: InvitationRow
  event: EventRow
}

const loadInvitation = async (context: RequestContext): Promise<LoadedInvitation> => {
  const rawToken = context.params.token ?? ''
  if (rawToken.length < 16 || rawToken.length > 128) {
    throw notFound('invitation_not_found', 'This invitation link is not valid.')
  }

  const invitation = await findInvitationByTokenHash(context.env.DB, await sha256Hex(rawToken))
  if (!invitation) {
    throw notFound('invitation_not_found', 'This invitation link is not valid.')
  }

  const event = await findEvent(context.env.DB, invitation.event_id)
  if (!event) {
    throw notFound('invitation_not_found', 'This invitation link is not valid.')
  }

  return { invitation, event }
}

const organizerNameFor = async (context: RequestContext, eventId: string): Promise<string> => {
  const participants = await listAcceptedParticipants(context.env.DB, eventId)
  return (
    participants.find((participant) => participant.role === 'organizer')?.name ?? 'The organizer'
  )
}

export const previewInvitationHandler = async (context: RequestContext): Promise<Response> => {
  await enforceIpRateLimit(context, RATE_LIMITS.invitationPreview)

  const user = requireUser(context)
  const { invitation, event } = await loadInvitation(context)
  const now = new Date()
  const membership = await findMembership(context.env.DB, event.id, user.id)

  let status: InvitationPreview['status']

  if (event.cancelled_at) {
    // Cancellation outranks revoked/expired/archived: the link should explain
    // why it stopped working, not blame the invitation state.
    status = 'cancelled'
  } else if (event.status === 'archived') {
    throw gone('event_archived', 'This event is no longer visible.')
  } else if (event.status === 'drawn' && event.confirmed_at !== null) {
    // A confirmed event is closed: its active invitations were revoked at
    // confirmation, and the link should say the event no longer accepts people.
    status = 'closed'
  } else if (membership?.status === 'accepted') {
    // Revoking an open link would close it for every other participant.
    if (invitation.kind === 'personal') {
      await revokeInvitation(context.env.DB, invitation.id, 'already_member', now.toISOString())
    }
    status = 'already_participant'
  } else if (membership?.status === 'removed') {
    // A removed participant may rejoin only through a single-use invitation.
    // An open link must not undo an organizer's removal.
    if (invitation.kind === 'open') {
      status = 'closed'
    } else {
      const state = storedInvitationStatus(invitation, event, now)
      status = state === 'open' ? 'removed' : state
    }
  } else {
    status = storedInvitationStatus(invitation, event, now)
  }

  const budget = toEventBudget(await findEventBudget(context.env.DB, event.id))
  const preview: InvitationPreview = {
    status,
    eventId: event.id,
    eventTitle: event.title,
    organizerName: await organizerNameFor(context, event.id),
    startsAt: event.starts_at,
    timezone: event.timezone,
    deadline: invitation.expires_at,
    eventStatus: effectiveEventStatus(event),
    budget,
  }

  return json(preview)
}

const insertParticipantForInvitation = async (
  context: RequestContext,
  eventId: string,
  userId: string,
  nowIso: string,
): Promise<Response> => {
  const participantId = newId()
  const inserted = await insertParticipant(context.env.DB, {
    id: participantId,
    eventId,
    userId,
    role: 'participant',
    now: nowIso,
  })
  if (inserted === 0) {
    throw conflict('event_not_collecting', 'This event is no longer accepting participants.')
  }

  return json({
    eventId,
    participantId,
    alreadyParticipant: false,
  } satisfies AcceptInvitationResponse)
}

export const acceptInvitationHandler = async (context: RequestContext): Promise<Response> => {
  await enforceIpRateLimit(context, RATE_LIMITS.invitationAccept)

  const user = requireUser(context)
  const { invitation, event } = await loadInvitation(context)
  const now = new Date()
  const nowIso = now.toISOString()

  if (event.cancelled_at) {
    throw gone('event_cancelled', 'This event was cancelled.')
  }
  if (event.status === 'archived') {
    throw gone('event_archived', 'This event is no longer visible.')
  }

  const existing = await findMembership(context.env.DB, event.id, user.id)
  if (existing?.status === 'accepted') {
    if (invitation.kind === 'open') {
      return json({
        eventId: event.id,
        participantId: existing.id,
        alreadyParticipant: true,
      } satisfies AcceptInvitationResponse)
    }
    await revokeInvitation(context.env.DB, invitation.id, 'already_member', nowIso)
    throw conflict('already_participant', `You are already participating in "${event.title}".`)
  }

  const state = invitationState(
    {
      consumedAt: invitation.consumed_at,
      revokedAt: invitation.revoked_at,
      expiresAt: invitation.expires_at,
    },
    now,
  )
  if (state === 'revoked') {
    throw gone('invitation_revoked', 'This invitation was revoked.')
  }
  if (state === 'consumed') {
    return idempotentConsumption(invitation, existing, user.id)
  }
  if (state === 'expired') {
    throw gone('invitation_expired', 'This invitation has expired.')
  }

  if (event.status === 'drawn' && event.confirmed_at !== null) {
    throw conflict('invitations_closed', 'This event no longer accepts participants.')
  }
  const provisionalDraw = event.status === 'drawn' && event.confirmed_at === null
  if (event.status !== 'collecting' && !provisionalDraw) {
    throw conflict('event_not_collecting', 'This event is no longer accepting participants.')
  }
  if (provisionalDraw) {
    if (invitation.kind !== 'personal') {
      throw conflict(
        'invitations_closed',
        'Open invitation links are not available after the draw.',
      )
    }
    if (new Date(event.starts_at).getTime() <= now.getTime()) {
      throw gone('invitation_expired', 'The invitation deadline has passed.')
    }
  } else if (new Date(event.invitation_deadline).getTime() <= now.getTime()) {
    throw gone('invitation_expired', 'The invitation deadline has passed.')
  }
  if (invitation.kind === 'open' && existing?.status === 'removed') {
    throw conflict(
      'removed_from_event',
      'An open link cannot reactivate a removed participant. Ask the organizer for a personal invitation.',
    )
  }

  if (invitation.kind === 'open') {
    try {
      return await insertParticipantForInvitation(context, event.id, user.id, nowIso)
    } catch (error) {
      if (error instanceof Error && error.message.includes('UNIQUE')) {
        throw conflict('already_participant', 'You are already participating in this event.')
      }
      throw error
    }
  }

  const claimed = await consumeInvitation(context.env.DB, invitation.id, user.id, nowIso)
  if (claimed === 0) {
    const latest = await findInvitationByTokenHash(context.env.DB, invitation.token_hash)
    if (!latest) throw notFound('invitation_not_found', 'This invitation link is not valid.')
    return idempotentConsumption(latest, existing, user.id)
  }

  try {
    if (existing?.status === 'removed') {
      const reactivated = await reactivateParticipant(context.env.DB, event.id, existing.id)
      if (reactivated === 0) {
        throw conflict('event_not_collecting', 'This event is no longer accepting participants.')
      }
      return json({
        eventId: event.id,
        participantId: existing.id,
        alreadyParticipant: false,
      } satisfies AcceptInvitationResponse)
    }

    return await insertParticipantForInvitation(context, event.id, user.id, nowIso)
  } catch (error) {
    await revokeInvitation(
      context.env.DB,
      invitation.id,
      'membership_conflict',
      new Date().toISOString(),
    )
    if (error instanceof Error && error.message.includes('UNIQUE')) {
      throw conflict('already_participant', 'You are already participating in this event.')
    }
    throw error
  }
}

const idempotentConsumption = async (
  invitation: InvitationRow,
  existing: ParticipantWithUser | null,
  userId: string,
): Promise<Response> => {
  if (invitation.consumed_by === userId && existing?.status === 'accepted') {
    return json({
      eventId: invitation.event_id,
      participantId: existing.id,
      alreadyParticipant: true,
    } satisfies AcceptInvitationResponse)
  }

  throw conflict('invitation_consumed', 'This invitation has already been used.')
}

const storedInvitationStatus = (
  invitation: InvitationRow,
  event: EventRow,
  now: Date,
): InvitationPreview['status'] => {
  const state = invitationState(
    {
      consumedAt: invitation.consumed_at,
      revokedAt: invitation.revoked_at,
      expiresAt: invitation.expires_at,
    },
    now,
  )
  if (state === 'revoked') return 'revoked'
  if (state === 'consumed') return 'consumed'
  if (state === 'expired') return 'expired'
  if (event.status === 'collecting') {
    if (new Date(event.invitation_deadline).getTime() <= now.getTime()) return 'expired'
    return 'open'
  }
  if (event.status === 'drawn' && event.confirmed_at === null) {
    if (invitation.kind !== 'personal') return 'closed'
    if (new Date(event.starts_at).getTime() <= now.getTime()) return 'expired'
    return 'open'
  }
  return 'closed'
}
