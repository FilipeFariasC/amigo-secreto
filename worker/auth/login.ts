import { upsertUser, type UserRow } from '../data/users'
import { assertVerifiedIdentity, type VerifiedIdentity } from '../domain/identity'
import type { Env } from '../env'
import { createSession, type CreatedSession } from './sessions'

export interface LoginSession {
  user: UserRow
  session: CreatedSession
}

/**
 * Shared sign-in use case for every login method: persist the verified
 * identity and issue an opaque application session.
 *
 * Account linking is intentionally not automatic: a new provider identity
 * creates a separate user even when its email matches an existing account.
 */
export const signIn = async (env: Env, identity: VerifiedIdentity): Promise<LoginSession> => {
  assertVerifiedIdentity(identity)
  const user = await upsertUser(env.DB, identity)
  const session = await createSession(env, user.id)
  return { user, session }
}
