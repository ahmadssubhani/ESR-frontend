import { redirect } from 'next/navigation'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { Database } from '@/types/database'

export async function requireUser(
  supabase: SupabaseClient<Database>,
  redirectTo: string
): Promise<User> {
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error && error.name !== 'AuthSessionMissingError' && error.status !== 401) throw error
  if (!user || error?.status === 401) redirect(redirectTo)
  return user
}
