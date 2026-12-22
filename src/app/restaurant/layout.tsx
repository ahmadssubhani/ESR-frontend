import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import WorkspaceSidebar from '@/components/workspace/WorkspaceSidebar'
import { isWorkspaceRole } from '@/lib/workspace-roles'

export default async function RestaurantLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login?role=restaurant')

  const { data: profile } = await supabase
    .from('profiles')
    .select('role, restaurant_id, status')
    .eq('id', user.id)
    .single()
  if (!profile || !isWorkspaceRole(profile.role) || !profile.restaurant_id) {
    redirect('/auth/login?role=restaurant')
  }
  if (profile.status === 'suspended') redirect('/auth/login?role=restaurant&error=suspended')

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-[1440px] flex-col gap-6 px-4 py-8 md:flex-row md:gap-8 md:px-6">
      <WorkspaceSidebar />
      <main className="min-w-0 max-w-[1140px] flex-1">{children}</main>
    </div>
  )
}
