import { NextRequest, NextResponse } from 'next/server'
import { createClient, getApiUser } from '@/lib/supabase/server'

/**
 * The signed-in user's bell notifications (newest first) and unread count.
 * Uses the user's own client: the notifications policies only return the user's rows.
 */
export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const limit = Math.min(Math.max(Number(request.nextUrl.searchParams.get('limit')) || 30, 1), 100)

  const [list, unread] = await Promise.all([
    supabase
      .from('notifications')
      .select('id, type, title, body, href, restaurant_id, read_at, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit),
    supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('read_at', null),
  ])
  if (list.error || unread.error) {
    console.error('Notifications load failed:', (list.error || unread.error)?.message)
    return NextResponse.json({ error: 'Could not load notifications.' }, { status: 500 })
  }
  return NextResponse.json({ notifications: list.data, unread: unread.count ?? 0 })
}

/** Marks notifications read: `{ "ids": ["…"] }` or `{ "all": true }`. */
export async function PATCH(request: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await getApiUser(supabase)
  if (!user) return NextResponse.json({ error: 'Sign in required.' }, { status: 401 })
  const body: unknown = await request.json().catch(() => null)
  const all = Boolean(body && typeof body === 'object' && (body as { all?: unknown }).all === true)
  const ids = body && typeof body === 'object' && Array.isArray((body as { ids?: unknown }).ids)
    ? ((body as { ids: unknown[] }).ids.filter((id) => typeof id === 'string') as string[]).slice(0, 100)
    : []
  if (!all && !ids.length) return NextResponse.json({ error: 'Send { "ids": [...] } or { "all": true }.' }, { status: 400 })

  let query = supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('user_id', user.id).is('read_at', null)
  if (!all) query = query.in('id', ids)
  const { error } = await query
  if (error) {
    console.error('Mark notifications read failed:', error.message)
    return NextResponse.json({ error: 'Could not update notifications.' }, { status: 500 })
  }
  return NextResponse.json({ message: 'Marked as read.' })
}
