import type { ReactNode } from 'react'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { localPreviewEnabled } from '@/lib/local-preview'

export default async function CrewLayout({ children }: { children: ReactNode }) {
  if (!localPreviewEnabled()) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login')
  }
  return <div className="min-h-screen bg-[var(--background)]">{children}</div>
}
