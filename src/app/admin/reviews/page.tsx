import WorkspaceReviews, { type WorkspaceReview } from '@/components/workspace/WorkspaceReviews'
import { WorkspaceHeading } from '@/components/workspace/WorkspaceUI'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_REVIEWS } from '@/lib/workspace-preview'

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

export default async function AdminReviewsPage() {
  const ctx = await getAdminWorkspaceContext()

  if (ctx.mode === 'preview') {
    return (
      <div>
        <WorkspaceHeading eyebrow="LISTEN TO YOUR DINERS" title="Reviews & responses" />
        <WorkspaceReviews reviews={PREVIEW_REVIEWS} admin previewMode />
      </div>
    )
  }

  const { data } = await ctx.supabase
    .from('reviews')
    .select('id, restaurant_id, comment, rating_overall, is_active, profiles(full_name), restaurants(name), review_responses(response)')
    .order('created_at', { ascending: false })
    .limit(500)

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
      <WorkspaceReviews reviews={reviews} admin />
    </div>
  )
}
