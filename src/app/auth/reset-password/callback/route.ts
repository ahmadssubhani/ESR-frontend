import { NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  const callbackUrl = new URL('/auth/callback', request.url)
  callbackUrl.search = request.nextUrl.search
  callbackUrl.searchParams.set('flow', 'recovery')
  return NextResponse.redirect(callbackUrl)
}
