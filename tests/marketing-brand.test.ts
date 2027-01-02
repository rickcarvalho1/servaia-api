import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

const PAGES = [
  'public/index.html',
  'public/landscaping-payment-software.html',
  'public/hvac-payment-software.html',
  'public/plumbing-payment-software.html',
  'public/electrical-payment-software.html',
  'public/hardscaping-payment-software.html',
]

describe('marketing brand restyle', () => {
  it('uses the light brand stylesheet and keeps homepage tracking', () => {
    const css = readFileSync('public/marketing.css', 'utf8')
    expect(css).toContain('#1db954')
    expect(css).toContain('#15803d')
    expect(css).toContain('#111111')
    expect(css).toContain('Poppins')
    expect(css).not.toContain('#C9A84C')
    expect(css).not.toContain('Bebas')

    for (const file of PAGES) {
      const html = readFileSync(file, 'utf8')
      expect(html).toContain('/marketing.css')
      expect(html).toContain('Poppins')
      expect(html).not.toContain('C9A84C')
      expect(html).not.toContain('Bebas Neue')
      expect(html).not.toContain('#0E1117')
      expect(html).toContain('fill="#111111"')
    }

    const home = readFileSync('public/index.html', 'utf8')
    expect(home).toContain('G-P8R0RMWNW3')
    expect(home).toContain('AW-18142491707')
    expect(home).toContain('/tracking.js')
    expect(home).toContain('GET PAID WHEN')
  })
})
