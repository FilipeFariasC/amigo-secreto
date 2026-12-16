import type { Env } from '../env'
import { isProduction } from '../env'
import { forbidden } from './errors'

export const securityHeaders = (production: boolean): Record<string, string> => {
  const headers: Record<string, string> = {
    'content-security-policy': [
      "default-src 'self'",
      "base-uri 'none'",
      "object-src 'none'",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data: https://*.googleusercontent.com",
      "font-src 'self'",
      "connect-src 'self'",
    ].join('; '),
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'x-frame-options': 'DENY',
    'cross-origin-opener-policy': 'same-origin',
  }

  if (production) {
    headers['strict-transport-security'] = 'max-age=31536000; includeSubDomains'
  }

  return headers
}

export const applySecurityHeaders = (response: Response, env: Env): Response => {
  const headers = new Headers(response.headers)
  for (const [name, value] of Object.entries(securityHeaders(isProduction(env)))) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(response.body, { status: response.status, headers })
}

const allowedOrigins = (env: Env): string[] => {
  const extra = (env.EXTRA_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)

  return [env.APP_ORIGIN, ...extra].filter(Boolean)
}

/**
 * CSRF defence for cookie-authenticated mutations: reject requests whose
 * Origin/Referer is not this application. SameSite=Lax is the second layer.
 */
export const assertTrustedOrigin = (request: Request, env: Env): void => {
  const origin = request.headers.get('origin')
  const referer = request.headers.get('referer')
  const allowed = allowedOrigins(env)
  const candidate = origin ?? (referer ? safeOrigin(referer) : null)

  if (!candidate || !allowed.includes(candidate)) {
    throw forbidden('untrusted_origin', 'This request did not come from the application.')
  }

  const contentType = request.headers.get('content-type') ?? ''
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw forbidden('unsupported_media_type', 'Send JSON with Content-Type: application/json.')
  }
}

const safeOrigin = (value: string): string | null => {
  try {
    return new URL(value).origin
  } catch {
    return null
  }
}

/** Post-login default for authenticated pages; `/` is the public home. */
export const DEFAULT_RETURN_TO = '/dashboard'

/** Prevent open redirects: only same-site absolute paths are honoured. */
export const safeReturnTo = (value: string | null | undefined): string => {
  if (!value) return DEFAULT_RETURN_TO
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return DEFAULT_RETURN_TO
  }
  if (value.length > 512) return DEFAULT_RETURN_TO

  try {
    const url = new URL(value, 'https://app.local')
    if (url.origin !== 'https://app.local') return DEFAULT_RETURN_TO
    return `${url.pathname}${url.search}${url.hash}`
  } catch {
    return DEFAULT_RETURN_TO
  }
}
