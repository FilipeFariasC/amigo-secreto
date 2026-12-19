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
  it('declares the editorial calm palette, hairline radius, and self-hosted type', () => {
    const css = readRoot('src/styles.css')

    expect(css).toContain('--canvas: #f7f5f0;')
    expect(css).toContain('--ink: #242429;')
    expect(css).toContain('--action: #b5361f;')
    expect(css).toContain('--highlight: #f3eda0;')
    expect(css).toContain('--radius-card: 4px;')
    expect(css).toContain("font-family: 'Atkinson Hyperlegible Next'")
    expect(css).toContain("url('/fonts/atkinson-hyperlegible-next-latin-400.woff2')")
    expect(css).not.toContain("url('/brand/paper-grain.svg')")
    expect(css).toContain('prefers-reduced-motion: reduce')
    expect(css).not.toContain('fonts.googleapis.com')
    expect(css).not.toContain('fonts.gstatic.com')
  })

  it('keeps supplied color pairings at accessible contrast', () => {
    expect(contrastRatio('#242429', '#F7F5F0')).toBeGreaterThanOrEqual(7)
    expect(contrastRatio('#FFFFFF', '#B5361F')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#B5361F', '#F7F5F0')).toBeGreaterThanOrEqual(4.5)
    expect(contrastRatio('#242429', '#F3EDA0')).toBeGreaterThanOrEqual(7)
  })

  it('preloads and declares the self-hosted brand assets in the document shell', () => {
    const html = readRoot('index.html')
    expect(html).toContain('name="theme-color" content="#F7F5F0"')
    expect(html).toContain('name="color-scheme" content="light"')
    expect(html).toContain('rel="icon" href="/brand/amigo-secreto-logo.png"')
    expect(html).toContain('href="/fonts/atkinson-hyperlegible-next-latin-400.woff2"')
    expect(existsSync(rootFile('public/fonts/atkinson-hyperlegible-next-latin-400.woff2'))).toBe(
      true,
    )
    expect(readRoot('public/fonts/OFL.txt')).toContain('SIL Open Font License')

    const logoPng = readFileSync(rootFile('public/brand/amigo-secreto-logo.png'))
    expect(logoPng.subarray(1, 4).toString('ascii')).toBe('PNG')
    const logoWebp = readFileSync(rootFile('public/brand/amigo-secreto-logo.webp'))
    expect(logoWebp.subarray(0, 4).toString('ascii')).toBe('RIFF')
    expect(logoWebp.subarray(8, 12).toString('ascii')).toBe('WEBP')
  })

  it('ships a transparent primary logo', () => {
    const logoPng = readFileSync(rootFile('public/brand/amigo-secreto-logo.png'))
    // Palette PNG (IHDR color type 3) with a tRNS chunk carries per-entry alpha.
    expect(logoPng[25]).toBe(3)
    expect(logoPng.includes(Buffer.from('tRNS'))).toBe(true)
  })

  it('keeps the header brand link to the mark with an accessible name', () => {
    const header = readRoot('src/components/AppHeader.vue')
    expect(header).toContain('aria-label="Amigo Secreto — início"')
    expect(header).not.toContain('brand-name')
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
