import { NextResponse } from 'next/server'
import { createPreviewClient, localPreviewEnabled } from '@/lib/local-preview'

export async function POST(request: Request) {
  if (!localPreviewEnabled()) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const body = await request.json()
  const client = createPreviewClient()
  let query: any = client.from(body.table)
  for (const step of body.steps || []) {
    query = query[step.method](...(step.args || []))
  }
  const result = await query
  return NextResponse.json(result)
}
