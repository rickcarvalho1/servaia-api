import { createBrowserClient } from '@supabase/ssr'
import { createPreviewClient, localPreviewEnabled } from '@/lib/local-preview'

function createBrowserPreviewClient() {
  const make = (table: string) => {
    const steps: Array<{ method: string; args: any[] }> = []
    const query: any = {
      select: (...args: any[]) => { steps.push({ method: 'select', args }); return query },
      eq: (...args: any[]) => { steps.push({ method: 'eq', args }); return query },
      neq: (...args: any[]) => { steps.push({ method: 'neq', args }); return query },
      in: (...args: any[]) => { steps.push({ method: 'in', args }); return query },
      gte: (...args: any[]) => { steps.push({ method: 'gte', args }); return query },
      lte: (...args: any[]) => { steps.push({ method: 'lte', args }); return query },
      lt: (...args: any[]) => { steps.push({ method: 'lt', args }); return query },
      gt: (...args: any[]) => { steps.push({ method: 'gt', args }); return query },
      is: (...args: any[]) => { steps.push({ method: 'is', args }); return query },
      order: (...args: any[]) => { steps.push({ method: 'order', args }); return query },
      limit: (...args: any[]) => { steps.push({ method: 'limit', args }); return query },
      range: (...args: any[]) => { steps.push({ method: 'range', args }); return query },
      insert: (...args: any[]) => { steps.push({ method: 'insert', args }); return query },
      update: (...args: any[]) => { steps.push({ method: 'update', args }); return query },
      delete: (...args: any[]) => { steps.push({ method: 'delete', args }); return query },
      upsert: (...args: any[]) => { steps.push({ method: 'upsert', args }); return query },
      single: async () => {
        steps.push({ method: 'single', args: [] })
        const res = await fetch('/api/preview-query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ table, steps }) })
        return res.json()
      },
      maybeSingle: async () => {
        steps.push({ method: 'maybeSingle', args: [] })
        const res = await fetch('/api/preview-query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ table, steps }) })
        return res.json()
      },
      then: (resolve: any, reject: any) => fetch('/api/preview-query', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ table, steps }) }).then((res) => res.json()).then(resolve, reject),
    }
    return query
  }
  return {
    auth: {
      getUser: async () => {
        const res = await fetch('/api/preview-session')
        const data = await res.json()
        return { data: { user: data.user }, error: null }
      },
      signOut: async () => ({ error: null }),
      signInWithPassword: async ({ email }: { email: string }) => {
        const res = await fetch('/api/preview-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, login: true }),
        })
        const data = await res.json()
        return { data: { user: data.user || null }, error: res.ok ? null : { message: data.error || 'Incorrect email or password. Please try again.' } }
      },
      signUp: async ({ email }: { email: string }) => {
        const res = await fetch('/api/preview-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email }),
        })
        const data = await res.json()
        return { data: { user: data.user }, error: res.ok ? null : { message: data.error || 'Signup failed' } }
      },
    },
    from: make,
  }
}

export function createClient() {
  if (typeof window !== 'undefined' && localPreviewEnabled()) {
    return createBrowserPreviewClient() as any
  }
  if (localPreviewEnabled()) {
    return createPreviewClient() as any
  }
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://placeholder.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? 'placeholder-key'
  )
}
