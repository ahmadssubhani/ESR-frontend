'use client'

import RestaurantDetailView, { type MenuItem, type Review } from '@/components/user/RestaurantDetailView'

type Props = Omit<React.ComponentProps<typeof RestaurantDetailView>, 'initialMenu' | 'initialReviews'> & {
  menu: MenuItem[]
  reviews: Review[]
}

/** Public restaurant page: the same view diners get inside Discover. */
export default function PublicRestaurantClient({ menu, reviews, ...props }: Props) {
  return <RestaurantDetailView {...props} initialMenu={menu} initialReviews={reviews} />
}
