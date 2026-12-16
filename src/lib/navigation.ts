/** Post-login default for authenticated pages; `/` is the public home. */
export const DEFAULT_RETURN_TO = '/dashboard'

/** Only same-site absolute paths are accepted for post-login navigation. */
export const localReturnTo = (value: unknown): string => {
  if (typeof value !== 'string') return DEFAULT_RETURN_TO
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) {
    return DEFAULT_RETURN_TO
  }
  return value
}
