import { NextRequest, NextResponse } from 'next/server'
import { createClient, getApiUser } from '@/lib/supabase/server'
import { sendPromoNotification } from '@/lib/push/send-offer-notification'
import { UUID_PATTERN } from '@/lib/discounts-server'

/**
 * Promo push ("Up to 25% off at …") to every diner with offer notifications on. Called by the
 * admin panel with the admin's own access token. Body: { restaurant_id?: uuid } (random if absent).
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  const body = (await request.json().catch(() => ({}))) as { restaurant_id?: unknown }
  const restaurantId = typeof body?.restaurant_id === 'string' && body.restaurant_id ? body.restaurant_id : null
  if (restaurantId && !UUID_PATTERN.test(restaurantId)) return NextResponse.json({ error: 'Choose a valid restaurant.' }, { status: 400 })

  try {
    const result = await sendPromoNotification({ restaurantId })
    if (!result.sent) return NextResponse.json({ error: result.reason }, { status: 409 })
    return NextResponse.json({
      ...result,
      message: result.devices
        ? `Promo for ${result.restaurant} sent to ${result.delivered} of ${result.devices} devices.`
        : `No diner has notifications turned on yet, so nothing was sent (${result.restaurant}).`,
    })
  } catch (error) {
    console.error('Promo push failed:', error)
    return NextResponse.json({ error: 'Could not send the promo notification.' }, { status: 500 })
  }
}
