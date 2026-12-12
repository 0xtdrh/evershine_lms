import { AuthI18n } from '@/components/auth/AuthI18n'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  // S869 (12/12): Arabic like the other public pages (was «Portal Login | TechNova Management»)
  title: { absolute: 'تسجيل الدخول · TechNova' },
  robots: {
    index: false,
    follow: false,
  },
}

export default function LoginLayout({ children }: { children: React.ReactNode }) {
  return <AuthI18n>{children}</AuthI18n>
}
