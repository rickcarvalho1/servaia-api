import { NextResponse } from 'next/server'
import { requireBusinessMember } from '@/lib/auth'
import { smsIsEnabled } from '@/lib/visit-messages'

export async function GET() {
  const auth = await requireBusinessMember()
  if (!auth.ok) return auth.response
  return NextResponse.json({ smsEnabled: smsIsEnabled() })
}
