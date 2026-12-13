import { devLoginSchema } from '../../shared/contracts'
import { MIN_PARTICIPANTS, MAX_PARTICIPANTS } from '../../shared/contracts'
import type { AppConfig } from '../../shared/types'
import { requireUser, type RequestContext } from '../context'
import { toPublicUser, upsertUser } from '../data/users'
import { isDevLoginEnabled } from '../env'
import { badRequest, serviceUnavailable } from '../http/errors'
import { clearedSessionCookie, sessionCookie } from '../http/cookies'
import { empty, json, redirect } from '../http/responses'
import { parseBody, readJson } from '../http/request'
import { safeReturnTo } from '../http/security'
import { completeGoogleLogin, buildAuthorizationUrl } from './google'
import { createSession, revokeSessionByToken, sessionTokenFromRequest } from './sessions'

export const getConfig = (context: RequestContext): Response => {
  const config: AppConfig = {
    environment: context.env.APP_ENV,
    devLoginEnabled: isDevLoginEnabled(context.env),
    googleLoginEnabled: Boolean(context.env.GOOGLE_CLIENT_ID && context.env.GOOGLE_CLIENT_SECRET),
    minParticipants: MIN_PARTICIPANTS,
    maxParticipants: MAX_PARTICIPANTS,
  }
  return json(config)
}

export const getMe = (context: RequestContext): Response => {
  const user = requireUser(context)
  return json({ user: toPublicUser(user) })
}

export const startGoogleLogin = async (context: RequestContext): Promise<Response> => {
  const returnTo = safeReturnTo(context.url.searchParams.get('returnTo'))
  const authorizationUrl = await buildAuthorizationUrl(context.env, returnTo)
  return redirect(authorizationUrl)
}

export const googleCallback = async (context: RequestContext): Promise<Response> => {
  const env = context.env
  const error = context.url.searchParams.get('error')
  if (error) {
    return redirect('/login?error=google_denied')
  }

  const code = context.url.searchParams.get('code')
  const state = context.url.searchParams.get('state')
  if (!code || !state) {
    throw badRequest('missing_code', 'Google sign-in did not return a code.')
  }

  const { user, returnTo } = await completeGoogleLogin(env, code, state)
  const session = await createSession(env, user.id)

  const headers = new Headers()
  headers.append('set-cookie', sessionCookie(env, session.token, session.maxAgeSeconds))
  return redirect(safeReturnTo(returnTo), headers)
}

export const devLogin = async (context: RequestContext): Promise<Response> => {
  const env = context.env
  if (!isDevLoginEnabled(env)) {
    throw serviceUnavailable('dev_login_disabled', 'Development sign-in is disabled.')
  }

  const input = parseBody(devLoginSchema, await readJson(context.request))
  const user = await upsertUser(env.DB, {
    subject: `dev:${input.email.toLowerCase()}`,
    email: input.email.toLowerCase(),
    emailVerified: true,
    name: input.name,
    pictureUrl: null,
  })

  const session = await createSession(env, user.id)
  const headers = new Headers({
    'set-cookie': sessionCookie(env, session.token, session.maxAgeSeconds),
  })
  return json({ user: toPublicUser(user) }, { status: 200, headers })
}

export const logout = async (context: RequestContext): Promise<Response> => {
  await revokeSessionByToken(context.env, sessionTokenFromRequest(context.request))
  const headers = new Headers({ 'set-cookie': clearedSessionCookie(context.env) })
  return empty(204, headers)
}
