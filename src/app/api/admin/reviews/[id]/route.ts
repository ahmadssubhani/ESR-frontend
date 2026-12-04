import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient, getApiUser } from '@/lib/supabase/server'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  const body: unknown = await request.json().catch(() => null)
  const isActive = body && typeof body === 'object' && 'is_active' in body ? body.is_active : null
  if (typeof isActive !== 'boolean') return NextResponse.json({ error: 'Invalid review status.' }, { status: 400 })
  const admin = await createAdminClient()
  const { error } = await admin.from('reviews').update({ is_active: isActive }).eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ message: isActive ? 'Review is visible.' : 'Review is hidden.' })
}
