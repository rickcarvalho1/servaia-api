import { NextResponse } from 'next/server'
import { currentPreviewUser, localPreviewEnabled } from '@/lib/local-preview'

export async function GET() {
  if (!localPreviewEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ user: await currentPreviewUser() })
}

export async function POST(request: Request) {
  if (!localPreviewEnabled()) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await request.json().catch(() => ({}))
  const email = String(body.email || '').trim().toLowerCase() || 'new.owner@example.test'
  if (body.login) {
    const { createPreviewClient, PREVIEW_USER } = await import('@/lib/local-preview')
    const admin = createPreviewClient()
    const { data: member } = await admin.from('team_members').select('user_id, email').eq('email', email).eq('active', true).maybeSingle()
    const id = member?.user_id || (email === PREVIEW_USER.email ? PREVIEW_USER.id : null)
    if (!id) return NextResponse.json({ error: 'Incorrect email or password. Please try again.' }, { status: 401 })
    const response = NextResponse.json({ user: { id, email } })
    response.cookies.set('servaia_preview_uid', id, { path: '/', sameSite: 'lax' })
    response.cookies.set('servaia_preview_email', email, { path: '/', sameSite: 'lax' })
    return response
  }
  const id = `user-preview-${Math.random().toString(16).slice(2)}`
  const response = NextResponse.json({ user: { id, email } })
  response.cookies.set('servaia_preview_uid', id, { path: '/', sameSite: 'lax' })
  response.cookies.set('servaia_preview_email', email, { path: '/', sameSite: 'lax' })
  return response
}
