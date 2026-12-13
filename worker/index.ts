import { handleRequest } from './app'
import { runRetention } from './archive/service'
import type { Env } from './env'

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return handleRequest(request, env, ctx)
  },

  async scheduled(
    _controller: ScheduledController,
    env: Env,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      runRetention(env, new Date()).then((report) => {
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
