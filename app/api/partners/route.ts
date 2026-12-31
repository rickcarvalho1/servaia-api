import { NextResponse } from 'next/server'
import { partnerCards } from '@/lib/partners'

export async function GET() {
  return NextResponse.json({ cards: partnerCards() })
}
