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
