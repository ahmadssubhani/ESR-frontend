import { createClient } from '@/lib/supabase/server'
import ProfileClient from '@/components/user/ProfileClient'
import { requireUser } from '@/lib/auth/require-user'
import { ensureUserProfile } from '@/lib/ensure-profile'

export default async function ProfilePage() {
  const supabase = await createClient()
  const user = await requireUser(supabase, '/auth/login?next=%2Fprofile')

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle()
  if (profileError) throw profileError

  const ensured = profile ? null : await ensureUserProfile(user)
  const role = profile?.role ?? ensured?.role ?? 'customer'
  const isCustomer = role === 'customer' || role === 'diner'
  const [reviewsResult, redemptionsResult] = isCustomer
    ? await Promise.all([
        supabase.from('reviews').select('*, restaurants(name), offers(name), review_images(image_url)').eq('user_id', user.id).order('created_at', { ascending: false }),
        supabase.from('user_coupons').select('*, offers(name, restaurants(name))').eq('user_id', user.id).order('used_at', { ascending: false }),
      ])
    : [{ data: [], error: null }, { data: [], error: null }]

  if (reviewsResult.error) throw reviewsResult.error
  if (redemptionsResult.error) throw redemptionsResult.error

  const metaName =
    (typeof user.user_metadata.full_name === 'string' ? user.user_metadata.full_name : undefined) ??
    (typeof user.user_metadata.name === 'string' ? user.user_metadata.name : undefined)
  const metaAvatar =
    (typeof user.user_metadata.avatar_url === 'string' ? user.user_metadata.avatar_url : undefined) ??
    (typeof user.user_metadata.picture === 'string' ? user.user_metadata.picture : undefined)
  const mappedProfile = {
    id: profile?.id ?? user.id,
    full_name: profile?.full_name ?? ensured?.full_name ?? metaName ?? user.email?.split('@')[0],
    phone: profile?.phone ?? undefined,
    gender: profile?.gender ?? null,
    email: user.email ?? profile?.email ?? undefined,
    role,
    image_url: profile?.image_url ?? ensured?.image_url ?? metaAvatar ?? undefined,
  }

  return (
    <ProfileClient
      profile={mappedProfile}
      reviews={reviewsResult.data}
      redemptions={redemptionsResult.data}
      showDiningActivity={isCustomer}
    />
  )
}
