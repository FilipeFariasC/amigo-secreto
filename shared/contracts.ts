import { z } from 'zod'

import { MAX_BUDGET_MINOR } from './money'

/** Product limits. Kept small on purpose: this app targets one group per event. */
export const MIN_PARTICIPANTS = 4
export const MAX_PARTICIPANTS = 100
export const MAX_PENDING_INVITATIONS = 100
export const WISHLIST_MAX_LENGTH = 2000

/** `datetime-local` inputs have no timezone suffix; the event timezone supplies it. */
const LOCAL_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/

const minorAmount = z
  .number('Use a number of centavos.')
  .int('Use whole centavos.')
  .min(0, 'The amount cannot be negative.')
  .max(MAX_BUDGET_MINOR, 'The amount is too large.')

export const eventBudgetInputSchema = z
  .object({
    minMinor: minorAmount.default(0),
    maxMinor: minorAmount.min(1, 'The maximum amount must be greater than zero.'),
  })
  .refine((budget) => budget.maxMinor >= budget.minMinor, {
    message: 'The maximum amount must be at least the minimum amount.',
    path: ['maxMinor'],
  })

export type EventBudgetInput = z.infer<typeof eventBudgetInputSchema>

export const eventInputSchema = z.object({
  title: z.string().trim().min(1, 'Give the event a title.').max(120),
  description: z.string().trim().max(2000).optional(),
  location: z.string().trim().min(1, 'Tell people where to meet.').max(200),
  timezone: z.string().trim().min(1, 'Choose a timezone.').max(64),
  startsAtLocal: z.string().regex(LOCAL_DATE_TIME, 'Choose the event date and time.').max(19),
  deadlineLocal: z.string().regex(LOCAL_DATE_TIME, 'Choose the invitation deadline.').max(19),
  revealToOrganizer: z.boolean().default(false),
  showGroupHints: z.boolean().default(false),
  budget: eventBudgetInputSchema.nullable().optional(),
})

export type EventInput = z.infer<typeof eventInputSchema>

export const eventSettingsSchema = z
  .object({
    revealToOrganizer: z.boolean().optional(),
    showGroupHints: z.boolean().optional(),
    budget: eventBudgetInputSchema.nullable().optional(),
  })
  .refine(
    (settings) =>
      settings.revealToOrganizer !== undefined ||
      settings.showGroupHints !== undefined ||
      settings.budget !== undefined,
    {
      message: 'Provide at least one setting to update.',
    },
  )

export type EventSettingsInput = z.infer<typeof eventSettingsSchema>

/**
 * Full schedule snapshot: the reschedule endpoint replaces timezone, event start,
 * and invitation deadline together, so partial edits cannot leave the wall-clock
 * values pointing at a different zone by accident.
 */
export const eventRescheduleSchema = z.object({
  timezone: z.string().trim().min(1, 'Choose a timezone.').max(64),
  startsAtLocal: z.string().regex(LOCAL_DATE_TIME, 'Choose the event date and time.').max(19),
  deadlineLocal: z.string().regex(LOCAL_DATE_TIME, 'Choose the invitation deadline.').max(19),
})

export type EventRescheduleInput = z.infer<typeof eventRescheduleSchema>

export const wishlistInputSchema = z.object({
  content: z
    .string()
    .trim()
    .max(WISHLIST_MAX_LENGTH, `Keep your hint under ${WISHLIST_MAX_LENGTH} characters.`),
})

export type WishlistInput = z.infer<typeof wishlistInputSchema>

export const INVITATION_EMAIL_RESEND_COOLDOWN_MS = 6 * 60 * 60 * 1000

export const invitationInputSchema = z.object({
  email: z.union([z.literal(''), z.email('Enter a valid email address.').max(254)]).optional(),
  kind: z.enum(['personal', 'open']).optional(),
})

export type InvitationInput = z.infer<typeof invitationInputSchema>

/** Batch removal; `strategy` is optional while the draw is provisional. */
export const participantRemovalSchema = z.object({
  participantIds: z
    .array(z.uuid('Escolha participantes válidos.'))
    .min(1, 'Escolha pelo menos um participante.')
    .max(MAX_PARTICIPANTS),
  strategy: z.enum(['redraw', 'repair']).optional(),
})

export type ParticipantRemovalInput = z.infer<typeof participantRemovalSchema>

/** How an organizer resolves a provisional draw after membership changes. */
export const drawResolutionSchema = z.object({
  strategy: z.enum(['redraw', 'repair']),
})

export type DrawResolutionInput = z.infer<typeof drawResolutionSchema>

export const devLoginSchema = z.object({
  email: z.email().max(254),
  name: z.string().trim().min(1).max(120),
})

export type DevLoginInput = z.infer<typeof devLoginSchema>

export const inviteReturnTo = (token: string): string => `/invite/${encodeURIComponent(token)}`
