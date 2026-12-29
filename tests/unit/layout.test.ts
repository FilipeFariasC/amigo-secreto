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

  it('shows the whole hero illustration instead of cropping it', () => {
    const img = css.slice(css.indexOf('.hero-banner img {'))
    const rule = img.slice(0, img.indexOf('}'))
    expect(rule).toContain('object-fit: contain')
    expect(rule).toContain('height: auto')
    expect(rule).toContain('width: min(100%, 1152px, calc(75svh * 4 / 3))')
  })

  it('floats the API warning over the hero banner', () => {
    const banner = css.slice(css.indexOf('.hero-banner {'))
    expect(banner.slice(0, banner.indexOf('}'))).toContain('position: relative')
    const alert = css.slice(css.indexOf('.hero-alert {'))
    expect(alert.slice(0, alert.indexOf('}'))).toContain('position: absolute')
  })

  it('stacks the provisional draw actions with a gap between the buttons', () => {
    const actions = css.slice(css.indexOf('.confirmation-actions,'))
    const rule = actions.slice(0, actions.indexOf('}'))
    expect(rule).toContain('display: grid')
    expect(rule).toContain('gap: 0.75rem')
    const resolve = css.slice(css.indexOf('.resolve-actions > * {'))
    expect(resolve.slice(0, resolve.indexOf('}'))).toContain('margin-block: 0')
  })

  it('renders the confirm button inside the stacked actions container', () => {
    const eventView = readRoot('src/views/EventView.vue')
    expect(eventView).toContain('class="confirmation-actions"')
  })
})
