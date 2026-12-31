import { NextResponse } from 'next/server'

export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const url = new URL('/signup', request.url)
  url.searchParams.set('ref', code.trim().toUpperCase())
  return NextResponse.redirect(url)
}
