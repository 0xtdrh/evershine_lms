/**
 * Certificates — small settings (owner 11/12), AppSetting `certificates.settings`. Pure `cleanCertSettings` (tests in
 * tests/certificates-batch6.test.ts) + read / save.
 *   - parentPrintMax (S715): how many times a family may print ONE certificate from the portal (more = ask the branch).
 *   - approvalRemindDays (S711): a certificate waiting for a manager's approval longer than this → reminder.
 *   - staffValidityMonths (S714): how long each kind of INSTRUCTOR certificate lasts (0 = forever).
 *   - staffRemindDays (S714): remind the branch manager this many days before an instructor certificate ends.
 *   - language (S890, owner 13/12): the language of a certificate that has no design of its own (a design has its own language).
 */
import { LANGS, type Lang } from './design'
import { getSetting, setSetting } from '@/lib/settings/app-settings'

export const STAFF_CERT_KINDS = ['QUALIFICATION', 'TRAINING', 'EXCELLENCE', 'SERVICE', 'ONBOARDING'] as const
export type StaffCertKind = (typeof STAFF_CERT_KINDS)[number]

export interface CertSettings {
  parentPrintMax: number
  approvalRemindDays: number
  staffValidityMonths: Record<StaffCertKind, number>
  staffRemindDays: number
  language: Lang
}

export const DEFAULT_CERT_SETTINGS: CertSettings = {
  parentPrintMax: 3,
  approvalRemindDays: 3,
  // a qualification is checked again every 2 years; the others never end
  staffValidityMonths: { QUALIFICATION: 24, TRAINING: 0, EXCELLENCE: 0, SERVICE: 0, ONBOARDING: 0 },
  staffRemindDays: 30,
  language: 'BOTH',
}

const KEY = 'certificates.settings'
const int = (v: unknown, min: number, max: number, dflt: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= min && n <= max ? n : dflt
}

export function cleanCertSettings(raw: unknown): CertSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const v = (r.staffValidityMonths && typeof r.staffValidityMonths === 'object' ? r.staffValidityMonths : {}) as Record<string, unknown>
  const d = DEFAULT_CERT_SETTINGS
  return {
    parentPrintMax: int(r.parentPrintMax, 0, 20, d.parentPrintMax),
    approvalRemindDays: int(r.approvalRemindDays, 1, 30, d.approvalRemindDays),
    staffValidityMonths: Object.fromEntries(STAFF_CERT_KINDS.map((k) => [k, int(v[k], 0, 120, d.staffValidityMonths[k])])) as Record<StaffCertKind, number>,
    staffRemindDays: int(r.staffRemindDays, 1, 180, d.staffRemindDays),
    language: LANGS.includes(r.language as Lang) ? (r.language as Lang) : d.language,
  }
}

export async function getCertSettings(): Promise<CertSettings> {
  return cleanCertSettings(await getSetting<unknown>(KEY, DEFAULT_CERT_SETTINGS))
}

export async function saveCertSettings(raw: unknown, userId: string): Promise<CertSettings> {
  const v = cleanCertSettings(raw)
  await setSetting(KEY, v, userId)
  return v
}
