import VerifyCodeClient from '@/components/restaurant/VerifyCodeClient'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'

export default async function VerifyCodePage() {
  await getRestaurantWorkspaceContext()
  return <VerifyCodeClient />
}
