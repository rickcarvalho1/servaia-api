export type OwnerSignupInput = {
  userId: string
  email: string
  ownerName: string
  phone?: string | null
  companyName: string
  trade?: string | null
  industry?: string | null
  trades?: string[] | null
  timezone?: string | null
}

export type OwnerCompanyRecord = {
  name: string
  company_name: string
  owner_name: string
  owner_email: string
  owner_phone: string | null
  owner_id: string
  trade: string | null
  industry: string | null
  status: 'active'
  subscription_status: 'active'
  plan: 'free'
  timezone: string | null
  stripe_connect_status: 'pending'
}

export type OwnerTeamMemberRecord = {
  business_id: string
  user_id: string
  full_name: string
  email: string
  phone: string | null
  role: 'owner'
  active: true
}

export function joinedTrade(input: { trade?: string | null; industry?: string | null; trades?: string[] | null }) {
  const fromList = (input.trades || []).map((trade) => trade.trim()).filter(Boolean)
  if (fromList.length) return fromList.join(', ')
  return input.trade?.trim() || input.industry?.trim() || null
}

export function buildOwnerCompanyRecord(input: OwnerSignupInput): OwnerCompanyRecord {
  const companyName = input.companyName.trim()
  return {
    name: companyName,
    company_name: companyName,
    owner_name: input.ownerName.trim(),
    owner_email: input.email.trim().toLowerCase(),
    owner_phone: input.phone?.trim() || null,
    owner_id: input.userId,
    trade: joinedTrade(input),
    industry: joinedTrade(input),
    status: 'active',
    subscription_status: 'active',
    plan: 'free',
    timezone: input.timezone?.trim() || null,
    stripe_connect_status: 'pending',
  }
}

export function buildOwnerTeamMemberRecord(
  input: OwnerSignupInput,
  businessId: string,
): OwnerTeamMemberRecord {
  return {
    business_id: businessId,
    user_id: input.userId,
    full_name: input.ownerName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone?.trim() || null,
    role: 'owner',
    active: true,
  }
}

export function buildInviteTeamMemberRecord(input: {
  userId: string
  businessId: string
  email: string
  fullName: string
  phone?: string | null
  role: string
}) {
  return {
    business_id: input.businessId,
    user_id: input.userId,
    full_name: input.fullName.trim(),
    email: input.email.trim().toLowerCase(),
    phone: input.phone?.trim() || null,
    role: input.role,
    active: true as const,
  }
}
