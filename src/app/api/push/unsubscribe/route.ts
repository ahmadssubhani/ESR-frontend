import { NextRequest } from 'next/server'
import { jsonApi } from '@/lib/api/cors'
import { createClient, getApiUser } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  if (request.method === 'OPTIONS') return jsonApi(request, null, { status: 204 })

  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return jsonApi(request, { error: 'Unauthorized' }, { status: 401 })

  const body: unknown = await request.json().catch(() => null)
  const endpoint = body && typeof body === 'object' && 'endpoint' in body
    ? (body as { endpoint?: unknown }).endpoint
    : null
  if (typeof endpoint !== 'string' || endpoint.length > 2048) {
    return jsonApi(request, { error: 'A valid subscription endpoint is required.' }, { status: 400 })
  }
  try {
    if (new URL(endpoint).protocol !== 'https:') {
      return jsonApi(request, { error: 'A valid subscription endpoint is required.' }, { status: 400 })
    }
  } catch {
    return jsonApi(request, { error: 'A valid subscription endpoint is required.' }, { status: 400 })
  }

  const { error: settingsError } = await supabase.from('notification_settings').upsert({
    user_id: user.id,
    offers_enabled: false,
  }, { onConflict: 'user_id' })
  if (settingsError) return jsonApi(request, { error: settingsError.message }, { status: 500 })

  const { error: deleteError } = await supabase
    .from('push_subscriptions')
    .delete()
    .eq('user_id', user.id)
    .eq('endpoint', endpoint)
  if (deleteError) return jsonApi(request, { error: deleteError.message }, { status: 500 })

  return jsonApi(request, { success: true })
}

export async function OPTIONS(request: NextRequest) {
  return jsonApi(request, null, { status: 204 })
}
