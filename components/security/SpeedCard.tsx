'use client'

/**
 * S334 (owner 4/12): «system health — speed» on the security page (Super Admin).
 * The slowest screens (time until their data is shown) and the slowest requests, last N days vs the N days before.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Card, CardContent } from '@/components/ui/card'
import { Gauge } from 'lucide-react'
import type { PerfLine } from '@/lib/perf/rules'

interface Block { count: number; avgMs: number; slowPct: number; slowest: PerfLine[] }
interface Speed { days: number; from: string; to: string; pages: Block; requests: Block; taps?: { path: string; count: number; prev: number }[] }

/** S593: names of the counted taps (lib/perf/client.ts trackTap) */
const TAP_LABELS: Record<string, [string, string]> = {
  'home:kid-card': ["Child card → details", 'كارت الطفل ← التفاصيل'],
  'home:kid-absent': ['«Will be absent»', '«هيغيب»'],
  'home:kid-whatsapp': ['WhatsApp about a child', 'واتساب بخصوص طفل'],
  'home:kid-renewal': ['Change the renewal answer', 'تغيير رد التجديد'],
  'home:call-branch': ['WhatsApp / call the branch (top)', 'واتساب / اتصال بالفرع (فوق)'],
  'home:need-open': ['A «needs your answer» row', 'سطر «محتاج ردك»'],
  'home:news': ['«New this week»', '«جديد الأسبوع»'],
  'home:tips-done': ['Finished the first-time tips', 'خلّص نصايح أول مرة'],
  'home:tips-skip': ['Skipped the first-time tips', 'تخطّى نصايح أول مرة'],
  'more:text-size': ['Changed the letter size', 'غيّر حجم الخط'],
  'fees:pay-wallet': ['Paid an invoice from the wallet', 'دفع فاتورة من المحفظة'],
  'fees:pay-proof': ['Sent a transfer receipt for an invoice', 'بعت إيصال تحويل لفاتورة'],
}

const sec = (ms: number) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} ${L('s', 'ث')}` : `${ms} ${L('ms', 'م.ث')}`)
const tone = (ms: number, slow: number) => (ms >= slow ? 'text-rose-700' : ms >= slow / 2 ? 'text-amber-700' : 'text-emerald-700')

export function SpeedCard() {
  const [days, setDays] = useState(7)
  const { data } = useQuery({ queryKey: ['perf', days], queryFn: () => fetchApi<Speed>(`/api/perf?days=${days}`) })
  return (
    <Card id="speed"><CardContent className="space-y-4 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold"><Gauge className="h-4 w-4" /> {L('Speed — how fast screens open for people', 'السرعة — الشاشات بتفتح في قد إيه عند الناس')}</h2>
        <div className="flex gap-1">
          {[1, 7, 30].map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)} className={`rounded-md border px-2 py-1 text-xs ${d === days ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'text-slate-600'}`}>
              {d === 1 ? L('Today', 'النهارده') : L(`${d} days`, arCount(d, AR_NOUN.day))}
            </button>
          ))}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">{L('Measured in the browsers of the people using the system (a screen = until its data shows). Slow: a screen over 3 s, a request over 1.5 s. The change compares with the same number of days before.', 'متقاسة في متصفحات الناس اللي شغالة على السيستم (الشاشة = لحد ما بياناتها تظهر). بطيء: شاشة أكتر من 3 ثواني، طلب أكتر من 1.5 ثانية. التغيير مقارنة بنفس عدد الأيام اللي قبلها.')}</p>
      {!data ? <p className="text-xs text-muted-foreground">{L('Loading…', 'بيحمّل…')}</p> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <SpeedBlock title={L('Slowest screens', 'أبطأ الشاشات')} b={data.pages} slow={3000} />
          <SpeedBlock title={L('Slowest requests', 'أبطأ الطلبات')} b={data.requests} slow={1500} />
          {/* S593 (owner 9/12): what families actually tap — counts only, nobody's name */}
          <div data-testid="taps-block" className="space-y-2 lg:col-span-2">
            <h3 className="text-sm font-semibold">{L('What families tap (counts only, no names)', 'الأهالي بيدوسوا على إيه (أعداد بس، من غير أسماء)')}</h3>
            {!data.taps?.length ? <p className="text-xs text-muted-foreground">{L('No taps counted yet.', 'لسه مفيش ضغطات متسجلة.')}</p> : (
              <div className="divide-y rounded-md border text-xs">
                {data.taps.map((t) => (
                  <div key={t.path} className="flex items-center justify-between gap-2 px-2 py-1.5">
                    <span className="min-w-0 truncate">{TAP_LABELS[t.path] ? L(TAP_LABELS[t.path][0], TAP_LABELS[t.path][1]) : t.path}</span>
                    <span className="shrink-0 tabular-nums">{t.count.toLocaleString('en')}{t.prev ? <span className="text-muted-foreground"> ({L('before', 'قبلها')} {t.prev.toLocaleString('en')})</span> : null}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </CardContent></Card>
  )
}

function SpeedBlock({ title, b, slow }: { title: string; b: Block; slow: number }) {
  return (
    <div data-testid="speed-block" className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        <span className="text-xs text-muted-foreground">
          {L('average', 'المتوسط')} <b className={tone(b.avgMs, slow)}>{sec(b.avgMs)}</b> · {L('slow', 'بطيء')} {b.slowPct}% · {b.count.toLocaleString('en')} {L('times', 'مرة')}
        </span>
      </div>
      {b.slowest.length === 0 ? <p className="text-xs text-muted-foreground">{L('Not enough numbers yet.', 'لسه مفيش أرقام كفاية.')}</p> : (
        <div className="divide-y rounded-md border text-xs">
          {b.slowest.map((r) => (
            <div key={r.path} className="flex items-center justify-between gap-2 px-2 py-1.5">
              <span className="min-w-0 truncate font-mono" dir="ltr" title={r.path}>{r.path}</span>
              <span className="flex shrink-0 items-center gap-2">
                <b className={tone(r.avgMs, slow)}>{sec(r.avgMs)}</b>
                <span className="text-muted-foreground">{L('max', 'أقصى')} {sec(r.maxMs)}</span>
                {r.change != null && <span className={r.change > 10 ? 'text-rose-700' : r.change < -10 ? 'text-emerald-700' : 'text-muted-foreground'}>{r.change > 0 ? '+' : ''}{r.change}%</span>}
                <span className="text-muted-foreground">×{r.count}</span>
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
