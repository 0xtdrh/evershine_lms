import { I18nProvider } from '@/lib/i18n/client'

/** The live lesson (student with a code, projector) sits outside the dashboard: without this it was English, left to right (14/12). */
export default function LiveLayout({ children }: { children: React.ReactNode }) {
  return <I18nProvider>{children}</I18nProvider>
}
