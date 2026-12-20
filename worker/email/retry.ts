const BASE_RETRY_DELAY_MS = 60 * 1000
const MAX_RETRY_DELAY_MS = 60 * 60 * 1000

/** Capped exponential backoff shared by the email outboxes. */
export const emailRetryDelayMs = (attempts: number): number =>
  Math.min(BASE_RETRY_DELAY_MS * 2 ** Math.max(0, attempts - 1), MAX_RETRY_DELAY_MS)
