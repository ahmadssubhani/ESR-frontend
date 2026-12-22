import { Suspense } from 'react'
import type { Metadata } from 'next'
import OffersClient from '@/components/user/OffersClient'
import { DEMO_OFFERS } from '@/lib/demo-data'
import { NOT_UNDER_REVIEW } from '@/lib/restaurant-visibility'
import { createAdminClient } from '@/lib/supabase/server'

export const metadata: Metadata = {
  title: 'Discover restaurants | ESR',
  description: 'Explore restaurants and dining offers across Pakistan.',
}

export default async function OffersPage() {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  let offers = demoMode ? DEMO_OFFERS : []

  if (!demoMode) {
    const supabase = await createAdminClient()
    const { data, error } = await supabase
      .from('offers')
      .select('*, restaurants!inner(id, name, city, address, country, description, phone_number, opening_hours, lat, lng, cover_url, image_url, logo_url, is_featured, tags, restaurant_type, website, categories(name))')
      .eq('approval_status', true)
      .eq('status', 'active')
      .eq('is_redeemable', true)
      .eq('is_bumper', false)
      .eq('restaurants.is_active', true)
      .or(NOT_UNDER_REVIEW, { referencedTable: 'restaurants' })
      .lte('valid_from', new Date().toISOString())
      .gte('valid_till', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(40)
    if (error) throw error
    offers = (data || []) as typeof DEMO_OFFERS
  }

  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-12 text-center text-sm font-semibold text-[var(--muted)]">
          Loading restaurants…
        </div>
      }
    >
      <OffersClient initialOffers={offers} demoMode={demoMode} />
    </Suspense>
  )
}
