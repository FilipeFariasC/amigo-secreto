import { z } from 'zod'

/** Product limits. Kept small on purpose: this app targets one group per event. */
export const MIN_PARTICIPANTS = 3
export const MAX_PARTICIPANTS = 100
export const MAX_PENDING_INVITATIONS = 100

/** `datetime-local` inputs have no timezone suffix; the event timezone supplies it. */
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

export const eventInputSchema = z.object({
  title: z.string().trim().min(1, 'Give the event a title.').max(120),
  description: z.string().trim().max(2000).optional(),
  location: z.string().trim().min(1, 'Tell people where to meet.').max(200),
  timezone: z.string().trim().min(1, 'Choose a timezone.').max(64),
  startsAtLocal: z.string().regex(LOCAL_DATE_TIME, 'Choose the event date and time.').max(19),
  deadlineLocal: z.string().regex(LOCAL_DATE_TIME, 'Choose the invitation deadline.').max(19),
  revealToOrganizer: z.boolean().default(false),
})

export type EventInput = z.infer<typeof eventInputSchema>

export const eventSettingsSchema = z.object({
  revealToOrganizer: z.boolean(),
})

export type EventSettingsInput = z.infer<typeof eventSettingsSchema>

export const invitationInputSchema = z.object({
  email: z.union([z.literal(''), z.email('Enter a valid email address.').max(254)]).optional(),
})

export type InvitationInput = z.infer<typeof invitationInputSchema>

export const devLoginSchema = z.object({
  email: z.email().max(254),
  name: z.string().trim().min(1).max(120),
})

export type DevLoginInput = z.infer<typeof devLoginSchema>

export const inviteReturnTo = (token: string): string => `/invite/${encodeURIComponent(token)}`
