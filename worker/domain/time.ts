/**
 * IANA timezone helpers.
 *
 * Organizers enter wall-clock time in the event's timezone; the server converts
 * it to UTC once and stores the instant. Browsers convert UTC back to the
 * viewer's current timezone for display. No date library is required: Intl is
 * available in Workers and in every supported browser.
 */

const LOCAL_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/

export class InvalidLocalTimeError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidLocalTimeError'
  }
}

export const isTimeZoneSupported = (timeZone: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone })
    return true
  } catch {
    return false
  }
}

export const assertTimeZoneSupported = (timeZone: string): void => {
  if (!isTimeZoneSupported(timeZone)) {
    throw new InvalidLocalTimeError('Choose a valid IANA timezone, for example Europe/Lisbon.')
  }
}

interface ZoneParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const zoneParts = (instantMs: number, timeZone: string): ZoneParts => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(instantMs))

  const value = (type: Intl.DateTimeFormatPartTypes): number => {
    const part = parts.find((candidate) => candidate.type === type)
    return part ? Number(part.value) : Number.NaN
  }

  return {
    year: value('year'),
    month: value('month'),
    day: value('day'),
    hour: value('hour'),
    minute: value('minute'),
    second: value('second'),
  }
}

/** Offset of the zone at a given instant: local wall time minus UTC. */
const offsetMs = (instantMs: number, timeZone: string): number => {
  const parts = zoneParts(instantMs, timeZone)
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  )
  const truncated = Math.floor(instantMs / 1000) * 1000
  return asUtc - truncated
}

const formatLocal = (instantMs: number, timeZone: string): string => {
  const parts = zoneParts(instantMs, timeZone)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`
}

export const parseLocalDateTime = (local: string): number => {
  const match = LOCAL_DATE_TIME.exec(local)
  if (!match) {
    throw new InvalidLocalTimeError('Use the date and time format YYYY-MM-DDTHH:mm.')
  }

  const [, year, month, day, hour, minute] = match
  const values = [year, month, day, hour, minute].map((part) => Number(part))
  const [y, mo, d, h, mi] = values as [number, number, number, number, number]
  const probe = new Date(Date.UTC(y, mo - 1, d, h, mi))

  const roundTrips =
    probe.getUTCFullYear() === y &&
    probe.getUTCMonth() === mo - 1 &&
    probe.getUTCDate() === d &&
    probe.getUTCHours() === h &&
    probe.getUTCMinutes() === mi
  if (!roundTrips) {
    throw new InvalidLocalTimeError('That date and time does not exist. Check the day and hour.')
  }

  return probe.getTime()
}

/**
 * Converts wall-clock time in `timeZone` to the matching UTC instant.
 * Rejects daylight-saving gaps instead of silently shifting the event.
 * Ambiguous wall times (DST fold) resolve to the earlier occurrence.
 */
export const zonedDateTimeToUtc = (local: string, timeZone: string): Date => {
  assertTimeZoneSupported(timeZone)
  const targetWallClock = parseLocalDateTime(local)

  let instant = targetWallClock
  for (let attempt = 0; attempt < 4; attempt += 1) {
    instant = targetWallClock - offsetMs(instant, timeZone)
  }

  if (formatLocal(instant, timeZone) !== local) {
    throw new InvalidLocalTimeError(
      'That local time does not exist in the selected timezone because of a daylight-saving change. Choose another hour.',
    )
  }

  return new Date(instant)
}

export const addDays = (date: Date, days: number): Date =>
  new Date(date.getTime() + days * 24 * 60 * 60 * 1000)

export const isBefore = (left: string, right: string): boolean =>
  new Date(left).getTime() < new Date(right).getTime()
