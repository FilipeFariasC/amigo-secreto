export const viewerTimeZone = (): string => {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  return zone || 'UTC'
}

const LOCALE = 'pt-BR'

export const formatDateTime = (iso: string, timeZone: string, locale: string = LOCALE): string =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso))

export const formatDateTimeWithZone = (
  iso: string,
  timeZone: string,
  locale: string = LOCALE,
): string =>
  new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
    timeZoneName: 'short',
  }).format(new Date(iso))

export const formatDate = (iso: string, timeZone: string, locale: string = LOCALE): string =>
  new Intl.DateTimeFormat(locale, {
    dateStyle: 'full',
    timeZone,
  }).format(new Date(iso))

/**
 * Formats a stored UTC instant as the `YYYY-MM-DDTHH:mm` wall-clock value of a
 * `datetime-local` input in the event timezone, mirroring the Worker's
 * local-time model so the reschedule form round-trips the stored instant.
 */
export const toDateTimeLocalInput = (iso: string, timeZone: string): string => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(iso))

  const value = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((part) => part.type === type)?.value ?? ''

  return `${value('year')}-${value('month')}-${value('day')}T${value('hour')}:${value('minute')}`
}

export const initials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2)

  if (parts.length === 0) return '?'
  return parts.map((part) => part[0]?.toUpperCase() ?? '').join('')
}

export const timezoneOptions = (): string[] => {
  const supported = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] })
    .supportedValuesOf

  let zones: string[] = []
  if (typeof supported === 'function') {
    try {
      zones = supported('timeZone')
    } catch {
      zones = []
    }
  }

  // `supportedValuesOf('timeZone')` omits UTC and aliases; UTC stays a valid choice.
  return ['UTC', ...zones.filter((zone) => zone !== 'UTC')]
}
