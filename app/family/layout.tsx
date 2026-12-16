import { AuthI18n } from '@/components/auth/AuthI18n'
import type { Metadata } from 'next'

export const metadata: Metadata = { title: { absolute: 'متابعة الأولاد · TechNova' }, robots: { index: false, follow: false } }

/** The family links (/family/join, /family/parent) follow the chosen language like sign-in / sign-up (were English only). */
export default function FamilyLayout({ children }: { children: React.ReactNode }) {
  return <AuthI18n>{children}</AuthI18n>
}
