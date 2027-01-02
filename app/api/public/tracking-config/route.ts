import { NextResponse } from 'next/server'
import { publicMetaPixelId } from '@/lib/meta-pixel'

export async function GET() {
  return NextResponse.json({
    metaPixelId: publicMetaPixelId(),
  })
}
