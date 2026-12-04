import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import WorkspaceSidebar from '@/components/workspace/WorkspaceSidebar'
import { WORKSPACE_PREVIEW_COOKIE } from '@/lib/workspace-preview'

export default async function RestaurantLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const previewRole = (await cookies()).get(WORKSPACE_PREVIEW_COOKIE)?.value
    if (previewRole !== 'restaurant') redirect('/business')
  } else {
    const { data: profile } = await supabase
      .from('profiles')
      .select('role, restaurant_id, status')
      .eq('id', user.id)
      .single()
    if (profile?.role === 'admin') redirect('/admin/dashboard')
    if (!profile || profile.role !== 'restaurant' || !profile.restaurant_id) redirect('/business')
    if (profile.status === 'suspended') redirect('/business?error=suspended')
  }

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-[1440px] flex-col gap-6 px-4 py-8 md:flex-row md:gap-8 md:px-6">
      <WorkspaceSidebar workspace="restaurant" />
      <main className="min-w-0 max-w-[1140px] flex-1">{children}</main>
    </div>
  )
}
