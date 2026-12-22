import { NextRequest, NextResponse } from 'next/server'
import { findGooglePhotoForName, getGooglePlacesKey, isGooglePlacesAvailable } from '@/lib/google-places'
import { stockPhotoFor } from '@/lib/restaurant-photo'

/**
 * Restaurant photo service. Always answers with an image (or a redirect to one), so it is safe to use
 * directly as an <img> src.
 *
 *   ?place=GOOGLE_PLACE_ID          photo of a Google place
 *   ?name=NAME&lat=..&lng=..        best Google match for a venue name near a point (or &city=..)
 *   ?kind=new|legacy&ref=PHOTO_REF  a specific Google photo
 *   &c=CUISINE                      cuisine hint for the stock photo used when Google has no photo
 *
 * Without a Google Places key (or when Google has no photo) it redirects to a cuisine-matched stock photo.
 */
const DAY = 86400

function stockRedirect(category: string | null, seed: string | null) {
  return NextResponse.redirect(stockPhotoFor(category, seed || ''), {
    status: 302,
    headers: { 'Cache-Control': `public, max-age=${DAY}, s-maxage=${DAY * 7}` },
  })
}

function googleMediaUrl(key: string, ref: string, kind: string) {
  if (kind === 'new') {
    const name = ref.replace(/\/media$/, '')
    return `https://places.googleapis.com/v1/${name}/media?maxWidthPx=800&key=${encodeURIComponent(key)}`
  }
  return (
    `https://maps.googleapis.com/maps/api/place/photo?maxwidth=800` +
    `&photo_reference=${encodeURIComponent(ref)}&key=${encodeURIComponent(key)}`
  )
}

async function photoRefForPlace(key: string, placeId: string): Promise<string | null> {
  const res = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(placeId)}`, {
    headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'photos' },
    next: { revalidate: DAY * 7 },
  })
  if (!res.ok) return null
  const data = (await res.json()) as { photos?: { name?: string }[] }
  return data.photos?.[0]?.name || null
}

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams
  const category = params.get('c')
  const seed = params.get('name') || params.get('place')
  const key = getGooglePlacesKey()
  if (!key || !isGooglePlacesAvailable()) return stockRedirect(category, seed)

  try {
    let ref = params.get('ref')
    let kind = params.get('kind') || 'legacy'
    const place = params.get('place')
    const name = params.get('name')

    if (!ref && place && /^[A-Za-z0-9_-]{10,300}$/.test(place)) {
      ref = await photoRefForPlace(key, place)
      kind = 'new'
    } else if (!ref && name) {
      const lat = Number(params.get('lat'))
      const lng = Number(params.get('lng'))
      const city = params.get('city')
      const query = city ? `${name}, ${city}` : name
      const proxied = await findGooglePhotoForName(
        query.slice(0, 120),
        Number.isFinite(lat) ? lat : 30.3753,
        Number.isFinite(lng) ? lng : 69.3451
      )
      if (proxied) {
        const found = new URL(proxied, request.nextUrl.origin).searchParams
        ref = found.get('ref')
        kind = found.get('kind') || 'legacy'
      }
    }

    if (!ref) return stockRedirect(category, seed)

    const upstream = await fetch(googleMediaUrl(key, ref, kind), {
      redirect: 'follow',
      headers: { Accept: 'image/*' },
    })
    if (!upstream.ok) return stockRedirect(category, seed)

    return new NextResponse(await upstream.arrayBuffer(), {
      status: 200,
      headers: {
        'Content-Type': upstream.headers.get('content-type') || 'image/jpeg',
        'Cache-Control': `public, max-age=${DAY}, s-maxage=${DAY * 7}`,
      },
    })
  } catch (err) {
    console.error('Photo service error:', err)
    return stockRedirect(category, seed)
  }
}
