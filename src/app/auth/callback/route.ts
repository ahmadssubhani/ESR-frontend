// app/auth/callback/route.ts
import { createClient } from '@/lib/supabase/server'
import { ensureUserProfile } from '@/lib/ensure-profile'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url)
  const code = searchParams.get('code')
  const next = searchParams.get('next') ?? '/user/offers'
  const expectedRole = searchParams.get('role')
  const error = searchParams.get('error')
  const error_description = searchParams.get('error_description')

  // If there's an error from Google/OAuth
  if (error) {
    console.error('OAuth error:', error, error_description)
    return NextResponse.redirect(
      `${origin}/auth/login?role=${expectedRole === 'restaurant' ? 'restaurant' : 'customer'}&error=${encodeURIComponent(error_description || error)}`
    )
  }

  if (code) {
    try {
      const supabase = await createClient()
      const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
      
      if (exchangeError) {
        console.error('Exchange error:', exchangeError)
        return NextResponse.redirect(
          `${origin}/auth/login?role=${expectedRole === 'restaurant' ? 'restaurant' : 'customer'}&error=${encodeURIComponent(exchangeError.message)}`
        )
      }

      // Backfill profiles for users created before the trigger / missing a row
      if (data.user) {
        try {
          await ensureUserProfile(data.user)
        } catch (profileErr) {
          console.error('Profile ensure failed after auth:', profileErr)
        }
      }

      const { data: profile } = await supabase
        .from('profiles')
        .select('role, status')
        .eq('id', data.user.id)
        .single()

      const isRestaurantAccount = profile?.role === 'restaurant' || profile?.role === 'owner'
      if (expectedRole && (expectedRole === 'restaurant') !== isRestaurantAccount) {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) console.error('Could not clear the session after an account-type mismatch:', signOutError.message)
        const type = isRestaurantAccount ? 'restaurant owner' : 'customer'
        return NextResponse.redirect(
          `${origin}/auth/login?role=${expectedRole === 'restaurant' ? 'restaurant' : 'customer'}&error=${encodeURIComponent(`This email is registered as a ${type}. Choose that account type to sign in.`)}`
        )
      }

      if (profile?.status === 'suspended') {
        const { error: signOutError } = await supabase.auth.signOut()
        if (signOutError) console.error('Could not clear suspended restaurant session:', signOutError.message)
        return NextResponse.redirect(`${origin}/auth/login?role=restaurant&error=suspended`)
      }

      let destination = next
      if (isRestaurantAccount) destination = '/restaurant/overview'
      else if (next === '/business') destination = '/auth/login?role=restaurant'
      else if (!destination.startsWith('/')) destination = '/user/offers'
      return NextResponse.redirect(`${origin}${destination}`)
    } catch (err) {
      console.error('Callback error:', err)
      return NextResponse.redirect(
        `${origin}/auth/login?role=${expectedRole === 'restaurant' ? 'restaurant' : 'customer'}&error=Authentication failed`
      )
    }
  }

  // No code provided - redirect to home
  return NextResponse.redirect(origin)
}
