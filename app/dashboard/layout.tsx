import type { Metadata } from 'next'
import DashboardLayoutClient from './layout-client'
import { auth } from '@/lib/auth'
import { myPermissions, type MyPermissions } from '@/lib/me/permissions'
import { PageSeed } from '@/components/layout/PageSeed'

export const metadata: Metadata = {
  // S867 (12/12): the first title before the page sets its own was English «Dashboard | TechNova Management»
  title: { absolute: 'TechNova' },
  robots: {
    index: false,
    follow: false,
  },
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  // S331: permissions travel with the page (never blocks it: any failure = the screens ask as before)
  let role: string | null = null
  let perms: MyPermissions | null = null
  try {
    const session = await auth()
    if (session?.user) {
      role = session.user.role
      perms = await myPermissions(session.user)
    }
  } catch {
    /* the client asks /api/me/permissions as before */
  }
  return (
    <>
      <PageSeed role={role} perms={perms} />
      <DashboardLayoutClient>{children}</DashboardLayoutClient>
    </>
  )
}
