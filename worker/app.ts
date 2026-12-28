import { checkAccess, type AccessCheckOptions } from './auth/access'
import {
  getConfig,
  getMe,
  googleCallback,
  logout,
  startGoogleLogin,
  devLogin,
} from './auth/handlers'
import { resolveSessionUser } from './auth/sessions'
import type { RequestContext } from './context'
import { ApiError, notFound } from './http/errors'
import { problem } from './http/responses'
import { applySecurityHeaders, assertTrustedOrigin } from './http/security'
import {
  cancelEventHandler,
  confirmEventHandler,
  createEventHandler,
  createInvitationHandler,
  drawNamesHandler,
  getEventHandler,
  listEvents,
  listInvitationsHandler,
  removeParticipantHandler,
  removeParticipantsHandler,
  leaveEventHandler,
  rescheduleEventHandler,
  resolveAssignmentsHandler,
  resendInvitationEmailHandler,
  retryAssignmentEmailsHandler,
  revokeInvitationHandler,
  rotateInvitationLinkHandler,
  updateEventSettingsHandler,
  updateWishlistHandler,
} from './api/events'
import { acceptInvitationHandler, previewInvitationHandler } from './api/invitations'
import { getMyAssignmentHandler, listAssignmentsHandler } from './api/assignments'
import { getDevEmailPreviewHandler, listDevEmailPreviewsHandler } from './dev/emailPreview'
import type { Env } from './env'

type Handler = (context: RequestContext) => Promise<Response> | Response

interface Route {
  method: string
  pattern: string
  handler: Handler
}

const routes: Route[] = [
  { method: 'GET', pattern: '/api/health', handler: health },
  { method: 'GET', pattern: '/api/dev/email-previews', handler: listDevEmailPreviewsHandler },
  {
    method: 'GET',
    pattern: '/api/dev/email-previews/:previewId',
    handler: getDevEmailPreviewHandler,
  },
  { method: 'GET', pattern: '/api/config', handler: getConfig },
  { method: 'GET', pattern: '/api/me', handler: getMe },
  { method: 'POST', pattern: '/api/auth/dev', handler: devLogin },
  { method: 'GET', pattern: '/api/auth/google/start', handler: startGoogleLogin },
  { method: 'GET', pattern: '/api/auth/google/callback', handler: googleCallback },
  { method: 'POST', pattern: '/api/auth/logout', handler: logout },
  { method: 'GET', pattern: '/api/events', handler: listEvents },
  { method: 'POST', pattern: '/api/events', handler: createEventHandler },
  { method: 'GET', pattern: '/api/events/:eventId', handler: getEventHandler },
  { method: 'POST', pattern: '/api/events/:eventId/cancel', handler: cancelEventHandler },
  {
    method: 'PATCH',
    pattern: '/api/events/:eventId/settings',
    handler: updateEventSettingsHandler,
  },
  { method: 'POST', pattern: '/api/events/:eventId/reschedule', handler: rescheduleEventHandler },
  { method: 'PUT', pattern: '/api/events/:eventId/wishlist', handler: updateWishlistHandler },
  { method: 'POST', pattern: '/api/events/:eventId/invitations', handler: createInvitationHandler },
  { method: 'GET', pattern: '/api/events/:eventId/invitations', handler: listInvitationsHandler },
  {
    method: 'POST',
    pattern: '/api/events/:eventId/invitations/:invitationId/email',
    handler: resendInvitationEmailHandler,
  },
  {
    method: 'POST',
    pattern: '/api/events/:eventId/invitations/:invitationId/link',
    handler: rotateInvitationLinkHandler,
  },
  {
    method: 'DELETE',
    pattern: '/api/events/:eventId/invitations/:invitationId',
    handler: revokeInvitationHandler,
  },
  {
    method: 'DELETE',
    pattern: '/api/events/:eventId/participants/:participantId',
    handler: removeParticipantHandler,
  },
  {
    method: 'POST',
    pattern: '/api/events/:eventId/participants/remove',
    handler: removeParticipantsHandler,
  },
  { method: 'POST', pattern: '/api/events/:eventId/leave', handler: leaveEventHandler },
  { method: 'POST', pattern: '/api/events/:eventId/draw', handler: drawNamesHandler },
  {
    method: 'POST',
    pattern: '/api/events/:eventId/draw/resolve',
    handler: resolveAssignmentsHandler,
  },
  { method: 'POST', pattern: '/api/events/:eventId/confirm', handler: confirmEventHandler },
  {
    method: 'POST',
    pattern: '/api/events/:eventId/assignment-emails/retry',
    handler: retryAssignmentEmailsHandler,
  },
  { method: 'GET', pattern: '/api/events/:eventId/assignment', handler: getMyAssignmentHandler },
  { method: 'GET', pattern: '/api/events/:eventId/assignments', handler: listAssignmentsHandler },
  { method: 'GET', pattern: '/api/invitations/:token', handler: previewInvitationHandler },
  { method: 'POST', pattern: '/api/invitations/:token/accept', handler: acceptInvitationHandler },
]

function health(_context: RequestContext): Response {
  return new Response(JSON.stringify({ status: 'ok', now: new Date().toISOString() }), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

interface MatchedRoute {
  handler: Handler
  params: Record<string, string>
}

const matchRoute = (method: string, pathname: string): MatchedRoute | null => {
  const requestSegments = pathname.split('/').filter(Boolean)

  for (const route of routes) {
    if (route.method !== method) continue
    const patternSegments = route.pattern.split('/').filter(Boolean)
    if (patternSegments.length !== requestSegments.length) continue

    const params: Record<string, string> = {}
    let matches = true

    for (let index = 0; index < patternSegments.length; index += 1) {
      const pattern = patternSegments[index] as string
      const value = requestSegments[index] as string

      if (pattern.startsWith(':')) {
        params[pattern.slice(1)] = decodeURIComponent(value)
      } else if (pattern !== value) {
        matches = false
        break
      }
    }

    if (matches) return { handler: route.handler, params }
  }

  return null
}

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

export const handleRequest = async (
  request: Request,
  env: Env,
  executionCtx: ExecutionContext,
  accessOptions?: AccessCheckOptions,
): Promise<Response> => {
  const url = new URL(request.url)

  try {
    const access = await checkAccess(request, env, accessOptions)
    if (!access.allowed) {
      console.warn(JSON.stringify({ level: 'warn', event: 'access_denied', reason: access.reason }))
      return applySecurityHeaders(
        problem(new ApiError(403, 'access_denied', 'Cloudflare Access verification failed.')),
        env,
      )
    }

    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request)
    }

    const matched = matchRoute(request.method, url.pathname)
    if (!matched) throw notFound('not_found', 'No such endpoint.')

    if (MUTATING_METHODS.has(request.method)) {
      assertTrustedOrigin(request, env)
    }

    const user = await resolveSessionUser(env, request)
    const context: RequestContext = {
      request,
      env,
      url,
      params: matched.params,
      user,
      executionCtx,
    }

    const response = await matched.handler(context)
    return applySecurityHeaders(response, env)
  } catch (error) {
    if (error instanceof ApiError) {
      return applySecurityHeaders(problem(error), env)
    }

    const name = error instanceof Error ? error.name : 'unknown'
    const message = error instanceof Error ? error.message.slice(0, 300) : 'unknown'
    console.error(
      JSON.stringify({ level: 'error', event: 'unhandled_request_error', name, message }),
    )

    return applySecurityHeaders(
      problem(new ApiError(500, 'internal_error', 'Something went wrong. Please try again.')),
      env,
    )
  }
}
