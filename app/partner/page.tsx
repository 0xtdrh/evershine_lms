/**
 * /partner — partners B1: the partner portal (one page, screens by the partner's way of working). A PARTNER account lands
 * here and can open nothing else (middleware); staff with partners:read may look with ?as=<partnerId> or ?as=demo:<COOP>.
 */
import { Suspense } from 'react'
import type { Metadata } from 'next'
import { I18nProvider } from '@/lib/i18n/client'
import { PortalShell } from '@/components/partner-portal/PortalShell'

export const metadata: Metadata = { title: 'بوابة الشركاء — TechNova', robots: { index: false, follow: false } }

export default function PartnerPortalPage() {
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><Suspense fallback={null}><PortalShell /></Suspense></I18nProvider>
}
