'use client'

/** «Results»: what brought the bookings — every channel with its opens, visits, bookings, money and cost; the two versions side by side; add a channel or a partner. */
import { useState } from 'react'
import { Plus } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MOMENT_NAME, abWinner, type Moment } from '@/lib/events/marketing-rules'
import { money } from '../labels'
import { channelText } from './PostPart'
import type { Tools } from './MarketingPanel'

const Cell = ({ label, value }: { label: string; value: string | number }) => <div className="rounded-lg bg-slate-50 p-2 text-center"><p className="text-base font-bold text-slate-900">{value}</p><p className="text-[11px] text-slate-500">{label}</p></div>

export function ResultsPart({ t }: { t: Tools }) {
  const d = t.data, r = d.results!
  const [name, setName] = useState('')
  const [partner, setPartner] = useState('')
  const used = r.rows.filter((x) => x.views || x.opens || x.bookings || x.cost)
  const quiet = r.rows.filter((x) => !used.includes(x))
  const ab = d.marketing.versionB?.on ? abWinner(r.rows) : null
  const invited = Object.entries(d.invites)
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Cell label={L('Page visits', 'زيارات الصفحة')} value={r.total.views} />
        <Cell label={L('Bookings', 'حجوزات')} value={r.total.bookings} />
        <Cell label={L('Money in', 'الفلوس اللي دخلت')} value={money(r.total.income)} />
        <Cell label={L('Cost per booking', 'الحجز اتكلّف')} value={r.total.perBooking === null ? '—' : money(r.total.perBooking)} />
      </div>

      {ab && (
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-3 text-sm">
          <p className="font-semibold text-violet-900">{L('The two versions', 'النسختين')}</p>
          <div className="mt-2 grid grid-cols-2 gap-2">{(['a', 'b'] as const).map((k) => <Cell key={k} label={`${k === 'a' ? L('First', 'الأولى') : L('Second', 'التانية')} · ${L(`${ab[k].views} visits`, `${ab[k].views} زيارة`)}`} value={L(`${ab[k].bookings} booked`, `${ab[k].bookings} حجز`)} />)}</div>
          <p className="mt-2 text-violet-900">{ab.better === 'WAIT' ? L('Too early to say: 30 visits each are needed.', 'لسه بدري نحكم: محتاجين 30 زيارة لكل نسخة.') : ab.better === 'SAME' ? L('No clear difference.', 'مفيش فرق واضح.') : ab.better === 'A' ? L('✅ The first one brings more bookings.', '✅ الأولى بتجيب حجوزات أكتر.') : L('✅ The second one brings more bookings.', '✅ التانية بتجيب حجوزات أكتر.')}</p>
        </div>
      )}

      <div className="space-y-2">
        {used.map((x) => {
          const link = d.links.find((l) => l.channel === x.channel && l.variant === x.variant)!
          return (
            <div key={link.id} className="rounded-2xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <b className="text-slate-900">{channelText(x.channel, x.label)}{x.variant === 'B' ? ` · ${L('second version', 'النسخة التانية')}` : ''}</b>
                {x.rate !== null && <span className="text-xs text-slate-500">{L(`${x.rate}% of visits booked`, `${x.rate}% من الزيارات حجزت`)}</span>}
              </div>
              <div className="mt-2 grid grid-cols-4 gap-1.5">
                <Cell label={L('Link opens', 'فتح اللينك')} value={x.opens} /><Cell label={L('Visits', 'زيارات')} value={x.views} /><Cell label={L('Bookings', 'حجوزات')} value={x.bookings} /><Cell label={L('Children', 'أطفال')} value={x.children} />
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm text-slate-600">
                <span>{L('Money in', 'دخل')}: <b>{money(x.income)}</b>{x.perBooking !== null && <> · {L('a booking cost', 'الحجز اتكلّف')} <b>{money(x.perBooking)}</b></>}</span>
                <Cost id={link.id} value={x.cost} t={t} />
              </div>
            </div>
          )
        })}
        {r.friends.bookings > 0 && <Line icon="🤝" name={L('Invitations from friends', 'دعوات الأصحاب')} text={L(`${r.friends.bookings} bookings · ${money(r.friends.income)}`, `${r.friends.bookings} حجز · ${money(r.friends.income)}`)} />}
        {r.portal.bookings > 0 && <Line icon="🏠" name={L('From the family page', 'من صفحة العيلة')} text={L(`${r.portal.bookings} bookings · ${money(r.portal.income)}`, `${r.portal.bookings} حجز · ${money(r.portal.income)}`)} />}
        {(r.direct.views > 0 || r.direct.bookings > 0) && <Line icon="➡️" name={L('Without a channel link (desk too)', 'من غير لينك قناة (والمكتب)')} text={L(`${r.direct.views} visits · ${r.direct.bookings} bookings · ${money(r.direct.income)}`, `${r.direct.views} زيارة · ${r.direct.bookings} حجز · ${money(r.direct.income)}`)} />}
        {invited.length > 0 && <Line icon="🔔" name={L('Invitations sent by the system', 'دعوات بعتها السيستم')} text={invited.map(([k, n]) => `${k === 'NEW' ? L('all the fitting families', 'كل المناسبين') : L(MOMENT_NAME[k as Moment]?.en ?? k, MOMENT_NAME[k as Moment]?.ar ?? k)}: ${n}`).join(' · ')} />}
        {quiet.length > 0 && <p className="text-xs text-slate-500">{L('Nothing yet from', 'لسه مفيش حاجة من')}: {quiet.map((x) => channelText(x.channel, x.label) + (x.variant === 'B' ? ' (2)' : '')).join(' · ')}</p>}
      </div>

      {d.mayEdit && (
        <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-800">{L('Another channel with its own link', 'قناة كمان بلينك لوحدها')}</p>
          <div className="flex gap-2"><Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={L('A radio, a club, a page…', 'راديو، نادي، صفحة…')} /><Button disabled={t.busy || name.trim().length < 2} aria-label={L('Add', 'ضيف')} onClick={() => t.act({ add: { name } }, () => setName(''))}><Plus className="h-4 w-4" /></Button></div>
          {d.partners.length > 0 && <div className="flex gap-2">
            <select value={partner} onChange={(e) => setPartner(e.target.value)} aria-label={L('A partner', 'شريك')} className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm"><option value="">{L('Or a partner…', 'أو شريك…')}</option>{d.partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <Button disabled={t.busy || !partner} aria-label={L('Add the partner', 'ضيف الشريك')} onClick={() => t.act({ add: { partnerId: partner } }, () => setPartner(''))}><Plus className="h-4 w-4" /></Button>
          </div>}
        </div>
      )}
    </div>
  )
}

const Line = ({ icon, name, text }: { icon: string; name: string; text: string }) => <div className="rounded-2xl border border-slate-200 bg-white p-3 text-sm"><b className="text-slate-900">{icon} {name}</b><p className="text-slate-600">{text}</p></div>

function Cost({ id, value, t }: { id: string; value: number; t: Tools }) {
  const [text, setText] = useState(value ? String(value) : '')
  const n = Number(text.replace(/[٠-٩]/g, (x) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(x))) || 0)
  return (
    <label className="flex items-center gap-1 text-xs">{L('Its cost (EGP)', 'اتكلّفت (ج)')}
      <input inputMode="decimal" value={text} disabled={!t.data.mayEdit} onChange={(e) => setText(e.target.value)} onBlur={() => { if (Number.isFinite(n) && n >= 0 && n !== value) t.act({ cost: { linkId: id, cost: n } }) }} className="h-9 w-20 rounded-lg border border-slate-200 bg-white px-2 text-sm" />
    </label>
  )
}
