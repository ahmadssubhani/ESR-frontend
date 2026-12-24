'use client'

import * as Dialog from '@radix-ui/react-dialog'
import { useState, type FormEvent } from 'react'
import { ChevronDown, ImagePlus, X } from 'lucide-react'
import { toast } from 'sonner'
import { createClient } from '@/lib/supabase/client'
import { RATING_OPTIONS } from '@/lib/discounts'
import type { FeedPost, FeedRestaurant, FeedUser } from '@/components/user/feed/types'

interface Props {
  restaurants: FeedRestaurant[]
  currentUser: FeedUser
  onClose: () => void
  onPosted: (post: FeedPost) => void
}

const MIN_LENGTH = 10
const MAX_PHOTO_BYTES = 8 * 1024 * 1024

/** Write a review from the feed: restaurant, overall rating, text and an optional photo. */
export default function ReviewComposer({ restaurants, currentUser, onClose, onPosted }: Props) {
  const [restaurantId, setRestaurantId] = useState('')
  const [rating, setRating] = useState('')
  const [comment, setComment] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!restaurantId) return setError('Choose the restaurant you visited.')
    if (!rating) return setError('Choose an overall rating.')
    if (comment.trim().length < MIN_LENGTH) return setError('Write at least a sentence about your meal.')
    if (file && (!file.type.startsWith('image/') || file.size > MAX_PHOTO_BYTES)) return setError('Add a photo (JPG or PNG) up to 8 MB.')
    setLoading(true)
    setError('')
    try {
      let images: string[] = []
      if (file) {
        const supabase = createClient()
        const extension = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg'
        const path = `${currentUser.id}/${Date.now()}.${extension}`
        const { error: uploadError } = await supabase.storage.from('review-images').upload(path, file, { contentType: file.type || 'image/jpeg' })
        if (uploadError) throw new Error(`Could not upload the photo: ${uploadError.message}`)
        images = [supabase.storage.from('review-images').getPublicUrl(path).data.publicUrl]
      }

      const value = Number(rating)
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          restaurant_id: restaurantId,
          offer_id: null,
          comment: comment.trim(),
          rating_overall: value,
          rating_taste: value,
          rating_ambiance: value,
          rating_quality: value,
          rating_money_value: value,
          tags: [],
          images,
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (response.status === 401) {
        window.location.assign(`/auth/login?role=customer&next=${encodeURIComponent('/user/foodies-feed')}`)
        return
      }
      if (!response.ok) throw new Error(data.error || 'Could not post your review.')

      onPosted({
        id: data.id || crypto.randomUUID(),
        userId: currentUser.id,
        userName: currentUser.name,
        userAvatar: currentUser.avatar,
        restaurantId,
        restaurantName: restaurants.find((restaurant) => restaurant.id === restaurantId)?.name || 'Restaurant',
        rating: value,
        text: comment.trim(),
        image: images[0],
        verified: true,
        createdAt: data.created_at || new Date().toISOString(),
        likes: 0,
        likedByMe: false,
        commentCount: 0,
      })
      toast.success('Your review is on the feed')
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : 'Could not post your review.')
    } finally {
      setLoading(false)
    }
  }

  const field = 'h-12 w-full appearance-none rounded-xl border border-[var(--input-border)] bg-white px-4 pr-10 text-base text-[var(--plum)]'

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open && !loading) onClose() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-[var(--plum)]/55 backdrop-blur-sm" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[24px] border border-[var(--border)] bg-white p-5 shadow-2xl sm:p-7">
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="esr-eyebrow">Share your meal</p>
              <Dialog.Title className="esr-serif mt-2 text-3xl font-bold text-[var(--plum)]">Write a review</Dialog.Title>
            </div>
            <Dialog.Close asChild>
              <button type="button" aria-label="Close" disabled={loading} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#FBE9E5] text-[var(--plum)] disabled:opacity-60">
                <X aria-hidden="true" size={20} />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Description className="mt-2 text-sm text-[var(--muted)]">Your review appears on the feed and on the restaurant&apos;s page.</Dialog.Description>

          <form onSubmit={(event) => void submit(event)} className="mt-5 space-y-4" noValidate>
            <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
              Restaurant
              <span className="relative">
                <select value={restaurantId} onChange={(event) => setRestaurantId(event.target.value)} className={field}>
                  <option value="">{restaurants.length ? 'Choose a restaurant' : 'No restaurants yet'}</option>
                  {restaurants.map((restaurant) => (
                    <option key={restaurant.id} value={restaurant.id}>{restaurant.name}{restaurant.area ? ` · ${restaurant.area}` : ''}</option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </span>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
              Overall rating
              <span className="relative">
                <select value={rating} onChange={(event) => setRating(event.target.value)} className={field}>
                  <option value="">Select rating</option>
                  {RATING_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.value} · {option.label}</option>)}
                </select>
                <ChevronDown aria-hidden="true" size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2" />
              </span>
            </label>
            <label className="grid gap-1.5 text-sm font-semibold text-[var(--plum)]">
              Your review
              <textarea value={comment} onChange={(event) => setComment(event.target.value)} rows={4} maxLength={2000} placeholder="What did you order, and how was it?" className="rounded-xl border border-[var(--input-border)] p-3.5 text-base font-normal text-[var(--foreground)] placeholder:text-[var(--muted)]" />
            </label>
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[10px] border border-[var(--border)] px-4 text-sm font-semibold text-[var(--crimson)] focus-within:ring-2 focus-within:ring-[var(--crimson)]">
              <ImagePlus aria-hidden="true" size={18} />
              {file ? file.name : 'Add a photo (optional)'}
              <input type="file" accept="image/*" className="sr-only" onChange={(event) => setFile(event.target.files?.[0] || null)} />
            </label>
            {error && <p role="alert" className="rounded-xl bg-[#FBE9E5] px-4 py-3 text-sm font-semibold text-[var(--crimson)]">{error}</p>}
            <button type="submit" disabled={loading} className="min-h-12 w-full rounded-xl bg-[var(--crimson)] px-5 text-base font-bold text-white disabled:opacity-60">
              {loading ? 'Posting…' : 'Post review'}
            </button>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
