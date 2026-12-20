export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fields?: Record<string, string>
  /** Extra response headers, for example `retry-after`. */
  readonly headers?: Record<string, string>

  constructor(
    status: number,
    code: string,
    message: string,
    fields?: Record<string, string>,
    headers?: Record<string, string>,
  ) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fields = fields
    this.headers = headers
  }
}

export const badRequest = (code: string, message: string, fields?: Record<string, string>) =>
  new ApiError(400, code, message, fields)

export const unauthorized = (message = 'Sign in with Google to continue.') =>
  new ApiError(401, 'unauthenticated', message)

export const forbidden = (code: string, message: string) => new ApiError(403, code, message)

export const notFound = (code: string, message: string) => new ApiError(404, code, message)

export const conflict = (code: string, message: string, fields?: Record<string, string>) =>
  new ApiError(409, code, message, fields)

export const gone = (code: string, message: string) => new ApiError(410, code, message)

export const serviceUnavailable = (code: string, message: string) =>
  new ApiError(503, code, message)

export const tooManyRequests = (retryAfterSeconds: number) =>
  new ApiError(
    429,
    'rate_limited',
    'Too many requests. Please wait a moment and try again.',
    undefined,
    { 'retry-after': String(retryAfterSeconds) },
  )
