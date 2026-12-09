import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { corsHeaders, handleCorsPreflight } from '@/lib/api/cors'

export function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/')) {
    const preflight = handleCorsPreflight(request)
    if (preflight) return preflight
    const response = NextResponse.next()
    Object.entries(corsHeaders(request)).forEach(([key, value]) => {
      response.headers.set(key, value)
    })
    return response
  }
  return NextResponse.next()
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp)$).*)',
  ],
}
