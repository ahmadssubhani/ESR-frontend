import RestaurantWorkspaceForm from '@/components/workspace/RestaurantWorkspaceForm'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'

export default async function NewRestaurantPage() {
  const ctx = await getAdminWorkspaceContext()
  return (
    <RestaurantWorkspaceForm
      restaurant={null}
      headingEyebrow="YOUR PARTNER NETWORK"
      headingTitle="Add restaurant"
      previewMode={ctx.mode === 'preview'}
    />
  )
}
