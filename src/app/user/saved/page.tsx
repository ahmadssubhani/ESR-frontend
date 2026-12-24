import FavouritesClient from '@/components/user/FavouritesClient'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require-user'

export default async function SavedPage() {
  const supabase = await createClient()
  await requireUser(supabase, '/auth/login?role=customer&next=%2Fuser%2Fsaved')
  return <main className="mx-auto max-w-[1140px] px-4 py-8 sm:px-6"><FavouritesClient /></main>
}
