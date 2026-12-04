'use client'

import Link from 'next/link'
import { useState } from 'react'
import { Menu, X } from 'lucide-react'

export default function UserNavFallback() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--background)]/95 shadow-sm backdrop-blur">
      <div className="mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/user/offers" className="group flex shrink-0 flex-col leading-none" aria-label="ESR Discover">
          <span className="esr-serif text-[1.7rem] font-bold tracking-tight">esr<span className="text-[var(--gold)]">.</span></span>
          <span className="mt-1 text-[0.625rem] font-bold tracking-[0.13em] text-[var(--muted)]">EAT SLEEP REPEAT</span>
        </Link>
        <div className="hidden items-center gap-3 md:flex">
          <Link href="/business" className="esr-outline-button inline-flex min-h-11 items-center rounded-[10px] border border-[var(--border)] bg-white px-3.5 text-sm font-semibold text-[var(--plum)]">
            Business workspace
          </Link>
          <span role="status" aria-live="polite" className="inline-flex min-h-11 items-center rounded-full bg-[var(--surface-muted)] px-3 text-sm font-semibold text-[var(--plum)]">Loading…</span>
        </div>
        <button
          type="button"
          aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={mobileMenuOpen}
          aria-controls="header-loading-navigation"
          onClick={() => setMobileMenuOpen((open) => !open)}
          className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[var(--plum)] hover:bg-white md:hidden"
        >
          {mobileMenuOpen ? <X aria-hidden="true" size={21} /> : <Menu aria-hidden="true" size={21} />}
        </button>
      </div>
      {mobileMenuOpen && (
        <nav id="header-loading-navigation" aria-label="Mobile navigation" className="border-t border-[var(--border)] bg-[var(--background)] px-4 py-3 md:hidden">
          <Link href="/business" className="flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] px-3 font-semibold text-[var(--plum)]">
            Business workspace
          </Link>
          <p role="status" aria-live="polite" className="px-3 py-2 text-sm font-semibold text-[var(--muted)]">Loading account…</p>
        </nav>
      )}
    </header>
  )
}
