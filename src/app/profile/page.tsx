import { createClient } from '@/lib/supabase/server'
import ProfileClient from '@/components/user/ProfileClient'
import { requireUser } from '@/lib/auth/require-user'
import { ensureUserProfile, getProfileDisplayName } from '@/lib/ensure-profile'
import { cleanLabels } from '@/lib/restaurant-details'
import { isWorkspaceRole } from '@/lib/workspace-roles'
import type { RestaurantProfile } from '@/components/user/RestaurantProfileSection'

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

  // Restaurant owners also see and edit their restaurant's sign-up details here.
  let restaurant: RestaurantProfile | null = null
  if (isWorkspaceRole(role) && profile?.restaurant_id) {
    const { data, error } = await supabase
      .from('restaurants')
      .select('id, name, city, area, address, category_names, lat, lng, phone_number, email, website, average_spend, opening_hours, is_active, amenities, description, cover_url, needs_review')
      .eq('id', profile.restaurant_id)
      .maybeSingle()
    if (error) throw error
    if (data) {
      restaurant = {
        ...data,
        name: data.name || '',
        city: data.city || '',
        area: data.area || '',
        address: data.address || '',
        phone_number: data.phone_number || '',
        category_names: cleanLabels(data.category_names),
        amenities: cleanLabels(data.amenities),
        is_active: data.is_active !== false,
      }
    }
  }

  if (reviewsResult.error) throw reviewsResult.error
  if (redemptionsResult.error) throw redemptionsResult.error

  const metaAvatar =
    (typeof user.user_metadata.avatar_url === 'string' ? user.user_metadata.avatar_url : undefined) ??
    (typeof user.user_metadata.picture === 'string' ? user.user_metadata.picture : undefined)
  const mappedProfile = {
    id: profile?.id ?? user.id,
    full_name: getProfileDisplayName(user, profile?.full_name ?? ensured?.full_name),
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
      restaurant={restaurant}
    />
  )
}
