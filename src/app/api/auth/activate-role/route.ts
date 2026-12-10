import { NextRequest, NextResponse } from 'next/server'
import { activateAccountRole } from '@/lib/auth/activate-role'
import { createClient, getApiUser } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user }, error: authError } = await getApiUser(supabase)
  if (authError || !user) {
    return NextResponse.json({ error: 'Authentication required.' }, { status: 401 })
  }

  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Choose a valid account type.' }, { status: 400 })
  }

  const role = (body as Record<string, unknown>).role
  if (role !== 'customer' && role !== 'restaurant') {
    return NextResponse.json({ error: 'Choose a valid account type.' }, { status: 400 })
  }

  try {
    const result = await activateAccountRole(user.id, role)
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status })
    }

    return NextResponse.json({ role, restaurant_id: result.restaurantId })
  } catch (error) {
    console.error('Could not activate the selected account type:', error)
    return NextResponse.json({ error: 'Account activation is temporarily unavailable.' }, { status: 500 })
  }
}
