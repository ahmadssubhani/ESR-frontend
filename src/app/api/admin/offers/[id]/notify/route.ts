import { NextRequest, NextResponse } from 'next/server'
import { createClient, getApiUser } from '@/lib/supabase/server'
import { sendOfferNotification } from '@/lib/push/send-offer-notification'

/**
 * Sends the "new offer" push to the restaurant's followers. Called by the admin panel right after
 * an ESR admin approves an offer, with the admin's own access token (Authorization: Bearer …).
 * Sends at most once per offer, and only for approved, active, unexpired offers of a visible restaurant.
 */
export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (profile?.role !== 'admin') return NextResponse.json({ error: 'Admin access required.' }, { status: 403 })

  try {
    const sent = await sendOfferNotification(id)
    return NextResponse.json({
      sent,
      message: sent ? 'Followers were notified.' : 'No push sent: already sent, or the offer is not live yet.',
    })
  } catch (error) {
    console.error(`Could not send notifications for offer ${id}:`, error)
    return NextResponse.json({ error: 'Could not send the offer notification.' }, { status: 500 })
  }
}
