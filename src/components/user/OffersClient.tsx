'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Image from 'next/image'
import { useSearchParams, useRouter } from 'next/navigation'
import { Heart, RefreshCw, Search as SearchIcon, Store, Tag, UtensilsCrossed } from 'lucide-react'
import { toggleSaveOffer, createClient } from '@/lib/supabase/client'
import type { Offer } from '@/types/database'
import { WEBSITE_NEARBY_RADIUS_M, distanceMeters } from '@/lib/geo'
import {
  isDbOfferId,
  readSavedOfferIds,
  readSavedOfferSnapshots,
  writeSavedOfferIds,
  upsertSavedOfferSnapshot,
  removeSavedOfferSnapshot,
} from '@/lib/saved-offers'
import { CATEGORIES, CITIES } from '@/lib/cities'
import { toast } from 'sonner'
import { InlineLoader, PageLoader } from '@/components/ui/loader'
import RestaurantDetailView from '@/components/user/RestaurantDetailView'
import { restaurantPhotoUrl } from '@/lib/restaurant-photo'

interface RestaurantRecord {
  id: string
  name: string
  city?: string | null
  area?: string | null
  address?: string | null
  lat: number | null
  lng: number | null
  cover_url: string | null
  logo_url: string | null
  is_featured?: boolean
  description?: string | null
  country?: string | null
  phone_number?: string | null
  opening_hours?: string | null
  website?: string | null
  image_url?: string | null
  tags?: string[] | null
  restaurant_type?: string | null
  categories: { name: string } | null
}

interface OfferWithRestaurant extends Offer {
  restaurants: RestaurantRecord | null
}

interface SearchOffer {
  id: string
  name: string
  description: string | null
  original_price: number
  discounted_price: number
  discount_pct: number
  image_url: string | null
  valid_from: string
  valid_till: string
  minimum_bill: number | null
  maximum_saving: number | null
  created_at: string
  updated_at: string
}

interface SearchRestaurantResult {
  id: string
  name: string
  address: string
  city: string | null
  area: string | null
  lat: number | null
  lng: number | null
  distanceM?: number | null
  rating: number | null
  ratingCount: number | null
  category: string
  cuisine: string | null
  photoUrl: string | null
  restaurantId: string | null
  offer: SearchOffer | null
}

interface SearchResponse {
  query: {
    city: string | null
    lat?: number | null
    lng?: number | null
    radiusM?: number | null
    area: string | null
    areaResolved: boolean | null
    category: string | null
    q: string | null
  }
  results: SearchRestaurantResult[]
  nextPageToken: string | null
  catalogAvailable?: boolean
  attribution: string
}

interface SearchSuggestion {
  id: string
  kind: 'restaurant' | 'dish' | 'category'
  name: string
  subtitle: string
  term: string
  restaurantId?: string
  restaurant?: { name: string; city: string | null; area: string | null; address: string | null; category_names: string[] | null; lat: number | null; lng: number | null }
}

function suggestionTextParts(name: string, query: string) {
  const normalizedName = name.toLocaleLowerCase()
  const normalizedQuery = query.trim().toLocaleLowerCase()
  if (!normalizedQuery) return [{ text: name, bold: true }]

  let matchIndex = -1
  let nextIndex = 0
  while (nextIndex < normalizedName.length) {
    const candidate = normalizedName.indexOf(normalizedQuery, nextIndex)
    if (candidate < 0) break
    const isWordStart = candidate === 0 || /[\s\p{P}\p{S}]/u.test(name[candidate - 1])
    if (isWordStart) {
      matchIndex = candidate
      break
    }
    if (matchIndex < 0) matchIndex = candidate
    nextIndex = candidate + 1
  }
  if (matchIndex < 0) return [{ text: name, bold: true }]

  return [
    { text: name.slice(0, matchIndex), bold: true },
    { text: name.slice(matchIndex, matchIndex + normalizedQuery.length), bold: false },
    { text: name.slice(matchIndex + normalizedQuery.length), bold: true },
  ].filter((part) => part.text.length > 0)
}

interface Props {
  featured?: OfferWithRestaurant[]
  bumper?: OfferWithRestaurant[]
  initialOffers?: OfferWithRestaurant[]
  demoMode?: boolean
}

const discountPct = (o: Offer) =>
  o.original_price > 0 ? Math.ceil(100 - (o.discounted_price / o.original_price) * 100) : 0

function isWithinRadius(
  offer: OfferWithRestaurant,
  centre: { lat: number; lng: number },
  radiusM: number
) {
  const lat = offer.restaurants?.lat
  const lng = offer.restaurants?.lng
  return lat != null && lng != null && distanceMeters(centre.lat, centre.lng, lat, lng) <= radiusM
}

const SEARCH_SNAPSHOT_PREFIX = 'esr_search_detail_'

function searchResultToRestaurant(result: SearchRestaurantResult, cityName: string): RestaurantRecord {
  const restaurantKey = result.restaurantId || result.id
  const photo = result.offer?.image_url || result.photoUrl || null
  const rawCategory = result.cuisine || result.category || 'Restaurant'
  const categoryName = rawCategory.charAt(0).toUpperCase() + rawCategory.slice(1)

  return {
    id: restaurantKey,
    name: result.name,
    city: result.city || cityName || null,
    area: result.area,
    address: result.address || null,
    lat: result.lat,
    lng: result.lng,
    cover_url: photo,
    logo_url: null,
    is_featured: Boolean(result.restaurantId),
    description: null,
    country: 'Pakistan',
    phone_number: null,
    opening_hours: null,
    website: null,
    image_url: photo,
    tags: null,
    restaurant_type: null,
    categories: categoryName ? { name: categoryName } : null,
  }
}

function searchResultToOffer(
  result: SearchRestaurantResult,
  restaurant: RestaurantRecord
): OfferWithRestaurant | null {
  const searchOffer = result.offer
  if (!searchOffer) return null

  return {
    id: searchOffer.id,
    restaurant_id: restaurant.id,
    name: searchOffer.name,
    description: searchOffer.description,
    original_price: searchOffer.original_price,
    discounted_price: searchOffer.discounted_price,
    image_url: searchOffer.image_url,
    valid_from: searchOffer.valid_from,
    valid_till: searchOffer.valid_till,
    discount_percent: searchOffer.discount_pct,
    minimum_bill: searchOffer.minimum_bill,
    maximum_saving: searchOffer.maximum_saving,
    status: 'active',
    approval_status: true,
    is_bumper: false,
    is_redeemable: true,
    notified_at: null,
    ending_soon_notified_at: null,
    created_at: searchOffer.created_at,
    updated_at: searchOffer.updated_at,
    restaurants: restaurant,
  }
}

export default function OffersClient({ featured = [], bumper = [], initialOffers = [], demoMode = false }: Props) {
  const searchParams = useSearchParams()
  const router = useRouter()
  const tabParam = searchParams.get('tab')

  const [location, setLocation] = useState<{ lat: number; lng: number; accuracy?: number } | null>(null)
  const [locationStatus, setLocationStatus] = useState<'locating' | 'available' | 'error'>('locating')
  const [locationError, setLocationError] = useState<string | null>(null)
  const [locationAttempt, setLocationAttempt] = useState(0)
  const [selectedCategory, setSelectedCategory] = useState<string>('')
  const [selectedCity, setSelectedCity] = useState<string>('')
  const [searchInput, setSearchInput] = useState<string>('')
  const [debouncedQuery, setDebouncedQuery] = useState<string>('')
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([])
  const [suggestionsKey, setSuggestionsKey] = useState('')
  const [suggestionsError, setSuggestionsError] = useState<string | null>(null)
  const [suggestionsLoading, setSuggestionsLoading] = useState(false)
  const [suggestionsOpen, setSuggestionsOpen] = useState(false)
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1)
  const searchBoxRef = useRef<HTMLDivElement>(null)
  const currentSuggestionsKey = `${searchInput.trim().replace(/\s+/g, ' ')}|${selectedCity}|${location?.lat ?? ''}|${location?.lng ?? ''}`
  const currentSuggestions = suggestionsKey === currentSuggestionsKey ? suggestions : []
  const currentSuggestionsLoading = searchInput.trim().length >= 1 && (suggestionsLoading || suggestionsKey !== currentSuggestionsKey)

  const activeCategory = tabParam === 'saved' ? 'saved' : 'all'
  const selectedCityName = CITIES.find((city) => city.slug === selectedCity)?.name || ''
  const [reviewedRestaurantIds, setReviewedRestaurantIds] = useState<Set<string>>(new Set())
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null)
  const [loadedDetail, setLoadedDetail] = useState<{
    id: string
    restaurant: RestaurantRecord
    offers: OfferWithRestaurant[]
    needsEnrichment?: boolean
    failed?: boolean
  } | null>(null)

  const detailScrollPosition = useRef(0)
  const openedFromDiscover = useRef(false)
  const lastRestaurantLink = useRef<HTMLAnchorElement | null>(null)

  const offers = initialOffers
  const nearbyFeatured = useMemo(
    () => (location ? featured.filter((offer) => isWithinRadius(offer, location, WEBSITE_NEARBY_RADIUS_M)) : []),
    [featured, location]
  )
  const nearbyBumper = useMemo(
    () => (location ? bumper.filter((offer) => isWithinRadius(offer, location, WEBSITE_NEARBY_RADIUS_M)) : []),
    [bumper, location]
  )
  const [savedOfferIds, setSavedOfferIds] = useState<Set<string>>(new Set())
  const [claimedOfferIds, setClaimedOfferIds] = useState<Set<string>>(new Set())
  const [userId, setUserId] = useState<string | null>(null)

  const [searchResults, setSearchResults] = useState<SearchRestaurantResult[]>([])
  const [catalogAvailable, setCatalogAvailable] = useState<boolean | null>(null)
  const [nextPageToken, setNextPageToken] = useState<string | null>(null)
  const [attribution, setAttribution] = useState<string>('')
  const [completedRequestKey, setCompletedRequestKey] = useState<string | null>(null)
  const [loadingMore, setLoadingMore] = useState<boolean>(false)
  const [searchError, setSearchError] = useState<string | null>(null)
  const [retryTrigger, setRetryTrigger] = useState<number>(0)

  const loadMoreControllerRef = useRef<AbortController | null>(null)

  const activeSearchQuery = useMemo(() => {
    const params = new URLSearchParams()
    if (selectedCity) {
      params.set('city', selectedCity)
    } else if (location) {
      params.set('lat', location.lat.toFixed(6))
      params.set('lng', location.lng.toFixed(6))
      params.set('radius', String(WEBSITE_NEARBY_RADIUS_M))
    } else {
      return ''
    }
    if (selectedCategory) params.set('category', selectedCategory)
    if (debouncedQuery) params.set('q', debouncedQuery)
    return params.toString()
  }, [location, selectedCity, debouncedQuery, selectedCategory])

  const activeRequestKey = `${activeSearchQuery}|${retryTrigger}`
  const searchLoading = activeCategory !== 'saved' && Boolean(activeSearchQuery) && completedRequestKey !== activeRequestKey

  useEffect(() => {
    if (!navigator.geolocation) {
      const timer = window.setTimeout(() => {
        setLocationStatus('error')
        setLocationError('Location access is not available in this browser.')
      }, 0)
      return () => window.clearTimeout(timer)
    }

    let receivedPosition = false
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        const next = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
        }
        setLocation((current) => {
          if (!current) return next
          const curAcc = current.accuracy ?? Number.POSITIVE_INFINITY
          const nextAcc = next.accuracy ?? Number.POSITIVE_INFINITY
          if (curAcc <= 150 && nextAcc > 500) return current
          if (nextAcc <= 150 && nextAcc < curAcc * 0.8) return next
          if (distanceMeters(current.lat, current.lng, next.lat, next.lng) < 50) return current
          return next
        })
        receivedPosition = true
        setLocationStatus('available')
        setLocationError(null)
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          setLocationError('Allow location access in your browser settings, then try again.')
        } else if (error.code === error.POSITION_UNAVAILABLE) {
          setLocationError('Your current location could not be determined. Check that location services are enabled.')
        } else {
          setLocationError('Could not get your location. Please try again.')
        }
        if (!receivedPosition) setLocationStatus('error')
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 }
    )

    return () => navigator.geolocation.clearWatch(watchId)
  }, [locationAttempt])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim())
    }, 300)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  useEffect(() => {
    const query = searchInput.trim().replace(/\s+/g, ' ')
    if (query.length < 1) {
      return
    }
    const controller = new AbortController()
    const timer = window.setTimeout(async () => {
      setSuggestionsLoading(true)
      setActiveSuggestionIndex(-1)
      const params = new URLSearchParams({ q: query })
      if (selectedCity) params.set('city', selectedCity)
      else if (location) {
        params.set('lat', String(location.lat))
        params.set('lng', String(location.lng))
      }
      try {
        setSuggestionsError(null)
        const response = await fetch(`/api/restaurants/suggest?${params}`, { signal: controller.signal })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load suggestions.')
        if (!controller.signal.aborted) {
          const nextSuggestions = Array.isArray(data.suggestions) ? data.suggestions : []
          setSuggestions(nextSuggestions)
          setSuggestionsKey(`${query}|${selectedCity}|${location?.lat ?? ''}|${location?.lng ?? ''}`)
          setActiveSuggestionIndex(nextSuggestions.length > 0 ? 0 : -1)
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setSuggestions([])
          setSuggestionsKey(`${query}|${selectedCity}|${location?.lat ?? ''}|${location?.lng ?? ''}`)
          setSuggestionsError(error instanceof Error ? error.message : 'Could not load suggestions.')
          console.error('Could not load search suggestions:', error)
        }
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false)
      }
    }, 300)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [searchInput, selectedCity, location])

  useEffect(() => {
    const closeOnOutsideClick = (event: PointerEvent) => {
      if (!searchBoxRef.current?.contains(event.target as Node)) setSuggestionsOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsideClick)
    return () => document.removeEventListener('pointerdown', closeOnOutsideClick)
  }, [])

  useEffect(() => {
    if (tabParam === 'saved') {
      router.replace('/user/saved')
      return
    }
    if (tabParam === 'foodies-feed') {
      router.replace('/user/foodies-feed')
    }
  }, [tabParam, router])

  useEffect(() => {
    const readRestaurantHash = () => {
      const match = window.location.hash.match(/^#restaurant\/(.+)$/)
      const restaurantId = match ? decodeURIComponent(match[1]) : null
      setSelectedRestaurantId(restaurantId)
      if (!restaurantId) {
        document.title = 'Discover restaurants | ESR'
        if (openedFromDiscover.current) {
          window.scrollTo({ top: detailScrollPosition.current, behavior: 'instant' })
          requestAnimationFrame(() => lastRestaurantLink.current?.focus({ preventScroll: true }))
        }
      }
    }

    readRestaurantHash()
    window.addEventListener('hashchange', readRestaurantHash)
    window.addEventListener('popstate', readRestaurantHash)
    return () => {
      window.removeEventListener('hashchange', readRestaurantHash)
      window.removeEventListener('popstate', readRestaurantHash)
    }
  }, [])

  useEffect(() => {
    let active = true
    async function loadUserData() {
      const savedReviews = localStorage.getItem('esr_reviewed_restaurants')
      if (savedReviews) {
        try {
          const parsed = JSON.parse(savedReviews)
          if (active && Array.isArray(parsed)) setReviewedRestaurantIds(new Set(parsed))
        } catch (e) {
          console.error(e)
        }
      }

      if (demoMode) {
        if (!active) return
        setSavedOfferIds(new Set(readSavedOfferIds()))
        try {
          const claimed: unknown = JSON.parse(localStorage.getItem('esr_demo_claimed_offers') || '[]')
          if (Array.isArray(claimed)) {
            setClaimedOfferIds(new Set(claimed.filter((id): id is string => typeof id === 'string')))
          }
        } catch (error) {
          console.error('Could not read saved demo activity:', error)
        }
        return
      }

      const localIds = readSavedOfferIds()
      if (active && localIds.length > 0) {
        setSavedOfferIds(new Set(localIds))
      }

      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (active && user) {
        setUserId(user.id)
        const ago24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString()
        const [{ data }, { data: claimed }] = await Promise.all([
          supabase.from('user_offers').select('offer_id').eq('user_id', user.id),
          supabase.from('user_coupons').select('offer_id').eq('user_id', user.id).gte('used_at', ago24h),
        ])
        if (!active) return
        if (claimed) {
          setClaimedOfferIds(new Set(claimed.map((row) => row.offer_id).filter(Boolean)))
        }
        if (data) {
          const rawOffers = data as unknown as { offer_id: string }[]
          const serverSavedIds = rawOffers.map((item) => item.offer_id)
          const localExternalIds = readSavedOfferIds().filter((id) => !isDbOfferId(id))
          const merged = Array.from(new Set([...serverSavedIds, ...localExternalIds]))
          setSavedOfferIds(new Set(merged))
          writeSavedOfferIds(merged)
        }
      }
    }
    void loadUserData()
    return () => {
      active = false
    }
  }, [demoMode])

  const buildSearchParams = useCallback(
    (pageToken?: string) => {
      const params = new URLSearchParams(activeSearchQuery)
      if (pageToken) params.set('pageToken', pageToken)
      return params.toString()
    },
    [activeSearchQuery]
  )

  useEffect(() => {
    if (activeCategory === 'saved') return

    loadMoreControllerRef.current?.abort()
    loadMoreControllerRef.current = null

    if (!activeSearchQuery) return

    const controller = new AbortController()
    const requestKey = activeRequestKey

    async function runSearch() {
      try {
        const res = await fetch(`/api/restaurants/search?${activeSearchQuery}`, {
          signal: controller.signal,
        })
        if (!res.ok) {
          if (res.status === 429 || res.status === 502) {
            setSearchError('Restaurant search is busy or temporarily unavailable. Please try again.')
          } else {
            const payload = (await res.json().catch(() => null)) as { error?: string } | null
            setSearchError(payload?.error || 'Could not load restaurants. Please try again.')
          }
          setSearchResults([])
          setNextPageToken(null)
          setLoadingMore(false)
          setCompletedRequestKey(requestKey)
          return
        }
        const data = (await res.json()) as SearchResponse
        setSearchResults(data.results || [])
        setNextPageToken(data.nextPageToken ?? null)
        setCatalogAvailable(data.catalogAvailable ?? null)
        setAttribution(data.attribution || '')
        setSearchError(null)
        setLoadingMore(false)
        setCompletedRequestKey(requestKey)
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return
        if (err instanceof Error && err.name === 'AbortError') return
        setSearchError('Could not load restaurants. Check your connection and try again.')
        setSearchResults([])
        setNextPageToken(null)
        setLoadingMore(false)
        setCompletedRequestKey(requestKey)
      }
    }

    void runSearch()
    return () => {
      controller.abort()
    }
  }, [activeCategory, activeRequestKey, activeSearchQuery, location])

  const handleLoadMore = async () => {
    if (!nextPageToken || loadingMore) return
    loadMoreControllerRef.current?.abort()
    const controller = new AbortController()
    loadMoreControllerRef.current = controller
    setLoadingMore(true)
    setSearchError(null)

    try {
      const res = await fetch(`/api/restaurants/search?${buildSearchParams(nextPageToken)}`, {
        signal: controller.signal,
      })
      if (!res.ok) {
        if (res.status === 429 || res.status === 502) {
          setSearchError('Restaurant search is busy or temporarily unavailable. Please try again.')
        } else {
          const payload = (await res.json().catch(() => null)) as { error?: string } | null
          setSearchError(payload?.error || 'Could not load more restaurants. Please try again.')
        }
        return
      }
      const data = (await res.json()) as SearchResponse
      setSearchResults((prev) => {
        const seen = new Set(prev.map((item) => item.id))
        const uniqueNext = (data.results || []).filter((item) => {
          if (seen.has(item.id)) return false
          seen.add(item.id)
          return true
        })
        return [...prev, ...uniqueNext]
      })
      setNextPageToken(data.nextPageToken ?? null)
      setCatalogAvailable(data.catalogAvailable ?? null)
      if (data.attribution) setAttribution(data.attribution)
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      if (err instanceof Error && err.name === 'AbortError') return
      setSearchError('Could not load more restaurants. Check your connection and try again.')
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false)
      }
    }
  }

  useEffect(() => {
    if (!selectedRestaurantId) return
    const existingOffer = offers.find((o) => o.restaurants?.id === selectedRestaurantId)
    if (existingOffer?.restaurants) {
      document.title = `${existingOffer.restaurants.name} · ESR`
      return
    }
    if (loadedDetail?.id === selectedRestaurantId && !loadedDetail.needsEnrichment) {
      document.title = `${loadedDetail.restaurant.name} · ESR`
      return
    }

    const fromResults = searchResults.find((r) => (r.restaurantId || r.id) === selectedRestaurantId)
    const cachedRaw = (() => {
      try {
        return sessionStorage.getItem(`${SEARCH_SNAPSHOT_PREFIX}${selectedRestaurantId}`)
      } catch {
        return null
      }
    })()

    const isPartnerUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      selectedRestaurantId
    )

    let cancelled = false
    async function loadRestaurantDetails() {
      if (!isPartnerUuid && fromResults) {
        const restaurant = searchResultToRestaurant(fromResults, selectedCityName)
        const snapshotOffer = searchResultToOffer(fromResults, restaurant)
        if (!cancelled) {
          setLoadedDetail({
            id: selectedRestaurantId!,
            restaurant,
            offers: snapshotOffer ? [snapshotOffer] : [],
          })
          document.title = `${restaurant.name} · ESR`
        }
        return
      }

      if (!isPartnerUuid && cachedRaw) {
        let snapshotOffer: OfferWithRestaurant | null = null
        try {
          snapshotOffer = JSON.parse(cachedRaw) as OfferWithRestaurant
        } catch {
          snapshotOffer = null
        }
        if (snapshotOffer?.restaurants && !cancelled) {
          setLoadedDetail({
            id: selectedRestaurantId!,
            restaurant: snapshotOffer.restaurants,
            offers: [snapshotOffer],
          })
          document.title = `${snapshotOffer.restaurants.name} · ESR`
          return
        }
      }

      try {
        const [restRes, offersRes] = await Promise.all([
          fetch(`/api/restaurants/${encodeURIComponent(selectedRestaurantId!)}`),
          fetch(`/api/offers/by-restaurant/${encodeURIComponent(selectedRestaurantId!)}`),
        ])
        if (!restRes.ok) throw new Error('Could not load restaurant')
        const restData = (await restRes.json()) as RestaurantRecord
        const offersData = offersRes.ok ? ((await offersRes.json()) as OfferWithRestaurant[]) : []
        if (!cancelled) {
          setLoadedDetail({ id: selectedRestaurantId!, restaurant: restData, offers: offersData })
          document.title = `${restData.name} · ESR`
        }
      } catch (err) {
        console.error('Could not load partner restaurant details:', err)
        let fallbackOffer: OfferWithRestaurant | null = fromResults
          ? searchResultToOffer(
              fromResults,
              searchResultToRestaurant(fromResults, selectedCityName)
            )
          : null
        if (!fallbackOffer && cachedRaw) {
          try {
            fallbackOffer = JSON.parse(cachedRaw) as OfferWithRestaurant
          } catch {
            fallbackOffer = null
          }
        }
        if (!cancelled) {
          const fallbackRestaurant = fromResults
            ? searchResultToRestaurant(fromResults, selectedCityName)
            : null
          setLoadedDetail({
            id: selectedRestaurantId!,
            restaurant: fallbackOffer?.restaurants || fallbackRestaurant || {
              id: selectedRestaurantId!,
              name: 'Restaurant',
              lat: null,
              lng: null,
              cover_url: null,
              logo_url: null,
              categories: null,
            },
            offers: fallbackOffer && fromResults?.offer ? [fallbackOffer] : [],
            failed: !fallbackOffer && !fallbackRestaurant,
          })
        }
      }
    }
    void loadRestaurantDetails()
    return () => {
      cancelled = true
    }
  }, [loadedDetail, offers, searchResults, selectedCityName, selectedRestaurantId])

  const detailLoading = Boolean(
    selectedRestaurantId &&
      !offers.some((o) => o.restaurants?.id === selectedRestaurantId) &&
      loadedDetail?.id !== selectedRestaurantId
  )

  const openRestaurantById = (restaurantId: string, link?: HTMLAnchorElement) => {
    detailScrollPosition.current = window.scrollY
    openedFromDiscover.current = true
    lastRestaurantLink.current = link || null
    try {
      const recent: unknown = JSON.parse(localStorage.getItem('esr_recent_restaurants') || '[]')
      const recentIds = Array.isArray(recent)
        ? recent.filter((id): id is string => typeof id === 'string')
        : []
      localStorage.setItem(
        'esr_recent_restaurants',
        JSON.stringify([restaurantId, ...recentIds.filter((id) => id !== restaurantId)].slice(0, 5))
      )
      window.dispatchEvent(new Event('esr-recent-restaurants-updated'))
    } catch (error) {
      console.error('Could not update recently viewed restaurants:', error)
    }

    window.history.pushState(null, '', `#restaurant/${encodeURIComponent(restaurantId)}`)
    setSelectedRestaurantId(restaurantId)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }

  const chooseSuggestion = (suggestion: SearchSuggestion) => {
    setSuggestionsOpen(false)
    setActiveSuggestionIndex(-1)
    if (suggestion.kind !== 'restaurant' || !suggestion.restaurantId || !suggestion.restaurant) {
      setSearchInput(suggestion.term)
      setDebouncedQuery(suggestion.term)
      return
    }
    const record: RestaurantRecord = {
      id: suggestion.restaurantId,
      name: suggestion.restaurant.name,
      city: suggestion.restaurant.city,
      area: suggestion.restaurant.area,
      address: suggestion.restaurant.address,
      lat: suggestion.restaurant.lat,
      lng: suggestion.restaurant.lng,
      cover_url: null,
      logo_url: null,
      categories: suggestion.restaurant.category_names?.[0] ? { name: suggestion.restaurant.category_names[0] } : null,
    }
    setLoadedDetail({ id: suggestion.restaurantId, restaurant: record, offers: [], needsEnrichment: /^[0-9a-f-]{36}$/i.test(suggestion.restaurantId) })
    openRestaurantById(suggestion.restaurantId)
  }

  const returnToDiscover = () => {
    if (openedFromDiscover.current) {
      window.history.back()
      return
    }
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    setSelectedRestaurantId(null)
  }

  const handleToggleSave = async (e: React.MouseEvent, offer: OfferWithRestaurant) => {
    e.preventDefault()
    e.stopPropagation()

    const offerId = offer.id
    const isSaved = savedOfferIds.has(offerId)
    const newSaved = new Set(savedOfferIds)
    if (isSaved) newSaved.delete(offerId)
    else newSaved.add(offerId)

    setSavedOfferIds(newSaved)
    writeSavedOfferIds(Array.from(newSaved))

    if (isSaved) {
      removeSavedOfferSnapshot(offerId)
      toast.success('Removed from saved')
    } else {
      upsertSavedOfferSnapshot(offer)
      toast.success('Saved')
    }

    if (userId && isDbOfferId(offerId)) {
      const { error } = await toggleSaveOffer(userId, offerId, isSaved)
      if (error) {
        setSavedOfferIds(savedOfferIds)
        writeSavedOfferIds(Array.from(savedOfferIds))
        if (isSaved) upsertSavedOfferSnapshot(offer)
        else removeSavedOfferSnapshot(offerId)
        console.error('Failed to sync saved offer:', error)
        toast.error('Could not sync save — try again')
      }
    }
  }

  const selectedOffer = selectedRestaurantId
    ? offers.find((offer) => offer.restaurants?.id === selectedRestaurantId)
    : undefined
  const selectedRestaurant =
    selectedOffer?.restaurants ||
    (loadedDetail?.id === selectedRestaurantId ? loadedDetail.restaurant : undefined)
  const restaurantOffers = selectedRestaurant
    ? selectedOffer
      ? offers.filter((offer) => offer.restaurants?.id === selectedRestaurant.id)
      : loadedDetail?.id === selectedRestaurant.id
        ? loadedDetail.offers
        : []
    : []

  if (selectedRestaurantId && detailLoading && !selectedRestaurant) {
    return (
      <div className="mx-auto max-w-[1140px] px-4 py-12 sm:px-6">
        <PageLoader label="Loading restaurant details…" />
      </div>
    )
  }

  if (selectedRestaurant) {
    return (
      <RestaurantDetailView
        key={selectedRestaurant.id}
        restaurant={selectedRestaurant}
        offers={restaurantOffers}
        demoMode={demoMode}
        userId={userId}
        claimedOfferIds={claimedOfferIds}
        reviewedRestaurantIds={reviewedRestaurantIds}
        onClaimed={(offerId) => {
          setClaimedOfferIds((current) => {
            const next = new Set(current).add(offerId)
            if (demoMode) localStorage.setItem('esr_demo_claimed_offers', JSON.stringify(Array.from(next)))
            return next
          })
        }}
        onReviewed={(restaurantId) =>
          setReviewedRestaurantIds((current) => new Set(current).add(restaurantId))
        }
        onBack={returnToDiscover}
      />
    )
  }

  const savedOffersList =
    activeCategory === 'saved'
      ? [...offers, ...readSavedOfferSnapshots().map((snap) => snap.offers as unknown as OfferWithRestaurant)].filter(
          (o, index, arr) => o && savedOfferIds.has(o.id) && arr.findIndex((x) => x?.id === o.id) === index
        )
      : []

  return (
    <div className="esr-discover relative mx-auto max-w-[1140px] space-y-8 px-4 py-6 sm:px-6 lg:py-10">
      <section className="grid items-center gap-8 lg:grid-cols-[1fr_0.95fr] lg:gap-12" aria-labelledby="discover-title">
        <div className="py-2">
          <p className="esr-eyebrow">Pakistan, let&apos;s eat well</p>
          <h1 id="discover-title" className="mt-4 max-w-2xl text-4xl font-bold leading-[1.08] sm:text-5xl lg:text-6xl">
            Your city.<br />
            Your favourites.<br />
            <em className="font-normal text-[var(--crimson)]">More to savour.</em>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-7 text-[var(--muted)] sm:text-lg">
            From Karachi&apos;s best karahi to Lahore&apos;s favourite tables — discover local restaurants,
            share an honest review and enjoy a discount on your next meal.
          </p>
        </div>
        <div className="relative min-h-[280px] overflow-hidden rounded-[52px_24px_52px_24px] bg-[var(--surface-muted)] sm:min-h-[380px]">
          <Image
            src="https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=1200&auto=format&fit=crop"
            alt="A table filled with colourful Pakistani dishes to share"
            fill
            priority
            sizes="(max-width: 1024px) 100vw, 48vw"
            className="object-cover"
          />
          <div className="absolute inset-x-4 bottom-4 rounded-2xl border border-white/70 bg-white/90 p-4 shadow-lg backdrop-blur-md sm:inset-x-6 sm:bottom-6 sm:p-5">
            <p className="esr-eyebrow">Good food. Great company.</p>
            <p className="esr-serif mt-1 text-2xl font-bold sm:text-3xl">More flavour. More value.</p>
          </div>
        </div>
      </section>

      {(nearbyFeatured.length > 0 || nearbyBumper.length > 0) && (
        <DealStripCarousel
          featured={nearbyFeatured}
          bumper={nearbyBumper}
          onOpen={(offer) => {
            if (offer.restaurants?.id) openRestaurantById(offer.restaurants.id)
          }}
        />
      )}

      {activeCategory !== 'saved' && (
        <>
          <div ref={searchBoxRef} className="relative flex min-w-0 items-center gap-0 rounded-2xl border border-[var(--border)] bg-white p-1.5 transition-colors focus-within:border-[var(--crimson)]">
            <div className="relative min-w-0 flex-1">
              <label htmlFor="restaurant-search" className="sr-only">
                Search restaurants, dishes, or cuisine
              </label>
              <input
                id="restaurant-search"
                type="search"
                role="combobox"
                aria-autocomplete="list"
                aria-expanded={suggestionsOpen && searchInput.trim().length >= 1}
                aria-controls="restaurant-search-suggestions"
                aria-activedescendant={activeSuggestionIndex >= 0 ? `restaurant-suggestion-${activeSuggestionIndex}` : undefined}
                value={searchInput}
                onFocus={() => {
                  if (searchInput.trim().length >= 1) {
                    setSuggestionsOpen(true)
                    if (currentSuggestions.length) setActiveSuggestionIndex(0)
                  }
                }}
                onBlur={() => {
                  setSuggestionsOpen(false)
                  setActiveSuggestionIndex(-1)
                }}
                onChange={(e) => {
                  setSearchInput(e.target.value)
                  setSuggestionsOpen(e.target.value.trim().length >= 1)
                  if (e.target.value.trim().length < 1) {
                    setSuggestions([])
                    setSuggestionsKey('')
                    setSuggestionsError(null)
                    setSuggestionsLoading(false)
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown' && currentSuggestions.length) {
                    event.preventDefault()
                    setSuggestionsOpen(true)
                    setActiveSuggestionIndex((index) => Math.min(index + 1, currentSuggestions.length - 1))
                  } else if (event.key === 'ArrowUp' && currentSuggestions.length) {
                    event.preventDefault()
                    setActiveSuggestionIndex((index) => Math.max(index - 1, 0))
                  } else if (event.key === 'Enter' && suggestionsOpen && activeSuggestionIndex >= 0) {
                    event.preventDefault()
                    chooseSuggestion(currentSuggestions[activeSuggestionIndex])
                  } else if (event.key === 'Escape') {
                    setSuggestionsOpen(false)
                    setActiveSuggestionIndex(-1)
                  }
                }}
                placeholder="Search restaurants or dishes (e.g. biryani, kababjees)"
                className={`min-h-12 w-full border-0 bg-transparent px-3.5 py-2.5 text-base font-normal text-[var(--foreground)] placeholder:text-[var(--muted)] focus:outline-none focus-visible:!outline-none focus-visible:ring-0 ${suggestionsOpen && searchInput.trim().length >= 1 ? 'rounded-t-xl rounded-b-none' : 'rounded-xl'}`}
              />
              {suggestionsOpen && searchInput.trim().length >= 1 && (
                <ul id="restaurant-search-suggestions" role="listbox" aria-label="Search suggestions" className="absolute left-0 top-[calc(100%-6px)] z-50 w-full overflow-hidden rounded-b-xl border border-[var(--border)] bg-white shadow-lg">
                  {currentSuggestionsLoading && <li role="status" aria-label="Searching" className="h-0.5 w-full animate-pulse bg-[var(--crimson)]" />}
                  {!currentSuggestionsLoading && suggestionsError ? (
                    <li role="status" className="flex min-h-11 items-center px-3.5 text-sm text-[var(--muted)]">{suggestionsError}</li>
                  ) : !currentSuggestionsLoading && currentSuggestions.length === 0 ? (
                    <li role="status" className="flex min-h-11 items-center px-3.5 text-sm text-[var(--muted)]">No matches for &apos;{searchInput.trim()}&apos;</li>
                  ) : currentSuggestions.map((suggestion, index) => {
                    const SuggestionIcon = suggestion.kind === 'restaurant' ? Store : suggestion.kind === 'category' ? Tag : SearchIcon
                    const nameParts = suggestionTextParts(suggestion.name, searchInput)
                    return (
                      <li key={suggestion.id} id={`restaurant-suggestion-${index}`} role="option" aria-selected={activeSuggestionIndex === index}>
                        <button type="button" onMouseDown={(event) => { event.preventDefault(); chooseSuggestion(suggestion) }} className={`flex min-h-11 w-full items-center gap-3 px-3.5 text-left text-sm transition-colors ${activeSuggestionIndex === index ? 'bg-[var(--surface-muted)]' : 'hover:bg-[var(--surface-muted)]'}`}>
                          <SuggestionIcon aria-hidden="true" size={16} className="shrink-0 text-[var(--muted)]" />
                          <span className="min-w-0 flex-1 truncate text-[var(--plum)]">
                            {nameParts.map((part, partIndex) => part.bold
                              ? <strong key={partIndex} className="font-semibold">{part.text}</strong>
                              : <span key={partIndex} className="font-normal">{part.text}</span>)}
                          </span>
                          <span className="max-w-[42%] shrink-0 truncate text-xs text-[var(--muted)]">{suggestion.subtitle}</span>
                        </button>
                      </li>
                    )
                  })}
                  {!currentSuggestionsLoading && !suggestionsError && (
                    <li role="option" aria-selected="false">
                      <button type="button" onMouseDown={(event) => {
                        event.preventDefault()
                        const query = searchInput.trim().replace(/\s+/g, ' ')
                        setSuggestionsOpen(false)
                        setActiveSuggestionIndex(-1)
                        setSearchInput(query)
                        setDebouncedQuery(query)
                      }} className="flex min-h-11 w-full items-center border-t border-[var(--border)] px-3.5 text-left text-sm text-[var(--muted)] hover:bg-[var(--surface-muted)]">
                        See all results for &apos;{searchInput.trim()}&apos;
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </div>
            <div className="relative w-30 shrink-0 border-l border-[var(--border)] pl-1 sm:w-44 sm:pl-2">
              <label htmlFor="restaurant-city" className="sr-only">
                Choose a city
              </label>
              <select
                id="restaurant-city"
                value={selectedCity}
                onChange={(event) => setSelectedCity(event.target.value)}
                className="min-h-12 w-full rounded-xl border-0 bg-transparent px-2.5 py-2.5 text-sm font-medium text-[var(--foreground)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)] sm:px-3.5 sm:text-base"
              >
                <option value="">Near me</option>
                {CITIES.map((city) => (
                  <option key={city.slug} value={city.slug}>
                    {city.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="mt-2 text-sm text-[var(--muted)]" aria-live="polite">
            {selectedCity
              ? `Showing restaurants in ${selectedCityName}.`
              : location
                ? locationError || (locationStatus === 'locating'
                  ? 'Updating your live location…'
                  : location.accuracy != null && location.accuracy > 300
                    ? `Approximate browser location (±${Math.round(location.accuracy)} m) · showing restaurants within ${WEBSITE_NEARBY_RADIUS_M} m of reported point`
                    : `Using your live location · showing restaurants within ${WEBSITE_NEARBY_RADIUS_M} m`)
                : 'Allow location access or choose a city to find restaurants.'}
          </p>

          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by food category">
            <button
              type="button"
              aria-pressed={selectedCategory === ''}
              onClick={() => setSelectedCategory('')}
              className={`esr-chip ${selectedCategory === '' ? 'border-[var(--plum)] bg-[var(--plum)] text-white' : ''}`}
            >
              All
            </button>
            {CATEGORIES.map((category) => (
              <button
                key={category.slug}
                type="button"
                aria-pressed={selectedCategory === category.slug}
                onClick={() => setSelectedCategory(category.slug)}
                className={`esr-chip ${selectedCategory === category.slug ? 'border-[var(--plum)] bg-[var(--plum)] text-white' : ''}`}
              >
                {category.label}
              </button>
            ))}
          </div>
        </>
      )}

      {activeCategory === 'saved' ? (
        <section className="pt-2">
          <div className="mb-5">
            <p className="esr-eyebrow">Your shortlist</p>
            <h2 className="esr-serif mt-2 text-3xl font-normal sm:text-4xl">Saved</h2>
          </div>
          {savedOffersList.length === 0 ? (
            <div aria-live="polite" className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 py-16 text-center">
              <div className="mb-3 text-5xl" aria-hidden="true">🍽️</div>
              <p className="font-semibold text-[var(--plum)]">You have not saved any offers yet.</p>
            </div>
          ) : (
            <div className="grid auto-rows-fr grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
              {savedOffersList.map((offer) => (
                <OfferCard
                  key={offer.id}
                  offer={offer}
                  discountPct={discountPct(offer)}
                  isSaved={savedOfferIds.has(offer.id)}
                  onToggleSave={(e) => handleToggleSave(e, offer)}
                  onOpen={(event) => {
                    if (offer.restaurants?.id) openRestaurantById(offer.restaurants.id, event.currentTarget)
                  }}
                />
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="pt-2">
          <div className="mb-5">
            <p className="esr-eyebrow">{selectedCity ? `Restaurants in ${selectedCityName}` : 'Nearby restaurants'}</p>
            <h2 className="esr-serif mt-2 text-3xl font-normal sm:text-4xl">
              {selectedCity ? `Restaurants in ${selectedCityName}` : `Restaurants within ${WEBSITE_NEARBY_RADIUS_M} m`}
            </h2>
            <span aria-live="polite" aria-atomic="true" className="sr-only">
              {searchResults.length} restaurants shown
            </span>
            {!searchLoading && !searchError && (
              <span aria-hidden="true" className="mt-3 inline-flex rounded-full bg-[var(--surface-muted)] px-3 py-1 text-sm font-medium text-[var(--plum)]">
                {searchResults.length} {searchResults.length === 1 ? 'restaurant' : 'restaurants'}
              </span>
            )}
          </div>

          {catalogAvailable === false && (
            <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              ESR&apos;s restaurant catalog is unavailable, so these are Foursquare results only. Some nearby restaurants may be missing.
            </p>
          )}

          {searchLoading ? (
            <PageLoader label={selectedCity ? `Finding restaurants in ${selectedCityName}…` : 'Finding restaurants near you…'} />
          ) : !selectedCity && !location && locationStatus === 'locating' ? (
            <PageLoader label="Requesting your location…" />
          ) : !selectedCity && !location ? (
            <div role="alert" className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center">
              <p className="font-semibold text-[var(--plum)]">
                {locationError || 'Your location is needed to search nearby restaurants.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setLocationStatus('locating')
                  setLocationError(null)
                  setLocationAttempt((attempt) => attempt + 1)
                }}
                className="esr-primary-button mt-4 inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm"
              >
                <RefreshCw aria-hidden="true" size={16} />
                Enable location
              </button>
            </div>
          ) : searchError && searchResults.length === 0 ? (
            <div role="alert" className="rounded-3xl border border-[var(--border)] bg-white p-8 text-center">
              <p className="font-semibold text-[var(--plum)]">{searchError}</p>
              <button
                type="button"
                onClick={() => setRetryTrigger((n) => n + 1)}
                className="esr-primary-button mt-4 inline-flex min-h-11 items-center gap-2 px-5 py-2.5 text-sm"
              >
                <RefreshCw aria-hidden="true" size={16} />
                Try again
              </button>
            </div>
          ) : searchResults.length === 0 ? (
            <div aria-live="polite" className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 py-16 text-center">
              <div className="mb-3 text-5xl" aria-hidden="true">🍽️</div>
              <p className="font-semibold text-[var(--plum)]">No restaurants found in this area</p>
              {(selectedCategory || debouncedQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory('')
                    setSearchInput('')
                    setDebouncedQuery('')
                  }}
                  className="esr-primary-button mt-4 px-5 py-2.5 text-sm"
                >
                  Reset filters
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="grid auto-rows-fr grid-cols-1 gap-7 sm:grid-cols-2 lg:grid-cols-3">
                {searchResults.map((result) => {
                  const mappedRestaurant = searchResultToRestaurant(result, selectedCityName)
                  const mappedOffer = searchResultToOffer(result, mappedRestaurant)
                  const targetId = mappedRestaurant.id
                  return (
                    <OfferCard
                      key={result.id}
                      offer={mappedOffer}
                      restaurant={mappedRestaurant}
                      discountPct={mappedOffer ? discountPct(mappedOffer) : 0}
                      isSaved={mappedOffer ? savedOfferIds.has(mappedOffer.id) : false}
                      showOfferDetails={Boolean(result.offer)}
                      distanceM={result.distanceM}
                      onToggleSave={mappedOffer ? (e) => void handleToggleSave(e, mappedOffer) : undefined}
                      onOpen={(event) => {
                        if (mappedOffer) {
                          try {
                            sessionStorage.setItem(
                              `${SEARCH_SNAPSHOT_PREFIX}${targetId}`,
                              JSON.stringify(mappedOffer)
                            )
                          } catch {
                            // ignore storage quota failures
                          }
                        }
                        setLoadedDetail({
                          id: targetId,
                          restaurant: mappedRestaurant,
                          offers: mappedOffer ? [mappedOffer] : [],
                          needsEnrichment: Boolean(result.restaurantId),
                        })
                        openRestaurantById(targetId, event.currentTarget)
                      }}
                    />
                  )
                })}
              </div>

              {searchError && (
                <div role="alert" className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-white p-4">
                  <p className="text-sm font-semibold text-[var(--plum)]">{searchError}</p>
                  <button
                    type="button"
                    onClick={() => void handleLoadMore()}
                    className="esr-primary-button inline-flex min-h-10 items-center gap-2 px-4 text-sm"
                  >
                    <RefreshCw aria-hidden="true" size={15} />
                    Retry
                  </button>
                </div>
              )}

              {nextPageToken !== null && (
                <div className="mt-8 flex justify-center">
                  {loadingMore ? (
                    <InlineLoader label="Loading more restaurants…" />
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleLoadMore()}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--border)] bg-white px-6 py-2.5 text-sm font-semibold text-[var(--plum)] transition-colors hover:bg-[var(--surface-soft)]"
                    >
                      Load more
                    </button>
                  )}
                </div>
              )}

              {attribution && (
                <p className="mt-6 text-center text-sm text-[var(--muted)]">{attribution}</p>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}

function DealStripCarousel({
  featured,
  bumper,
  onOpen,
}: {
  featured: OfferWithRestaurant[]
  bumper: OfferWithRestaurant[]
  onOpen: (offer: OfferWithRestaurant) => void
}) {
  const items = [
    ...featured.map((offer) => ({ offer, kind: 'featured' as const })),
    ...bumper.map((offer) => ({ offer, kind: 'bumper' as const })),
  ]
  if (items.length === 0) return null

  const loop = items.length < 6 ? [...items, ...items, ...items, ...items] : [...items, ...items]
  const durationSec = Math.max(22, loop.length * 2.8)

  return (
    <div className="relative overflow-hidden">
      <div
        className="flex w-max flex-nowrap gap-3 animate-esr-marquee"
        style={{ animationDuration: `${durationSec}s` }}
      >
        {loop.map((item, index) => {
          const isBumper = item.kind === 'bumper'
          return (
            <button
              key={`${item.kind}-${item.offer.id}-${index}`}
              type="button"
              onClick={() => onOpen(item.offer)}
              className={`flex w-[220px] shrink-0 flex-col rounded-2xl border p-3 text-left shadow-xs transition-shadow hover:shadow-md ${
                isBumper
                  ? 'border-amber-200 bg-amber-50'
                  : 'border-[var(--border)] bg-white'
              }`}
            >
              <p className={`text-xs font-semibold uppercase ${isBumper ? 'text-amber-800' : 'text-[var(--crimson)]'}`}>
                {isBumper ? 'Bumper deal' : 'Featured'}
              </p>
              <p className="mt-1 line-clamp-2 text-sm font-bold text-gray-900">{item.offer.name}</p>
              <p className="text-xs text-gray-500">{item.offer.restaurants?.name}</p>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function OfferCard({
  offer,
  restaurant: restaurantProp,
  discountPct: pct,
  isSaved,
  showOfferDetails = true,
  distanceM,
  onToggleSave,
  onOpen,
}: {
  offer: OfferWithRestaurant | null
  restaurant?: RestaurantRecord | null
  discountPct: number
  isSaved?: boolean
  showOfferDetails?: boolean
  distanceM?: number | null
  onToggleSave?: (e: React.MouseEvent) => void
  onOpen: (event: React.MouseEvent<HTMLAnchorElement>) => void
}) {
  const restaurant = offer?.restaurants || restaurantProp
  const restaurantName = restaurant?.name || offer?.name || 'Restaurant'
  const assignedImage =
    restaurant?.cover_url ||
    restaurant?.logo_url ||
    offer?.image_url ||
    restaurantPhotoUrl({ ...restaurant, name: restaurantName, category: restaurant?.categories?.name })

  const cuisine = restaurant?.categories?.name || ''
  const rawAddress = restaurant?.address || ''
  const rawCity = restaurant?.city || ''
  const areaCity = restaurant?.area
    ? [restaurant.area, rawCity].filter(Boolean).join(' · ')
    : ''
  const placeLabel = rawAddress || rawCity
  const locationLine = [cuisine, placeLabel].filter(Boolean).join(' · ')

  return (
    <article className="esr-restaurant-card group relative flex h-full flex-col overflow-hidden rounded-[19px] border border-[var(--border)] bg-white">
      <a
        href={`#restaurant/${encodeURIComponent(restaurant?.id || offer?.restaurant_id || '')}`}
        aria-label={`Explore ${restaurantName}`}
        onClick={(event) => {
          event.preventDefault()
          onOpen(event)
        }}
        className="flex h-full flex-col rounded-[18px] text-left text-inherit focus-visible:outline focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-[var(--crimson)]"
      >
        <div className="relative aspect-[11/6] w-full shrink-0 bg-[var(--surface-muted)]">
          {assignedImage ? (
            <Image
              src={assignedImage}
              alt={`Food at ${restaurantName}`}
              fill
              sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 360px"
              unoptimized
              className="object-cover"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-5 text-center text-[var(--muted)]">
              <UtensilsCrossed aria-hidden="true" size={34} strokeWidth={1.6} />
              <span className="esr-serif text-2xl text-[var(--plum)]">{restaurantName}</span>
            </div>
          )}
          {showOfferDetails && offer && (
            <span className="absolute bottom-3 left-3 rounded-full bg-[var(--surface-muted)] px-3 py-2 text-xs font-semibold tracking-wide text-[var(--plum)]">
              {pct}% OFF · DINE-IN
            </span>
          )}
        </div>
        <div className="flex flex-1 flex-col px-5 pb-4 pt-4">
          <h3 className="esr-serif text-2xl font-normal leading-snug">{restaurantName}</h3>
          <p className="mt-1 line-clamp-2 min-h-6 text-sm leading-6 text-[var(--muted)]">{locationLine}</p>
          {areaCity && <p className="text-sm leading-6 text-[var(--muted)]">{areaCity}</p>}
          {typeof distanceM === 'number' && restaurant?.lat != null && restaurant.lng != null && (
            <p className="mt-1 text-sm font-medium text-[var(--plum)]">
              {distanceM} m away
            </p>
          )}
          <div className="mt-auto flex min-h-14 items-center justify-between gap-3 border-t border-dashed border-[var(--border)] pt-3">
            {showOfferDetails && offer && (
              <span className="text-sm font-semibold text-[var(--crimson)]">
                Approx. PKR {offer.discounted_price.toLocaleString('en-US')} / person
              </span>
            )}
            <span className="shrink-0 whitespace-nowrap text-sm font-semibold text-[var(--crimson)]">
              Explore ↗
            </span>
          </div>
        </div>
      </a>
      {offer && <button
        type="button"
        aria-label={`Save ${restaurantName}`}
        aria-pressed={Boolean(isSaved)}
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onToggleSave?.(event)
        }}
        className="absolute right-3 top-3 z-10 inline-flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border)] bg-white text-[var(--plum)] shadow-sm transition-colors hover:bg-[var(--surface-muted)]"
      >
        <Heart aria-hidden="true" size={19} className={isSaved ? 'fill-[var(--crimson)] text-[var(--crimson)]' : ''} />
      </button>}
    </article>
  )
}
