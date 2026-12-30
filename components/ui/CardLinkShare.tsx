'use client'

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export default function CardLinkShare({ url, text }: { url: string; text?: string }) {
  const [src, setSrc] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    QRCode.toDataURL(url, { width: 280, margin: 2, errorCorrectionLevel: 'M' }).then(setSrc).catch(() => setSrc(null))
  }, [url])

  async function copy() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
  }

  function textLink() {
    window.location.href = `sms:?&body=${encodeURIComponent(text || `Save your card here: ${url}`)}`
  }

  return (
    <div className="space-y-3 text-center">
      {src ? <img src={src} alt="Card link QR code" width={280} height={280} className="mx-auto" /> : <p className="sv-muted">Making the code…</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="sv-btn sv-btn-secondary" onClick={textLink}>Text the link</button>
        <button type="button" className="sv-btn sv-btn-secondary" onClick={copy}>{copied ? 'Copied' : 'Copy link'}</button>
      </div>
    </div>
  )
}
