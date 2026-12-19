/// <reference types="node" />
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const readRoot = (path: string): string =>
  readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url).href), 'utf8')

describe('app layout', () => {
  const css = readRoot('src/styles.css')

  it('caps the content container at 85rem with fluid rem gutters', () => {
    expect(css).toContain('width: min(85rem, 100% - 2 * clamp(1rem, 4vw, 3rem));')
  })

  it('centers the footer content in one column', () => {
    const start = css.indexOf('.app-footer {')
    const footer = css.slice(start, css.indexOf('}', start))
    expect(footer).toContain('flex-direction: column')
    expect(footer).toContain('align-items: center')
    expect(footer).toContain('text-align: center')
  })

  it('opts into cross-document view transitions and honors reduced motion', () => {
    expect(css).toMatch(/@view-transition \{\n {2}navigation: auto;\n\}/)
    const reduced = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'))
    expect(reduced).toContain('::view-transition-group(*)')
    expect(reduced).toContain('animation: none !important;')
  })
})
