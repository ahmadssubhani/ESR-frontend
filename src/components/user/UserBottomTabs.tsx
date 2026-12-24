'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Compass, Heart, MessageSquareText, UserRound } from 'lucide-react'

const TABS = [
  { href: '/user/offers', label: 'Discover', icon: Compass },
  { href: '/user/foodies-feed', label: 'Reviews', icon: MessageSquareText },
  { href: '/user/saved', label: 'Saved', icon: Heart },
  { href: '/profile', label: 'Profile', icon: UserRound },
]

/** Phone bottom bar: the same destinations as the header's main navigation. */
export default function UserBottomTabs() {
  const pathname = usePathname()
  return (
    <nav aria-label="Account navigation" className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-white sm:hidden">
      <div className="flex">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-14 flex-1 flex-col items-center justify-center py-2 transition-colors ${
                active ? 'text-[var(--crimson)]' : 'text-[var(--muted)] hover:text-[var(--crimson)]'
              }`}
            >
              <Icon aria-hidden="true" size={21} />
              <span className="mt-0.5 text-sm font-medium">{label}</span>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}
