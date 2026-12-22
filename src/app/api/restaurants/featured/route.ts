import { NextResponse } from 'next/server'
import { withPhoto } from '@/lib/restaurant-photo'
import { createClient } from '@/lib/supabase/server'

export async function GET() {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('restaurants')
    .select(`*, categories(name), reviews(rating_overall)`)
    .eq('is_featured', true)
    .eq('is_active', true)
    .order('created_at', { ascending: false })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json((data || []).map(withPhoto))
}
