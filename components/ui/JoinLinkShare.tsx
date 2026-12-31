'use client'

import { useState } from 'react'

export default function JoinLinkShare({ url }: { url: string }) {
  const [copied, setCopied] = useState(false)

  async function copy() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }

  async function share() {
    if (navigator.share) {
      await navigator.share({ title: 'Join the team', url })
      return
    }
    await copy()
  }

  return (
    <div className="sv-card space-y-3">
      <p className="font-semibold">Join link ready</p>
      <p className="sv-muted text-sm">Share this with them. They will enter their email when they join.</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="sv-btn sv-btn-secondary" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
        <button type="button" className="sv-btn sv-btn-primary" onClick={share}>Share</button>
      </div>
    </div>
  )
}
