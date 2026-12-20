import type { Env } from '../env'

export const SESSION_COOKIE = 'amigo_secreto_session'
export const OAUTH_STATE_COOKIE = 'amigo_secreto_oauth_state'

export const parseCookies = (request: Request): Map<string, string> => {
  const header = request.headers.get('cookie') ?? ''
  const cookies = new Map<string, string>()

  for (const part of header.split(';')) {
    const separator = part.indexOf('=')
    if (separator === -1) continue
    const name = part.slice(0, separator).trim()
    const value = part.slice(separator + 1).trim()
    if (name) cookies.set(name, value)
  }

  return cookies
}

const isSecure = (env: Env): boolean => env.APP_ORIGIN.startsWith('https://')

export const sessionCookie = (env: Env, token: string, maxAgeSeconds: number): string => {
  const attributes = [
    `${SESSION_COOKIE}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (isSecure(env)) attributes.push('Secure')
  return attributes.join('; ')
}

export const clearedSessionCookie = (env: Env): string => {
  const attributes = [`${SESSION_COOKIE}=`, 'Path=/', 'HttpOnly', 'SameSite=Lax', 'Max-Age=0']
  if (isSecure(env)) attributes.push('Secure')
  return attributes.join('; ')
}

/**
 * Browser-bound OAuth secret. Scoped to the Google auth routes so it is not
 * sent with ordinary API traffic, and HttpOnly so scripts cannot read it.
 */
export const oauthStateCookie = (env: Env, binding: string, maxAgeSeconds: number): string => {
  const attributes = [
    `${OAUTH_STATE_COOKIE}=${binding}`,
    'Path=/api/auth/google',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSeconds}`,
  ]
  if (isSecure(env)) attributes.push('Secure')
  return attributes.join('; ')
}

export const clearedOAuthStateCookie = (env: Env): string => {
  const attributes = [
    `${OAUTH_STATE_COOKIE}=`,
    'Path=/api/auth/google',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
  ]
  if (isSecure(env)) attributes.push('Secure')
  return attributes.join('; ')
}
