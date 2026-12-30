import type { BusinessMembership } from '@/lib/auth'

export function crewCanChargeJob(params: {
  membership: BusinessMembership
  assignedTo?: string | null
  crewMember?: string | null
}): boolean {
  if (params.membership.role === 'owner' || params.membership.role === 'manager') return true
  const names = [params.assignedTo, params.crewMember]
    .map((value) => (value || '').trim().toLowerCase())
    .filter(Boolean)
  const mine = (params.membership.fullName || '').trim().toLowerCase()
  if (!mine) return false
  if (names.length === 0) return true
  return names.includes(mine)
}

export function crewCanEditPrice(params: {
  membership: BusinessMembership
  allowCrewPriceEdits?: boolean | null
}): boolean {
  if (params.membership.role === 'owner' || params.membership.role === 'manager') return true
  return Boolean(params.allowCrewPriceEdits)
}
