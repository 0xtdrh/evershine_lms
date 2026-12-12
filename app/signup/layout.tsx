import { AuthI18n } from '@/components/auth/AuthI18n'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'اعمل حساب العيلة · Create a family account', robots: { index: false, follow: false } }

export default function SignupLayout({ children }: { children: React.ReactNode }) {
  return <AuthI18n>{children}</AuthI18n>
}
