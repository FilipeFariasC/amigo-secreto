/// <reference types="node" />
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const rootFile = (path: string): string =>
  fileURLToPath(new URL(`../../${path}`, import.meta.url).href)

const readRoot = (path: string): string => readFileSync(rootFile(path), 'utf8')

const luminance = (hex: string): number => {
  const channels = (hex.match(/[a-f0-9]{2}/gi) ?? [])
    .map((value) => parseInt(value, 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0)
}

const contrastRatio = (foreground: string, background: string): number => {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a)
  const light = values[0] ?? 0
  const dark = values[1] ?? 0
  return (light + 0.05) / (dark + 0.05)
}

describe('brand tokens and assets', () => {
  it('declares the palette, radius, Fraunces, grain, and reduced motion', () => {
    const css = readRoot('src/styles.css')

    expect(css).toContain('--paper-50: #faf6f0;')
    expect(css).toContain('--forest-900: #1b3b2b;')
    expect(css).toContain('--wax-600: #c83e37;')
    expect(css).toContain('--radius-card: 12px;')
    expect(css).toContain("font-family: 'Fraunces'")
    expect(css).toContain("url('/fonts/fraunces-latin.woff2')")
    expect(css).toContain("url('/brand/paper-grain.svg')")
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).not.toContain('fonts.googleapis.com')
    expect(css).not.toContain('fonts.gstatic.com')
  })

  it('keeps supplied color pairings at accessible contrast', () => {
    expect(contrastRatio('#1B3B2B', '#FAF6F0')).toBeGreaterThanOrEqual(7)
    expect(contrastRatio('#FFFFFF', '#C83E37')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#C83E37', '#FAF6F0')).toBeGreaterThanOrEqual(4.5)
  })

  it('preloads and declares the self-hosted brand assets in the document shell', () => {
    const html = readRoot('index.html')
    expect(html).toContain('name="theme-color" content="#FAF6F0"')
    expect(html).toContain('name="color-scheme" content="light"')
    expect(html).toContain('rel="icon" href="/brand/amigo-secreto-logo.png"')
    expect(html).toContain('href="/fonts/fraunces-latin.woff2"')
    expect(existsSync(rootFile('public/fonts/fraunces-latin.woff2'))).toBe(true)
    expect(readRoot('public/fonts/OFL.txt')).toContain('SIL Open Font License')

    const logoPng = readFileSync(rootFile('public/brand/amigo-secreto-logo.png'))
    expect(logoPng.subarray(1, 4).toString('ascii')).toBe('PNG')
    const logoWebp = readFileSync(rootFile('public/brand/amigo-secreto-logo.webp'))
    expect(logoWebp.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(logoWebp.subarray(8, 12).toString('ascii')).toBe('WEBP')
  })

  it('caches the public home briefly while keeping hashed assets immutable', () => {
    const headers = readRoot('public/_headers')
    expect(headers).toContain('/\n  Cache-Control: public, max-age=300, must-revalidate')
    expect(headers).toContain('/assets/*\n  Cache-Control: public, max-age=31536000, immutable')
  })

  it('keeps every brand SVG self-contained, safe, and sized with a viewBox', () => {
    const files = readdirSync(
      fileURLToPath(new URL('../../public/brand/', import.meta.url).href),
    ).filter((name) => name.endsWith('.svg'))
    expect(files.length).toBeGreaterThanOrEqual(4)

    for (const file of files) {
      const svg = readRoot(`public/brand/${file}`)
      expect(svg, file).toContain('xmlns="http://www.w3.org/2000/svg"')
      expect(svg, file).toMatch(/<svg[^>]*viewBox="[^"]+"/)
      expect(svg, file).not.toMatch(/<script/i)
      expect(svg, file).not.toMatch(/<foreignObject/i)
      expect(svg, file).not.toMatch(/\son[a-z]+\s*=/i)
      expect(svg, file).not.toMatch(/href\s*=\s*["']https?:/i)
      if (file !== 'paper-grain.svg') expect(svg, file).toContain('<title>')
    }
  })
})
