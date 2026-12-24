'use client'

import { useEffect } from 'react'
import RestaurantDetailView, { type MenuItem, type Review } from '@/components/user/RestaurantDetailView'
import { rememberRecentRestaurant } from '@/lib/recent-restaurants'

type Props = Omit<React.ComponentProps<typeof RestaurantDetailView>, 'initialMenu' | 'initialReviews'> & {
  menu: MenuItem[]
  reviews: Review[]
}

/** Public restaurant page: the same view diners get inside Discover. */
export default function PublicRestaurantClient({ menu, reviews, ...props }: Props) {
  const restaurantId = props.restaurant.id
  useEffect(() => {
    rememberRecentRestaurant(restaurantId)
  }, [restaurantId])
  return <RestaurantDetailView {...props} initialMenu={menu} initialReviews={reviews} />
}
