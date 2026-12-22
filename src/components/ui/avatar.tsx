'use client'

import { useState } from 'react'
import { DEFAULT_AVATAR } from '@/lib/foodie-feed'

const SIZES = { sm: 'h-7 w-7 text-xs', md: 'h-10 w-10 text-base', lg: 'h-14 w-14 text-xl' } as const

/** Profile photo, or the person's initial when they have none (or it fails to load). */
export function Avatar({
  name,
  src,
  size = 'md',
  className = '',
}: {
  name: string | null | undefined
  src?: string | null
  size?: keyof typeof SIZES
  className?: string
}) {
  const [failed, setFailed] = useState(false)
  const photo = src && src !== DEFAULT_AVATAR && !failed ? src : null
  const initial = (name || '').trim().charAt(0).toUpperCase() || 'E'
  return (
    <span
      aria-hidden="true"
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--surface-muted)] font-semibold text-[var(--crimson)] ${SIZES[size]} ${className}`}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element -- profile photos come from many hosts
        <img src={photo} alt="" className="h-full w-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        initial
      )}
    </span>
  )
}
