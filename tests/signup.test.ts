import { describe, expect, it } from 'vitest'
import {
  buildInviteTeamMemberRecord,
  buildOwnerCompanyRecord,
  buildOwnerTeamMemberRecord,
} from '../lib/signup'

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
})
