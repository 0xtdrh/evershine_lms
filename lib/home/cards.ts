/**
 * Screens batch 3-ب (S329 + S330, owner 4/12): the cards of a staff home page, the order each role starts with, and the
 * person's own choice (hide / reorder), kept on the server (AppSetting `home.cards.<userId>`) so it follows them to any
 * device. Pure: no database here.
 */

export const HOME_CARDS = {
  sessions: { en: 'Today’s sessions', ar: 'حصص النهارده' },
  tasks: { en: 'Your work today', ar: 'شغلك النهارده' },
  quick: { en: 'Quick buttons', ar: 'الأزرار السريعة' },
  money: { en: 'Money today', ar: 'فلوس النهارده' },
  complaints: { en: 'Open complaints', ar: 'الشكاوى المفتوحة' },
  needs: { en: 'Groups we can open now', ar: 'جروبات نقدر نفتحها دلوقتي' },
  insights: { en: 'Your numbers', ar: 'أرقامك' },
  spotlight: { en: 'Needed from you', ar: 'مطلوب منك' },
  announcements: { en: 'Announcements', ar: 'الإعلانات' },
  followups: { en: 'Follow-ups', ar: 'المتابعات' },
  app: { en: 'Install the app', ar: 'نزّل التطبيق' },
  numbers: { en: 'The numbers', ar: 'الأرقام' },
  shortcuts: { en: 'Shortcuts', ar: 'اختصارات' },
  activity: { en: 'Your recent activity', ar: 'آخر حاجات عملتها' },
  // the instructor's home
  ratings: { en: 'Your ratings', ar: 'تقييماتك' },
  excuses: { en: 'Absence excuses', ar: 'أعذار الغياب' },
  shifts: { en: 'My shifts', ar: 'شيفتاتي' },
  links: { en: 'Quick access', ar: 'اختصارات' },
} as const

export type HomeCard = keyof typeof HOME_CARDS
export const isHomeCard = (k: unknown): k is HomeCard => typeof k === 'string' && Object.prototype.hasOwnProperty.call(HOME_CARDS, k)

const STAFF_BASE: HomeCard[] = ['tasks', 'quick', 'insights', 'spotlight', 'announcements', 'followups', 'app', 'numbers', 'shortcuts', 'activity']

/** S329: what each role sees first. A card the person may not use hides itself (no permission → nothing shown). */
export const ROLE_HOME: Record<string, HomeCard[]> = {
  SECRETARY: ['tasks', 'sessions', 'quick', 'spotlight', 'followups', 'announcements', 'insights', 'app', 'numbers', 'shortcuts', 'activity'],
  ACCOUNTANT: ['tasks', 'money', 'quick', 'insights', 'spotlight', 'announcements', 'followups', 'app', 'numbers', 'shortcuts', 'activity'],
  BRANCH_MANAGER: ['tasks', 'needs', 'insights', 'sessions', 'complaints', 'quick', 'spotlight', 'announcements', 'followups', 'app', 'numbers', 'shortcuts', 'activity'],
  ADMIN: ['tasks', 'needs', 'insights', 'quick', 'sessions', 'money', 'complaints', 'spotlight', 'announcements', 'followups', 'app', 'numbers', 'shortcuts', 'activity'],
  SUPER_ADMIN: ['tasks', 'needs', 'insights', 'quick', 'sessions', 'money', 'complaints', 'spotlight', 'announcements', 'followups', 'app', 'numbers', 'shortcuts', 'activity'],
  // owner's answer (recommended in the design): the instructor starts with «my sessions today»
  TEACHER: ['sessions', 'tasks', 'insights', 'excuses', 'ratings', 'shifts', 'links', 'app'],
}
export const roleHome = (role: string): HomeCard[] => ROLE_HOME[role] ?? STAFF_BASE

export interface HomePref { order: HomeCard[]; hidden: HomeCard[] }

/** Only known cards, each once, at most 40 — anything else from the browser is dropped. */
export function cleanHomePref(raw: unknown): HomePref | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { order?: unknown; hidden?: unknown }
  const list = (v: unknown) => (Array.isArray(v) ? [...new Set(v.filter(isHomeCard))].slice(0, 40) : [])
  return { order: list(r.order), hidden: list(r.hidden) }
}

/**
 * The cards to show, in order: the person's order first (only cards their role has), then the role's other cards in the
 * role's order (a card added later still shows up), minus the hidden ones.
 */
export function arrangeHome(defaults: HomeCard[], pref: HomePref | null): HomeCard[] {
  if (!pref) return [...defaults]
  const allowed = new Set(defaults)
  const first = pref.order.filter((k) => allowed.has(k))
  const rest = defaults.filter((k) => !first.includes(k))
  const hidden = new Set(pref.hidden)
  return [...first, ...rest].filter((k) => !hidden.has(k))
}

/** Every card of the role in the person's order, with hidden ones marked — for the «arrange» sheet. */
export function homeEditorList(defaults: HomeCard[], pref: HomePref | null): { key: HomeCard; hidden: boolean }[] {
  const shown = arrangeHome(defaults, pref ? { ...pref, hidden: [] } : null)
  const hidden = new Set(pref?.hidden ?? [])
  return shown.map((key) => ({ key, hidden: hidden.has(key) }))
}

export const homeSettingKey = (userId: string) => `home.cards.${userId}`
