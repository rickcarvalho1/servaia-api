'use client'

import { useEffect } from 'react'

export default function JobLiveRefresh({ jobId, status }: { jobId: string; status: string }) {
  useEffect(() => {
    const timer = setInterval(async () => {
      const res = await fetch(`/api/jobs/${jobId}/card-status`)
      if (!res.ok) return
      const data = await res.json()
      if (data.paymentStatus && data.paymentStatus !== status) window.location.reload()
    }, 3000)
    return () => clearInterval(timer)
  }, [jobId, status])
  return null
}
