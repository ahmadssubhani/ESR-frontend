import { NextRequest, NextResponse } from 'next/server'
import { cooldownFromError } from '@/lib/discounts'
import { createClient, createAdminClient, getApiUser } from '@/lib/supabase/server'
import { parsePaging } from '@/lib/api/query'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { searchParams } = new URL(request.url)
  const { limit, offset } = parsePaging(searchParams)

  const { data, error } = await supabase
    .from('reviews')
    .select(`*, profiles!reviews_user_id_fkey(full_name, image_url), restaurants(name), offers(name), review_images(image_url)`)
    .eq('is_active', true)
    .order('rating_overall', { ascending: false })
    .range(offset, offset + limit - 1)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json(data)
}

export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: isCustomer, error: membershipError } = await supabase.rpc('is_customer_account')
  if (membershipError) {
    console.error('Could not verify customer membership before creating a review:', membershipError.message)
    return NextResponse.json({ error: 'Could not verify your customer account.' }, { status: 500 })
  }
  if (!isCustomer) {
    return NextResponse.json({ error: 'Register as a customer before creating reviews.' }, { status: 403 })
  }

  const parsed = parseReviewBody(await request.json().catch(() => null))
  if ('error' in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 })
  const { images, review: reviewData } = parsed

  const adminClient = await createAdminClient()
  const { data: restaurant } = await adminClient.from('restaurants').select('id').eq('id', reviewData.restaurant_id).maybeSingle()
  if (!restaurant) return NextResponse.json({ error: 'Restaurant not found.' }, { status: 404 })
  if (reviewData.offer_id) {
    const { data: offer } = await adminClient.from('offers').select('restaurant_id').eq('id', reviewData.offer_id).maybeSingle()
    if (!offer || offer.restaurant_id !== reviewData.restaurant_id) {
      return NextResponse.json({ error: 'This offer does not belong to the restaurant.' }, { status: 400 })
    }
  }

  const { data: review, error } = await adminClient
    .from('reviews')
    .insert({ ...reviewData, user_id: user.id, is_active: true })
    .select()
    .single()

  if (error) {
    const cooldown = cooldownFromError(error)
    if (cooldown) {
      return NextResponse.json({
        error: 'You have already reviewed this restaurant today. You can review it again after 24 hours.',
        next_available_at: cooldown.until,
      }, { status: 429 })
    }
    return NextResponse.json({ error: error.message }, { status: 400 })
  }

  if (images && Array.isArray(images) && images.length > 0) {
    const { error: imageError } = await adminClient.from('review_images').insert(
      images.map((url) => ({ review_id: review.id, image_url: url }))
    )
    if (imageError) return NextResponse.json({ error: imageError.message }, { status: 400 })
  }

  const fullSelect = `*, profiles!reviews_user_id_fkey(full_name, image_url), restaurants(id, name, cover_url), offers(name, image_url), review_images(image_url), review_likes(user_id), review_comments(id)`
  const basicSelect = `*, profiles!reviews_user_id_fkey(full_name, image_url), restaurants(id, name, cover_url), offers(name, image_url), review_images(image_url), review_likes(user_id)`

  const { data: withComments } = await adminClient
    .from('reviews')
    .select(fullSelect)
    .eq('id', review.id)
    .maybeSingle()

  const { data: basic } = withComments
    ? { data: withComments }
    : await adminClient.from('reviews').select(basicSelect).eq('id', review.id).maybeSingle()

  const payload = {
    ...(basic ?? review),
    review_images:
      (basic as { review_images?: { image_url: string }[] } | null)?.review_images?.length
        ? (basic as { review_images: { image_url: string }[] }).review_images
        : images.map((url) => ({ image_url: url })),
  }

  return NextResponse.json(payload, { status: 201 })
}

const RATING_FIELDS = ['rating_overall', 'rating_taste', 'rating_ambiance', 'rating_quality', 'rating_money_value'] as const
type RatingField = typeof RATING_FIELDS[number]

/** Accepts only the fields a diner may set on a review, and validates each one. */
function parseReviewBody(body: unknown):
  | { error: string }
  | { images: string[]; review: { restaurant_id: string; offer_id: string | null; comment: string | null; tags: string[] } & Record<RatingField, number | null> } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Invalid review details.' }
  const details = body as Record<string, unknown>

  if (typeof details.restaurant_id !== 'string' || !details.restaurant_id) return { error: 'restaurant_id is required.' }
  if (details.offer_id != null && details.offer_id !== '' && typeof details.offer_id !== 'string') return { error: 'offer_id must be a string.' }
  if (details.comment != null && typeof details.comment !== 'string') return { error: 'comment must be text.' }
  const comment = typeof details.comment === 'string' ? details.comment.trim() : ''
  if (comment.length > 2000) return { error: 'Reviews can be up to 2,000 characters.' }

  const ratings = {} as Record<RatingField, number | null>
  for (const field of RATING_FIELDS) {
    const raw = details[field]
    const value = raw == null || raw === '' ? 0 : Number(raw)
    // 0 means the diner skipped this category.
    if (value === 0) { ratings[field] = null; continue }
    if (!Number.isFinite(value) || value < 1 || value > 5) return { error: `${field} must be between 1 and 5.` }
    ratings[field] = Math.round(value * 10) / 10
  }
  if (ratings.rating_overall == null) return { error: 'rating_overall is required.' }

  const rawTags = details.tags == null ? [] : details.tags
  if (!Array.isArray(rawTags)) return { error: 'tags must be a list.' }
  const tags = rawTags.filter((tag): tag is string => typeof tag === 'string')
    .map((tag) => tag.trim()).filter((tag) => tag && tag.length <= 40).slice(0, 10)

  const rawImages = details.images == null ? [] : details.images
  if (!Array.isArray(rawImages) || rawImages.length > 10) return { error: 'images must be a list of up to 10 URLs.' }
  if (rawImages.some((url) => typeof url !== 'string' || !/^https:\/\//i.test(url) || url.length > 2048)) {
    return { error: 'Each image must be an https URL.' }
  }

  return {
    images: rawImages as string[],
    review: {
      restaurant_id: details.restaurant_id,
      offer_id: typeof details.offer_id === 'string' && details.offer_id ? details.offer_id : null,
      comment: comment || null,
      tags,
      ...ratings,
    },
  }
}
