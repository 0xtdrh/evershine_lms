import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'A gift course · TechNova', description: 'A free gift course to try TechNova at home' }

export default function GiftLayout({ children }: { children: React.ReactNode }) {
  return children
}
