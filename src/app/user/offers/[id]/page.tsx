import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

/**
 * Old offer links (favourites, notifications) open the offer's restaurant, where diners avail the
 * discount: review the meal, get a code, and show it to the restaurant team.
 */
export default async function OfferPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: offer } = await supabase.from('offers').select('restaurant_id').eq('id', id).maybeSingle()
  if (!offer?.restaurant_id) notFound()
  redirect(`/restaurants/${encodeURIComponent(offer.restaurant_id)}`)
}
