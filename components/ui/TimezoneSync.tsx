'use client'

import { useEffect } from 'react'
import { browserTimeZone } from '@/lib/timezone'

export default function TimezoneSync() {
  useEffect(() => {
    const timeZone = browserTimeZone()
    fetch('/api/timezone', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timeZone }),
    }).catch(() => {})
  }, [])
  return null
}
