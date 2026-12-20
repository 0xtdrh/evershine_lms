import type { Metadata } from 'next'

// the address is a secret link: not for search engines, and never sent on to another site
export const metadata: Metadata = { title: { absolute: 'باسبور TechNova' }, robots: { index: false, follow: false }, referrer: 'same-origin' }

export default function GuestPassportLayout({ children }: { children: React.ReactNode }) {
  return children
}
