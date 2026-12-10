import FavouritesClient from '@/components/user/FavouritesClient'
import { requireUser } from '@/lib/auth/require-user'

export default function FavouritesPage() {
  const demoMode = process.env.NEXT_PUBLIC_DEMO_MODE === 'true'
  if (demoMode) return <FavouritesClient initialItems={[]} demoMode />
  return <FavouritesPageLive />
}

async function FavouritesPageLive() {
  const { createClient } = await import('@/lib/supabase/server')
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Ffavourites')
  const { data } = await supabase
    .from('user_offers')
    .select(`*, offers(*, restaurants(id, name, cover_url, logo_url, categories(name)))`)
    .eq('user_id', user.id)
    .order('created_at', { ascending: false })
  return <FavouritesClient initialItems={data || []} />
}
