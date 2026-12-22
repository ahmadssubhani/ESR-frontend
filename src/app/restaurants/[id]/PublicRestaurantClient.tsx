'use client'

import { useState } from 'react'
import RestaurantDetailView, { type MenuItem, type Review } from '@/components/user/RestaurantDetailView'

type Props = Omit<React.ComponentProps<typeof RestaurantDetailView>, 'claimedOfferIds' | 'reviewedRestaurantIds' | 'onClaimed' | 'onReviewed' | 'initialMenu' | 'initialReviews'> & {
  menu: MenuItem[]
  reviews: Review[]
  claimedOfferIds: string[]
}

/** Public restaurant page: the same view diners get inside Discover. */
export default function PublicRestaurantClient({ menu, reviews, claimedOfferIds, ...props }: Props) {
  const [claimed, setClaimed] = useState(() => new Set(claimedOfferIds))
  const [reviewed, setReviewed] = useState(() => new Set<string>())
  return (
    <RestaurantDetailView
      {...props}
      initialMenu={menu}
      initialReviews={reviews}
      claimedOfferIds={claimed}
      reviewedRestaurantIds={reviewed}
      onClaimed={(offerId) => setClaimed((current) => new Set(current).add(offerId))}
      onReviewed={(restaurantId) => setReviewed((current) => new Set(current).add(restaurantId))}
    />
  )
}
