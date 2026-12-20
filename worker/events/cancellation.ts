import { revokeActiveInvitationsForCancelledEvents } from '../data/invitations'
import type { Env } from '../env'
import { CANCELLATION_REVOKE_REASON } from '../domain/eventLifecycle'

/**
 * Durable retry for invitation revocation after cancellation. The cancellation
 * request revokes immediately, but a failure (or an invitation created in the
 * race) is cleaned up here on the next scheduled run. Idempotent.
 */
export const reconcileCancelledEventInvitations = async (env: Env, now: Date): Promise<number> => {
  const revoked = await revokeActiveInvitationsForCancelledEvents(
    env.DB,
    CANCELLATION_REVOKE_REASON,
    now.toISOString(),
  )

  if (revoked > 0) {
    console.info(
      JSON.stringify({
        level: 'info',
        event: 'cancelled_event_invitations_revoked',
        revoked,
      }),
    )
  }

  return revoked
}
