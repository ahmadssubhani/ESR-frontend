import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient , getApiUser } from '@/lib/supabase/server'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('restaurants')
    .select(`*, categories(name), reviews(*, profiles(full_name, image_url), review_images(image_url)), restaurant_menu_images(image_url, sort_order)`)
    .eq('id', id)
    .single()

  if (error) return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 })
  return NextResponse.json(data)
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  const adminClient = await createAdminClient()
  if (!profile || !['admin', 'restaurant'].includes(profile.role) || profile.status === 'suspended') {
    return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  }
  if (profile.role === 'restaurant' && profile.restaurant_id !== id) {
    return NextResponse.json({ error: 'You can only manage your own restaurant.' }, { status: 403 })
  }
  const body: unknown = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid restaurant details.' }, { status: 400 })
  const details = body as Record<string, unknown>
  if (typeof details.name !== 'string' || !details.name.trim() || typeof details.city !== 'string' || !details.city.trim() ||
    typeof details.area !== 'string' || !details.area.trim() || typeof details.address !== 'string' || !details.address.trim() ||
    typeof details.phone_number !== 'string' || !details.phone_number.trim()) {
    return NextResponse.json({ error: 'Restaurant name, city, area, address and phone are required.' }, { status: 400 })
  }
  const names = Array.isArray(details.category_names) ? details.category_names.filter((name): name is string => typeof name === 'string') : []
  const { data: categories } = await adminClient.from('categories').select('id, name').in('name', names.slice(0, 1))
  const { data, error } = await adminClient
    .from('restaurants')
    .update({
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
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select()
    .single()

  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json(data)
}

export async function DELETE(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Administrator access required.' }, { status: 403 })

  const adminClient = await createAdminClient()
  const { error } = await adminClient.from('restaurants').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ message: 'Deleted' })
}
