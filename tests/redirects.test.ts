import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'
import nextConfig from '../next.config'

const MARKETING_PAGES = [
  ['public/index.html', 'https://servaiapay.com'],
  ['public/landscaping-payment-software.html', 'https://servaiapay.com/landscaping-payment-software'],
  ['public/hvac-payment-software.html', 'https://servaiapay.com/hvac-payment-software'],
  ['public/plumbing-payment-software.html', 'https://servaiapay.com/plumbing-payment-software'],
  ['public/electrical-payment-software.html', 'https://servaiapay.com/electrical-payment-software'],
  ['public/hardscaping-payment-software.html', 'https://servaiapay.com/hardscaping-payment-software'],
] as const

describe('tryservaia host redirects', () => {
  it('permanently redirects both tryservaia hosts to the matching servaiapay.com path', async () => {
    const redirects = await nextConfig.redirects?.()
    expect(redirects).toBeTruthy()

    for (const host of ['tryservaia.com', 'www.tryservaia.com']) {
      const hostRules = (redirects || []).filter((rule) =>
        rule.has?.some((condition) => condition.type === 'host' && condition.value === host),
      )
      expect(hostRules.length).toBeGreaterThanOrEqual(2)
      expect(hostRules.every((rule) => rule.permanent === true)).toBe(true)
      expect(hostRules.some((rule) => rule.source === '/' && rule.destination === 'https://servaiapay.com/')).toBe(true)
      expect(hostRules.some((rule) => rule.source === '/:path*' && rule.destination === 'https://servaiapay.com/:path*')).toBe(true)
      expect(hostRules.every((rule) => !rule.destination.includes('?'))).toBe(true)
    }
  })

  it('does not redirect servaiapay.com, www.servaiapay.com, or app.servaiapay.com', async () => {
    const redirects = await nextConfig.redirects?.()
    const hosts = (redirects || []).flatMap((rule) =>
      (rule.has || [])
        .filter((condition) => condition.type === 'host')
        .map((condition) => condition.value),
    )

    expect(hosts).toEqual(['tryservaia.com', 'tryservaia.com', 'www.tryservaia.com', 'www.tryservaia.com'])
    expect(hosts).not.toContain('servaiapay.com')
    expect(hosts).not.toContain('www.servaiapay.com')
    expect(hosts).not.toContain('app.servaiapay.com')
    expect((redirects || []).every((rule) => rule.has?.some((condition) => condition.type === 'host'))).toBe(true)
  })

  it('keeps marketing canonical URLs on https://servaiapay.com', () => {
    for (const [file, canonical] of MARKETING_PAGES) {
      const html = readFileSync(file, 'utf8')
      expect(html).toContain(`<link rel="canonical" href="${canonical}" />`)
    }
  })
})
