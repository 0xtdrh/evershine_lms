/** S2421 / S817 (owner 24/12): printable statement page of the partner portal (the API checks who asks). */
import type { Metadata } from 'next'
import { I18nProvider } from '@/lib/i18n/client'
import { StatementPrintPage } from '@/components/partner-portal/print-pages'

export const metadata: Metadata = { title: 'TechNova', robots: { index: false, follow: false } }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><StatementPrintPage id={id} /></I18nProvider>
}
