import WorkspaceReviews, { type WorkspaceReview } from '@/components/workspace/WorkspaceReviews'
import { WorkspaceError, WorkspaceHeading } from '@/components/workspace/WorkspaceUI'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

type ReviewData = {
  id: string
  restaurant_id: string
  comment: string | null
  rating_overall: number | null
  is_active: boolean
  profiles: { full_name: string | null } | null
  restaurants: { name: string } | null
  review_responses: { response: string } | null
}

export default async function RestaurantReviewsPage() {
  const ctx = await getRestaurantWorkspaceContext()

  const { data, error } = await ctx.db
    .from('reviews')
    .select('id, restaurant_id, comment, rating_overall, is_active, profiles!reviews_user_id_fkey(full_name), restaurants(name), review_responses(response)')
    .eq('restaurant_id', ctx.restaurantId)
    .order('created_at', { ascending: false })
    .limit(500)
  if (error) return <WorkspaceError eyebrow="LISTEN TO YOUR DINERS" title="Reviews & responses" message="Your reviews could not be loaded. Refresh the page to try again." />
  const reviews: WorkspaceReview[] = ((data || []) as unknown as ReviewData[]).map((review) => ({
    id: review.id,
    restaurant_id: review.restaurant_id,
    restaurant_name: review.restaurants?.name || 'Restaurant',
    reviewer: review.profiles?.full_name || 'Diner',
    rating: review.rating_overall,
    text: review.comment || '',
    response: review.review_responses?.response || null,
    active: review.is_active,
  }))
  return (
    <div>
      <WorkspaceHeading eyebrow="LISTEN TO YOUR DINERS" title="Reviews & responses" />
      <WorkspaceReviews reviews={reviews} />
    </div>
  )
}
