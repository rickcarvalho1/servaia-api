'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function DeleteBusinessForm({
  companyId,
  companyName,
  blockers,
  fakeData = false,
}: {
  companyId: string
  companyName: string
  blockers: string[]
  fakeData?: boolean
}) {
  const router = useRouter()
  const [typedName, setTypedName] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const blocked = blockers.length > 0
  const nameMatches = typedName.trim() === companyName.trim()

  async function onDelete() {
    if (fakeData) {
      setMessage('Fake local data cannot be deleted.')
      return
    }
    setBusy(true)
    setMessage(null)
    try {
      const response = await fetch('/api/admin/company', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'deleteCompany',
          companyId,
          confirmName: typedName,
        }),
      })
      const result = await response.json()
      if (!response.ok || result.error) {
        throw new Error(result.error || 'Could not delete this business')
      }
      router.push('/admin')
      router.refresh()
    } catch (error: any) {
      setMessage(error.message || 'Could not delete this business')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-3xl border border-rose-200 bg-white p-5 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Delete this business</h2>
      <p className="mt-2 text-sm text-slate-600">
        This is permanent. Type the business name to confirm. Businesses with real payments, Pro billing, or a Stripe account cannot be deleted.
      </p>
      {blocked ? (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-rose-800">
          {blockers.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      ) : (
        <div className="mt-4 space-y-3">
          <label className="block text-sm text-slate-700">
            Type {companyName} to confirm
            <input
              value={typedName}
              onChange={(event) => setTypedName(event.target.value)}
              className="mt-1 w-full rounded-2xl border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="button"
            disabled={!nameMatches || busy}
            onClick={onDelete}
            className="rounded-full bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {busy ? 'Deleting...' : 'Delete permanently'}
          </button>
        </div>
      )}
      {message ? <p className="mt-3 text-sm text-rose-700">{message}</p> : null}
    </section>
  )
}
