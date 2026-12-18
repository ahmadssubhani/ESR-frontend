import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('reviews')
    .select('*, profiles!reviews_user_id_fkey(full_name, image_url), restaurants(name), offers(name), review_images(image_url), review_likes(user_id)')
    .eq('id', id)
    .single()

  if (error) return NextResponse.json({ error: 'Review not found' }, { status: 404 })
  return NextResponse.json(data)
}
