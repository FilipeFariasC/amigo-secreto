// Renders the committed wrangler.jsonc.example into the ignored
// wrangler.jsonc used by CI. Real D1 IDs and the staging Access AUD come from
// protected GitLab CI/CD variables, so nothing environment-specific is
// committed.
//
// Usage: DEPLOY_ENV=staging D1_DATABASE_ID=<uuid> ACCESS_AUD=<aud> \
//   node --experimental-strip-types scripts/ci/renderWranglerConfig.ts

import { readFileSync, writeFileSync } from 'node:fs'
import process from 'node:process'
import { pathToFileURL } from 'node:url'

const EXAMPLE_PATH = 'wrangler.jsonc.example'
const DEFAULT_OUTPUT_PATH = 'wrangler.jsonc'
const PLACEHOLDER_DATABASE_ID = '00000000-0000-0000-0000-000000000000'
const PLACEHOLDER_ACCESS_AUD = 'REPLACE_WITH_STAGING_ACCESS_AUD'
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type DeployEnvironment = 'staging' | 'production'

export interface WranglerRenderInput {
  environment: DeployEnvironment
  databaseId: string | undefined
  accessAud?: string | undefined
}

interface WranglerEnvironmentConfig {
  d1_databases?: Array<{ database_id?: string }>
  vars?: Record<string, string>
}

interface WranglerConfig {
  env?: Record<string, WranglerEnvironmentConfig | undefined>
}

export function renderWranglerConfig(exampleText: string, input: WranglerRenderInput): string {
  if (!isDeployEnvironment(input.environment)) {
    throw new Error(`Unsupported deploy environment: ${String(input.environment)}`)
  }
  const databaseId = requireDatabaseId(input.databaseId)
  const config = JSON.parse(stripJsonc(exampleText)) as WranglerConfig

  const target = config.env?.[input.environment]
  if (!target) {
    throw new Error(`wrangler.jsonc.example has no "${input.environment}" environment`)
  }

  const database = target.d1_databases?.[0]
  if (!database) {
    throw new Error(`"${input.environment}" has no D1 database binding`)
  }
  database.database_id = databaseId

  if (input.environment === 'staging') {
    target.vars = { ...(target.vars ?? {}), ACCESS_AUD: requireAccessAud(input.accessAud) }
  }

  return `${JSON.stringify(config, null, 2)}\n`
}

function isDeployEnvironment(value: string): value is DeployEnvironment {
  return value === 'staging' || value === 'production'
}

function requireDatabaseId(value: string | undefined): string {
  if (!value || !UUID_PATTERN.test(value) || value === PLACEHOLDER_DATABASE_ID) {
    throw new Error('D1_DATABASE_ID must be the real D1 database UUID of the target environment')
  }
  return value
}

function requireAccessAud(value: string | undefined): string {
  if (!value || value === PLACEHOLDER_ACCESS_AUD) {
    throw new Error('ACCESS_AUD must be the staging Access application AUD tag')
  }
  return value
}

// wrangler.jsonc.example is JSONC: comments and trailing commas are removed
// before JSON.parse. Both passes track string state so URLs like
// "https://..." and punctuation inside strings survive untouched.
function stripJsonc(source: string): string {
  return stripTrailingCommas(stripComments(source))
}

function stripComments(source: string): string {
  let output = ''
  let index = 0
  let inString = false

  while (index < source.length) {
    const character = source.charAt(index)
    const next = source.charAt(index + 1)

    if (inString) {
      output += character
      if (character === '\\') {
        output += next
        index += 2
        continue
      }
      if (character === '"') inString = false
      index += 1
      continue
    }

    if (character === '"') {
      inString = true
      output += character
      index += 1
      continue
    }

    if (character === '/' && next === '/') {
      while (index < source.length && source.charAt(index) !== '\n') index += 1
      continue
    }

    if (character === '/' && next === '*') {
      index += 2
      while (
        index < source.length &&
        !(source.charAt(index) === '*' && source.charAt(index + 1) === '/')
      ) {
        index += 1
      }
      index += 2
      continue
    }

    output += character
    index += 1
  }

  return output
}

function stripTrailingCommas(source: string): string {
  let output = ''
  let inString = false

  for (let index = 0; index < source.length; index += 1) {
    const character = source.charAt(index)

    if (inString) {
      output += character
      if (character === '\\') {
        output += source.charAt(index + 1)
        index += 1
      } else if (character === '"') {
        inString = false
      }
      continue
    }

    if (character === '"') {
      inString = true
      output += character
      continue
    }

    if (character === ',' && onlyWhitespaceBeforeClosingBracket(source, index + 1)) {
      continue
    }
    output += character
  }

  return output
}

function onlyWhitespaceBeforeClosingBracket(source: string, start: number): boolean {
  for (let index = start; index < source.length; index += 1) {
    const character = source.charAt(index)
    if (/\s/.test(character)) continue
    return character === '}' || character === ']'
  }
  return false
}

function parseEnvironment(value: string | undefined): DeployEnvironment {
  if (value && isDeployEnvironment(value)) return value
  throw new Error('DEPLOY_ENV must be "staging" or "production"')
}

function main(): void {
  const outputPath = process.argv[2] ?? DEFAULT_OUTPUT_PATH
  const rendered = renderWranglerConfig(readFileSync(EXAMPLE_PATH, 'utf8'), {
    environment: parseEnvironment(process.env.DEPLOY_ENV),
    databaseId: process.env.D1_DATABASE_ID,
    accessAud: process.env.ACCESS_AUD,
  })
  writeFileSync(outputPath, rendered)
  console.log(`Rendered ${outputPath} for ${process.env.DEPLOY_ENV}`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error))
    process.exitCode = 1
  }
}
