import {
  eventInputSchema,
  eventSettingsSchema,
  invitationInputSchema,
  inviteReturnTo,
  MAX_PARTICIPANTS,
  MAX_PENDING_INVITATIONS,
  wishlistInputSchema,
} from '../../shared/contracts'
import type { CreateInvitationResponse, EmailDeliveryStatus } from '../../shared/types'
import { requireUser, type RequestContext } from '../context'
import {
  claimForDraw,
  createEvent,
  findEvent,
  listEventsForUser,
  releaseDrawClaim,
  updateEventSettings,
} from '../data/events'
import { commitDraw, findDrawByEvent } from '../data/draws'
import { saveParticipantWishlist } from '../data/gifts'
import {
  countPendingInvitations,
  insertInvitation,
  listEventInvitations,
  revokeInvitation,
  setInvitationEmailStatus,
} from '../data/invitations'
import {
  findMembership,
  findParticipant,
  listAcceptedParticipants,
  removeParticipant,
} from '../data/participants'
import { createCryptoRandom, drawAssignments } from '../domain/draw'
import { drawBlocker } from '../domain/rules'
import { MIN_DRAW_PARTICIPANTS } from '../domain/rules'
import { InvalidLocalTimeError, zonedDateTimeToUtc } from '../domain/time'
import { newId, randomToken, sha256Hex } from '../domain/tokens'
import {
  deliverDueAssignmentEmails,
  retryEventAssignmentEmails,
} from '../email/assignment-delivery'
import { createEmailTransport } from '../email/port'
import { badRequest, conflict, notFound, serviceUnavailable } from '../http/errors'
import { parseBody, readJson } from '../http/request'
import { empty, json } from '../http/responses'
import { requireEventAccess, requireOrganizer } from './access'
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
      status: event.status,
      role: event.viewer_role,
    })),
  })
}

export const createEventHandler = async (context: RequestContext): Promise<Response> => {
  const user = requireUser(context)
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

export const updateEventSettingsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  const input = parseBody(eventSettingsSchema, await readJson(context.request))
  const now = new Date()

  const changed = await updateEventSettings(
    context.env.DB,
    access.event.id,
    {
      ...(input.revealToOrganizer === undefined
        ? {}
        : { revealToOrganizer: input.revealToOrganizer }),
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

export const updateWishlistHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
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

export const createInvitationHandler = async (context: RequestContext): Promise<Response> => {
  const { env } = context
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  const input = parseBody(invitationInputSchema, await readJson(context.request))
  const now = new Date()
  const nowIso = now.toISOString()

  if (access.event.status !== 'collecting') {
    throw conflict('invitations_closed', 'This event is no longer collecting invitations.')
  }
  if (new Date(access.event.invitation_deadline).getTime() <= now.getTime()) {
    throw conflict('invitations_closed', 'The invitation deadline has passed.')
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
  const email = input.email ? input.email.trim().toLowerCase() : null
  const invitationUrl = `${env.APP_ORIGIN}${inviteReturnTo(token)}`
  const idempotencyKey = `invitation:${invitationId}`

  await insertInvitation(env.DB, {
    id: invitationId,
    eventId: access.event.id,
    tokenHash: await sha256Hex(token),
    email,
    createdBy: access.user.id,
    expiresAt: access.event.invitation_deadline,
    now: nowIso,
    emailIdempotencyKey: idempotencyKey,
  })

  let delivery: EmailDeliveryStatus = 'not_requested'
  if (email) {
    const transport = createEmailTransport(env)
    delivery = transport
      ? await transport.sendInvitation({
          idempotencyKey,
          to: email,
          eventTitle: access.event.title,
          organizerName: access.membership.name,
          inviteUrl: invitationUrl,
          deadline: access.event.invitation_deadline,
          timezone: access.event.timezone,
        })
      : 'failed'

    await setInvitationEmailStatus(env.DB, invitationId, delivery)
  }

  const response: CreateInvitationResponse = {
    invitation: {
      id: invitationId,
      email,
      createdAt: nowIso,
      expiresAt: access.event.invitation_deadline,
      status: 'pending',
      emailDelivery: delivery,
    },
    token,
    url: invitationUrl,
    emailDelivery: delivery,
  }

  return json(response, { status: 201 })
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

  if (access.event.status !== 'collecting') {
    throw conflict('removal_closed', 'Participants can only be removed before names are drawn.')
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

  const changed = await removeParticipant(
    context.env.DB,
    access.event.id,
    participant.id,
    new Date().toISOString(),
  )
  if (changed === 0) {
    throw conflict('participant_not_active', 'This participant is no longer active.')
  }

  return empty(204)
}

export const drawNamesHandler = async (context: RequestContext): Promise<Response> => {
  const { env } = context
  const access = await requireEventAccess(context)
  requireOrganizer(access)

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
    deadline: event.invitation_deadline,
    acceptedCount: participants.length,
    now,
  })

  if (blocker) throw conflict(blocker, drawBlockerMessage(blocker))

  const claimed = await claimForDraw(env.DB, event.id, nowIso)
  if (claimed === 0) {
    const latest = await findEvent(env.DB, event.id)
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
      throw conflict(
        'not_enough_participants',
        'At least three accepted participants are required.',
      )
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

    context.executionCtx.waitUntil(
      deliverDueAssignmentEmails(env, {
        now,
        eventId: event.id,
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

export const retryAssignmentEmailsHandler = async (context: RequestContext): Promise<Response> => {
  const access = await requireEventAccess(context)
  requireOrganizer(access)

  if (access.event.status !== 'drawn') {
    throw conflict('draw_not_completed', 'Names have not been drawn yet.')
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

const drawBlockerMessage = (blocker: NonNullable<ReturnType<typeof drawBlocker>>): string => {
  switch (blocker) {
    case 'deadline_not_reached':
      return 'Wait until the invitation deadline before drawing names.'
    case 'not_enough_participants':
      return 'At least three accepted participants are required.'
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
