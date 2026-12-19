/// <reference types="node" />
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const rootFile = (path: string): string =>
  fileURLToPath(new URL(`../../${path}`, import.meta.url).href)

const readRoot = (path: string): string => readFileSync(rootFile(path), 'utf8')

const readJson = <T>(path: string): T => JSON.parse(readRoot(path)) as T

/** Implemented CSS custom property -> primitive token path. */
const CSS_TO_TOKEN: Record<string, string> = {
  'paper-50': 'color.paper.50',
  'paper-100': 'color.paper.100',
  'paper-200': 'color.paper.200',
  'forest-900': 'color.forest.900',
  'forest-700': 'color.forest.700',
  'forest-100': 'color.forest.100',
  'wax-600': 'color.wax.600',
  'wax-700': 'color.wax.700',
  'wax-100': 'color.wax.100',
  'kraft-200': 'color.kraft.200',
  'gold-600': 'color.gold.600',
  'gold-100': 'color.gold.100',
  muted: 'color.ink.muted',
  'muted-on-forest': 'color.ink.mutedOnForest',
  'success-text': 'color.ink.success',
  border: 'color.line.subtle',
  'border-strong': 'color.line.strong',
  'border-tag': 'color.line.tag',
  'border-on-forest': 'color.line.onForest',
  'radius-card': 'radius.card',
  'radius-control': 'radius.control',
  'radius-pill': 'radius.pill',
  shadow: 'shadow.default',
  'shadow-hover': 'shadow.hover',
}

const normalize = (value: string): string => value.toLowerCase().replace(/\s+/g, ' ').trim()

const cssProperties = (): Map<string, string> => {
  const properties = new Map<string, string>()
  for (const match of readRoot('src/styles.css').matchAll(/--([a-z0-9-]+):\s*([^;]+);/g)) {
    properties.set(match[1] as string, normalize(match[2] as string))
  }
  return properties
}

const tokenValue = (node: unknown, path: string[]): unknown => {
  if (path.length === 0) {
    if (node && typeof node === 'object' && '$value' in node) {
      return (node as { $value: unknown }).$value
    }
    return node
  }
  if (!node || typeof node !== 'object') return undefined
  const [head, ...rest] = path
  return tokenValue((node as Record<string, unknown>)[head as string], rest)
}

const textFiles = (dir: string): string[] =>
  readdirSync(rootFile(dir), { recursive: true, encoding: 'utf8' })
    .map((entry) => `${dir}/${entry}`)
    .filter((path) => /\.(md|json|jsonld)$/.test(path) && !path.startsWith('brand/schemas/'))

describe('brand package', () => {
  it('mirrors the implemented palette and shape tokens from src/styles.css', () => {
    const primitives = readJson<unknown>('brand/tokens/primitives.json')
    const typography = readJson<unknown>('brand/tokens/typography.json')
    const css = cssProperties()

    for (const [property, tokenPath] of Object.entries(CSS_TO_TOKEN)) {
      const cssValue = css.get(property)
      expect(cssValue, `--${property} missing from src/styles.css`).toBeTruthy()

      const source = tokenPath.startsWith('font.') ? typography : primitives
      const value = tokenValue(source, tokenPath.split('.'))
      expect(value, `${tokenPath} missing from brand tokens`).toBeTruthy()
      expect(normalize(String(value)), tokenPath).toBe(cssValue)
    }
  })

  it('keeps every JSON file versioned and every status valid', () => {
    const statuses = new Set(['provisional', 'approved', 'deprecated'])
    for (const path of textFiles('brand').filter((entry) => entry.endsWith('.json'))) {
      const data = JSON.parse(readRoot(path)) as Record<string, unknown>
      expect(data, path).toHaveProperty('schemaVersion')
      if ('status' in data) expect(statuses.has(String(data.status)), path).toBe(true)
    }
  })

  it('contains no unresolved template placeholders or template palette', () => {
    for (const path of textFiles('brand')) {
      const text = readRoot(path)
      expect(text, path).not.toMatch(/<[^>\n]+>/)
      expect(text.toLowerCase(), path).not.toContain('#0057b8')
    }
  })

  it('records real assets with matching checksums and delivery copies', () => {
    const manifest = readJson<{ assets: Array<{ id: string; path: string; checksum: string }> }>(
      'brand/assets/manifest.json',
    )
    expect(manifest.assets.length).toBeGreaterThan(0)

    const publicPathFor = (assetPath: string): string | null => {
      const name = assetPath.split('/').pop() ?? ''
      if (name === 'fraunces-latin.woff2') return `public/fonts/${name}`
      if (/\.(svg|png|webp)$/.test(name)) return `public/brand/${name}`
      return null
    }

    for (const asset of manifest.assets) {
      const bytes = readFileSync(rootFile(`brand/${asset.path}`))
      expect(createHash('sha256').update(bytes).digest('hex'), asset.path).toBe(asset.checksum)

      const publicPath = publicPathFor(asset.path)
      if (publicPath) {
        expect(
          bytes.equals(readFileSync(rootFile(publicPath))),
          `${asset.path} != ${publicPath}`,
        ).toBe(true)
      }
    }
  })

  it('keeps the Schema.org graph consistent with its identity sources', () => {
    const organization = readJson<{ name: string; url: string; logo: string }>(
      'brand/identity/organization.json',
    )
    const brand = readJson<{ brandName: string; domains: string[]; tagline: string }>(
      'brand/identity/brand.json',
    )
    const graph = readJson<{ '@graph': Array<Record<string, string>> }>(
      'brand/identity/schema-org.jsonld',
    )['@graph']

    const organizationNode = graph.find((node) => node['@type'] === 'Organization')
    const brandNode = graph.find((node) => node['@type'] === 'Brand')

    expect(organizationNode?.name).toBe(organization.name)
    expect(organizationNode?.url).toBe(organization.url)
    expect(organizationNode?.logo).toBe(organization.logo)
    expect(brandNode?.name).toBe(brand.brandName)
    expect(brandNode?.url).toBe(brand.domains[0])
    expect(brandNode?.slogan).toBe(brand.tagline)
  })

  it('requires provenance fields for every inspiration entry', () => {
    const inspiration = readJson<{ items: Array<Record<string, unknown>> }>(
      'brand/inspiration/index.json',
    )
    const required = [
      'file',
      'title',
      'source',
      'author',
      'license',
      'permission',
      'addedAt',
      'inspires',
    ]

    for (const item of inspiration.items) {
      for (const field of required) expect(item, field).toHaveProperty(field)
    }
  })
})
