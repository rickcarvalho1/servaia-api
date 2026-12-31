import { describe, expect, it } from 'vitest'
import {
  buildInviteTeamMemberRecord,
  buildOwnerCompanyRecord,
  buildOwnerTeamMemberRecord,
  joinedTrade,
} from '../lib/signup'
import { groupedServicesForTrades, servicesForTrades, TRADES } from '../lib/starter-services'

describe('signup record creation', () => {
  const input = {
    userId: 'user-1',
    email: 'Owner@Example.com',
    ownerName: 'Jordan Brown',
    phone: '555-0100',
    companyName: 'Example Service Co',
    industry: 'HVAC',
    trade: 'HVAC',
  }

  it('builds a company linked to the owner', () => {
    const company = buildOwnerCompanyRecord(input)
    expect(company.owner_id).toBe('user-1')
    expect(company.owner_email).toBe('owner@example.com')
    expect(company.subscription_status).toBe('active')
    expect(company.plan).toBe('free')
    expect(company.status).toBe('active')
    expect(company.name).toBe('Example Service Co')
  })

  it('builds an active owner team_members row for the new business', () => {
    const member = buildOwnerTeamMemberRecord(input, 'biz-1')
    expect(member).toEqual({
      business_id: 'biz-1',
      user_id: 'user-1',
      full_name: 'Jordan Brown',
      email: 'owner@example.com',
      phone: '555-0100',
      role: 'owner',
      active: true,
    })
  })

  it('builds invite membership with the invited role', () => {
    const member = buildInviteTeamMemberRecord({
      userId: 'user-2',
      businessId: 'biz-1',
      email: 'tech@example.com',
      fullName: 'Casey Tech',
      role: 'tech',
    })
    expect(member.role).toBe('tech')
    expect(member.business_id).toBe('biz-1')
    expect(member.active).toBe(true)
  })

  it('stores more than one category and still accepts a single trade', () => {
    expect(joinedTrade({ trades: ['Landscaping / Lawn Care', 'Snow Removal'] })).toBe('Landscaping / Lawn Care, Snow Removal')
    expect(joinedTrade({ trade: 'HVAC' })).toBe('HVAC')
    expect(buildOwnerCompanyRecord({ ...input, trades: ['Plumbing', 'Electrical'] }).trade).toBe('Plumbing, Electrical')
  })

  it('has starter services for every trade except Other', () => {
    for (const trade of TRADES) {
      const rows = servicesForTrades([trade])
      if (trade === 'Other') expect(rows).toHaveLength(0)
      else expect(rows.length).toBeGreaterThanOrEqual(5)
    }
    const snow = servicesForTrades(['Snow Removal']).map((row) => row.name)
    expect(snow).toEqual(expect.arrayContaining(['Driveway plowing', 'Sidewalk shoveling', 'Salting', 'Roof snow removal']))
  })

  it('groups starter services by category and lists a shared service once', () => {
    const groups = groupedServicesForTrades(['House Cleaning', 'Window Cleaning'])
    expect(groups.map((group) => group.trade)).toEqual(['House Cleaning', 'Window Cleaning'])
    const names = groups.flatMap((group) => group.services.map((service) => service.name.toLowerCase()))
    expect(names.filter((name) => name === 'interior windows')).toHaveLength(1)
    expect(groups[0].services.some((service) => service.name === 'Interior windows')).toBe(true)
    expect(groups[1].services.some((service) => service.name === 'Interior windows')).toBe(false)
  })
})
