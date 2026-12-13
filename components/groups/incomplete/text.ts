import { L } from '@/lib/i18n/client'

/** YYYY-MM-DD as «Sunday 27 December». */
export const dayText = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : '—')
