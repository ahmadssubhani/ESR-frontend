import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'

export async function POST(request: NextRequest) {
  const body: unknown = await request.json().catch(() => null)
  const email = body && typeof body === 'object' && 'email' in body && typeof body.email === 'string'
    ? body.email.trim().toLowerCase()
    : ''
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: 'Enter a valid business email address.' }, { status: 400 })
  }

  const admin = await createAdminClient()
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('role, status')
    .ilike('email', email)
    .maybeSingle()
  if (profileError) {
    console.error('Business account lookup failed:', profileError.message)
    return NextResponse.json({ error: 'We could not check this account right now. Please try again.' }, { status: 500 })
  }
  if (!profile || !['admin', 'restaurant'].includes(profile.role)) {
    return NextResponse.json({
      error: "This email isn't registered for a restaurant account. Contact your ESR administrator.",
    }, { status: 404 })
  }
  if (profile.status === 'suspended') {
    return NextResponse.json({
      error: 'Your restaurant account has been suspended. Contact your ESR administrator.',
    }, { status: 403 })
  }

  const next = profile.role === 'admin' ? '/admin/dashboard' : '/restaurant/overview'
  const supabase = await createClient()
  const { error } = await supabase.auth.signInWithOtp({
    email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${new URL(request.url).origin}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  })
  if (error) {
    console.error('Business sign-in link could not be sent:', error.message)
    return NextResponse.json({ error: 'We could not send your sign-in link. Please try again shortly.' }, { status: 502 })
  }
  return NextResponse.json({ message: 'Check your inbox for your sign-in link.' })
}
