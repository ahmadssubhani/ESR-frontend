import Image from 'next/image'
import Link from 'next/link'
import { BadgeCheck, MapPin } from 'lucide-react'
import { Avatar } from '@/components/ui/avatar'
import type { FeedPost } from '@/components/user/feed/types'

function formatDate(iso?: string) {
  if (!iso) return 'Recently'
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? 'Recently'
    : date.toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi', month: 'short', day: 'numeric', year: 'numeric' })
}

/** One review in the feed: who, where, rating, photo and text. No likes or comments. */
export default function FeedPostCard({ post }: { post: FeedPost }) {
  return (
    <article className="overflow-hidden rounded-3xl border border-[var(--border)] bg-white shadow-sm">
      <div className="flex items-center justify-between gap-3 p-4 pb-3">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar name={post.userName} src={post.userAvatar} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-base font-bold text-[var(--plum)]">{post.userName}</p>
              {post.verified && <BadgeCheck size={14} className="shrink-0 text-[var(--crimson)]" aria-label="Verified review" />}
            </div>
            <p className="flex items-center gap-1 truncate text-sm text-[var(--muted)]">
              <MapPin aria-hidden="true" size={11} className="shrink-0" />
              {post.restaurantId ? (
                <Link href={`/restaurants/${post.restaurantId}`} className="truncate hover:text-[var(--crimson)] hover:underline">{post.restaurantName}</Link>
              ) : post.restaurantName}
              {post.offerName ? ` · ${post.offerName}` : ''}
            </p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          {!post.image && (
            <span role="img" aria-label={`Rated ${post.rating.toFixed(1)} out of 5`} className="text-sm font-bold text-[var(--plum)]">
              <span aria-hidden="true" className="text-[var(--crimson)]">★ </span>{post.rating.toFixed(1)}
            </span>
          )}
          <p className="text-sm text-[var(--muted)]">{formatDate(post.createdAt)}</p>
        </div>
      </div>

      {post.image && (
        <div className="relative aspect-[16/10] max-h-[28rem] overflow-hidden bg-[var(--surface-muted)]">
          <Image src={post.image} alt={`Meal shared at ${post.restaurantName}`} fill sizes="(max-width: 768px) 100vw, 600px" className="h-full w-full object-cover" />
          <span role="img" aria-label={`Rated ${post.rating.toFixed(1)} out of 5`} className="absolute right-3 top-3 inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3 text-sm font-bold text-[var(--plum)] shadow-md">
            <span aria-hidden="true" className="text-[var(--crimson)]">★</span>
            <span aria-hidden="true">{post.rating.toFixed(1)}</span>
          </span>
        </div>
      )}

      <div className="space-y-3 p-4 pt-3">
        <p className="text-base leading-relaxed text-[var(--foreground)]">{post.text}</p>
        {post.restaurantId && (
          <div className="flex justify-end border-t border-[var(--border)] pt-1">
            <Link href={`/restaurants/${post.restaurantId}`} className="inline-flex min-h-11 items-center gap-1 rounded-lg px-2 text-sm font-bold text-[var(--crimson)] hover:underline">
              View restaurant <span aria-hidden="true">→</span>
            </Link>
          </div>
        )}
      </div>
    </article>
  )
}
