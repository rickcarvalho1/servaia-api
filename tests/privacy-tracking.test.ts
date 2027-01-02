import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

describe('privacy policy tracking disclosure', () => {
  it('discloses analytics and Meta cookies and uses the support address', () => {
    const privacy = readFileSync('app/privacy/page.tsx', 'utf8')
    expect(privacy).toContain('Cookies, analytics, and advertising')
    expect(privacy).toContain('Meta Pixel')
    expect(privacy).toContain('utm_source')
    expect(privacy).toContain('fbclid')
    expect(privacy).toContain('AdsOptOutButton')
    expect(readFileSync('components/AdsOptOutButton.tsx', 'utf8')).toContain('Opt out of ads cookies')
    expect(privacy).toContain('support@servaiapay.com')
    expect(privacy).not.toMatch(/@gmail\.com/i)
  })
})
