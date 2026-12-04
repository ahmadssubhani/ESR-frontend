import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient, getApiUser } from '@/lib/supabase/server'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return { response: NextResponse.json({ error: 'Sign in required.' }, { status: 401 }) }
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return { response: NextResponse.json({ error: 'Administrator access required.' }, { status: 403 }) }
  return { user }
}

export async function GET() {
  const auth = await requireAdmin()
  if ('response' in auth) return auth.response
  const admin = await createAdminClient()
  const { data, error } = await admin.from('profiles')
    .select('id, full_name, email, restaurant_id, status, restaurants(name)')
    .eq('role', 'restaurant')
    .order('created_at', { ascending: false })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const { name, email, restaurant_id } = body as { name?: unknown; email?: unknown; restaurant_id?: unknown }
  if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof restaurant_id !== 'string') {
    return NextResponse.json({ error: 'Enter the user name, valid email and restaurant.' }, { status: 400 })
  }

  const admin = await createAdminClient()
  const { data: restaurant, error: restaurantError } = await admin.from('restaurants').select('id').eq('id', restaurant_id).maybeSingle()
  if (restaurantError || !restaurant) return NextResponse.json({ error: 'Choose a valid restaurant.' }, { status: 400 })
  const origin = new URL(request.url).origin
  const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email.trim().toLowerCase(), {
    data: { full_name: name.trim(), role: 'restaurant', restaurant_id },
    redirectTo: `${origin}/auth/callback?next=/restaurant/overview`,
  })
  if (inviteError) return NextResponse.json({ error: inviteError.message }, { status: 400 })
  if (!invited.user) return NextResponse.json({ error: 'Supabase did not return an invited user.' }, { status: 502 })

  const { error: profileError } = await admin.from('profiles').upsert({
    id: invited.user.id,
    email: email.trim().toLowerCase(),
    full_name: name.trim(),
    role: 'restaurant',
    restaurant_id,
    status: 'active',
  }, { onConflict: 'id' })
  if (profileError) return NextResponse.json({ error: `Invitation sent, but profile setup failed: ${profileError.message}` }, { status: 500 })

  const { error: linkError } = await admin.from('restaurant_users').upsert({
    profile_id: invited.user.id,
    restaurant_id,
    status: 'active',
  }, { onConflict: 'profile_id' })
  if (linkError) return NextResponse.json({ error: `Invitation sent, but restaurant access setup failed: ${linkError.message}` }, { status: 500 })
  return NextResponse.json({ id: invited.user.id, message: 'Invitation sent.' }, { status: 201 })
}

export async function PATCH(request: NextRequest) {
  const auth = await requireAdmin()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const { profile_id, status } = body as { profile_id?: unknown; status?: unknown }
  if (typeof profile_id !== 'string' || !['active', 'suspended'].includes(String(status))) {
    return NextResponse.json({ error: 'Invalid user status change.' }, { status: 400 })
  }
  const admin = await createAdminClient()
  const { error } = await admin.from('profiles').update({ status: status as 'active' | 'suspended' }).eq('id', profile_id).eq('role', 'restaurant')
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  const { error: userError } = await admin.from('restaurant_users').update({ status: status as 'active' | 'suspended' }).eq('profile_id', profile_id)
  if (userError) return NextResponse.json({ error: userError.message }, { status: 400 })
  return NextResponse.json({ message: 'Restaurant user status updated.' })
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin()
  if ('response' in auth) return auth.response
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid request.' }, { status: 400 })
  const { profile_id, name, restaurant_id } = body as { profile_id?: unknown; name?: unknown; restaurant_id?: unknown }
  if (typeof profile_id !== 'string' || typeof name !== 'string' || !name.trim() || typeof restaurant_id !== 'string') {
    return NextResponse.json({ error: 'Enter the name and restaurant.' }, { status: 400 })
  }
  const admin = await createAdminClient()
  const { data: restaurant } = await admin.from('restaurants').select('id').eq('id', restaurant_id).maybeSingle()
  if (!restaurant) return NextResponse.json({ error: 'Choose a valid restaurant.' }, { status: 400 })
  const { error: profileError } = await admin.from('profiles').update({ full_name: name.trim(), restaurant_id }).eq('id', profile_id).eq('role', 'restaurant')
  if (profileError) return NextResponse.json({ error: profileError.message }, { status: 400 })
  const { error } = await admin.from('restaurant_users').update({ restaurant_id }).eq('profile_id', profile_id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ message: 'Restaurant user updated.' })
}
