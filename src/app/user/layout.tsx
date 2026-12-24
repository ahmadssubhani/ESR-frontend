import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ensureUserProfile } from '@/lib/ensure-profile'
import PushNotifications from '@/components/user/PushNotifications'
import UserBottomTabs from '@/components/user/UserBottomTabs'

/**
 * Diner pages. Anyone can browse (Discover, restaurants, reviews); pages that belong to an account
 * (vouchers, saved, my reviews, profile) ask for sign-in themselves. Restaurant owners who are
 * signed in go to their workspace.
 */
export default async function UserLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()

  if (user) {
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
  }

  return (
    <div className="min-h-screen bg-[var(--background)]">
      {user && <PushNotifications mode="banner" />}
      <main className="mx-auto max-w-7xl px-4 py-6 pb-24 sm:px-6 sm:py-8 sm:pb-8">{children}</main>
      <UserBottomTabs />
    </div>
  )
}
