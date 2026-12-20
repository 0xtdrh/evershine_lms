'use client'

/** The door: scan a ticket or a student card. S1383: the answer is one big coloured card beside the field (green = in, amber = money
 *  or scanned before, red = do not let in), never messages that cover the buttons; the field is ready for the next scan. */
import { useRef, useState } from 'react'
import { CheckCircle2, Loader2, ScanLine, TriangleAlert, XCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { browserLang, localizeMessage } from '@/lib/i18n/api-messages'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { money } from './labels'

interface Answer { tone: 'OK' | 'WARN' | 'NO'; title: string; line: string; invoiceId?: string | null }
const LOOK = { OK: { box: 'bg-emerald-600', Icon: CheckCircle2 }, WARN: { box: 'bg-amber-600', Icon: TriangleAlert }, NO: { box: 'bg-rose-600', Icon: XCircle } }

export function DoorPanel({ eventId, seesMoney, onScanned }: { eventId: string; seesMoney: boolean; onScanned: () => void }) {
  const [ticket, setTicket] = useState('')
  const [busy, setBusy] = useState(false)
  const [answer, setAnswer] = useState<Answer | null>(null)
  const field = useRef<HTMLInputElement>(null)

  const ask = async (code: string): Promise<Answer> => {
    // S1332: a student card (TN-QR-… or its /card/ link) = came + this event's passport stamp
    if (/(^|\/card\/)(tn|esa)-qr-/i.test(code)) {
      const r = await fetchApi<{ student: string; already: boolean }>(`/api/events/${eventId}/stamp`, { method: 'POST', body: JSON.stringify({ code }) })
      return r.already
        ? { tone: 'WARN', title: r.student, line: L('Has the stamp already', 'واخد الختم قبل كده') }
        : { tone: 'OK', title: r.student, line: L('Came + the event stamp', 'حضر + ختم الفعالية') }
    }
    const r = await fetchApi<{ name: string; people: { name: string; kind: string }[]; unpaid: number; invoiceId: string | null; again: boolean }>('/api/events/checkin', { method: 'POST', body: JSON.stringify({ ticket: code, eventId }) })
    const kids = r.people.filter((p) => p.kind === 'CHILD').map((p) => p.name)
    const adults = r.people.length - kids.length
    const who = `${kids.join('، ')}${adults ? L(` + ${adults} adult(s)`, ` + ${adults} كبار`) : ''}`
    if (r.unpaid > 0) return { tone: 'WARN', title: L(`Owes ${money(r.unpaid)}`, `عليه ${money(r.unpaid)}`), line: `${r.name} · ${who}${r.again ? L(' · scanned before', ' · اتمسحت قبل كده') : ''}`, invoiceId: r.invoiceId }
    if (r.again) return { tone: 'WARN', title: L('Scanned before today', 'التذكرة دي دخلت قبل كده'), line: `${r.name} · ${who}` }
    return { tone: 'OK', title: who, line: `${r.name} · ${L('come in', 'اتفضلوا')}` }
  }
  const scan = async () => {
    const code = ticket.trim()
    if (!code || busy) return
    setBusy(true)
    try {
      setAnswer(await ask(code))
      onScanned()
    } catch (err) {
      setAnswer({ tone: 'NO', title: L('Do not let in yet', 'ماتدخّلش لسه'), line: localizeMessage(err instanceof Error ? err.message : String(err), browserLang()) })
    } finally {
      // the next scan never sticks to the last one
      setTicket(''); setBusy(false); field.current?.focus()
    }
  }
  const look = answer && LOOK[answer.tone]
  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
      <p className="mb-2 flex items-center gap-1 text-sm font-semibold text-emerald-900"><ScanLine className="h-4 w-4" /> {L('The door', 'الباب')}</p>
      <div className="flex gap-2">
        <Input ref={field} dir="ltr" autoFocus value={ticket} onChange={(x) => setTicket(x.target.value)} onKeyDown={(x) => x.key === 'Enter' && scan()} aria-label={L('Ticket or student card', 'التذكرة أو كارنيه الطالب')} placeholder={L('Scan the ticket, or a student card (stamp)', 'امسح التذكرة، أو كارنيه الطالب (للختم)')} />
        <Button onClick={scan} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : L('Check in', 'سجّل دخول')}</Button>
      </div>
      {answer && look && (
        <div role="status" className={`keep-light mt-2 flex items-center gap-3 rounded-xl p-3 text-white ${look.box}`}>
          <look.Icon className="h-10 w-10 shrink-0" aria-hidden />
          <div className="min-w-0 flex-1"><p className="text-xl font-bold leading-tight">{answer.title}</p><p className="text-sm">{answer.line}</p></div>
          {seesMoney && answer.invoiceId && <a href={`/dashboard/fees/${answer.invoiceId}`} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg bg-white px-3 py-2 text-sm font-semibold text-slate-900">{L('Invoice', 'الفاتورة')}</a>}
        </div>
      )}
    </section>
  )
}
