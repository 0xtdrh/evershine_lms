import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'عرض سعر · TechNova · Price offer', robots: { index: false, follow: false } }

export default function QuoteLayout({ children }: { children: React.ReactNode }) {
  return children
}
