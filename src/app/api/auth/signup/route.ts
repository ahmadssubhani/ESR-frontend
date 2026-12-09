import { NextRequest } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { createAdminClient, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/server'
import { jsonApi } from '@/lib/api/cors'

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}

export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return jsonApi(request, { error: 'Invalid signup details' }, { status: 400 })
  }
  const details = body as Record<string, unknown>
  const email = typeof details.email === 'string' ? details.email.trim().toLowerCase() : ''
  const password = typeof details.password === 'string' ? details.password : ''
  const full_name = typeof details.full_name === 'string' ? details.full_name.trim() : ''
  const role = details.role === 'restaurant' ? 'restaurant' : details.role === 'customer' || details.role == null ? 'customer' : null
  if (!email || !password) {
    return jsonApi(request, { error: 'email and password are required' }, { status: 400 })
  }
  if (!role) {
    return jsonApi(request, { error: 'role must be customer or restaurant' }, { status: 400 })
  }
  if (password.length < 8) {
    return jsonApi(request, { error: 'Password must be at least 8 characters' }, { status: 400 })
  }

  const restaurantDetails = details.restaurant && typeof details.restaurant === 'object'
    ? details.restaurant as Record<string, unknown>
    : null
  const restaurant = role === 'restaurant'
    ? {
        name: typeof restaurantDetails?.name === 'string' ? restaurantDetails.name.trim() : '',
        phone_number: typeof restaurantDetails?.phone_number === 'string' ? restaurantDetails.phone_number.trim() : '',
        city: typeof restaurantDetails?.city === 'string' ? restaurantDetails.city.trim() : '',
        area: typeof restaurantDetails?.area === 'string' ? restaurantDetails.area.trim() : '',
        address: typeof restaurantDetails?.address === 'string' ? restaurantDetails.address.trim() : '',
      }
    : null
  if (restaurant && Object.values(restaurant).some((value) => !value)) {
    return jsonApi(request, { error: 'Restaurant name, phone, city, area and address are required' }, { status: 400 })
  }

  let adminClient: Awaited<ReturnType<typeof createAdminClient>> | null = null
  if (restaurant) {
    try {
      adminClient = await createAdminClient()
    } catch (error) {
      console.error('Restaurant signup requires the Supabase service role:', error)
      return jsonApi(request, { error: 'Restaurant signup is temporarily unavailable.' }, { status: 503 })
    }
  }

  const supabase = createSupabaseClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: full_name ? { full_name } : undefined,
      emailRedirectTo: new URL(`/auth/callback?role=${role}`, request.url).toString(),
    },
  })
  if (error) {
    return jsonApi(request, { error: error.message }, { status: 400 })
  }
  if (!data.user) {
    return jsonApi(request, { error: 'Account creation failed. Please try again.' }, { status: 500 })
  }
  if (data.user.identities?.length === 0) {
    return jsonApi(request, { error: 'This email is already registered. Sign in with the account type already linked to it.' }, { status: 409 })
  }

  if (restaurant && adminClient) {
    const userId = data.user.id
    const { data: createdRestaurant, error: restaurantError } = await adminClient
      .from('restaurants')
      .insert({
        name: restaurant.name,
        phone_number: restaurant.phone_number,
        city: restaurant.city,
        area: restaurant.area,
        address: restaurant.address,
        email,
        owner_id: userId,
        is_active: true,
      })
      .select('id')
      .single()

    if (restaurantError) {
      const { error: cleanupError } = await adminClient.auth.admin.deleteUser(userId)
      if (cleanupError) console.error('Could not clean up restaurant signup after restaurant insert failed:', cleanupError.message)
      console.error('Restaurant signup could not create the restaurant:', restaurantError.message)
      return jsonApi(request, { error: 'We could not create your restaurant account. Please try again.' }, { status: 500 })
    }

    const { error: profileError } = await adminClient
      .from('profiles')
      .upsert({
        id: userId,
        email,
        full_name: full_name || email.split('@')[0],
        role: 'restaurant',
        restaurant_id: createdRestaurant.id,
        status: 'active',
      }, { onConflict: 'id' })

    if (profileError) {
      const { error: restaurantCleanupError } = await adminClient.from('restaurants').delete().eq('id', createdRestaurant.id)
      if (restaurantCleanupError) console.error('Could not clean up restaurant after profile creation failed:', restaurantCleanupError.message)
      const { error: userCleanupError } = await adminClient.auth.admin.deleteUser(userId)
      if (userCleanupError) console.error('Could not clean up auth user after profile creation failed:', userCleanupError.message)
      console.error('Restaurant signup could not create the owner profile:', profileError.message)
      return jsonApi(request, { error: 'We could not finish setting up your restaurant account. Please try again.' }, { status: 500 })
    }
  }

  return jsonApi(
    request,
    {
      user: data.user,
      session: data.session
        ? {
            access_token: data.session.access_token,
            refresh_token: data.session.refresh_token,
            expires_in: data.session.expires_in,
            token_type: 'bearer',
          }
        : null,
      message: data.session ? 'Account created' : 'Check your email to confirm your account',
    },
    { status: 201 }
  )
}
