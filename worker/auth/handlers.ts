import { devLoginSchema, MAX_PARTICIPANTS, MIN_PARTICIPANTS } from '../../shared/contracts'
import type { AppConfig } from '../../shared/types'
import { requireUser, type RequestContext } from '../context'
import { toPublicUser } from '../data/users'
import { isDevLoginEnabled } from '../env'
import { badRequest, serviceUnavailable } from '../http/errors'
import { clearedSessionCookie, sessionCookie } from '../http/cookies'
import { empty, json, redirect } from '../http/responses'
import { parseBody, readJson } from '../http/request'
import { safeReturnTo } from '../http/security'
import { devLoginIdentity } from './dev'
import { googleOAuthProvider } from './google'
import { signIn } from './login'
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
  const returnTo = safeReturnTo(context.url.searchParams.get('returnTo'))
  const authorizationUrl = await googleOAuthProvider.buildAuthorizationUrl(context.env, returnTo)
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

  const { identity, returnTo } = await googleOAuthProvider.completeCallback(env, code, state)
  const { session } = await signIn(env, identity)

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
