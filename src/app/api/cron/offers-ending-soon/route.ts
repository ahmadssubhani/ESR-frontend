import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { sendEndingSoonOfferNotifications } from '@/lib/push/send-offer-notification'

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (!secret) return jsonApi(request, { error: 'Cron authentication is not configured.' }, { status: 503 })

  const authorization = request.headers.get('authorization')
  const supplied = request.headers.get('x-cron-secret') ?? request.headers.get('CRON_SECRET')
  if (authorization !== `Bearer ${secret}` && supplied !== secret) {
    return jsonApi(request, { error: 'Unauthorized' }, { status: 401 })
  }

  try {
    const sent = await sendEndingSoonOfferNotifications()
    return jsonApi(request, { success: true, offers_processed: sent })
  } catch (error) {
    console.error('Could not send ending-soon offer notifications:', error)
    return jsonApi(request, { error: 'Could not send ending-soon offer notifications.' }, { status: 500 })
  }
}

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}
