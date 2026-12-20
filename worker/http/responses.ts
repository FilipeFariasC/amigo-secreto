import type { ApiProblem } from '../../shared/types'
import { ApiError } from './errors'
import { securityHeaders } from './security'

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}

export const json = (data: unknown, init: ResponseInit = {}): Response => {
  const headers = new Headers(init.headers)
  headers.set('content-type', JSON_HEADERS['content-type'])
  headers.set('cache-control', JSON_HEADERS['cache-control'])
  for (const [name, value] of Object.entries(securityHeaders(false))) {
    if (!headers.has(name)) headers.set(name, value)
  }
  return new Response(JSON.stringify(data), { ...init, headers })
}

export const empty = (status = 204, headers?: Headers): Response => {
  const responseHeaders = headers ?? new Headers()
  responseHeaders.set('cache-control', 'no-store')
  for (const [name, value] of Object.entries(securityHeaders(false))) {
    if (!responseHeaders.has(name)) responseHeaders.set(name, value)
  }
  return new Response(null, { status, headers: responseHeaders })
}

export const redirect = (location: string, headers?: Headers): Response => {
  const responseHeaders = headers ?? new Headers()
  responseHeaders.set('location', location)
  responseHeaders.set('cache-control', 'no-store')
  return new Response(null, { status: 302, headers: responseHeaders })
}

export const problem = (error: ApiError): Response => {
  const body: ApiProblem = {
    type: `https://amigo-secreto.local/problems/${error.code}`,
    title: titleForStatus(error.status),
    status: error.status,
    detail: error.message,
    code: error.code,
    ...(error.fields ? { fields: error.fields } : {}),
  }

  const headers = new Headers()
  headers.set('content-type', 'application/problem+json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  for (const [name, value] of Object.entries(securityHeaders(false))) {
    headers.set(name, value)
  }
  for (const [name, value] of Object.entries(error.headers ?? {})) {
    headers.set(name, value)
  }
  return new Response(JSON.stringify(body), { status: error.status, headers })
}

const titleForStatus = (status: number): string => {
  switch (status) {
    case 400:
      return 'Bad Request'
    case 401:
      return 'Unauthorized'
    case 403:
      return 'Forbidden'
    case 404:
      return 'Not Found'
    case 409:
      return 'Conflict'
    case 410:
      return 'Gone'
    case 413:
      return 'Payload Too Large'
    case 429:
      return 'Too Many Requests'
    case 503:
      return 'Service Unavailable'
    default:
      return 'Error'
  }
}
