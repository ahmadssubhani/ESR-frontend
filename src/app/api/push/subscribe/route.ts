import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { createClient, getApiUser } from '@/lib/supabase/server'

type SubscriptionBody = {
  endpoint?: unknown
  keys?: { p256dh?: unknown; auth?: unknown }
  user_agent?: unknown
}

function isValidEndpoint(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  try {
    return new URL(value).protocol === 'https:'
  } catch {
    return false
  }
}

function isValidKey(value: unknown): value is string {
  return typeof value === 'string' && value.length >= 16 && value.length <= 256 && /^[A-Za-z0-9_-]+$/.test(value)
}

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return jsonApi(request, { error: 'Unauthorized' }, { status: 401 })

  const [settings, subscriptions] = await Promise.all([
    supabase.from('notification_settings').select('offers_enabled').eq('user_id', user.id).maybeSingle(),
    supabase.from('push_subscriptions').select('id').eq('user_id', user.id),
  ])
  if (settings.error) return jsonApi(request, { error: settings.error.message }, { status: 500 })
  if (subscriptions.error) return jsonApi(request, { error: subscriptions.error.message }, { status: 500 })

  return jsonApi(request, {
    enabled: settings.data?.offers_enabled ?? true,
    subscribed: (subscriptions.data?.length ?? 0) > 0,
  })
}

export async function POST(request: NextRequest) {
  if (request.method === 'OPTIONS') return jsonApi(request, null, { status: 204 })

  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return jsonApi(request, { error: 'Unauthorized' }, { status: 401 })

  const body: SubscriptionBody | null = await request.json().catch(() => null)
  const endpoint = body?.endpoint
  const p256dh = body?.keys?.p256dh
  const auth = body?.keys?.auth
  const userAgent = body?.user_agent
  if (
    !isValidEndpoint(endpoint) ||
    !isValidKey(p256dh) ||
    !isValidKey(auth) ||
    (userAgent !== undefined && (typeof userAgent !== 'string' || userAgent.length > 512))
  ) {
    return jsonApi(request, { error: 'Invalid push subscription.' }, { status: 400 })
  }

  const { error: subscriptionError } = await supabase.from('push_subscriptions').upsert({
    user_id: user.id,
    endpoint,
    p256dh,
    auth,
    user_agent: typeof userAgent === 'string' ? userAgent : null,
  }, { onConflict: 'endpoint' })
  if (subscriptionError) {
    const status = subscriptionError.code === '42501' || subscriptionError.code === '23505' ? 409 : 500
    return jsonApi(request, { error: subscriptionError.message }, { status })
  }

  const { error: settingsError } = await supabase.from('notification_settings').upsert({
    user_id: user.id,
    offers_enabled: true,
  }, { onConflict: 'user_id' })
  if (settingsError) return jsonApi(request, { error: settingsError.message }, { status: 500 })

  return jsonApi(request, { success: true })
}

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}
