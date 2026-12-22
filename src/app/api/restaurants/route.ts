import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { withPhoto } from '@/lib/restaurant-photo'
import { parsePaging, sanitizeSearchTerm } from '@/lib/api/query'

export async function GET(request: NextRequest) {
  const supabase = await createClient()
  const { searchParams } = new URL(request.url)
  const search = sanitizeSearchTerm(searchParams.get('search'))
  const { limit, offset } = parsePaging(searchParams)

  let query = supabase
    .from('restaurants')
    .select(`*, categories(name), reviews(rating_overall)`)
    .eq('is_active', true)

  if (search) {
    query = query.or(`name.ilike."%${search}%",city.ilike."%${search}%",address.ilike."%${search}%"`)
  }

  const { data, error } = await query.range(offset, offset + limit - 1).order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json((data || []).map(withPhoto))
}
