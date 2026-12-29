import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { outreachSchemaReady } from '@/lib/prospect-outreach-db'
import { verifyUnsubscribeToken } from '@/lib/prospect-outreach'

async function readToken(req: NextRequest): Promise<string | null> {
  const urlToken = req.nextUrl.searchParams.get('token')
  if (urlToken) return urlToken
  const contentType = req.headers.get('content-type') || ''
  if (contentType.includes('application/x-www-form-urlencoded') || contentType.includes('multipart/form-data')) {
    const form = await req.formData()
    const token = form.get('token')
    return token ? String(token) : null
  }
  if (contentType.includes('application/json')) {
    const body = await req.json().catch(() => null)
    return body?.token ? String(body.token) : null
  }
  return null
}

export async function GET() {
  return NextResponse.json(
    { error: 'Open the unsubscribe page and confirm. A GET request does not unsubscribe anyone.' },
    { status: 405 },
  )
}

export async function POST(req: NextRequest) {
  if (!(await outreachSchemaReady())) {
    return NextResponse.json({ error: 'Unsubscribe is unavailable' }, { status: 503 })
  }

  const token = await readToken(req)
  const prospectId = verifyUnsubscribeToken(token)
  if (!prospectId) {
    return NextResponse.json({ error: 'Invalid unsubscribe link' }, { status: 400 })
  }

  const supabase = await createAdminClient()
  const { error } = await supabase
    .from('prospects')
    .update({
      email_unsubscribed: true,
      email_unsubscribed_at: new Date().toISOString(),
      sequence_active: false,
      sequence_stopped_reason: 'unsubscribed',
    })
    .eq('id', prospectId)

  if (error) {
    return NextResponse.json({ error: 'Unsubscribe is unavailable' }, { status: 503 })
  }

  return NextResponse.json({ success: true })
}
