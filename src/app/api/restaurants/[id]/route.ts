import { NextRequest, NextResponse } from 'next/server'
import { createClient, createServiceClient, getApiUser } from '@/lib/supabase/server'
import { parseRestaurantDetails } from '@/lib/restaurant-details'
import { canUseWorkspace } from '@/lib/workspace-roles'
import { isPubliclyVisible } from '@/lib/restaurant-visibility'

const RESTAURANT_SELECT = `*, categories(name), reviews(*, profiles!reviews_user_id_fkey(full_name, image_url), review_images(image_url)), restaurant_menu_images(image_url, sort_order), restaurant_images(id, image_url, cover, sort_order)`

/** Public restaurant details. Paused or under-review restaurants are visible only to their owner and admins. */
export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const db = createServiceClient()
  const { data, error } = await db.from('restaurants').select(RESTAURANT_SELECT).eq('id', id).maybeSingle()
  if (error || !data) return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 })

  if (!isPubliclyVisible(data)) {
    const supabase = await createClient()
    const { data: { user } } = await getApiUser(supabase)
    const { data: profile } = user
      ? await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).maybeSingle()
      : { data: null }
    const allowed = profile?.role === 'admin' || (canUseWorkspace(profile) && profile.restaurant_id === id)
    if (!allowed) return NextResponse.json({ error: 'Restaurant not found' }, { status: 404 })
  }
  return NextResponse.json({
    ...data,
    reviews: (data.reviews || []).filter((review: { is_active?: boolean | null }) => review.is_active !== false),
    restaurant_images: [...(data.restaurant_images || [])].sort((a, b) => Number(b.cover) - Number(a.cover) || a.sort_order - b.sort_order),
  })
}

/** The owner edits their restaurant's details. Photos are managed through /api/workspace/images. */
export async function PUT(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })

  const { data: profile } = await supabase.from('profiles').select('role, restaurant_id, status').eq('id', user.id).single()
  if (!canUseWorkspace(profile)) return NextResponse.json({ error: 'Workspace access required.' }, { status: 403 })
  if (profile.restaurant_id !== id) return NextResponse.json({ error: 'You can only manage your own restaurant.' }, { status: 403 })

  const parsed = parseRestaurantDetails(await request.json().catch(() => null))
  if ('errors' in parsed) {
    return NextResponse.json({ error: 'Check the highlighted fields.', fields: parsed.errors }, { status: 400 })
  }
  const { details } = parsed
  const db = createServiceClient()

  // category_id points at the first chosen category that exists in the categories table.
  let categoryId: string | null = null
  if (details.category_names.length) {
    const { data: categories } = await db.from('categories').select('id, name')
    const byName = new Map((categories || []).map((category) => [category.name.toLowerCase(), category.id]))
    categoryId = details.category_names.map((name) => byName.get(name.toLowerCase())).find(Boolean) ?? null
  }

  const { data, error } = await db
    .from('restaurants')
    .update({ ...details, category_id: categoryId, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('*')
    .single()
  if (error) {
    console.error('Restaurant update failed:', error.message)
    return NextResponse.json({ error: 'Could not save the restaurant details. Try again.' }, { status: 500 })
  }
  return NextResponse.json(data)
}
