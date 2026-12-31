import { readFileSync } from 'fs'
import { describe, expect, it } from 'vitest'

const sql = readFileSync('supabase/migrations/20261228_tighten_rls.sql', 'utf8')

describe('security migration', () => {
  it('locks views, invite tokens, grants, and privileged columns', () => {
    expect(sql).toContain('alter view public.jobs set (security_invoker = true)')
    expect(sql).toContain('alter view public.customer_pricing set (security_invoker = true)')
    expect(sql).toContain("'invite_tokens'")
    expect(sql).toContain('revoke all on all tables in schema public from anon')
    expect(sql).toContain('alter default privileges for role postgres in schema public')
    expect(sql).toContain('grant update (active) on public.team_members to authenticated')
    expect(sql).toContain('grant update (\n  logo_url,')
    expect(sql).not.toMatch(/grant update \([\s\S]*stripe_account_id/)
    expect(sql).not.toMatch(/grant update \([\s\S]*subscription_status/)
    expect(sql).not.toMatch(/grant update \([\s\S]*\bplan\b/)
    expect(sql).toContain('team_members_owner_update')
    expect(sql).toContain('force_surcharge_disabled')
  })
})
