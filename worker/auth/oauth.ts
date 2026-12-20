import type { LoginProviderId, VerifiedIdentity } from '../domain/identity'
import type { Env } from '../env'

export interface OAuthCallbackResult {
  identity: VerifiedIdentity
  returnTo: string
}

export interface OAuthAuthorization {
  /** Provider authorization URL for the redirect response. */
  authorizationUrl: string
  /**
   * Short-lived secret for an HttpOnly cookie. The callback must present it;
   * it binds the state row to the browser that started the flow (login CSRF).
   */
  browserBinding: string
}

/**
 * Adapter contract for browser-redirect OAuth/OIDC login providers.
 *
 * A future social provider (for example Facebook) implements this interface,
 * adds its provider id to `LoginProviderId`, exposes its own routes/handlers,
 * and returns only a verified provider-neutral identity. Provider tokens never
 * leave the adapter. One-time PIN by email is not an OAuth redirect flow and
 * would use a separate adapter contract while sharing the same identity and
 * sign-in use case.
 */
export interface OAuthProvider {
  readonly id: LoginProviderId
  isConfigured(env: Env): boolean
  buildAuthorizationUrl(env: Env, returnTo: string): Promise<OAuthAuthorization>
  completeCallback(
    env: Env,
    code: string,
    state: string,
    browserBinding: string,
  ): Promise<OAuthCallbackResult>
}
