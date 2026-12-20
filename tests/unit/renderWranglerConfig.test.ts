import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

import { renderWranglerConfig } from '../../scripts/ci/renderWranglerConfig'

const example = readFileSync(
  fileURLToPath(new URL('../../wrangler.jsonc.example', import.meta.url).href),
  'utf8',
)

// Fake but valid values: real resource IDs never enter the repository.
const stagingDatabaseId = '11111111-1111-4111-8111-111111111111'
const productionDatabaseId = '22222222-2222-4222-8222-222222222222'
const accessAud = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'
const placeholderDatabaseId = '00000000-0000-0000-0000-000000000000'

interface RenderedEnvironment {
  d1_databases: Array<{ database_id: string }>
  vars: Record<string, string>
}

interface RenderedConfig {
  env: Record<string, RenderedEnvironment>
}

const render = (input: Parameters<typeof renderWranglerConfig>[1]): RenderedConfig =>
  JSON.parse(renderWranglerConfig(example, input)) as RenderedConfig

describe('CI wrangler config rendering', () => {
  it('fills only the staging D1 ID and Access AUD', () => {
    const config = render({ environment: 'staging', databaseId: stagingDatabaseId, accessAud })

    expect(config.env.staging?.d1_databases[0]?.database_id).toBe(stagingDatabaseId)
    expect(config.env.staging?.vars.ACCESS_AUD).toBe(accessAud)
    expect(config.env.development?.d1_databases[0]?.database_id).toBe(placeholderDatabaseId)
    expect(config.env.production?.d1_databases[0]?.database_id).toBe(placeholderDatabaseId)
  })

  it('fills only the production D1 ID and needs no Access AUD', () => {
    const config = render({ environment: 'production', databaseId: productionDatabaseId })

    expect(config.env.production?.d1_databases[0]?.database_id).toBe(productionDatabaseId)
    expect(config.env.staging?.d1_databases[0]?.database_id).toBe(placeholderDatabaseId)
    expect(config.env.staging?.vars.ACCESS_AUD).toBe('REPLACE_WITH_STAGING_ACCESS_AUD')
  })

  it('rejects a missing, malformed, or placeholder D1 ID', () => {
    for (const databaseId of [undefined, 'not-a-uuid', placeholderDatabaseId]) {
      expect(() => render({ environment: 'staging', databaseId, accessAud })).toThrow(
        /D1_DATABASE_ID/,
      )
    }
  })

  it('rejects a missing or placeholder staging Access AUD', () => {
    for (const aud of [undefined, 'REPLACE_WITH_STAGING_ACCESS_AUD']) {
      expect(() =>
        render({ environment: 'staging', databaseId: stagingDatabaseId, accessAud: aud }),
      ).toThrow(/ACCESS_AUD/)
    }
  })

  it('rejects an unsupported environment', () => {
    expect(() =>
      render({
        environment: 'development' as Parameters<typeof renderWranglerConfig>[1]['environment'],
        databaseId: stagingDatabaseId,
      }),
    ).toThrow(/Unsupported deploy environment/)
  })

  it('preserves comment-like URL text and bracket punctuation inside strings', () => {
    const fixture = `{
      // A line comment.
      "schema": "node_modules/wrangler/config-schema.json",
      "url": "https://example.com/a//b",
      "text": "comma,] and brace,} inside",
      "env": {
        "staging": {
          "d1_databases": [{ "database_id": "${placeholderDatabaseId}" }],
          "vars": {},
        },
      },
    }`

    const config = JSON.parse(
      renderWranglerConfig(fixture, {
        environment: 'staging',
        databaseId: stagingDatabaseId,
        accessAud,
      }),
    ) as { url: string; text: string }

    expect(config.url).toBe('https://example.com/a//b')
    expect(config.text).toBe('comma,] and brace,} inside')
  })
})
