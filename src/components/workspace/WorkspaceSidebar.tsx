'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useState } from 'react'
import { ArrowLeft, ChevronDown, ChevronUp } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { setClientPreviewRole } from '@/lib/workspace-preview'

type Workspace = 'admin' | 'restaurant'

const navigation = {
  admin: [
    { href: '/admin/dashboard', label: 'Overview' },
    { href: '/admin/restaurants', label: 'Restaurants' },
    { href: '/admin/offers', label: 'Offers' },
    { href: '/admin/restaurant-users', label: 'Restaurant users' },
    { href: '/admin/discounts', label: 'Discounts' },
    { href: '/admin/reviews', label: 'Reviews' },
    { href: '/admin/analytics', label: 'Analytics' },
  ],
  restaurant: [
    { href: '/restaurant/overview', label: 'Overview' },
    { href: '/restaurant/verify-code', label: 'Verify code' },
    { href: '/restaurant/my-restaurant', label: 'My restaurant' },
    { href: '/restaurant/menu', label: 'Menu' },
    { href: '/restaurant/offers', label: 'My offers' },
    { href: '/restaurant/discounts', label: 'Discounts' },
    { href: '/restaurant/reviews', label: 'Reviews' },
  ],
}

export default function WorkspaceSidebar({ workspace }: { workspace: Workspace }) {
  const pathname = usePathname()
  const router = useRouter()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [error, setError] = useState('')
  const items = navigation[workspace]
  const title = workspace === 'admin' ? 'ESR ADMIN' : 'RESTAURANT PORTAL'

  async function signOut() {
    setClientPreviewRole(null)
    const { error: signOutError } = await createClient().auth.signOut()
    if (signOutError) {
      setError('Sign out failed. Please try again.')
      return
    }
    router.replace('/discover')
    router.refresh()
  }

  return (
    <div className="w-full md:sticky md:top-24 md:w-[240px] md:shrink-0 md:self-start">
      <div className="mb-3 flex items-center justify-between gap-2 md:mb-2">
        <Link
          href="/discover"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-[var(--plum)] hover:text-[var(--crimson)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus)]"
        >
          <ArrowLeft aria-hidden="true" size={16} />
          Back to site
        </Link>
        <button
          type="button"
          aria-expanded={mobileOpen}
          aria-controls={`${workspace}-workspace-navigation`}
          onClick={() => setMobileOpen((open) => !open)}
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[var(--border)] bg-white px-3.5 text-sm font-semibold text-[var(--plum)] md:hidden"
        >
          {title}
          {mobileOpen ? <ChevronUp aria-hidden="true" size={16} /> : <ChevronDown aria-hidden="true" size={16} />}
        </button>
      </div>
      <aside
        id={`${workspace}-workspace-navigation`}
        className={`${mobileOpen ? 'block' : 'hidden'} h-fit w-full rounded-[20px] bg-[#4A1F26] p-4 text-white md:block md:p-6`}
      >
        <p className="px-3 py-2 text-xs font-bold uppercase tracking-[0.16em] text-[#F2A8A0]">{title}</p>
        <nav aria-label={`${workspace === 'admin' ? 'Admin' : 'Restaurant'} workspace`} className="mt-2 space-y-1">
          {items.map(({ href, label }) => {
            const active =
              pathname === href ||
              (href !== '/admin/dashboard' && href !== '/restaurant/overview' && pathname.startsWith(`${href}/`))
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? 'page' : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex min-h-11 items-center rounded-xl px-3 text-base font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                  active ? 'bg-[#6B4448] text-white' : 'text-white hover:bg-white/10'
                }`}
              >
                {label}
              </Link>
            )
          })}
          <button
            type="button"
            onClick={signOut}
            className="flex min-h-11 w-full items-center rounded-xl px-3 text-left text-base font-medium text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Sign out
          </button>
        </nav>
        {error && <p role="alert" className="mt-3 px-3 text-sm text-[#F2A8A0]">{error}</p>}
      </aside>
    </div>
  )
}
