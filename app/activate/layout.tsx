import { AuthI18n } from '@/components/auth/AuthI18n'

/** Schools pack B piece 2: Arabic by default + language button, like the other family pages. */
export default function ActivateLayout({ children }: { children: React.ReactNode }) {
  return <AuthI18n>{children}</AuthI18n>
}
