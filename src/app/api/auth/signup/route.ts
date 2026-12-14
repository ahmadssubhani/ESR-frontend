import { NextRequest } from 'next/server'
import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import type { Database } from '@/types/database'
import { createAdminClient, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/server'
import { jsonApi } from '@/lib/api/cors'
import { isProfileGender } from '@/lib/profile-gender'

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
  const fullName = typeof details.full_name === 'string' ? details.full_name.trim() : ''
  const phone = typeof details.phone === 'string' ? details.phone.trim() : ''
  const genderValue = details.gender == null || details.gender === '' ? null : details.gender
  if (genderValue !== null && !isProfileGender(genderValue)) {
    return jsonApi(request, { error: 'gender must be a supported profile option' }, { status: 400 })
  }
  const gender = genderValue
  const role = details.role === 'restaurant'
    ? 'restaurant'
    : details.role === 'customer' || details.role == null
      ? 'customer'
      : null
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

  let adminClient: Awaited<ReturnType<typeof createAdminClient>>
  try {
    adminClient = await createAdminClient()
  } catch (error) {
    console.error('Account signup requires the Supabase service role:', error)
    return jsonApi(request, { error: 'Account registration is temporarily unavailable.' }, { status: 503 })
  }

  const cookieStore = await cookies()
  const supabase = createServerClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          if (name.endsWith('-code-verifier')) cookieStore.set(name, value, options)
        })
      },
    },
  })
  const { data: signupData, error: signupError } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        ...(fullName ? { full_name: fullName } : {}),
        ...(phone ? { phone } : {}),
        ...(gender ? { gender } : {}),
      },
      emailRedirectTo: new URL(`/auth/callback?role=${role}`, request.url).toString(),
    },
  })

  const duplicateSignup = signupError?.message.toLowerCase().includes('already registered')
    || signupError?.message.toLowerCase().includes('already exists')
  const duplicateIdentity = !signupError && signupData.user?.identities?.length === 0
  let user = signupData.user
  let createdAuthUser = !signupError
  let session = signupData.session

  if (duplicateIdentity || duplicateSignup) {
    const { data: existingAuth, error: existingAuthError } = await supabase.auth.signInWithPassword({ email, password })
    if (existingAuthError) {
      return jsonApi(request, { error: existingAuthError.message }, { status: 401 })
    }
    user = existingAuth.user
    session = existingAuth.session
    createdAuthUser = false
  } else if (signupError) {
    return jsonApi(request, { error: signupError.message }, { status: 400 })
  }

  if (!user) {
    return jsonApi(request, { error: 'Account creation failed. Please try again.' }, { status: 500 })
  }

  const { data: existingProfile, error: profileLookupError } = await adminClient
    .from('profiles')
    .select('id, email, full_name, phone, gender, location, image_url, restaurant_id, status')
    .eq('id', user.id)
    .maybeSingle()
  if (profileLookupError) {
    console.error('Could not inspect the profile during signup:', profileLookupError.message)
    if (createdAuthUser) {
      const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
      if (cleanupError) console.error('Could not clean up auth user after profile lookup failed:', cleanupError.message)
    }
    return jsonApi(request, { error: 'We could not prepare your account. Please try again.' }, { status: 500 })
  }

  if (role === 'customer') {
    const { data: existingCustomer, error: customerLookupError } = await adminClient
      .from('customers')
      .select('id')
      .eq('id', user.id)
      .maybeSingle()
    if (customerLookupError) {
      console.error('Could not check customer registration:', customerLookupError.message)
      if (createdAuthUser) {
        const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
        if (cleanupError) console.error('Could not clean up auth user after customer lookup failed:', cleanupError.message)
      }
      return jsonApi(request, { error: 'We could not verify customer registration. Please try again.' }, { status: 500 })
    }
    if (existingCustomer) {
      return jsonApi(request, { error: 'This login is already registered as a customer. Sign in as a customer instead.' }, { status: 409 })
    }
  } else {
    const { data: existingRestaurant, error: restaurantLookupError } = await adminClient
      .from('restaurants')
      .select('id')
      .eq('owner_id', user.id)
      .limit(1)
      .maybeSingle()
    if (restaurantLookupError) {
      console.error('Could not check restaurant owner registration:', restaurantLookupError.message)
      if (createdAuthUser) {
        const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
        if (cleanupError) console.error('Could not clean up auth user after restaurant lookup failed:', cleanupError.message)
      }
      return jsonApi(request, { error: 'We could not verify restaurant owner registration. Please try again.' }, { status: 500 })
    }
    if (existingRestaurant) {
      return jsonApi(request, { error: 'This login is already registered as a restaurant owner. Sign in as a restaurant owner instead.' }, { status: 409 })
    }
    if (existingProfile?.status === 'suspended') {
      return jsonApi(request, { error: 'This restaurant account is suspended. Contact ESR support.' }, { status: 403 })
    }
  }

  if (!existingProfile) {
    const { error: profileInsertError } = await adminClient
      .from('profiles')
      .insert({
        id: user.id,
        email,
        full_name: fullName || email.split('@')[0],
        phone: phone || null,
        gender,
        role,
        status: 'active',
      })
    if (profileInsertError) {
      console.error('Could not create the profile during signup:', profileInsertError.message)
      if (createdAuthUser) {
        const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
        if (cleanupError) console.error('Could not clean up auth user after profile insert failed:', cleanupError.message)
      }
      return jsonApi(request, { error: 'We could not prepare your account. Please try again.' }, { status: 500 })
    }
  } else {
    const profileUpdate: Database['public']['Tables']['profiles']['Update'] = {}
    if (!existingProfile.full_name && fullName) profileUpdate.full_name = fullName
    if (!existingProfile.phone && phone) profileUpdate.phone = phone
    if (!existingProfile.gender && gender) profileUpdate.gender = gender
    if (Object.keys(profileUpdate).length > 0) {
      profileUpdate.updated_at = new Date().toISOString()
      const { error: profileUpdateError } = await adminClient
        .from('profiles')
        .update(profileUpdate)
        .eq('id', user.id)
      if (profileUpdateError) {
        console.error('Could not save profile details during signup:', profileUpdateError.message)
        return jsonApi(request, { error: 'We could not save your account details. Please try again.' }, { status: 500 })
      }
    }
  }

  if (role === 'customer') {
    const profile = existingProfile
    const { error: customerInsertError } = await adminClient
      .from('customers')
      .insert({
        id: user.id,
        email: profile?.email || email,
        full_name: profile?.full_name || fullName || email.split('@')[0],
        phone: profile?.phone || phone || null,
        gender: profile?.gender || gender,
        location: profile?.location || null,
        image_url: profile?.image_url || null,
      })
    if (customerInsertError) {
      console.error('Could not create the customer account:', customerInsertError.message)
      if (createdAuthUser) {
        const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
        if (cleanupError) console.error('Could not clean up auth user after customer insert failed:', cleanupError.message)
      }
      return jsonApi(request, { error: 'We could not finish setting up your customer account. Please try again.' }, { status: 500 })
    }

    if (createdAuthUser || !existingProfile) {
      const { error: roleUpdateError } = await adminClient
        .from('profiles')
        .update({ role: 'customer' })
        .eq('id', user.id)
      if (roleUpdateError) {
        console.error('Could not activate the new customer profile:', roleUpdateError.message)
        if (createdAuthUser) {
          const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
          if (cleanupError) console.error('Could not clean up auth user after customer role update failed:', cleanupError.message)
        }
        return jsonApi(request, { error: 'We could not finish setting up your customer account. Please try again.' }, { status: 500 })
      }
    }
  } else if (restaurant && adminClient) {
    const { data: createdRestaurant, error: restaurantError } = await adminClient
      .from('restaurants')
      .insert({
        name: restaurant.name,
        phone_number: restaurant.phone_number,
        city: restaurant.city,
        area: restaurant.area,
        address: restaurant.address,
        email,
        owner_id: user.id,
        is_active: true,
      })
      .select('id')
      .single()

    if (restaurantError) {
      console.error('Restaurant signup could not create the restaurant:', restaurantError.message)
      if (createdAuthUser) {
        const { error: cleanupError } = await adminClient.auth.admin.deleteUser(user.id)
        if (cleanupError) console.error('Could not clean up auth user after restaurant insert failed:', cleanupError.message)
      }
      return jsonApi(request, { error: 'We could not create your restaurant account. Please try again.' }, { status: 500 })
    }

    const profileUpdate = await adminClient
      .from('profiles')
      .update({
        ...(createdAuthUser || !existingProfile ? { role: 'restaurant' as const } : {}),
        restaurant_id: createdRestaurant.id,
      })
      .eq('id', user.id)
    if (profileUpdate.error) {
      const { error: restaurantCleanupError } = await adminClient.from('restaurants').delete().eq('id', createdRestaurant.id)
      if (restaurantCleanupError) console.error('Could not clean up restaurant after profile update failed:', restaurantCleanupError.message)
      if (createdAuthUser) {
        const { error: userCleanupError } = await adminClient.auth.admin.deleteUser(user.id)
        if (userCleanupError) console.error('Could not clean up auth user after profile update failed:', userCleanupError.message)
      }
      console.error('Restaurant signup could not update the owner profile:', profileUpdate.error.message)
      return jsonApi(request, { error: 'We could not save your account details. Please try again.' }, { status: 500 })
    }
  }

  const roleLabel = role === 'restaurant' ? 'restaurant owner' : 'customer'
  const message = createdAuthUser
    ? session
      ? 'Account created. You can now sign in.'
      : 'Use the confirmation link to activate your account.'
    : `Registered as a ${roleLabel}. Sign out, then sign in as a ${roleLabel}.`

  return jsonApi(request, {
    user,
    requires_email_confirmation: createdAuthUser && !session,
    message,
  }, { status: 201 })
}
