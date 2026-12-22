import RestaurantWorkspaceForm from '@/components/workspace/RestaurantWorkspaceForm'
import { WorkspaceError } from '@/components/workspace/WorkspaceUI'
import { getRestaurantWorkspaceContext } from '@/lib/workspace-auth'
import { CITIES } from '@/lib/cities'
import { cleanLabels } from '@/lib/restaurant-details'
import { listImages } from '@/lib/restaurant-images-server'

const RESTAURANT_FIELDS =
  'id, name, city, area, address, category_names, lat, lng, phone_number, email, website, average_spend, opening_hours, is_active, needs_review, amenities, description'

export default async function MyRestaurantPage() {
  const ctx = await getRestaurantWorkspaceContext()

  const [restaurantResult, imagesResult, categoriesResult] = await Promise.all([
    ctx.db.from('restaurants').select(RESTAURANT_FIELDS).eq('id', ctx.restaurantId).maybeSingle(),
    listImages(ctx.db, ctx.restaurantId),
    ctx.db.from('categories').select('name').order('name'),
  ])

  if (restaurantResult.error || imagesResult.error) {
    return <WorkspaceError title="My restaurant" message="Your restaurant details could not be loaded. Refresh the page to try again." />
  }
  if (!restaurantResult.data) {
    return <WorkspaceError title="My restaurant" message="The restaurant linked to your account no longer exists. Contact ESR support." />
  }

  // The categories table mixes "pakistani" and "Pakistani"; show each once, capitalised.
  const categoryOptions = cleanLabels(
    (categoriesResult.data || []).map(({ name }) => name.charAt(0).toUpperCase() + name.slice(1))
  )

  return (
    <RestaurantWorkspaceForm
      restaurant={restaurantResult.data}
      images={imagesResult.data}
      cityOptions={CITIES.map((city) => city.name)}
      categoryOptions={categoryOptions}
    />
  )
}
