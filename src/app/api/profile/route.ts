import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'
import { isProfileGender } from '@/lib/profile-gender'

export async function GET() {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function PUT(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid profile details' }, { status: 400 })
  }
  const details = body as Record<string, unknown>
  const full_name = typeof details.full_name === 'string' ? details.full_name.trim() : null
  const phone = typeof details.phone === 'string' ? details.phone.trim() : null
  const image_url = typeof details.image_url === 'string' ? details.image_url : null
  const genderValue = details.gender == null || details.gender === '' ? null : details.gender
  if (genderValue !== null && !isProfileGender(genderValue)) {
    return NextResponse.json({ error: 'Choose a supported gender option.' }, { status: 400 })
  }
  const gender = genderValue

  const adminClient = await createAdminClient()
  const { data, error } = await adminClient
    .from('profiles')
    .update({ full_name, phone, gender, image_url, updated_at: new Date().toISOString() })
    .eq('id', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data)
}
