'use client'

import { useEffect, useRef, useState } from 'react'
import { LOGO_FULL, LOGO_FULL_WHITE, LOGO_ICON_SMALL, LOGO_ICON_SMALL_WHITE } from '@/components/ui/servaia-logo-art'

export default function ServaiaLogo({
  variant = 'dark',
  className = '',
}: {
  variant?: 'dark' | 'white'
  className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [iconOnly, setIconOnly] = useState(false)
  const full = variant === 'white' ? LOGO_FULL_WHITE : LOGO_FULL
  const icon = variant === 'white' ? LOGO_ICON_SMALL_WHITE : LOGO_ICON_SMALL

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const measure = () => {
      const available = node.parentElement?.clientWidth || node.clientWidth
      setIconOnly(available > 0 && available < 140)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(node.parentElement || node)
    return () => observer.disconnect()
  }, [])

  return (
    <span ref={ref} className={`inline-flex items-center ${className}`} aria-label="Servaia">
      {iconOnly ? (
        <span className="inline-flex h-8 w-8 [&>svg]:h-8 [&>svg]:w-8" dangerouslySetInnerHTML={{ __html: icon }} />
      ) : (
        <span className="inline-flex h-8 w-auto [&>svg]:h-8 [&>svg]:w-auto" dangerouslySetInnerHTML={{ __html: full }} />
      )}
    </span>
  )
}
