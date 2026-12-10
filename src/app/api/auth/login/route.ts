import { NextRequest } from 'next/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/supabase/server'
import { jsonApi } from '@/lib/api/cors'
import { activateAccountRole } from '@/lib/auth/activate-role'

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}))
  const email = String(body.email || '').trim()
  const password = String(body.password || '')
  const role = body.role == null ? 'customer' : body.role
  if (!email || !password) {
    return jsonApi(request, { error: 'email and password are required' }, { status: 400 })
  }
  if (role !== 'customer' && role !== 'restaurant') {
    return jsonApi(request, { error: 'role must be customer or restaurant' }, { status: 400 })
  }

  const supabase = createSupabaseClient<Database>(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    return jsonApi(request, { error: error.message }, { status: 401 })
  }

  let activation: Awaited<ReturnType<typeof activateAccountRole>>
  try {
    activation = await activateAccountRole(data.user.id, role)
  } catch (activationError) {
    console.error('Could not activate the selected account type:', activationError)
    await supabase.auth.signOut()
    return jsonApi(request, { error: 'Account activation is temporarily unavailable.' }, { status: 503 })
  }
  if (!activation.ok) {
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) console.error('Could not clear the session after account activation failed:', signOutError.message)
    return jsonApi(request, { error: activation.error }, { status: activation.status })
  }

  return jsonApi(request, {
    access_token: data.session?.access_token,
    refresh_token: data.session?.refresh_token,
    expires_in: data.session?.expires_in,
    token_type: 'bearer',
    user: data.user,
  })
}
