import { redirect } from 'next/navigation'

export default async function OfferNotificationRedirect({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  redirect(`/user/offers/${encodeURIComponent(id)}`)
}
