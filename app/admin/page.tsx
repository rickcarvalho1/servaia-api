import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { isAdminEmail } from '@/lib/admin'
import { loadAdminDashboard } from '@/lib/admin-data'
import { adminFakeDataEnabled, loadFakeAdminDashboard } from '@/lib/admin-preview'
import AdminPanel from './AdminPanel'

export default async function AdminPage() {
  const fake = adminFakeDataEnabled()

  if (!fake) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user || !isAdminEmail(user.email)) {
      redirect('/login')
    }
  }

  const data = fake ? loadFakeAdminDashboard() : await loadAdminDashboard()

  return <AdminPanel data={data} fakeData={fake} />
}
