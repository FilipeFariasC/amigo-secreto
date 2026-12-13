import type { UserRow } from './data/users'
import type { Env } from './env'
import { unauthorized } from './http/errors'

export interface RequestContext {
  request: Request
  env: Env
  url: URL
  params: Record<string, string>
  user: UserRow | null
  executionCtx: ExecutionContext
}

export const requireUser = (context: RequestContext): UserRow => {
  if (!context.user) throw unauthorized()
  return context.user
}
