import { AuthI18n } from '@/components/auth/AuthI18n'

// NV22 (22/12): the school-bag cards used L() with no language provider, so they always printed in English.
export default function ClassInvitesLayout({ children }: { children: React.ReactNode }) {
  return <AuthI18n>{children}</AuthI18n>
}
