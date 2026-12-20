'use client'

/** «Post»: the plan (what is due now is open by itself), then channel → design → text, each one press away from WhatsApp / the phone's share sheet. */
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, MessageCircle, Pencil, RotateCcw, Share2 } from 'lucide-react'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { AUDIENCE_KEYS, CHANNEL_NAME, POST_NAME, agesAr, agesEn, dayMonth, tagsFor, textFor, type AudienceKey, type PostKind, type Variant } from '@/lib/events/marketing-rules'
import { canSharePicture, savePicture, shareOrSave } from '../passport/share-image'
import { KIND_ICON, dayText } from '../labels'
import { SHAPES, drawDesign, toBlob, type Design, type Shape } from './designs'
import type { Tools } from './MarketingPanel'

export const channelText = (c: string, label?: string | null) => { const n = CHANNEL_NAME[c]; return n ? `${n.icon} ${L(n.en, n.ar)}` : `${c.startsWith('PARTNER:') ? '🤝' : '🔗'} ${label ?? c}` }
const AUDIENCE = (): Record<AudienceKey, string> => ({ PARENTS: L('Parents', 'أهالي'), TEENS: L('Teens', 'شباب'), SCHOOLS: L('Schools', 'مدارس'), TOURISTS: L('Tourists (English)', 'سياح (إنجليزي)') })
const chip = (on: boolean) => `min-h-9 shrink-0 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`
const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); notify.success(L('Copied', 'اتنسخ')) } catch { notify.error(L('Press and hold the text to copy it', 'دوس مطوّل على الكلام عشان تنسخه')) } }

export function PostPart({ t, post }: { t: Tools; post: PostKind | null }) {
  useI18n()
  const { data: d } = t
  const due = d.posts.find((p) => !p.done)
  const [kind, setKind] = useState<PostKind | null>(post ?? due?.kind ?? null)
  const [channel, setChannel] = useState('WA')
  const [variant, setVariant] = useState<Variant>('A')
  const [who, setWho] = useState<AudienceKey>('PARENTS')
  const channels = [...new Map(d.links.map((l) => [l.channel, l.label])).entries()]
  const link = d.links.find((l) => l.channel === channel && l.variant === variant) ?? d.links.find((l) => l.channel === channel)
  const url = link ? `${window.location.origin}/s/${link.code}` : `${window.location.origin}/e/${d.slug}`
  const b = variant === 'B' ? d.marketing.versionB : null
  const ar = who !== 'TOURISTS'
  const headline = { ar: b?.headlineAr || d.marketing.headlineAr || d.facts.titleAr, en: b?.headlineEn || d.marketing.headlineEn || d.facts.titleEn }
  const ribbon = d.facts.seats ? (ar ? d.facts.seats.ar : d.facts.seats.en) : d.facts.early ? (ar ? `خصم ${d.facts.early.pct}% لحد ${dayMonth(d.facts.early.until, true)}` : `${d.facts.early.pct}% off until ${dayMonth(d.facts.early.until, false)}`) : null
  const design: Design = {
    partners: d.together.slice(0, 2).map((p) => ({ name: p.name, logo: p.logo })),
    kind: d.facts.kind, icon: KIND_ICON[d.facts.kind] ?? '✨', headline: ar ? headline.ar : headline.en, when: ar ? d.facts.whenAr : d.facts.whenEn, place: ar ? d.facts.placeAr : d.facts.placeEn,
    ages: ar ? agesAr(d.facts) : agesEn(d.facts), ribbon: kind === 'RECAP' ? null : kind === 'TOMORROW' && !ribbon ? (ar ? 'بكرة!' : 'Tomorrow!') : ribbon,
    call: kind === 'RECAP' ? (ar ? 'شكرًا ليكم' : 'Thank you') : ar ? 'امسح واحجز' : 'Scan to book', link: url, photo: d.marketing.photos?.[0] ? `/api/events/${t.id}/marketing/photo?key=${encodeURIComponent(d.marketing.photos[0])}` : null,
  }

  return (
    <div className="space-y-3">
      {d.status === 'DRAFT' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('Not published yet: you can prepare everything, but the links open for families only after publishing.', 'لسه مش منشورة: تقدر تجهّز كل حاجة، بس اللينكات بتفتح للعيلات بعد النشر.')}</p>}

      {d.posts.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-sm font-semibold text-slate-800">{L('The posting plan', 'جدول النشر')}</p>
          <ol className="space-y-1">
            {d.posts.map((p) => (
              <li key={p.kind}>
                <button type="button" onClick={() => setKind(p.kind)} aria-pressed={kind === p.kind} className={`flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-start text-sm ${kind === p.kind ? 'bg-indigo-50' : ''}`}>
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs ${p.done ? 'bg-emerald-600 text-white' : p === due ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-500'}`}>{p.done ? <Check className="h-3.5 w-3.5" /> : '•'}</span>
                  <span className="min-w-0 flex-1 py-1 sm:flex sm:items-center sm:justify-between sm:gap-2">
                    <span className={`block ${p.done ? 'text-slate-400' : 'text-slate-800'}`}>{L(POST_NAME[p.kind].en, POST_NAME[p.kind].ar)}</span>
                    <span className="block text-xs text-slate-500">{dayText(p.due)}{p.who ? ` · ${p.who}` : ''}</span>
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-1 text-xs text-slate-500">{L('Each line is a task for the person beside it. It is closed from «Tasks» after posting.', 'كل سطر مهمة عند اللي اسمه جنبها، وبتتقفل من «المهام» بعد النشر.')}</p>
        </div>
      )}

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
        <Row label={L('Where?', 'هتنشر فين؟')}>{channels.map(([c, label]) => <button key={c} type="button" aria-pressed={channel === c} onClick={() => setChannel(c)} className={chip(channel === c)}>{channelText(c, label)}</button>)}</Row>
        <Row label={L('For whom?', 'لمين؟')}>{AUDIENCE_KEYS.map((a) => <button key={a} type="button" aria-pressed={who === a} onClick={() => setWho(a)} className={chip(who === a)}>{AUDIENCE()[a]}</button>)}</Row>
        {d.marketing.versionB?.on && <Row label={L('Which version?', 'أنهي نسخة؟')}>{(['A', 'B'] as const).map((v) => <button key={v} type="button" aria-pressed={variant === v} onClick={() => setVariant(v)} className={chip(variant === v)}>{L(`Version ${v}`, v === 'A' ? 'النسخة الأولى' : 'النسخة التانية')}</button>)}</Row>}
        <div className="flex items-center gap-2 rounded-xl bg-slate-50 p-2 text-sm">
          <span className="min-w-0 flex-1"><span className="block text-xs text-slate-500">{L('The link of this channel (its visits are counted alone)', 'لينك القناة دي (زياراته بتتحسب لوحدها)')}</span><span dir="ltr" className="block truncate text-start">{url}</span></span>
          <Button size="sm" variant="outline" onClick={() => copy(url)} aria-label={L('Copy the link', 'انسخ اللينك')}><Copy className="h-4 w-4" /></Button>
        </div>
      </div>

      <Designs d={design} rtl={ar} name={d.slug} />
      <Text key={who} t={t} who={who} kind={kind} url={url} headline={headline} />
    </div>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return <div><p className="mb-1 text-xs font-medium text-slate-500">{label}</p><div className="flex flex-wrap gap-1.5 pb-1">{children}</div></div>
}

/** The five shapes: a light preview is drawn, the full picture is made when it is shared. */
export function Designs({ d, rtl, name, shapes = ['SQUARE', 'STORY', 'A4', 'A5', 'ROLLUP'] }: { d: Design; rtl: boolean; name: string; shapes?: Shape[] }) {
  const [shape, setShape] = useState<Shape>('SQUARE')
  const [busy, setBusy] = useState(false)
  const [mayShare, setMayShare] = useState(false)
  useEffect(() => setMayShare(canSharePicture()), [])
  const box = useRef<HTMLDivElement>(null)
  const key = JSON.stringify(d)
  useEffect(() => {
    let on = true
    drawDesign(JSON.parse(key) as Design, shape, rtl, shape === 'SQUARE' || shape === 'STORY' ? 0.5 : 0.3).then((cv) => {
      if (!on || !box.current) return
      cv.className = 'mx-auto max-h-[26rem] w-auto max-w-full rounded-xl shadow'
      cv.setAttribute('role', 'img'); cv.setAttribute('aria-label', L('Preview of the design', 'شكل التصميم'))
      box.current.replaceChildren(cv)
    }).catch(() => { if (on) notify.error(L('The design could not be drawn', 'التصميم ماترسمش')) })
    return () => { on = false }
  }, [key, shape, rtl])
  // S1382: on a computer «share» opens the Windows window, so saving has its own button
  const give = async (how: 'SAVE' | 'SHARE') => {
    setBusy(true)
    try { const pic = await toBlob(await drawDesign(d, shape, rtl)), file = `${name}-${shape.toLowerCase()}.png`; if (how === 'SAVE') savePicture(pic, file); if (how === 'SAVE' || (await shareOrSave(pic, file)) === 'SAVED') notify.success(L('The picture is in your downloads', 'الصورة نزلت عندك')) } catch { notify.error(L('The design could not be made', 'التصميم ماتعملش')) } finally { setBusy(false) }
  }
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
      <Row label={L('The design', 'التصميم')}>{shapes.map((s) => <button key={s} type="button" aria-pressed={shape === s} onClick={() => setShape(s)} className={chip(shape === s)}>{L(SHAPES[s].en, SHAPES[s].ar)}</button>)}</Row>
      <div ref={box} className="min-h-40 rounded-xl bg-slate-100 p-2" />
      <div className={`grid gap-2 ${mayShare ? 'grid-cols-2' : ''}`}>
        {mayShare && <Button disabled={busy} onClick={() => give('SHARE')}><Share2 className="me-2 h-4 w-4" /> {L('Share', 'شارك')}</Button>}
        <Button variant={mayShare ? 'outline' : 'default'} disabled={busy} onClick={() => give('SAVE')}><Download className="me-2 h-4 w-4" /> {L('Save the picture', 'نزّل الصورة')}</Button>
      </div>
      <p dir="ltr" className="text-center text-xs text-slate-500">{SHAPES[shape].hint}</p>
    </div>
  )
}

function Text({ t, who, kind, url, headline }: { t: Tools; who: AudienceKey; kind: PostKind | null; url: string; headline: { en: string; ar: string } }) {
  const { data: d } = t
  const [size, setSize] = useState<'short' | 'long'>('short')
  const [draft, setDraft] = useState<string | null>(null)
  const own = d.marketing.texts?.[who]?.[size]
  // our own words are for the normal post; «tomorrow» and «thank you» are always written by the system
  const special = kind === 'TOMORROW' || kind === 'RECAP'
  const made = useMemo(() => textFor(who, size, d.facts, url, headline, kind ?? undefined), [who, size, d.facts, url, headline, kind])
  const tags = tagsFor(d.facts.kind, who !== 'TOURISTS', d.marketing.tags)
  const text = `${own && !special ? `${own}\n${url}` : made}${size === 'long' ? `\n\n${tags}` : ''}`
  const saveOwn = (v: string | undefined) => t.save({ texts: { ...d.marketing.texts, [who]: { ...d.marketing.texts?.[who], [size]: v } } }, () => setDraft(null))
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3">
      <Row label={L('The text', 'الكلام')}>{(['short', 'long'] as const).map((s) => <button key={s} type="button" aria-pressed={size === s} onClick={() => { setSize(s); setDraft(null) }} className={chip(size === s)}>{s === 'short' ? L('Short', 'قصير') : L('Long + hashtags', 'طويل + هاشتاجات')}</button>)}</Row>
      {draft === null ? (
        <>
          <p dir={who === 'TOURISTS' ? 'ltr' : 'rtl'} className="whitespace-pre-line break-words rounded-xl bg-slate-50 p-3 text-sm leading-relaxed text-slate-800">{text}</p>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => copy(text)}><Copy className="me-2 h-4 w-4" /> {L('Copy', 'انسخ')}</Button>
            <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center justify-center rounded-md bg-emerald-600 px-3 text-sm font-semibold text-white"><MessageCircle className="me-2 h-4 w-4" /> {L('WhatsApp', 'واتساب')}</a>
          </div>
          {d.mayEdit && !special && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="ghost" onClick={() => setDraft(own ?? made.split('\n').slice(0, -1).join('\n'))}><Pencil className="me-1 h-4 w-4" /> {L('Write it my way', 'اكتبه بطريقتي')}</Button>
              {own && <Button size="sm" variant="ghost" disabled={t.busy} onClick={() => saveOwn(undefined)}><RotateCcw className="me-1 h-4 w-4" /> {L('Back to the ready text', 'ارجع للكلام الجاهز')}</Button>}
            </div>
          )}
        </>
      ) : (
        <>
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={size === 'short' ? 6 : 12} maxLength={size === 'short' ? 600 : 3000} dir={who === 'TOURISTS' ? 'ltr' : 'rtl'} aria-label={L('The text', 'الكلام')} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-sm" />
          <p className="text-xs text-slate-500">{L('The link is added by itself. No prices in the posts; seats and dates do not change by themselves in your own text.', 'اللينك بينضاف لوحده. من غير أسعار في البوستات. وفي كلامك إنت عدد الأماكن والمواعيد مش بيتغيّروا لوحدهم.')}</p>
          <div className="flex gap-2"><Button disabled={t.busy || draft.trim().length < 5} onClick={() => saveOwn(draft.trim())}>{L('Save', 'احفظ')}</Button><Button variant="outline" onClick={() => setDraft(null)}>{L('Cancel', 'إلغاء')}</Button></div>
        </>
      )}
      {d.marketing.reel && <details className="rounded-xl bg-violet-50 p-3 text-sm"><summary className="cursor-pointer font-semibold text-violet-900"><Download className="me-1 inline h-4 w-4" /> {L('Reel idea', 'فكرة الريل')}</summary><p className="mt-2 whitespace-pre-line text-slate-700">{d.marketing.reel}</p></details>}
    </div>
  )
}
