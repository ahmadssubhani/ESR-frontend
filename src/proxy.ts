import type { NextRequest } from 'next/server'
import { corsHeaders, handleCorsPreflight } from '@/lib/api/cors'
import { handleSupabaseSessionMiddleware } from '@/lib/supabase/server'

export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith('/api/')) {
    const preflight = handleCorsPreflight(request)
    if (preflight) return preflight
    const response = await handleSupabaseSessionMiddleware(request)
    Object.entries(corsHeaders(request)).forEach(([key, value]) => {
      response.headers.set(key, value)
    })
    return response
  }
  return handleSupabaseSessionMiddleware(request)
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|svg|ico|webp)$).*)',
  ],
}
