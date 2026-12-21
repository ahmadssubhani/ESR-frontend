'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { toast } from 'sonner'
import { InlineLoader } from '@/components/ui/loader'

type SavedRestaurant = {
  restaurant_id: string
  restaurants: { id: string; name: string; city: string | null; area: string | null; address: string | null; cover_url: string | null; categories: { name: string } | null } | null
}
type SavedOffer = {
  id: string
  offer_id: string
  offers: { id: string; name: string; discounted_price: number; original_price: number; image_url: string | null; restaurants: { name: string; categories: { name: string } | null } | null } | null
}
type SavedResponse = { restaurants: SavedRestaurant[]; offers: SavedOffer[] }

export default function FavouritesClient() {
  const [saved, setSaved] = useState<SavedResponse>({ restaurants: [], offers: [] })
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<'restaurants' | 'offers'>('restaurants')

  useEffect(() => {
    let active = true
    fetch('/api/saved')
      .then(async (response) => {
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || 'Could not load saved items.')
        if (active) setSaved(data as SavedResponse)
      })
      .catch((error: unknown) => toast.error(error instanceof Error ? error.message : 'Could not load saved items.'))
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  async function removeRestaurant(restaurantId: string) {
    const response = await fetch(`/api/restaurants/${encodeURIComponent(restaurantId)}/follow`, { method: 'DELETE' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) return toast.error(data.error || 'Could not remove restaurant.')
    setSaved((current) => ({ ...current, restaurants: current.restaurants.filter((row) => row.restaurant_id !== restaurantId) }))
    toast.success('Restaurant removed from saved')
  }

  async function removeOffer(offerId: string) {
    const response = await fetch(`/api/wishlist/${encodeURIComponent(offerId)}`, { method: 'DELETE' })
    const data = await response.json().catch(() => ({}))
    if (!response.ok) return toast.error(data.error || 'Could not remove offer.')
    setSaved((current) => ({ ...current, offers: current.offers.filter((row) => row.offer_id !== offerId) }))
    toast.success('Offer removed from saved')
  }

  if (loading) return <InlineLoader label="Loading saved items…" />

  return (
    <section className="space-y-6">
      <header>
        <p className="esr-eyebrow">Your shortlist</p>
        <h1 className="esr-serif mt-2 text-3xl font-normal sm:text-4xl">Saved</h1>
      </header>
      <div className="flex gap-2 border-b border-[var(--border)]" role="tablist" aria-label="Saved item types">
        <button role="tab" aria-selected={tab === 'restaurants'} onClick={() => setTab('restaurants')} className="min-h-11 border-b-2 px-4 text-sm font-semibold aria-selected:border-[var(--crimson)] aria-selected:text-[var(--crimson)]">Restaurants ({saved.restaurants.length})</button>
        <button role="tab" aria-selected={tab === 'offers'} onClick={() => setTab('offers')} className="min-h-11 border-b-2 px-4 text-sm font-semibold aria-selected:border-[var(--crimson)] aria-selected:text-[var(--crimson)]">Offers ({saved.offers.length})</button>
      </div>
      {tab === 'restaurants' ? saved.restaurants.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 py-16 text-center text-[var(--muted)]">You have not saved any restaurants yet.</div>
      ) : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{saved.restaurants.map((row) => row.restaurants && (
        <article key={row.restaurant_id} className="esr-card p-5">
          <Link href={`/user/offers#restaurant/${encodeURIComponent(row.restaurant_id)}`} className="font-semibold text-[var(--plum)] hover:text-[var(--crimson)]">{row.restaurants.name}</Link>
          <p className="mt-1 text-sm text-[var(--muted)]">{[row.restaurants.area, row.restaurants.city, row.restaurants.categories?.name].filter(Boolean).join(' · ') || row.restaurants.address}</p>
          <button type="button" onClick={() => void removeRestaurant(row.restaurant_id)} className="mt-4 min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm">Remove</button>
        </article>
      ))}</div> : saved.offers.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-[var(--border)] bg-white/70 py-16 text-center text-[var(--muted)]">You have not saved any offers yet.</div>
      ) : <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{saved.offers.map((row) => row.offers && (
        <article key={row.id} className="esr-card p-5">
          <p className="text-xs text-[var(--muted)]">{row.offers.restaurants?.name} · {row.offers.restaurants?.categories?.name}</p>
          <h2 className="mt-2 font-semibold text-[var(--plum)]">{row.offers.name}</h2>
          <p className="mt-2 text-sm text-[var(--crimson)]">PKR {row.offers.discounted_price.toLocaleString()} {row.offers.original_price > 0 && <s className="ml-2 text-[var(--muted)]">PKR {row.offers.original_price.toLocaleString()}</s>}</p>
          <div className="mt-4 flex items-center gap-3"><Link href={`/user/offers/${row.offers.id}`} className="min-h-10 rounded-lg bg-[var(--plum)] px-3 py-2 text-sm font-semibold text-white">View offer</Link><button type="button" onClick={() => void removeOffer(row.offer_id)} className="min-h-10 rounded-lg border border-[var(--border)] px-3 text-sm">Remove</button></div>
        </article>
      ))}</div>}
    </section>
  )
}
