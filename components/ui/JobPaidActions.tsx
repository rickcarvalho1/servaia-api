'use client'

export default function JobPaidActions({ jobId, canUndo, canResend }: { jobId: string; canUndo: boolean; canResend: boolean }) {
  async function undo() {
    await fetch('/api/jobs/mark-paid', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId, undo: true }),
    })
    window.location.reload()
  }
  async function resend() {
    await fetch('/api/receipts/resend', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jobId }),
    })
  }
  return (
    <div className="space-y-2">
      {canUndo && <button className="sv-btn sv-btn-secondary w-full" onClick={undo}>Undo payment mark</button>}
      {canResend && <button className="sv-btn sv-btn-secondary w-full" onClick={resend}>Resend receipt</button>}
    </div>
  )
}
