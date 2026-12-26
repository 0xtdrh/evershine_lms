'use client'

/** 6-1 forms: the settings of a form (goal, account, who opens it, dates, places, one answer per, look, thank-you) and
 *  what happens after sending (tell staff, give it to a person, wait for approval, labels, a message to the family). */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { ACCOUNT_MODES, AUDIENCE_ROLES, FORM_GOALS, defaultAccountFor, type FormAction, type FormSettings } from '@/lib/forms/rules'

const inp = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
export const GOAL_LABEL: Record<string, [string, string]> = {
  INTEREST: ['Interest / registration request', 'اهتمام / طلب تسجيل'], REGISTER: ['Course registration', 'تسجيل في كورس'], EVENT: ['Event / workshop', 'فعالية / ورشة'],
  COMPETITION: ['Competition', 'مسابقة'], SURVEY: ['Survey', 'استبيان'], CONTACT: ['Contact', 'تواصل'], SCHOLARSHIP: ['Scholarship / instalments', 'منحة / تقسيط'],
  CONSENT: ['Consent', 'موافقة'], UPDATE: ['Update data', 'تحديث بيانات'], RENEWAL: ['Renewal', 'تجديد'], MEETING: ['Meeting / consultation', 'مقابلة / استشارة'],
  ORG: ['School / company / partner', 'مدرسة / شركة / شريك'], PRODUCT: ['Product order', 'طلب منتج'], JOB: ['Job / volunteer', 'وظيفة / تطوّع'], DEMAND: ['«Open near us»', '«افتحوا عندنا»'],
  NEWSLETTER: ['News and offers', 'الأخبار والعروض'], COMPLAINT: ['Complaint / suggestion', 'شكوى / اقتراح'], INTERNAL: ['Internal (staff)', 'داخلي (موظفين)'], OTHER: ['Other', 'تاني'],
}
const ACCOUNT_LABEL: Record<string, [string, string]> = {
  NONE: ['No account — the answer is kept only', 'من غير حساب — الرد بيتحفظ بس'],
  AUTO_FAMILY: ['Family account by the mobile (made if new)', 'حساب عيلة بالموبايل (يتعمل لوحده لو جديد)'],
  SIGNED_IN: ['Signed-in families only', 'للعيلات المسجلة بس'],
  STAFF: ['Staff only', 'للموظفين بس'],
}
const AUDIENCE_LABEL: Record<string, [string, string]> = { PUBLIC: ['Anyone (public link)', 'أي حد (لينك عام)'], PARENT: ['Parents', 'أولياء الأمور'], STUDENT: ['Students', 'الطلاب'], TEACHER: ['Instructors', 'المدربين'], STAFF: ['Staff', 'الموظفين'] }
const ROLE_LABEL: Record<string, [string, string]> = { ADMIN: ['Admins', 'الأدمن'], BRANCH_MANAGER: ['Branch managers', 'مديري الفروع'], SECRETARY: ['Secretaries', 'السكرتارية'], MARKETING: ['Marketing', 'التسويق'], ACCOUNTANT: ['Accountants', 'المحاسبين'] }

export function FormSettingsEditor({ s, set }: { s: FormSettings; set: (p: Partial<FormSettings>) => void }) {
  return (
    <div className="space-y-4">
      <Row title={L('What is this form for?', 'الفورم ده لإيه؟')}>
        <select className={inp} value={s.goal} onChange={(e) => { const goal = e.target.value as FormSettings['goal']; set({ goal, account: defaultAccountFor(goal) }) }}>
          {FORM_GOALS.map((g) => <option key={g} value={g}>{L(GOAL_LABEL[g][0], GOAL_LABEL[g][1])}</option>)}
        </select>
      </Row>
      <Row title={L('Account', 'الحساب')} hint={L('Set by the goal; change it if needed.', 'بيتحدد من هدف الفورم، وتقدر تغيّره.')}>
        <div className="grid gap-1.5">{ACCOUNT_MODES.map((a) => (
          <label key={a} className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 text-sm ${s.account === a ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
            <input type="radio" checked={s.account === a} onChange={() => set({ account: a })} />{L(ACCOUNT_LABEL[a][0], ACCOUNT_LABEL[a][1])}
          </label>
        ))}</div>
      </Row>
      <Row title={L('Who may open it', 'مين يقدر يفتحه')}>
        <div className="flex flex-wrap gap-2">{AUDIENCE_ROLES.map((r) => {
          const on = s.audience.includes(r)
          return <button key={r} type="button" aria-pressed={on} onClick={() => set({ audience: on ? s.audience.filter((x) => x !== r) : [...s.audience, r] })} className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(AUDIENCE_LABEL[r][0], AUDIENCE_LABEL[r][1])}</button>
        })}</div>
      </Row>
      <div className="grid gap-3 sm:grid-cols-2">
        <Row title={L('Opens on', 'بيفتح يوم')}><input type="date" className={inp} value={s.opensAt ?? ''} onChange={(e) => set({ opensAt: e.target.value || null })} /></Row>
        <Row title={L('Closes after', 'بيقفل بعد يوم')}><input type="date" className={inp} value={s.closesAt ?? ''} onChange={(e) => set({ closesAt: e.target.value || null })} /></Row>
        <Row title={L('Places (answers at most)', 'عدد الأماكن (أقصى ردود)')}><input type="number" min={1} className={inp} placeholder={L('no limit', 'من غير حد')} value={s.maxResponses ?? ''} onChange={(e) => set({ maxResponses: e.target.value ? Math.max(1, Number(e.target.value)) : null })} /></Row>
        <Row title={L('One answer per', 'رد واحد لكل')}>
          <select className={inp} value={s.onePer} onChange={(e) => set({ onePer: e.target.value as FormSettings['onePer'] })}>
            <option value="NONE">{L('No limit', 'من غير حد')}</option><option value="PHONE">{L('Mobile number', 'رقم موبايل')}</option><option value="USER">{L('Signed-in account', 'حساب مسجّل')}</option>
          </select>
        </Row>
      </div>
      <Row title={L('Look', 'الشكل')}>
        <div className="grid grid-cols-2 gap-2">{(['PARENTS', 'KIDS'] as const).map((t) => (
          <button key={t} type="button" aria-pressed={s.theme === t} onClick={() => set({ theme: t })} className={`min-h-12 rounded-xl border text-sm font-semibold ${s.theme === t ? 'border-indigo-500 bg-indigo-50 text-indigo-900' : 'border-slate-200 bg-white text-slate-700'}`}>{t === 'PARENTS' ? L('For parents (formal)', 'للأهل (رسمي)') : L('For kids 🎈 (big, colourful)', 'للأطفال 🎈 (كبير وملوّن)')}</button>
        ))}</div>
      </Row>
      <div className="grid gap-3 sm:grid-cols-2">
        <Row title={L('Thank-you message (Arabic)', 'رسالة الشكر (عربي)')}><textarea dir="rtl" className={`${inp} h-20 py-1`} value={s.thanksAr} onChange={(e) => set({ thanksAr: e.target.value })} /></Row>
        <Row title={L('Thank-you message (English)', 'رسالة الشكر (إنجليزي)')}><textarea dir="ltr" className={`${inp} h-20 py-1`} value={s.thanksEn} onChange={(e) => set({ thanksEn: e.target.value })} /></Row>
      </div>
      <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">{L('Linking a form to a course, a group or an event (and registering into it) comes with the registration batch (6-1-b).', 'ربط الفورم بكورس أو جروب أو فعالية (والتسجيل فيه) جاي مع دفعة التسجيل (6-1-ب).')}</p>
    </div>
  )
}

export function FormActionsEditor({ actions, set }: { actions: FormAction[]; set: (a: FormAction[]) => void }) {
  const has = (k: FormAction['kind']) => actions.find((a) => a.kind === k)
  const toggle = (k: FormAction['kind'], on: boolean, init: Partial<FormAction> = {}) => set(on ? [...actions.filter((a) => a.kind !== k), { kind: k, ...init }] : actions.filter((a) => a.kind !== k))
  const patch = (k: FormAction['kind'], p: Partial<FormAction>) => set(actions.map((a) => (a.kind === k ? { ...a, ...p } : a)))
  const roles = (k: FormAction['kind'], def: string[]) => {
    const a = has(k)!
    const cur = a.roles?.length ? a.roles : def
    return <div className="flex flex-wrap gap-1.5">{Object.keys(ROLE_LABEL).map((r) => { const on = cur.includes(r); return <button key={r} type="button" aria-pressed={on} onClick={() => patch(k, { roles: on ? cur.filter((x) => x !== r) : [...cur, r] })} className={`min-h-9 rounded-full border px-3 text-xs ${on ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(ROLE_LABEL[r][0], ROLE_LABEL[r][1])}</button> })}</div>
  }
  const card = (k: FormAction['kind']) => ({ on: !!has(k), onToggle: (v: boolean) => toggle(k, v) })
  return (
    <div className="space-y-3">
      <ActionCard {...card('NOTIFY')} icon="🔔" en="Tell staff" ar="بلّغ الموظفين" hint={L('A notification to these roles in the form’s place.', 'إشعار للأدوار دي في مكان الفورم.')}>{has('NOTIFY') && roles('NOTIFY', ['ADMIN', 'BRANCH_MANAGER'])}</ActionCard>
      <ActionCard {...card('ASSIGN')} icon="👤" en="Give it to a person" ar="وزّعه على موظف" hint={L('In turn: the one with the fewest open answers.', 'بالدور: اللي عنده أقل ردود مفتوحة.')}>{has('ASSIGN') && roles('ASSIGN', ['SECRETARY', 'BRANCH_MANAGER'])}</ActionCard>
      <ActionCard {...card('APPROVAL')} icon="✋" en="Wait for a manager’s approval" ar="يستنى موافقة المدير" hint={L('The answer waits; a person with «approve» accepts or refuses it.', 'الرد بيستنى، واللي عنده صلاحية «موافقة» يقبله أو يرفضه.')} />
      <ActionCard {...card('TAG')} icon="🏷️" en="Labels" ar="علامات" hint={L('Words on every answer (e.g. summer, robotics).', 'كلمات على كل رد (مثلًا: الصيف، روبوتكس).')}>
        {has('TAG') && <input className={inp} placeholder={L('comma separated', 'افصل بفاصلة')} value={(has('TAG')!.tags ?? []).join('، ')} onChange={(e) => patch('TAG', { tags: e.target.value.split(/[,،]/).map((x) => x.trim()).filter(Boolean).slice(0, 10) })} />}
      </ActionCard>
      <ActionCard {...card('MESSAGE')} icon="💬" en="A message to the family" ar="رسالة للعيلة" hint={L('A short note in their account (bell). For e-mail / WhatsApp use «send a message from a template».', 'ملاحظة قصيرة في حسابهم (الجرس). للإيميل والواتساب استخدم «ابعت رسالة من قالب».')}>
        {has('MESSAGE') && (
          <div className="grid gap-2 sm:grid-cols-2">
            <input dir="rtl" className={inp} placeholder={L('Title (Arabic)', 'العنوان (عربي)')} value={has('MESSAGE')!.titleAr ?? ''} onChange={(e) => patch('MESSAGE', { titleAr: e.target.value })} />
            <input dir="ltr" className={inp} placeholder={L('Title (English)', 'العنوان (إنجليزي)')} value={has('MESSAGE')!.titleEn ?? ''} onChange={(e) => patch('MESSAGE', { titleEn: e.target.value })} />
            <textarea dir="rtl" className={`${inp} h-20 py-1`} placeholder={L('Text (Arabic)', 'النص (عربي)')} value={has('MESSAGE')!.textAr ?? ''} onChange={(e) => patch('MESSAGE', { textAr: e.target.value })} />
            <textarea dir="ltr" className={`${inp} h-20 py-1`} placeholder={L('Text (English)', 'الكلام (إنجليزي)')} value={has('MESSAGE')!.textEn ?? ''} onChange={(e) => patch('MESSAGE', { textEn: e.target.value })} />
          </div>
        )}
      </ActionCard>
      <ActionCard {...card('SEND')} icon="✉️" en="Send a message from a template" ar="ابعت رسالة من قالب" hint={L('E-mail / WhatsApp / the bell to the sender, with their name and answers (Settings → Message templates).', 'إيميل / واتساب / إشعار للي بعت الفورم باسمه وإجاباته (الإعدادات ← قوالب الرسايل).')}>
        {has('SEND') && <TemplatePick value={has('SEND')!.templateId ?? ''} onChange={(templateId) => patch('SEND', { templateId })} />}
      </ActionCard>
      <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-500">{L('Registering into a course / event, the waiting list and the invoice come with the registration batch (6-1-b).', 'التسجيل في كورس أو فعالية، وقايمة الانتظار، والفاتورة جايين مع دفعة التسجيل (6-1-ب).')}</p>
    </div>
  )
}

function TemplatePick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['message-templates'], queryFn: () => fetchApi<{ templates: { id: string; nameEn: string; nameAr: string; purpose: string; isActive: boolean }[] }>('/api/message-templates'), retry: false })
  return (
    <div className="space-y-1">
      <select className={inp} value={value} onChange={(e) => onChange(e.target.value)} disabled={isLoading}>
        <option value="">{L('Choose a template…', 'اختار قالب…')}</option>
        {(data?.templates ?? []).filter((t) => t.isActive).map((t) => <option key={t.id} value={t.id}>{L(t.nameEn || t.nameAr, t.nameAr || t.nameEn)}{t.purpose === 'MARKETING' ? L(' (offers)', ' (عروض)') : ''}</option>)}
      </select>
      <a href="/dashboard/admin/message-templates" target="_blank" className="text-xs font-semibold text-indigo-600">{L('Edit the templates', 'عدّل القوالب')}</a>
    </div>
  )
}

function ActionCard({ on, onToggle, icon, en, ar, hint, children }: { on: boolean; onToggle: (v: boolean) => void; icon: string; en: string; ar: string; hint: string; children?: React.ReactNode }) {
  return (
    <div className={`space-y-2 rounded-2xl border p-3 ${on ? 'border-indigo-300 bg-indigo-50/40' : 'border-slate-200 bg-white'}`}>
      <label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={on} onChange={(e) => onToggle(e.target.checked)} /><span><span className="block font-semibold text-slate-900">{icon} {L(en, ar)}</span><span className="block text-xs text-slate-500">{hint}</span></span></label>
      {on && children}
    </div>
  )
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <div className="space-y-1.5"><p className="text-sm font-semibold text-slate-800">{title}</p>{hint && <p className="text-xs text-slate-500">{hint}</p>}{children}</div>
}
