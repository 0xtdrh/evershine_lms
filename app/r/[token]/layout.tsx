import type { Metadata } from 'next'

/** S2798: a private link — search engines and link previews get nothing about the child. */
export const metadata: Metadata = { title: 'TechNova', description: 'TechNova', robots: { index: false, follow: false }, referrer: 'no-referrer' }
export default function Layout({ children }: { children: React.ReactNode }) { return children }
