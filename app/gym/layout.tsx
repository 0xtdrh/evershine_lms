import { AuthI18n } from '@/components/auth/AuthI18n'
import type { Metadata } from 'next'

// NV22 (22/12): /gym had no language provider — it always showed English and React threw a hydration error (#418)
// because the server had rendered the Arabic text. Arabic by default + the language button, like the sign-in pages.
export const metadata: Metadata = { title: { absolute: 'جيم المخ · TechNova' } }

export default function GymLayout({ children }: { children: React.ReactNode }) {
  return <AuthI18n>{children}</AuthI18n>
}
