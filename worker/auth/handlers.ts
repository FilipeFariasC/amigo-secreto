import { devLoginSchema, MAX_PARTICIPANTS, MIN_PARTICIPANTS } from '../../shared/contracts'
import type { AppConfig } from '../../shared/types'
import { requireUser, type RequestContext } from '../context'
import { toPublicUser } from '../data/users'
import { isDevLoginEnabled } from '../env'
import { badRequest, serviceUnavailable } from '../http/errors'
import {
  clearedOAuthStateCookie,
  clearedSessionCookie,
  OAUTH_STATE_COOKIE,
  oauthStateCookie,
  parseCookies,
  sessionCookie,
} from '../http/cookies'
import { enforceIpRateLimit, RATE_LIMITS } from '../http/rate-limit'
import { empty, json, redirect } from '../http/responses'
import { parseBody, readJson } from '../http/request'
import { safeReturnTo } from '../http/security'
import { devLoginIdentity } from './dev'
import { googleOAuthProvider } from './google'
import { signIn } from './login'
import { OAUTH_STATE_TTL_SECONDS } from './oauth-state'
import { revokeSessionByToken, sessionTokenFromRequest } from './sessions'

export const getConfig = (context: RequestContext): Response => {
  const config: AppConfig = {
    environment: context.env.APP_ENV,
    devLoginEnabled: isDevLoginEnabled(context.env),
    googleLoginEnabled: googleOAuthProvider.isConfigured(context.env),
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
  await enforceIpRateLimit(context, RATE_LIMITS.authStart)

  const returnTo = safeReturnTo(context.url.searchParams.get('returnTo'))
  const authorization = await googleOAuthProvider.buildAuthorizationUrl(context.env, returnTo)

  const headers = new Headers()
  headers.append(
    'set-cookie',
    oauthStateCookie(context.env, authorization.browserBinding, OAUTH_STATE_TTL_SECONDS),
  )
  return redirect(authorization.authorizationUrl, headers)
}

export const googleCallback = async (context: RequestContext): Promise<Response> => {
  await enforceIpRateLimit(context, RATE_LIMITS.authCallback)

  const env = context.env
  const error = context.url.searchParams.get('error')
  if (error) {
    const headers = new Headers({ 'set-cookie': clearedOAuthStateCookie(env) })
    return redirect('/login?error=google_denied', headers)
  }

  const code = context.url.searchParams.get('code')
  const state = context.url.searchParams.get('state')
  if (!code || !state) {
    throw badRequest('missing_code', 'Google sign-in did not return a code.')
  }

  // The binding cookie proves this callback runs in the browser that started
  // the flow; without it a captured callback URL could log the user into
  // someone else's account (login CSRF).
  const browserBinding = parseCookies(context.request).get(OAUTH_STATE_COOKIE)
  if (!browserBinding) {
    throw badRequest('invalid_state', 'This sign-in link is invalid or was already used.')
  }

  const { identity, returnTo } = await googleOAuthProvider.completeCallback(
    env,
    code,
    state,
    browserBinding,
  )
  const { session } = await signIn(env, identity)

  const headers = new Headers()
  headers.append('set-cookie', clearedOAuthStateCookie(env))
  headers.append('set-cookie', sessionCookie(env, session.token, session.maxAgeSeconds))
  return redirect(safeReturnTo(returnTo), headers)
}

export const devLogin = async (context: RequestContext): Promise<Response> => {
  await enforceIpRateLimit(context, RATE_LIMITS.devLogin)

  const env = context.env
  if (!isDevLoginEnabled(env)) {
    throw serviceUnavailable('dev_login_disabled', 'Development sign-in is disabled.')
  }

  const input = parseBody(devLoginSchema, await readJson(context.request))
  const { user, session } = await signIn(env, devLoginIdentity(input))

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
