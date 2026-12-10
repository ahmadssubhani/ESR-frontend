import 'server-only'
import type { User } from '@supabase/supabase-js'
import { createAdminClient } from '@/lib/supabase/server'

export type AccountRole = 'customer' | 'restaurant'

type ActivationOptions = {
  ensureCustomerForOAuth?: boolean
  user?: User
}

type ActivationResult =
  | { ok: true; restaurantId: string | null }
  | { ok: false; status: number; error: string }

function isMissingRelationError(error: { code?: string; message?: string } | null) {
  return error?.code === '42P01' || error?.code === 'PGRST205'
}

export async function activateAccountRole(
  userId: string,
  role: AccountRole,
  options: ActivationOptions = {}
): Promise<ActivationResult> {
  const adminClient = await createAdminClient()
  const { data: profile, error: profileError } = await adminClient
    .from('profiles')
    .select('email, full_name, phone, gender, location, image_url, restaurant_id, status')
    .eq('id', userId)
    .maybeSingle()

  if (profileError) {
    console.error('Could not load the profile for account activation:', profileError.message)
    return { ok: false, status: 500, error: 'Could not verify the account profile.' }
  }
  if (!profile) {
    return { ok: false, status: 403, error: 'This account has not completed registration.' }
  }

  let restaurantId: string | null = null
  if (role === 'customer') {
    const { data: customer, error: customerError } = await adminClient
      .from('customers')
      .select('id')
      .eq('id', userId)
      .maybeSingle()

    if (customerError && !isMissingRelationError(customerError)) {
      console.error('Could not load customer membership for account activation:', customerError.message)
      return { ok: false, status: 500, error: 'Could not verify customer registration.' }
    }
    if (!customer && !isMissingRelationError(customerError)) {
      if (options.ensureCustomerForOAuth) {
        const { data: ownedRestaurants, error: ownedError } = await adminClient
          .from('restaurants')
          .select('id')
          .eq('owner_id', userId)
          .limit(1)

        if (ownedError) {
          console.error('Could not check existing restaurant ownership for OAuth login:', ownedError.message)
          return { ok: false, status: 500, error: 'Could not verify customer registration.' }
        }

        if (ownedRestaurants.length === 0) {
          const meta = options.user?.user_metadata ?? {}
          const metaName =
            (typeof meta.full_name === 'string' && meta.full_name) ||
            (typeof meta.name === 'string' && meta.name) ||
            null
          const metaAvatar =
            (typeof meta.avatar_url === 'string' && meta.avatar_url) ||
            (typeof meta.picture === 'string' && meta.picture) ||
            null

          const { error: upsertCustomerError } = await adminClient
            .from('customers')
            .upsert(
              {
                id: userId,
                email: profile.email ?? options.user?.email ?? null,
                full_name: profile.full_name ?? metaName ?? options.user?.email?.split('@')[0] ?? null,
                phone: profile.phone ?? null,
                gender: profile.gender ?? null,
                location: profile.location ?? null,
                image_url: profile.image_url ?? metaAvatar,
              },
              { onConflict: 'id' }
            )

          if (upsertCustomerError) {
            console.error('Could not create customer membership during OAuth sign-in:', upsertCustomerError.message)
            return { ok: false, status: 500, error: 'Could not finish setting up your customer account.' }
          }
        } else {
          return { ok: false, status: 403, error: 'No customer account is registered for this login. Register as a customer first.' }
        }
      } else {
        return { ok: false, status: 403, error: 'No customer account is registered for this login. Register as a customer first.' }
      }
    }
  } else {
    if (profile.status === 'suspended') {
      return { ok: false, status: 403, error: 'Your restaurant account is suspended. Contact ESR support.' }
    }

    const { data: ownedRestaurants, error: restaurantError } = await adminClient
      .from('restaurants')
      .select('id')
      .eq('owner_id', userId)
      .order('created_at', { ascending: true })
      .limit(100)

    if (restaurantError) {
      console.error('Could not load restaurant membership for account activation:', restaurantError.message)
      return { ok: false, status: 500, error: 'Could not verify restaurant owner registration.' }
    }

    restaurantId = ownedRestaurants.find((restaurant) => restaurant.id === profile.restaurant_id)?.id
      ?? ownedRestaurants[0]?.id
      ?? null
    if (!restaurantId) {
      return { ok: false, status: 403, error: 'No restaurant owner account is registered for this login. Register as a restaurant owner first.' }
    }
  }

  const profileUpdate = role === 'restaurant'
    ? { role: 'restaurant' as const, restaurant_id: restaurantId }
    : { role: 'customer' as const }
  const { error: updateError } = await adminClient
    .from('profiles')
    .update(profileUpdate)
    .eq('id', userId)

  if (updateError) {
    console.error('Could not update the active account role:', updateError.message)
    return { ok: false, status: 500, error: 'Could not activate this account type.' }
  }

  return { ok: true, restaurantId }
}
