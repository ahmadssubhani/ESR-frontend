import { notFound } from 'next/navigation'
import Link from 'next/link'
import { WorkspaceHeading } from '@/components/workspace/WorkspaceUI'
import { getAdminWorkspaceContext } from '@/lib/workspace-auth'
import { PREVIEW_RESTAURANTS } from '@/lib/workspace-preview'

export default async function ViewRestaurantPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const ctx = await getAdminWorkspaceContext()

  let restaurant: {
    name: string
    city: string | null
    area: string | null
    address: string | null
    category_names: string[] | null
    phone_number: string | null
    email: string | null
    average_spend: number | null
    opening_hours: string | null
    amenities: string[] | null
    description: string | null
    is_active: boolean
    image_url: string | null
  } | null = null
  let images: { image_url: string }[] = []

  if (ctx.mode === 'preview') {
    restaurant = PREVIEW_RESTAURANTS.find((item) => item.id === id) || null
    if (restaurant?.image_url) images = [{ image_url: restaurant.image_url }]
  } else {
    const [restRes, imgRes] = await Promise.all([
      ctx.supabase
        .from('restaurants')
        .select('name, city, area, address, category_names, phone_number, email, average_spend, opening_hours, amenities, description, is_active, image_url')
        .eq('id', id)
        .single(),
      ctx.supabase.from('restaurant_images').select('image_url').eq('restaurant_id', id).order('sort_order'),
    ])
    restaurant = restRes.data
    images = imgRes.data || []
  }

  if (!restaurant) notFound()

  const imageList = (images.length ? images.map((image) => image.image_url) : [restaurant.image_url]).filter(
    (url): url is string => Boolean(url)
  )

  return (
    <div>
      <WorkspaceHeading eyebrow="YOUR PARTNER NETWORK" title={restaurant.name} />
      <article className="rounded-[20px] border border-[var(--border)] bg-white p-5 sm:p-7">
        <dl className="grid gap-5 sm:grid-cols-2">
          {[
            ['City / Area', [restaurant.city, restaurant.area].filter(Boolean).join(' / ')],
            ['Categories', restaurant.category_names?.join(', ')],
            ['Full street address', restaurant.address],
            ['Restaurant phone', restaurant.phone_number],
            ['Contact email', restaurant.email],
            ['Average spend per person', restaurant.average_spend ? `PKR ${Number(restaurant.average_spend).toLocaleString('en-PK')}` : null],
            ['Opening hours (PKT)', restaurant.opening_hours],
            ['Status', restaurant.is_active ? 'Active' : 'Paused'],
            ['Amenities', restaurant.amenities?.join(', ')],
          ].map(([label, value]) => (
            <div key={String(label)}>
              <dt className="text-sm font-semibold text-[var(--muted)]">{label}</dt>
              <dd className="mt-1 text-base text-[var(--plum)]">{value || '—'}</dd>
            </div>
          ))}
          <div className="sm:col-span-2">
            <dt className="text-sm font-semibold text-[var(--muted)]">Description</dt>
            <dd className="mt-1 whitespace-pre-wrap text-base text-[var(--plum)]">{restaurant.description || '—'}</dd>
          </div>
        </dl>
        {imageList.length > 0 && (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {imageList.map((url, index) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={url} src={url} alt={index === 0 ? 'Restaurant cover' : `Restaurant image ${index + 1}`} className="h-32 w-full rounded-xl object-cover" />
            ))}
          </div>
        )}
        <Link href={`/admin/restaurants/${id}`} className="mt-6 inline-flex min-h-11 items-center rounded-[10px] bg-[var(--crimson)] px-4 text-sm font-bold text-white hover:bg-[var(--crimson-hover)]">
          Edit restaurant
        </Link>
      </article>
    </div>
  )
}
