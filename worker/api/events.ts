import {
  drawResolutionSchema,
  eventInputSchema,
  eventRescheduleSchema,
  eventSettingsSchema,
  INVITATION_EMAIL_RESEND_COOLDOWN_MS,
  invitationInputSchema,
  inviteReturnTo,
  MAX_PARTICIPANTS,
  MAX_PENDING_INVITATIONS,
  participantRemovalSchema,
  wishlistInputSchema,
} from '../../shared/contracts'
import type {
  CreateInvitationResponse,
  EmailDeliveryStatus,
  InvitationLinkResponse,
  ResendInvitationEmailResponse,
} from '../../shared/types'
import { requireUser, type RequestContext } from '../context'
import type { Env } from '../env'
import {
  claimForDraw,
  createEvent,
  findEvent,
  listEventsForUser,
  markEventCancelled,
  releaseDrawClaim,
  updateEventSchedule,
  updateEventSettings,
} from '../data/events'
import {
  commitDraw,
  confirmEventDraw,
  findDrawByEvent,
  listAssignmentPairs,
  supersedeDraw,
} from '../data/draws'
import { saveParticipantWishlist } from '../data/gifts'
import {
  countPendingInvitations,
  findInvitationById,
  findOpenInvitationByEvent,
  insertInvitation,
  listEventInvitations,
  recordInvitationEmailAttempt,
  revokeActiveInvitationsForEvent,
  revokeInvitation,
  rotateInvitationToken,
  setInvitationEmailStatus,
} from '../data/invitations'
import {
  findMembership,
  findParticipant,
  leaveEvent,
  listAcceptedParticipants,
  listEventParticipants,
  removeParticipant,
  removeParticipantsWithoutRedraw,
} from '../data/participants'
import {
  assertSingleCycle,
  createCryptoRandom,
  drawAssignments,
  hasParticipantOutsideDraw,
  isValidSingleCycle,
  repairCycle,
} from '../domain/draw'
import { CANCELLATION_REVOKE_REASON, effectiveEventStatus } from '../domain/eventLifecycle'
import { drawBlocker, invitationWindow } from '../domain/rules'
import { MIN_DRAW_PARTICIPANTS } from '../domain/rules'
import { planScheduleChange } from '../domain/schedule'
import { InvalidLocalTimeError, zonedDateTimeToUtc } from '../domain/time'
import { newId, randomToken, sha256Hex } from '../domain/tokens'
import {
  deliverDueAssignmentEmails,
  retryEventAssignmentEmails,
} from '../email/assignment-delivery'
import { deliverEventNotificationEmails } from '../email/notification-delivery'
import { createEmailTransport } from '../email/port'
import { badRequest, conflict, gone, notFound, serviceUnavailable } from '../http/errors'
import { enforceUserRateLimit, RATE_LIMITS } from '../http/rate-limit'
import { parseBody, readJson } from '../http/request'
import { empty, json } from '../http/responses'
import { requireActiveEvent, requireEventAccess, requireOrganizer } from './access'
import { buildEventDetail, toEventInvitation } from './eventView'

export const listEvents = async (context: RequestContext): Promise<Response> => {
  const user = requireUser(context)
  const events = await listEventsForUser(context.env.DB, user.id)

  return json({
    events: events.map((event) => ({
      id: event.id,
      title: event.title,
      startsAt: event.starts_at,
      timezone: event.timezone,
      status: effectiveEventStatus(event),
      role: event.viewer_role,
    })),
  })
}

export const createEventHandler = async (context: RequestContext): Promise<Response> => {
  const user = requireUser(context)
  await enforceUserRateLimit(context, RATE_LIMITS.createEvent, user.id)

  const input = parseBody(eventInputSchema, await readJson(context.request))
  const now = new Date()

  const { startsAt, deadline } = parseEventTimes(
    input.startsAtLocal,
    input.deadlineLocal,
    input.timezone,
  )

  if (deadline.getTime() <= now.getTime()) {
    throw badRequest('deadline_in_past', 'The invitation deadline must be in the future.', {
      deadlineLocal: 'Choose a future deadline.',
    })
  }

  const eventId = newId()
  const nowIso = now.toISOString()

  await createEvent(
    context.env.DB,
    {
      id: eventId,
      organizerId: user.id,
      title: input.title,
      description: input.description ? input.description : null,
      location: input.location,
      timezone: input.timezone,
      startsAt: startsAt.toISOString(),
      deadline: deadline.toISOString(),
      revealToOrganizer: input.revealToOrganizer,
      showGroupHints: input.showGroupHints,
      budget: input.budget ?? null,
      now: nowIso,
    },
    newId(),
  )

  const event = await findEvent(context.env.DB, eventId)
  const membership = await findMembership(context.env.DB, eventId, user.id)
  if (!event || !membership) throw new Error('Event creation did not persist')

  return json(
    {
      event: await buildEventDetail({ env: context.env, event, membership, now: new Date() }),
    },
    { status: 201 },
  )
}

export const getEventHandler = async (context: RequestContext): Promise<Response> => {
  const { event, membership } = await requireEventAccess(context)

  return json({
    event: await buildEventDetail({
      env: context.env,
      event,
      membership,
      now: new Date(),
    }),
  })
}

/**
 * Soft-cancels the event. Accepted members keep read-only access and the event
 * follows the normal archive/purge retention. Invitations are revoked right
 * away; any leftover is reconciled by the scheduled handler, and every link is
 * already blocked by the cancelled event state.
 */
export const cancelEventHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  const now = new Date()
  const nowIso = now.toISOString()

  const changed = await markEventCancelled(context.env.DB, access.event.id, nowIso)
  if (changed === 0) {
    // Already cancelled: keep the request idempotent without queueing a second
    // round of cancellation emails. Archived events stay gone.
    const latest = await findEvent(context.env.DB, access.event.id)
    if (!latest || latest.status === 'archived') {
      throw gone('event_archived', 'This event is no longer visible.')
    }
  }

  try {
    await revokeActiveInvitationsForEvent(
      context.env.DB,
      access.event.id,
      CANCELLATION_REVOKE_REASON,
      nowIso,
    )
  } catch (error) {
    // The cancelled state already blocks every invitation; retry later instead
    // of failing the cancellation the organizer asked for.
    console.error(
      JSON.stringify({
        level: 'error',
        event: 'cancelled_event_revocation_failed',
        name: error instanceof Error ? error.name : 'unknown',
      }),
    )
  }

  if (changed > 0) queueEmailDeliveries(context, access.event.id, now)

  const event = await findEvent(context.env.DB, access.event.id)
  if (!event) throw notFound('event_not_found', 'Event not found.')

  return json({
    event: await buildEventDetail({
      env: context.env,
      event,
      membership: access.membership,
      now,
    }),
  })
}

export const updateEventSettingsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)

  const input = parseBody(eventSettingsSchema, await readJson(context.request))
  const now = new Date()

  const changed = await updateEventSettings(
    context.env.DB,
    access.event.id,
    {
      ...(input.revealToOrganizer === undefined
        ? {}
        : { revealToOrganizer: input.revealToOrganizer }),
      ...(input.showGroupHints === undefined ? {} : { showGroupHints: input.showGroupHints }),
      ...(input.budget === undefined ? {} : { budget: input.budget }),
    },
    now.toISOString(),
  )

  if (changed === 0) {
    throw conflict('settings_locked', 'Settings can only change before names are drawn.')
  }

  const event = await findEvent(context.env.DB, access.event.id)
  if (!event) throw notFound('event_not_found', 'Event not found.')

  return json({
    event: await buildEventDetail({
      env: context.env,
      event,
      membership: access.membership,
      now,
    }),
  })
}

/**
 * Changes the event timezone, event start, and invitation deadline together.
 * Allowed only while the event is collecting. Pending invitations follow a
 * changed deadline in the same batch; consumed or revoked ones never change.
 * No email is sent, and the result is not retried as a side effect.
 */
export const rescheduleEventHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.rescheduleEvent, access.user.id)

  if (access.event.status !== 'collecting') {
    throw conflict('reschedule_closed', 'The event can only be rescheduled before names are drawn.')
  }

  const input = parseBody(eventRescheduleSchema, await readJson(context.request))
  const now = new Date()
  const plan = planScheduleChange(
    {
      timezone: access.event.timezone,
      startsAt: access.event.starts_at,
      deadline: access.event.invitation_deadline,
    },
    input,
    now,
  )

  if (!plan.ok) {
    const { error } = plan
    throw badRequest(
      error.code,
      error.message,
      error.field && error.fieldMessage ? { [error.field]: error.fieldMessage } : undefined,
    )
  }

  const { change } = plan
  if (change.timezoneChanged || change.startsAtChanged || change.deadlineChanged) {
    const changed = await updateEventSchedule(
      context.env.DB,
      access.event.id,
      {
        timezone: change.timezone,
        startsAt: change.startsAt.toISOString(),
        deadline: change.deadline.toISOString(),
      },
      now.toISOString(),
      { syncInvitations: change.deadlineChanged },
    )

    if (changed === 0) {
      const latest = await findEvent(context.env.DB, access.event.id)
      if (!latest || latest.status === 'archived') {
        throw gone('event_archived', 'This event is no longer visible.')
      }
      if (latest.cancelled_at) {
        throw conflict('event_cancelled', 'This event was cancelled.')
      }
      throw conflict(
        'reschedule_closed',
        'The event can only be rescheduled before names are drawn.',
      )
    }
  }

  const event = await findEvent(context.env.DB, access.event.id)
  if (!event) throw notFound('event_not_found', 'Event not found.')

  return json({
    event: await buildEventDetail({
      env: context.env,
      event,
      membership: access.membership,
      now,
    }),
  })
}

export const updateWishlistHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireActiveEvent(access)
  const input = parseBody(wishlistInputSchema, await readJson(context.request))
  const now = new Date()
  const content = input.content.length === 0 ? null : input.content

  await saveParticipantWishlist(context.env.DB, {
    participantId: access.membership.id,
    content,
    now: now.toISOString(),
  })

  return json({
    event: await buildEventDetail({
      env: context.env,
      event: access.event,
      membership: access.membership,
      now,
    }),
  })
}

interface InvitationEmailDelivery {
  env: Env
  invitationId: string
  email: string
  inviteUrl: string
  idempotencyKey: string
  eventTitle: string
  organizerName: string
  deadline: string
  timezone: string
  now: Date
}

/** One FMail attempt per call; every attempt starts a new six-hour cooldown. */
const deliverInvitationEmail = async (
  input: InvitationEmailDelivery,
): Promise<EmailDeliveryStatus> => {
  const transport = createEmailTransport(input.env)
  if (!transport) {
    await setInvitationEmailStatus(input.env.DB, input.invitationId, 'disabled')
    return 'disabled'
  }

  const delivery = await transport.sendInvitation({
    idempotencyKey: input.idempotencyKey,
    to: input.email,
    eventTitle: input.eventTitle,
    organizerName: input.organizerName,
    inviteUrl: input.inviteUrl,
    deadline: input.deadline,
    timezone: input.timezone,
  })
  await recordInvitationEmailAttempt(
    input.env.DB,
    input.invitationId,
    delivery,
    input.now.toISOString(),
  )
  return delivery
}

export const createInvitationHandler = async (context: RequestContext): Promise<Response> => {
  const { env } = context
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.createInvitation, access.user.id)

  const input = parseBody(invitationInputSchema, await readJson(context.request))
  const kind = input.kind ?? 'personal'
  const now = new Date()
  const nowIso = now.toISOString()

  if (kind === 'open' && input.email) {
    throw badRequest(
      'open_invitation_email_not_allowed',
      'An open invitation link cannot carry an email address.',
    )
  }
  const window = invitationWindow(access.event, now)
  if (window === 'closed') {
    throw conflict('invitations_closed', 'This event is no longer collecting invitations.')
  }
  if (window === 'post_draw' && kind === 'open') {
    throw conflict('invitations_closed', 'Open invitation links are not available after the draw.')
  }
  if (kind === 'open' && (await findOpenInvitationByEvent(env.DB, access.event.id))) {
    throw conflict(
      'open_invitation_exists',
      'This event already has an open invitation. Revoke it before creating another.',
    )
  }

  const pending = await countPendingInvitations(env.DB, access.event.id, nowIso)
  if (pending >= MAX_PENDING_INVITATIONS) {
    throw conflict(
      'too_many_invitations',
      'There are too many pending invitations. Revoke one before creating another.',
    )
  }

  const token = randomToken(32)
  const invitationId = newId()
  const email = kind === 'personal' && input.email ? input.email.trim().toLowerCase() : null
  const invitationUrl = `${env.APP_ORIGIN}${inviteReturnTo(token)}`
  const idempotencyKey = `invitation:${invitationId}`

  let inserted: number
  try {
    inserted = await insertInvitation(env.DB, {
      id: invitationId,
      eventId: access.event.id,
      tokenHash: await sha256Hex(token),
      kind,
      email,
      createdBy: access.user.id,
      now: nowIso,
      emailIdempotencyKey: idempotencyKey,
    })
  } catch (error) {
    if (kind === 'open' && error instanceof Error && error.message.includes('UNIQUE')) {
      throw conflict(
        'open_invitation_exists',
        'This event already has an open invitation. Revoke it before creating another.',
      )
    }
    throw error
  }
  if (inserted === 0) {
    throw conflict('invitations_closed', 'This event is no longer collecting invitations.')
  }

  let delivery: EmailDeliveryStatus = 'not_requested'
  if (email) {
    delivery = await deliverInvitationEmail({
      env,
      invitationId,
      email,
      inviteUrl: invitationUrl,
      idempotencyKey,
      eventTitle: access.event.title,
      organizerName: access.membership.name,
      deadline: window === 'post_draw' ? access.event.starts_at : access.event.invitation_deadline,
      timezone: access.event.timezone,
      now,
    })
  }

  const created = await findInvitationById(env.DB, invitationId)
  if (!created) throw new Error('Invitation creation did not persist')

  const response: CreateInvitationResponse = {
    invitation: toEventInvitation(created, now),
    token,
    url: invitationUrl,
    emailDelivery: delivery,
  }

  return json(response, { status: 201 })
}

export const resendInvitationEmailHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.resendInvitationEmail, access.user.id)

  const invitation = await findInvitationById(context.env.DB, context.params.invitationId ?? '')
  if (!invitation || invitation.event_id !== access.event.id) {
    throw notFound('invitation_not_found', 'This invitation link is not valid.')
  }
  if (invitation.kind !== 'personal' || !invitation.email) {
    throw badRequest(
      'email_not_available',
      'Only personal invitations with an email address can be resent.',
    )
  }
  if (invitation.consumed_at || invitation.revoked_at) {
    throw conflict('invitation_not_available', 'This invitation has already been used or revoked.')
  }

  const now = new Date()
  const window = invitationWindow(access.event, now)
  if (window === 'closed') {
    throw conflict('invitations_closed', 'This event is no longer collecting invitations.')
  }
  if (window === 'post_draw' && invitation.kind !== 'personal') {
    throw conflict('invitations_closed', 'Open invitation links are not available after the draw.')
  }

  if (invitation.email_status === 'failed') {
    throw conflict(
      'email_delivery_rejected',
      'The last email attempt was rejected. Generate a new link and share it instead.',
    )
  }

  if (invitation.email_last_attempt_at) {
    const resendAvailableAt = new Date(
      new Date(invitation.email_last_attempt_at).getTime() + INVITATION_EMAIL_RESEND_COOLDOWN_MS,
    )
    if (resendAvailableAt.getTime() > now.getTime()) {
      throw conflict(
        'email_resend_cooldown',
        'Wait six hours before sending this invitation again.',
        { resendAvailableAt: resendAvailableAt.toISOString() },
      )
    }
  }

  if (!createEmailTransport(context.env)) {
    throw serviceUnavailable(
      'email_not_configured',
      'Email delivery is not configured for this environment.',
    )
  }

  const token = randomToken(32)
  const url = `${context.env.APP_ORIGIN}${inviteReturnTo(token)}`
  const attempt = invitation.email_attempts + 1
  await rotateInvitationToken(context.env.DB, invitation.id, await sha256Hex(token))

  await deliverInvitationEmail({
    env: context.env,
    invitationId: invitation.id,
    email: invitation.email,
    inviteUrl: url,
    idempotencyKey: `invitation:${invitation.id}:${attempt}`,
    eventTitle: access.event.title,
    organizerName: access.membership.name,
    deadline: invitation.expires_at,
    timezone: access.event.timezone,
    now,
  })

  const updated = await findInvitationById(context.env.DB, invitation.id)
  if (!updated) throw new Error('Invitation update did not persist')
  const response: ResendInvitationEmailResponse = {
    invitation: toEventInvitation(updated, now),
    token,
    url,
  }
  return json(response)
}

/**
 * Issues a new token for an active invitation without sending an email, so the
 * organizer can copy or share a link whose raw token was never stored.
 */
export const rotateInvitationLinkHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)

  const invitation = await findInvitationById(context.env.DB, context.params.invitationId ?? '')
  if (!invitation || invitation.event_id !== access.event.id) {
    throw notFound('invitation_not_found', 'This invitation link is not valid.')
  }

  const now = new Date()
  if (invitation.consumed_at || invitation.revoked_at) {
    throw conflict('invitation_not_available', 'This invitation has already been used or revoked.')
  }
  if (new Date(invitation.expires_at).getTime() <= now.getTime()) {
    throw gone('invitation_expired', 'This invitation has expired.')
  }
  const window = invitationWindow(access.event, now)
  if (window === 'closed') {
    throw conflict('invitations_closed', 'This event is no longer collecting invitations.')
  }
  if (window === 'post_draw' && invitation.kind !== 'personal') {
    throw conflict('invitations_closed', 'Open invitation links are not available after the draw.')
  }

  const token = randomToken(32)
  await rotateInvitationToken(context.env.DB, invitation.id, await sha256Hex(token))

  const updated = await findInvitationById(context.env.DB, invitation.id)
  if (!updated) throw new Error('Invitation update did not persist')
  const response: InvitationLinkResponse = {
    invitation: toEventInvitation(updated, now),
    token,
    url: `${context.env.APP_ORIGIN}${inviteReturnTo(token)}`,
  }
  return json(response)
}

export const listInvitationsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  const invitations = await listEventInvitations(context.env.DB, access.event.id)
  const now = new Date()

  return json({ invitations: invitations.map((row) => toEventInvitation(row, now)) })
}

export const revokeInvitationHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  const invitations = await listEventInvitations(context.env.DB, access.event.id)
  const invitation = invitations.find((row) => row.id === context.params.invitationId)
  if (!invitation) throw notFound('invitation_not_found', 'Invitation not found.')
  if (access.event.status === 'drawn' && access.event.confirmed_at !== null) {
    throw conflict('invitations_closed', 'Invitations are closed for confirmed events.')
  }

  const changed = await revokeInvitation(
    context.env.DB,
    invitation.id,
    'revoked_by_organizer',
    new Date().toISOString(),
  )

  if (changed === 0) {
    throw conflict('invitation_not_pending', 'This invitation is no longer pending.')
  }

  return empty(204)
}

export const removeParticipantHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)

  const status = effectiveEventStatus(access.event)
  if (status !== 'collecting' && status !== 'drawn') {
    throw conflict(
      'removal_closed',
      'Participants can only be removed before the draw is confirmed.',
    )
  }

  const participant = await findParticipant(
    context.env.DB,
    access.event.id,
    context.params.participantId ?? '',
  )
  if (!participant) throw notFound('participant_not_found', 'Participant not found.')
  if (participant.role === 'organizer') {
    throw badRequest('cannot_remove_organizer', 'The organizer cannot be removed.')
  }

  const now = new Date()
  const changed = await removeParticipant(
    context.env.DB,
    access.event.id,
    participant.id,
    now.toISOString(),
  )
  if (changed === 0) {
    throw conflict('participant_not_active', 'This participant is no longer active.')
  }

  queueEmailDeliveries(context, access.event.id, now)
  return empty(204)
}

/**
 * A non-organizer leaves while the event is collecting or while the draw is
 * provisional. After confirmation leaving is closed. Organizers cannot leave:
 * they must cancel the event instead.
 */
export const leaveEventHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireActiveEvent(access)

  if (access.membership.role === 'organizer') {
    throw badRequest('cannot_leave_organizer', 'The organizer cannot leave the event.')
  }
  const status = effectiveEventStatus(access.event)
  if (status !== 'collecting' && status !== 'drawn') {
    throw conflict('leave_closed', 'You can only leave before the draw is confirmed.')
  }
  await enforceUserRateLimit(context, RATE_LIMITS.participantLeave, access.user.id)

  const now = new Date()
  const changed = await leaveEvent(context.env.DB, {
    eventId: access.event.id,
    participantId: access.membership.id,
    now: now.toISOString(),
  })
  if (changed === 0) {
    throw conflict('participant_not_active', 'This membership is no longer active.')
  }

  queueEmailDeliveries(context, access.event.id, now)
  return empty(204)
}

/**
 * Batch organizer removal. Before the draw it only removes memberships. While
 * the draw is provisional it removes memberships and, when `strategy` is
 * supplied, atomically redraws or repairs the cycle; without a strategy the
 * draw becomes stale and the organizer resolves it later. After confirmation
 * the event is frozen.
 */
export const removeParticipantsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.removeParticipants, access.user.id)

  const input = parseBody(participantRemovalSchema, await readJson(context.request))
  if (new Set(input.participantIds).size !== input.participantIds.length) {
    throw badRequest('duplicate_participants', 'Each participant can be selected only once.')
  }

  const now = new Date()
  const nowIso = now.toISOString()
  const event = access.event
  const status = effectiveEventStatus(event)

  if (event.status === 'drawing') {
    throw conflict('removal_closed', 'Wait for the running draw to finish.')
  }
  if (status !== 'collecting' && status !== 'drawn') {
    throw conflict('removal_closed', 'Participants cannot be removed in this event state.')
  }

  if (status === 'collecting') {
    if (input.strategy !== undefined) {
      throw badRequest('strategy_not_applicable', 'A removal strategy only applies after the draw.')
    }
    await validateRemovableParticipants(context.env.DB, event.id, input.participantIds)

    const changed = await removeParticipantsWithoutRedraw(context.env.DB, {
      eventId: event.id,
      participantIds: input.participantIds,
      now: nowIso,
    })
    if (changed === 0) {
      throw conflict('participant_not_active', 'One of these participants is no longer active.')
    }

    queueEmailDeliveries(context, event.id, now)
    return respondWithEventDetail(context, now)
  }

  await validateRemovableParticipants(context.env.DB, event.id, input.participantIds)

  if (input.strategy === undefined) {
    const changed = await removeParticipantsWithoutRedraw(context.env.DB, {
      eventId: event.id,
      participantIds: input.participantIds,
      now: nowIso,
    })
    if (changed === 0) {
      throw conflict('participant_not_active', 'One of these participants is no longer active.')
    }

    queueEmailDeliveries(context, event.id, now)
    return respondWithEventDetail(context, now)
  }

  const draw = await findDrawByEvent(context.env.DB, event.id)
  if (!draw) throw conflict('draw_not_completed', 'Names have not been drawn yet.')

  const participants = await listAcceptedParticipants(context.env.DB, event.id)
  const removed = new Set(input.participantIds)
  const survivors = participants.filter((participant) => !removed.has(participant.id))
  const survivorIds = survivors.map((participant) => participant.id)
  const currentPairs = await listAssignmentPairs(context.env.DB, event.id)
  const drawnPairs = currentPairs.map((pair) => ({ giver: pair.giver, receiver: pair.receiver }))

  const pairs = resolvePairsForStrategy({
    strategy: input.strategy,
    survivorIds,
    drawnPairs,
  })
  assertSingleCycle(pairs, survivorIds)

  const superseded = await supersedeDraw(context.env.DB, {
    eventId: event.id,
    expectedRevision: draw.revision,
    expectedAcceptedCount: participants.length,
    previousStrategy: draw.strategy,
    previousParticipantCount: draw.participant_count,
    createdBy: access.user.id,
    now: nowIso,
    strategy: input.strategy,
    algorithm: input.strategy === 'redraw' ? 'sattolo-single-cycle' : 'cycle-repair',
    removedParticipantIds: input.participantIds,
    pairs: pairs.map((pair) => ({
      giverParticipantId: pair.giver,
      receiverParticipantId: pair.receiver,
    })),
  })
  if (!superseded) {
    throw conflict(
      'draw_changed',
      'The event changed while you were removing participants. Reload and try again.',
    )
  }

  queueEmailDeliveries(context, event.id, now)
  return respondWithEventDetail(context, now)
}

export const drawNamesHandler = async (context: RequestContext): Promise<Response> => {
  const { env } = context
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.draw, access.user.id)

  const now = new Date()
  const nowIso = now.toISOString()
  let event = access.event

  if (event.status === 'drawing') {
    const startedAt = event.draw_started_at ? new Date(event.draw_started_at).getTime() : 0
    if (now.getTime() - startedAt < 60_000) {
      throw conflict('draw_in_progress', 'A draw is already running. Try again in a moment.')
    }
    await releaseDrawClaim(env.DB, event.id, nowIso)
    const refreshed = await findEvent(env.DB, event.id)
    if (!refreshed) throw notFound('event_not_found', 'Event not found.')
    event = refreshed
  }

  if (event.status === 'drawn') {
    throw conflict('draw_already_completed', 'Names were already drawn for this event.')
  }

  const participants = await listAcceptedParticipants(env.DB, event.id)
  const blocker = drawBlocker({
    status: event.status,
    acceptedCount: participants.length,
  })

  if (blocker) throw conflict(blocker, drawBlockerMessage(blocker))

  const claimed = await claimForDraw(env.DB, event.id, nowIso)
  if (claimed === 0) {
    const latest = await findEvent(env.DB, event.id)
    if (latest?.cancelled_at) {
      throw conflict('event_cancelled', 'This event was cancelled.')
    }
    if (latest?.status === 'drawn' || latest?.status === 'archived') {
      throw conflict('draw_already_completed', 'Names were already drawn for this event.')
    }
    throw conflict('draw_in_progress', 'A draw is already running. Try again in a moment.')
  }

  try {
    // Re-read after claiming: membership changes are conditional on the event
    // still collecting, so this snapshot cannot change while we draw.
    const eligible = await listAcceptedParticipants(env.DB, event.id)
    if (eligible.length < MIN_DRAW_PARTICIPANTS) {
      throw conflict('not_enough_participants', 'At least four accepted participants are required.')
    }

    const pairs = drawAssignments(
      eligible.map((participant) => participant.id),
      createCryptoRandom(),
    )

    await commitDraw(env.DB, {
      id: newId(),
      eventId: event.id,
      createdBy: access.user.id,
      now: nowIso,
      participantCount: eligible.length,
      pairs: pairs.map((pair) => ({
        giverParticipantId: pair.giver,
        receiverParticipantId: pair.receiver,
      })),
    })

    // Assignment emails are only released when the organizer confirms the
    // draw (confirmEventHandler); nothing is sent here.
    return json({ draw: { drawnAt: nowIso, participantCount: eligible.length } }, { status: 201 })
  } catch (error) {
    const existing = await findDrawByEvent(env.DB, event.id)
    if (existing) {
      throw conflict('draw_already_completed', 'Names were already drawn for this event.')
    }
    await releaseDrawClaim(env.DB, event.id, new Date().toISOString())
    throw error
  }
}

/**
 * Confirms a provisional draw: from that point the event is frozen and the
 * assignment emails are released. Repeating it on an already-confirmed event
 * is an idempotent no-op.
 */
export const confirmEventHandler = async (context: RequestContext): Promise<Response> => {
  const { env } = context
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.confirmDraw, access.user.id)

  const now = new Date()
  const nowIso = now.toISOString()

  if (access.event.confirmed_at) {
    return respondWithEventDetail(context, now)
  }
  if (access.event.status !== 'drawn') {
    throw conflict('confirmation_not_available', 'Names have not been drawn yet.')
  }

  const draw = await findDrawByEvent(env.DB, access.event.id)
  if (!draw) throw conflict('confirmation_not_available', 'Names have not been drawn yet.')

  const participants = await listAcceptedParticipants(env.DB, access.event.id)
  const pairs = await listAssignmentPairs(env.DB, access.event.id)
  const valid = isValidSingleCycle(
    pairs.map((pair) => ({ giver: pair.giver, receiver: pair.receiver })),
    participants.map((participant) => participant.id),
  )
  if (!valid) {
    throw conflict(
      'assignment_structure_stale',
      'Participants changed after the draw. Redraw or repair the names before confirming.',
    )
  }

  const changed = await confirmEventDraw(env.DB, {
    eventId: access.event.id,
    confirmedAt: nowIso,
    now: nowIso,
    expectedRevision: draw.revision,
    expectedAcceptedCount: participants.length,
  })

  if (changed === 0) {
    const latest = await findEvent(env.DB, access.event.id)
    if (latest?.cancelled_at) {
      throw conflict('event_cancelled', 'This event was cancelled.')
    }
    if (latest?.confirmed_at) {
      return respondWithEventDetail(context, now)
    }
    const latestParticipants = await listAcceptedParticipants(env.DB, access.event.id)
    const latestPairs = await listAssignmentPairs(env.DB, access.event.id)
    const stillValid = isValidSingleCycle(
      latestPairs.map((pair) => ({ giver: pair.giver, receiver: pair.receiver })),
      latestParticipants.map((participant) => participant.id),
    )
    if (!stillValid) {
      throw conflict(
        'assignment_structure_stale',
        'Participants changed after the draw. Redraw or repair the names before confirming.',
      )
    }
    throw conflict(
      'confirmation_not_available',
      'The draw changed while confirming. Reload and try again.',
    )
  }

  context.executionCtx.waitUntil(
    deliverDueAssignmentEmails(env, {
      now,
      eventId: access.event.id,
      limit: MAX_PARTICIPANTS,
    }).catch((error: unknown) => {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'assignment_email_delivery_error',
          name: error instanceof Error ? error.name : 'unknown',
        }),
      )
    }),
  )

  return respondWithEventDetail(context, now)
}

/**
 * Replaces the current provisional draw with a fresh cycle. `redraw` needs
 * the product minimum of accepted participants; `repair` only reconnects the
 * existing cycle past removed participants, so it is rejected when someone
 * joined after the draw. No assignment email is sent here.
 */
export const resolveAssignmentsHandler = async (context: RequestContext): Promise<Response> => {
  const { env } = context
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.resolveDraw, access.user.id)

  const input = parseBody(drawResolutionSchema, await readJson(context.request))
  const now = new Date()
  const nowIso = now.toISOString()
  const event = access.event

  if (event.confirmed_at) {
    throw conflict('confirmation_not_available', 'This draw is already confirmed.')
  }
  if (event.status !== 'drawn') {
    throw conflict('draw_not_completed', 'Names have not been drawn yet.')
  }

  const draw = await findDrawByEvent(env.DB, event.id)
  if (!draw) throw conflict('draw_not_completed', 'Names have not been drawn yet.')

  const participants = await listAcceptedParticipants(env.DB, event.id)
  const acceptedIds = participants.map((participant) => participant.id)
  const currentPairs = await listAssignmentPairs(env.DB, event.id)
  const drawnPairs = currentPairs.map((pair) => ({ giver: pair.giver, receiver: pair.receiver }))

  const pairs = resolvePairsForStrategy({
    strategy: input.strategy,
    survivorIds: acceptedIds,
    drawnPairs,
  })
  assertSingleCycle(pairs, acceptedIds)

  const superseded = await supersedeDraw(env.DB, {
    eventId: event.id,
    expectedRevision: draw.revision,
    expectedAcceptedCount: participants.length,
    previousStrategy: draw.strategy,
    previousParticipantCount: draw.participant_count,
    createdBy: access.user.id,
    now: nowIso,
    strategy: input.strategy,
    algorithm: input.strategy === 'redraw' ? 'sattolo-single-cycle' : 'cycle-repair',
    removedParticipantIds: [],
    pairs: pairs.map((pair) => ({
      giverParticipantId: pair.giver,
      receiverParticipantId: pair.receiver,
    })),
  })
  if (!superseded) {
    throw conflict(
      'draw_changed',
      'The event changed while updating the draw. Reload and try again.',
    )
  }

  return respondWithEventDetail(context, now)
}

/**
 * Computes the replacement cycle for a provisional draw. `redraw` needs the
 * product minimum; `repair` is only possible when nobody joined since the last
 * draw, because it reconnects the existing cycle past removed participants.
 */
const resolvePairsForStrategy = (input: {
  strategy: 'redraw' | 'repair'
  survivorIds: string[]
  drawnPairs: Array<{ giver: string; receiver: string }>
}): Array<{ giver: string; receiver: string }> => {
  if (input.strategy === 'redraw') {
    if (input.survivorIds.length < MIN_DRAW_PARTICIPANTS) {
      throw conflict(
        'not_enough_participants',
        'At least four accepted participants are required to redraw names.',
      )
    }
    return drawAssignments(input.survivorIds, createCryptoRandom())
  }

  if (hasParticipantOutsideDraw(input.drawnPairs, input.survivorIds)) {
    throw conflict(
      'repair_not_possible',
      'New participants joined after the draw. Redraw all names instead.',
    )
  }
  if (input.survivorIds.length < 2) {
    throw conflict(
      'not_enough_participants',
      'At least two accepted participants are required to repair the draw.',
    )
  }

  const survivors = new Set(input.survivorIds)
  const drawnIds = new Set(input.drawnPairs.flatMap((pair) => [pair.giver, pair.receiver]))
  const removed = [...drawnIds].filter((id) => !survivors.has(id))
  return repairCycle(input.drawnPairs, removed)
}

export const retryAssignmentEmailsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)
  requireActiveEvent(access)
  await enforceUserRateLimit(context, RATE_LIMITS.retryAssignmentEmails, access.user.id)

  if (access.event.status !== 'drawn') {
    throw conflict('draw_not_completed', 'Names have not been drawn yet.')
  }
  if (!access.event.confirmed_at) {
    throw conflict(
      'confirmation_not_available',
      'Assignment emails are sent only after the organizer confirms the draw.',
    )
  }
  if (!createEmailTransport(context.env)) {
    throw serviceUnavailable(
      'email_not_configured',
      'Email delivery is not configured for this environment.',
    )
  }

  const summary = await retryEventAssignmentEmails(context.env, access.event.id, new Date())
  return json({ assignmentEmails: summary })
}

/**
 * Validates the whole batch before any write: unknown ids, the organizer, and
 * inactive memberships each fail the request as a unit.
 */
const validateRemovableParticipants = async (
  db: D1Database,
  eventId: string,
  participantIds: string[],
): Promise<void> => {
  const byId = new Map((await listEventParticipants(db, eventId)).map((row) => [row.id, row]))

  for (const id of participantIds) {
    const participant = byId.get(id)
    if (!participant) throw notFound('participant_not_found', 'Participant not found.')
    if (participant.role === 'organizer') {
      throw badRequest('cannot_remove_organizer', 'The organizer cannot be removed.')
    }
    if (participant.status !== 'accepted') {
      throw conflict('participant_not_active', 'This participant is no longer active.')
    }
  }
}

const respondWithEventDetail = async (context: RequestContext, now: Date): Promise<Response> => {
  const access = await requireEventAccess(context)
  return json({
    event: await buildEventDetail({
      env: context.env,
      event: access.event,
      membership: access.membership,
      now,
    }),
  })
}

/**
 * Email is a side effect: the membership change is already committed, so
 * failures are logged and the outbox rows stay pending for the daily cron
 * retry. Assignment emails are only released by confirming the draw.
 */
const queueEmailDeliveries = (context: RequestContext, eventId: string, now: Date): void => {
  context.executionCtx.waitUntil(
    deliverEventNotificationEmails(context.env, eventId, now).catch((error: unknown) => {
      console.error(
        JSON.stringify({
          level: 'error',
          event: 'post_action_email_delivery_error',
          name: error instanceof Error ? error.name : 'unknown',
        }),
      )
    }),
  )
}

const drawBlockerMessage = (blocker: NonNullable<ReturnType<typeof drawBlocker>>): string => {
  switch (blocker) {
    case 'not_enough_participants':
      return 'At least four accepted participants are required.'
    case 'already_drawn':
      return 'Names were already drawn for this event.'
    default:
      return 'Names can only be drawn while the event is collecting participants.'
  }
}

const parseEventTimes = (
  startsAtLocal: string,
  deadlineLocal: string,
  timezone: string,
): { startsAt: Date; deadline: Date } => {
  try {
    const startsAt = zonedDateTimeToUtc(startsAtLocal, timezone)
    const deadline = zonedDateTimeToUtc(deadlineLocal, timezone)

    if (deadline.getTime() >= startsAt.getTime()) {
      throw badRequest(
        'deadline_after_event',
        'The invitation deadline must be before the event starts.',
        { deadlineLocal: 'Choose a deadline before the event.' },
      )
    }

    return { startsAt, deadline }
  } catch (error) {
    if (error instanceof InvalidLocalTimeError) {
      throw badRequest('invalid_datetime', error.message)
    }
    throw error
  }
}
