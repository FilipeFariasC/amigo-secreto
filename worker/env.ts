import type { FmailWorkerBinding } from './email/fmail-contract'

export interface Env {
  DB: D1Database
  ARCHIVE: R2Bucket
  ASSETS: Fetcher
  /** Service binding RPC to the environment-specific FMail Worker. */
  EMAIL?: FmailWorkerBinding
  /** Verified sender address matching FMail's ALLOWED_SENDERS. */
  EMAIL_FROM?: string
  APP_ENV: string
  APP_ORIGIN: string
  EXTRA_ALLOWED_ORIGINS?: string
  ALLOW_DEV_LOGIN?: string
  ARCHIVE_ENABLED?: string
  ARCHIVE_SSEC_KEY?: string
  SESSION_TTL_DAYS?: string
  SESSION_TTL_HOURS?: string
  ACCESS_REQUIRED?: string
  ACCESS_TEAM_DOMAIN?: string
  ACCESS_AUD?: string
  GOOGLE_CLIENT_ID?: string
  GOOGLE_CLIENT_SECRET?: string
}

export const isProduction = (env: Env): boolean => env.APP_ENV === 'production'

export const isDevLoginEnabled = (env: Env): boolean =>
  env.ALLOW_DEV_LOGIN === 'true' && !isProduction(env)
