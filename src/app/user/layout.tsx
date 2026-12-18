import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'
import { ensureUserProfile } from '@/lib/ensure-profile'
import PushNotifications from '@/components/user/PushNotifications'

export default async function UserLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer')

  const { data: existingProfile, error: profileError } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()
  if (profileError) throw profileError

  const role = existingProfile?.role ?? (await ensureUserProfile(user)).role
  if (role === 'restaurant' || role === 'owner') redirect('/restaurant/overview')
  if (!['customer', 'diner'].includes(role)) {
    redirect('/auth/signup?role=customer')
  }

  return (
    <div className="min-h-screen bg-[var(--background)]">
      <PushNotifications mode="banner" />
      <main className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">{children}</main>
      {/* Mobile bottom tabs */}
      <nav aria-label="Account navigation" className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-white sm:hidden">
        <div className="flex">
          {[
            { href: '/user/offers', label: 'Offers', icon: '🏷️' },
            { href: '/user/popular', label: 'Popular', icon: '⭐' },
            { href: '/user/favourites', label: 'Saved', icon: '❤️' },
            { href: '/user/profile', label: 'Profile', icon: '👤' },
          ].map(tab => (
            <Link key={tab.href} href={tab.href} className="flex min-h-14 flex-1 flex-col items-center justify-center py-2 text-[var(--muted)] transition-colors hover:text-[var(--crimson)]">
              <span aria-hidden="true" className="text-xl">{tab.icon}</span>
              <span className="mt-0.5 text-sm font-medium">{tab.label}</span>
            </Link>
          ))}
        </div>
      </nav>
    </div>
  )
}
