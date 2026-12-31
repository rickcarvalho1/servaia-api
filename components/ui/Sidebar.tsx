'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import type { AppUser } from '@/types'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

const NAV = [
  { href: '/dashboard', label: 'Home' },
  { href: '/dashboard/customers', label: 'Customers' },
  { href: '/dashboard/jobs', label: 'Jobs' },
  { href: '/dashboard/money', label: 'Money', ownerOnly: true },
  { href: '/dashboard/reports', label: 'Reports', ownerOnly: true },
  { href: '/dashboard/team', label: 'Team', ownerOnly: true },
  { href: '/dashboard/settings', label: 'Settings' },
]

export default function Sidebar({ user }: { user: AppUser }) {
  const pathname = usePathname()
  const router = useRouter()
  const supabase = createClient()
  const items = NAV.filter((item) => !item.ownerOnly || user.role === 'owner' || user.role === 'manager')

  async function handleLogout() {
    await supabase.auth.signOut()
    router.push('/login')
  }

  return (
    <>
      <aside className="hidden lg:flex w-56 flex-col border-r border-[var(--line)] bg-white">
        <div className="px-5 py-6 space-y-3">
          <ServaiaLogo />
          <div className="flex items-center gap-3">
            {user.logoUrl ? <img src={user.logoUrl} alt="" className="h-8 w-8 rounded object-cover" /> : null}
            <div className="font-semibold truncate">{user.businessName}</div>
          </div>
        </div>
        <nav className="flex-1 px-3 space-y-1">
          {items.map((item) => {
            const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
            return (
              <Link key={item.href} href={item.href} className={`block rounded-xl px-3 py-3 font-medium ${active ? 'bg-[#e8f5ee] text-[var(--accent)]' : 'text-[var(--foreground)]'}`}>
                {item.label}
              </Link>
            )
          })}
        </nav>
        <button onClick={handleLogout} className="m-3 sv-btn sv-btn-secondary">Sign out</button>
      </aside>

      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-[var(--line)] grid grid-cols-5">
        {items.filter((item) => ['Home', 'Customers', 'Jobs', 'Money', 'Reports'].includes(item.label) || (item.label === 'Settings' && user.role === 'tech')).map((item) => {
          const active = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
          return (
            <Link key={item.href} href={item.href} className={`py-3 text-center text-sm font-semibold ${active ? 'text-[var(--accent)]' : 'text-[var(--muted)]'}`}>
              {item.label}
            </Link>
          )
        })}
      </nav>
    </>
  )
}
