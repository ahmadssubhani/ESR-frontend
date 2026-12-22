import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'
import { isProfileGender } from '@/lib/profile-gender'
import type { ProfileGender } from '@/types/database'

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
  // Only fields present in the request are changed; omitted fields keep their current value.
  const update: { full_name?: string; phone?: string | null; gender?: ProfileGender | null; image_url?: string | null; updated_at: string } = {
    updated_at: new Date().toISOString(),
  }
  if ('full_name' in details && details.full_name != null && details.full_name !== '') {
    if (typeof details.full_name !== 'string' || !details.full_name.trim() || details.full_name.trim().length > 100) {
      return NextResponse.json({ error: 'Enter a name up to 100 characters.' }, { status: 400 })
    }
    update.full_name = details.full_name.trim()
  }
  if ('phone' in details) {
    if (details.phone !== null && (typeof details.phone !== 'string' || details.phone.trim().length > 30)) {
      return NextResponse.json({ error: 'Enter a valid phone number.' }, { status: 400 })
    }
    update.phone = typeof details.phone === 'string' && details.phone.trim() ? details.phone.trim() : null
  }
  if ('gender' in details) {
    const genderValue = details.gender == null || details.gender === '' ? null : details.gender
    if (genderValue !== null && !isProfileGender(genderValue)) {
      return NextResponse.json({ error: 'Choose a supported gender option.' }, { status: 400 })
    }
    update.gender = genderValue
  }
  if ('image_url' in details) {
    if (details.image_url !== null && (typeof details.image_url !== 'string' || !/^https:\/\//i.test(details.image_url))) {
      return NextResponse.json({ error: 'image_url must be an https URL.' }, { status: 400 })
    }
    update.image_url = details.image_url
  }

  const adminClient = await createAdminClient()
  const { data, error } = await adminClient
    .from('profiles')
    .update(update)
    .eq('id', user.id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data)
}
