import type { Metadata } from 'next'

export const metadata: Metadata = { title: { absolute: 'تقرير الحصة التجريبية · TechNova' }, robots: { index: false, follow: false } }

export default function TrialLayout({ children }: { children: React.ReactNode }) {
  return children
}
