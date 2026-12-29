'use client'

import { FormEvent, Suspense, useState } from 'react'
import { useSearchParams } from 'next/navigation'

function UnsubscribeForm() {
  const params = useSearchParams()
  const token = params.get('token') || ''
  const [status, setStatus] = useState<'idle' | 'saving' | 'done' | 'error'>('idle')
  const [error, setError] = useState('')

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!token) {
      setStatus('error')
      setError('This unsubscribe link is missing or invalid.')
      return
    }
    setStatus('saving')
    const res = await fetch('/api/unsubscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setStatus('error')
      setError(data.error || 'Could not unsubscribe.')
      return
    }
    setStatus('done')
  }

  return (
    <div className="min-h-screen bg-[#0E1117] text-white px-4 py-16">
      <div className="mx-auto max-w-lg rounded-[28px] border border-white/10 bg-white/5 p-8">
        <h1 className="text-3xl font-semibold">Unsubscribe</h1>
        {status === 'done' ? (
          <p className="mt-4 text-slate-300">You are unsubscribed from Servaia emails.</p>
        ) : (
          <>
            <p className="mt-4 text-slate-300">
              Confirm that you want to stop Servaia emails. Opening this page does not unsubscribe you.
            </p>
            {error && <p className="mt-4 text-sm text-red-300">{error}</p>}
            <form onSubmit={onSubmit} className="mt-6">
              <button
                type="submit"
                disabled={status === 'saving' || !token}
                className="rounded-2xl bg-blue-500 px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
              >
                {status === 'saving' ? 'Saving…' : 'Unsubscribe'}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  )
}

export default function UnsubscribePage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#0E1117] text-white px-4 py-16">Loading…</div>}>
      <UnsubscribeForm />
    </Suspense>
  )
}
