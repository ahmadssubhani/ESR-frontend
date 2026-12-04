import VerifyCodeClient from '@/components/restaurant/VerifyCodeClient'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

export default async function VerifyCodePage() {
  const ctx = await getRestaurantWorkspaceContext()
  return <VerifyCodeClient previewMode={ctx.mode === 'preview'} />
}
