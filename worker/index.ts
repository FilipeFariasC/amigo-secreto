import { handleRequest } from './app'
import { runRetention } from './archive/service'
import type { Env } from './env'
import { reconcileCancelledEventInvitations } from './events/cancellation'

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handleRequest(request, env, ctx)
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    const now = new Date()
    ctx.waitUntil(
      reconcileCancelledEventInvitations(env, now).catch((error) => {
        console.error(
          JSON.stringify({
            level: 'error',
            event: 'cancelled_event_revocation_retry_failed',
            name: error instanceof Error ? error.name : 'unknown',
          }),
        )
      }),
    )
    ctx.waitUntil(
      runRetention(env, now).then((report) => {
        if (report.archived > 0 || report.purged > 0 || report.skipped === 'missing_key') {
          console.log(
            JSON.stringify({
              level: 'info',
              event: 'retention_run',
              archived: report.archived,
              purged: report.purged,
              skipped: report.skipped,
            }),
          )
        }
      }),
    )
  },
} satisfies ExportedHandler<Env>
