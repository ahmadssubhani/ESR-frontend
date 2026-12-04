import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { searchParams } = new URL(request.url)
  const search = searchParams.get('search')
  const limit = parseInt(searchParams.get('limit') || '20')
  const offset = parseInt(searchParams.get('offset') || '0')

  let query = supabase
    .from('restaurants')
    .select(`*, categories(name), reviews(rating_overall)`)
    .eq('is_active', true)

  if (search) {
    query = query.or(`name.ilike.%${search}%,city.ilike.%${search}%,address.ilike.%${search}%`)
  }

  const { data, error } = await query.range(offset, offset + limit - 1).order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role, status').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid restaurant details.' }, { status: 400 })
  const details = body as Record<string, unknown>
  if (typeof details.name !== 'string' || !details.name.trim() || typeof details.city !== 'string' || !details.city.trim() ||
    typeof details.area !== 'string' || !details.area.trim() || typeof details.address !== 'string' || !details.address.trim() ||
    typeof details.phone_number !== 'string' || !details.phone_number.trim()) {
    return NextResponse.json({ error: 'Restaurant name, city, area, address and phone are required.' }, { status: 400 })
  }
  const names = Array.isArray(details.category_names) ? details.category_names.filter((name): name is string => typeof name === 'string') : []
  const adminClient = await createAdminClient()
  const { data: categories } = await adminClient.from('categories').select('id, name').in('name', names.slice(0, 1))
  const { data, error } = await adminClient
    .from('restaurants')
    .insert({
      name: details.name.trim(),
      city: details.city,
      area: details.area,
      address: details.address,
      category_names: names,
      category_id: categories?.[0]?.id || null,
      lat: typeof details.lat === 'number' ? details.lat : null,
      lng: typeof details.lng === 'number' ? details.lng : null,
      phone_number: details.phone_number.trim(),
      email: typeof details.email === 'string' ? details.email.trim() : null,
      average_spend: typeof details.average_spend === 'number' ? details.average_spend : null,
      opening_hours: typeof details.opening_hours === 'string' ? details.opening_hours.trim() : null,
      is_active: details.is_active !== false,
      amenities: Array.isArray(details.amenities) ? details.amenities.filter((item): item is string => typeof item === 'string') : [],
      description: typeof details.description === 'string' ? details.description.trim() : null,
      image_url: typeof details.image_url === 'string' ? details.image_url : null,
      tags: names,
      owner_id: null,
    })
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data, { status: 201 })
}
