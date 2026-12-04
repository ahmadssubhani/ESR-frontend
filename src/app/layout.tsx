import type { Metadata, Viewport } from 'next'
import { Suspense } from 'react'
import { cookies } from 'next/headers'
import { DM_Sans, Fraunces } from 'next/font/google'
import './globals.css'
import UserNav from '@/components/user/UserNav'
import UserNavFallback from '@/components/user/UserNavFallback'
import SiteFooter from '@/components/SiteFooter'
import { Toaster } from '@/components/ui/sonner'
import RouteAccessibility from '@/components/RouteAccessibility'
import { ensureUserProfile } from '@/lib/ensure-profile'
import { createClient } from '@/lib/supabase/server'
import { PREVIEW_RESTAURANT, WORKSPACE_PREVIEW_COOKIE } from '@/lib/workspace-preview'

const dmSans = DM_Sans({
  variable: '--font-dm-sans',
  subsets: ['latin'],
})

const fraunces = Fraunces({
  variable: '--font-fraunces',
  subsets: ['latin'],
})

export const metadata: Metadata = {
  title: 'ESR – Discover Restaurant Deals',
  description: 'Find exclusive discounts at top restaurants near you.',
}

export const viewport: Viewport = {
  themeColor: '#FFF6F4',
  colorScheme: 'light',
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  let profile: { full_name: string | null; image_url: string | null; role: string; restaurant_id: string | null; restaurant_name?: string | null; status?: string } | null = null
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    let data: {
      full_name: string | null
      image_url: string | null
      role: string
      restaurant_id: string | null
      status: string
    } | null = null
    const profileRes = await supabase
      .from('profiles')
      .select('full_name, image_url, role, restaurant_id, status')
      .eq('id', user.id)
      .maybeSingle()
    data = profileRes.data
    if (!data) {
      const ensured = await ensureUserProfile(user)
      data = {
        full_name: ensured.full_name,
        image_url: ensured.image_url,
        role: ensured.role,
        restaurant_id: null,
        status: 'active',
      }
    }
    if (data) {
      profile = {
        full_name: data.full_name,
        image_url: data.image_url,
        role: data.role,
        restaurant_id: data.restaurant_id,
        status: data.status,
      }
      if (data.restaurant_id) {
        const { data: restaurant } = await supabase
          .from('restaurants')
          .select('name')
          .eq('id', data.restaurant_id)
          .maybeSingle()
        profile = { ...profile, restaurant_name: restaurant?.name || null }
      }
    }
  } else {
    const cookieStore = await cookies()
    const previewRole = cookieStore.get(WORKSPACE_PREVIEW_COOKIE)?.value
    if (previewRole === 'admin') {
      profile = {
        full_name: 'ESR Admin',
        image_url: null,
        role: 'admin',
        restaurant_id: null,
        status: 'active',
      }
    } else if (previewRole === 'restaurant') {
      profile = {
        full_name: PREVIEW_RESTAURANT.name,
        image_url: null,
        role: 'restaurant',
        restaurant_id: PREVIEW_RESTAURANT.id,
        restaurant_name: PREVIEW_RESTAURANT.name,
        status: 'active',
      }
    }
  }

  return (
    <html lang="en" className={`${dmSans.variable} ${fraunces.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <RouteAccessibility />
        <Suspense fallback={<UserNavFallback />}>
          <UserNav profile={profile} />
        </Suspense>
        <div id="main-content" tabIndex={-1} className="flex-1 outline-none">{children}</div>
        <SiteFooter />
        <Toaster />
      </body>
    </html>
  )
}
