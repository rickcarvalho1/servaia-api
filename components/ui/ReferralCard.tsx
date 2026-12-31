'use client'

import { useEffect, useState } from 'react'

export default function ReferralCard() {
  const [data, setData] = useState<any>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    fetch('/api/referrals').then((res) => res.json()).then(setData).catch(() => {})
  }, [])

  if (!data?.link) return null
  const text = `Give a free month of Pro, get a free month of Pro. ${data.link}`

  return (
    <div className="sv-card space-y-3">
      <h2 className="font-semibold">Refer a business</h2>
      <p className="sv-muted text-sm">Give a free month of Pro, get a free month of Pro.</p>
      <p className="break-all text-sm">{data.link}</p>
      <p className="text-sm">{data.referrals} referred · {data.rewards} reward{data.rewards === 1 ? '' : 's'} earned</p>
      <div className="flex flex-wrap gap-2">
        <button className="sv-btn sv-btn-primary" onClick={async () => { await navigator.clipboard.writeText(data.link); setCopied(true) }}>{copied ? 'Copied' : 'Copy link'}</button>
        <a className="sv-btn sv-btn-secondary" href={`sms:?&body=${encodeURIComponent(text)}`}>Text</a>
        <a className="sv-btn sv-btn-secondary" href={`mailto:?subject=${encodeURIComponent('Try Servaia')}&body=${encodeURIComponent(text)}`}>Email</a>
      </div>
    </div>
  )
}
