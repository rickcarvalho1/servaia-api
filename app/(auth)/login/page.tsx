'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/client'
import ServaiaLogo from '@/components/ui/ServaiaLogo'

export default function LoginPage() {
  const router = useRouter()
  const supabase = createClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function getFriendlyError(msg: string): string {
    if (msg.toLowerCase().includes('invalid login') || msg.toLowerCase().includes('invalid credentials')) {
      return 'Incorrect email or password. Please try again.'
    }
    if (msg.toLowerCase().includes('email not confirmed')) {
      return 'Please check your email and confirm your account before signing in.'
    }
    if (msg.toLowerCase().includes('too many requests')) {
      return 'Too many attempts. Please wait a few minutes and try again.'
    }
    return msg
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) {
      setError(getFriendlyError(error.message))
      setLoading(false)
      return
    }
    router.push('/dashboard')
    router.refresh()
  }

  return (
    <div className="sv-page min-h-screen flex flex-col justify-center">
      <div className="mb-3"><ServaiaLogo /></div>
      <h1 className="sr-only">Servaia</h1>
      <p className="sv-muted mb-6">Sign in to your business.</p>
      <form onSubmit={handleLogin} className="sv-card space-y-4">
        <label className="block text-sm">Email
          <input className="sv-input mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="block text-sm">Password
          <input className="sv-input mt-1" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <p className="sv-error">{error}</p>}
        <button className="sv-btn sv-btn-primary w-full" disabled={loading}>{loading ? 'Signing in…' : 'Sign in'}</button>
        <Link href="/forgot-password" className="block text-sm underline">Forgot password?</Link>
      </form>
      <p className="mt-4 text-sm">New to Servaia? <Link href="/signup" className="underline">Create an account</Link></p>
    </div>
  )
}
