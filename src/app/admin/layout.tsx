import { cookies } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import AdminSidebar from '@/components/admin/AdminSidebar'
import { WORKSPACE_PREVIEW_COOKIE } from '@/lib/workspace-preview'

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    const previewRole = (await cookies()).get(WORKSPACE_PREVIEW_COOKIE)?.value
    if (previewRole !== 'admin') redirect('/business')
  } else {
    const { data: profileData } = await supabase.from('profiles').select('role, full_name, status').eq('id', user.id).single()
    const profile = profileData as { role: string; full_name: string | null; status?: string } | null
    if (!profile || profile.role !== 'admin') redirect('/business')
  }

  return (
    <div className="mx-auto flex min-h-[70vh] w-full max-w-[1440px] flex-col gap-6 px-4 py-8 md:flex-row md:gap-8 md:px-6">
      <AdminSidebar />
      <main className="min-w-0 max-w-[1140px] flex-1">
        {children}
      </main>
    </div>
  )
}
