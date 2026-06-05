import { createClient, SupabaseClient } from '@supabase/supabase-js'

let _client: SupabaseClient | null = null

export function getSupabaseAdmin(): SupabaseClient {
  if (!_client) {
    _client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )
  }
  return _client
}

// Named export for backwards compat — lazily initialized
export const supabase: SupabaseClient = new Proxy(Object.create(null) as SupabaseClient, {
  get(_, key: string | symbol) {
    return (getSupabaseAdmin() as any)[key]
  },
})
