import type { ZodType } from 'zod'

import { badRequest } from './errors'

export const readJson = async (request: Request): Promise<unknown> => {
  const text = await request.text()
  if (!text) return {}
  if (text.length > 64_000) {
    throw badRequest('payload_too_large', 'That request is too large.')
  }

  try {
    return JSON.parse(text)
  } catch {
    throw badRequest('invalid_json', 'Send a valid JSON body.')
  }
}

export const parseBody = <T>(schema: ZodType<T>, data: unknown): T => {
  const result = schema.safeParse(data)
  if (result.success) return result.data

  const fields: Record<string, string> = {}
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_'
    if (!(key in fields)) fields[key] = issue.message
  }

  throw badRequest('validation_failed', 'Please fix the highlighted fields.', fields)
}
