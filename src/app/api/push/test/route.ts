import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { createClient, getApiUser } from '@/lib/supabase/server'
import { sendTestNotification } from '@/lib/push/send-offer-notification'

/** Sends a test push to the signed-in person's own devices (nobody else's). */
export async function POST(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return jsonApi(request, { error: 'Sign in required.' }, { status: 401 })
  try {
    const result = await sendTestNotification(user.id)
    if (!result.devices) return jsonApi(request, { error: 'Turn on notifications on this device first.' }, { status: 409 })
    if (!result.delivered) {
      return jsonApi(request, { error: 'The push service did not accept the notification. Turn notifications off and on again, then retry.', ...result }, { status: 502 })
    }
    return jsonApi(request, { message: `Test notification sent to ${result.delivered} ${result.delivered === 1 ? 'device' : 'devices'}.`, ...result })
  } catch (error) {
    console.error('Test push failed:', error)
    return jsonApi(request, { error: error instanceof Error ? error.message : 'Could not send the test notification.' }, { status: 500 })
  }
}
