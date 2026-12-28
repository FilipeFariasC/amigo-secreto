import { InvalidLocalTimeError, zonedDateTimeToUtc } from './time'

export interface CurrentEventSchedule {
  timezone: string
  startsAt: string
  deadline: string
}

export interface ScheduleChangeInput {
  timezone: string
  startsAtLocal: string
  deadlineLocal: string
}

export interface PlannedScheduleChange {
  timezone: string
  startsAt: Date
  deadline: Date
  timezoneChanged: boolean
  startsAtChanged: boolean
  deadlineChanged: boolean
}

export interface ScheduleChangeError {
  code: 'invalid_datetime' | 'deadline_after_event' | 'starts_at_in_past' | 'deadline_in_past'
  message: string
  field?: 'timezone' | 'startsAtLocal' | 'deadlineLocal'
  fieldMessage?: string
}

export type ScheduleChangeResult =
  { ok: true; change: PlannedScheduleChange } | { ok: false; error: ScheduleChangeError }

/**
 * Resolves and validates an organizer reschedule request without touching
 * storage. The new start must be in the future; a changed deadline must also
 * be in the future, while an unchanged past deadline stays valid so the
 * organizer can still move the event start date.
 */
export const planScheduleChange = (
  current: CurrentEventSchedule,
  input: ScheduleChangeInput,
  now: Date,
): ScheduleChangeResult => {
  let startsAt: Date
  let deadline: Date
  try {
    startsAt = zonedDateTimeToUtc(input.startsAtLocal, input.timezone)
    deadline = zonedDateTimeToUtc(input.deadlineLocal, input.timezone)
  } catch (error) {
    if (error instanceof InvalidLocalTimeError) {
      return {
        ok: false,
        error: { code: 'invalid_datetime', message: error.message },
      }
    }
    throw error
  }

  if (deadline.getTime() >= startsAt.getTime()) {
    return {
      ok: false,
      error: {
        code: 'deadline_after_event',
        message: 'The invitation deadline must be before the event starts.',
        field: 'deadlineLocal',
        fieldMessage: 'Choose a deadline before the event.',
      },
    }
  }

  if (startsAt.getTime() <= now.getTime()) {
    return {
      ok: false,
      error: {
        code: 'starts_at_in_past',
        message: 'The event start must be in the future.',
        field: 'startsAtLocal',
        fieldMessage: 'Choose a future event date and time.',
      },
    }
  }

  const deadlineChanged = deadline.getTime() !== new Date(current.deadline).getTime()
  if (deadlineChanged && deadline.getTime() <= now.getTime()) {
    return {
      ok: false,
      error: {
        code: 'deadline_in_past',
        message: 'The invitation deadline must be in the future.',
        field: 'deadlineLocal',
        fieldMessage: 'Choose a future deadline.',
      },
    }
  }

  return {
    ok: true,
    change: {
      timezone: input.timezone,
      startsAt,
      deadline,
      timezoneChanged: input.timezone !== current.timezone,
      startsAtChanged: startsAt.getTime() !== new Date(current.startsAt).getTime(),
      deadlineChanged,
    },
  }
}
