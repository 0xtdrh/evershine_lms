'use client'

/**
 * 3-أ (S202 S204 S208 S210 S211) — the team's screen on the child's device while a practical part is open: 3 big buttons (check us,
 * we are stuck, finished), the new piece first, the harder challenge, the ready code, and the proof of the work.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { ROLE_LABEL, STATUS_LABEL, type Member, type TeamStatus } from '@/lib/lesson-plan/team-rules'

interface Data { team: { id: string; number: number; members: Member[]; status: TeamStatus; point: number; rung: number; pieceOk: boolean; points: string[]; needsPiece: boolean; rungs: string[]; stuckOn: string | null }; part: { type: string; title: string; student: string; steps: string; code: string; codeLang: string } | null; pieceTest: { piece: string; program: string; expect: string; ifNot: string } | null; stuckReasons: string[]; files: { id: string; kind: string; status: string }[]; simple: boolean; safety: string[] }

const copyText = (s: string) => navigator.clipboard?.writeText(s).then(() => true, () => false) ?? Promise.resolve(false)
async function smallPhoto(file: File): Promise<string> {
  const img = await createImageBitmap(file), k = Math.min(1, 1280 / Math.max(img.width, img.height)), cv = document.createElement('canvas')
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k)
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  let q = 0.8, out = cv.toDataURL('image/jpeg', q)
  while (out.length > 900_000 && q > 0.3) { q -= 0.15; out = cv.toDataURL('image/jpeg', q) }
  return out.split(',')[1]
}

export function TeamDevice({ token, version }: { token: string; version: number }) {
  const { pick } = useI18n()
  const [d, setD] = useState<Data | null>(null)
  const [stuck, setStuck] = useState(false)
  const [write, setWrite] = useState<'CODE' | 'SERIAL' | 'LINK' | null>(null)
  const [text, setText] = useState('')
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const camera = useRef<HTMLInputElement>(null)
  const load = useCallback(async () => {
    try { const j = await (await fetch(`/api/live/team?t=${encodeURIComponent(token)}`, { cache: 'no-store' })).json(); if (j.success) setD(j.data) } catch { /* the network dropped: keep what is on screen */ }
  }, [token])
  useEffect(() => { void load(); const t = setInterval(load, 4000); return () => clearInterval(t) }, [load, version])
  const send = async (body: Record<string, unknown>) => {
    setBusy(true); setMsg('')
    try {
      const r = await fetch('/api/live/team', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token, ...body }) }), j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(String(j?.error?.message ?? L('Try again', 'جرّب تاني')).split(' · ').slice(-1)[0])
      setStuck(false); setWrite(null); setText(''); if ('kind' in body) setMsg(L('Sent to the instructor ✓', 'اتبعت للمدرب ✓')); await load()
    } catch (e) { setMsg(e instanceof TypeError ? L('No connection — try again', 'مفيش نت — جرّب تاني') : (e as Error).message) } finally { setBusy(false) }
  }
  if (!d?.part) return null
  const t = d.team, st = STATUS_LABEL[t.status], big = 'min-h-16 rounded-2xl px-3 text-lg font-bold disabled:opacity-50', small = 'min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800'
  const download = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([d.part!.code], { type: 'text/plain' })); a.download = `${(d.part!.title || 'code').replace(/[^\p{L}\p{N}]+/gu, '_').slice(0, 40)}.${d.part!.codeLang || 'txt'}`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
  return (
    <section className="space-y-3 rounded-3xl border-2 border-indigo-200 bg-indigo-50/50 p-3">
      <div className="flex items-center justify-between gap-2"><p className="text-lg font-bold text-slate-900">{L('Team', 'فريق')} {t.number}</p><span className={`rounded-full px-3 py-1 text-sm ${st[2]}`}>{pick(st[0], st[1])}</span></div>
      <p className="text-sm text-slate-700">{t.members.map((m) => `${m.name}${m.role ? ` ${ROLE_LABEL[m.role][2]} ${pick(ROLE_LABEL[m.role][0], ROLE_LABEL[m.role][1])}` : ''}`).join(' · ')}</p>
      {!!d.safety.length && <p className="rounded-xl bg-amber-50 p-2 text-sm text-amber-900">🦺 {d.safety.join(' · ')}</p>}
      {(d.part.student || d.part.steps) && <p className="whitespace-pre-wrap text-base text-slate-900">{d.part.steps || d.part.student}</p>}
      {d.part.code && <div className="flex flex-wrap gap-2"><button type="button" className={small} onClick={async () => setMsg((await copyText(d.part!.code)) ? L('Copied', 'اتنسخ') : L('Copy it by hand', 'انسخه بإيدك'))}>📋 {L('Copy the code', 'انسخ الكود')}</button><button type="button" className={small} onClick={download}>⬇️ {L('Download it', 'نزّله')}</button></div>}
      {!!t.points.length && <ol className="space-y-1">{t.points.map((p, i) => <li key={i} className={`flex items-center gap-2 rounded-xl p-2 text-sm ${i < t.point ? 'bg-emerald-50 text-emerald-900' : i === t.point ? 'bg-white font-semibold text-slate-900' : 'text-slate-500'}`}><span>{i < t.point ? '✅' : i === t.point ? '👉' : '○'}</span>{p}</li>)}</ol>}
      {d.pieceTest ? (
        <div className="space-y-2 rounded-2xl bg-white p-3">
          <p className="font-bold">🔌 {L('First: test the new piece alone', 'الأول: اختبروا القطعة الجديدة لوحدها')}</p>
          {d.pieceTest.piece && <p className="text-sm">{d.pieceTest.piece}</p>}{d.pieceTest.program && <pre dir="ltr" className="max-h-48 overflow-auto rounded-lg bg-slate-100 p-2 text-xs">{d.pieceTest.program}</pre>}
          {d.pieceTest.expect && <p className="text-sm">👀 {d.pieceTest.expect}</p>}{d.pieceTest.ifNot && <details className="text-sm"><summary className="min-h-9 cursor-pointer">{L('It did not work?', 'مااشتغلتش؟')}</summary>{d.pieceTest.ifNot}</details>}
          <button type="button" disabled={busy} className={`${big} w-full bg-emerald-600 text-white`} onClick={() => send({ move: 'PIECE' })}>✅ {L('The piece works', 'القطعة شغالة')}</button>
        </div>
      ) : t.status !== 'DONE' && (
        <button type="button" disabled={busy || t.status === 'ASKING'} className={`${big} w-full bg-indigo-600 text-white`} onClick={() => send({ move: 'ASK' })}>{t.status === 'ASKING' ? L('The instructor is coming…', 'المدرب جاي لكم…') : `✋ ${L('Come and check us', 'تعالى شوفنا')}`}</button>
      )}
      {t.status !== 'DONE' && (t.status === 'STUCK' ? <button type="button" disabled={busy} className={`${big} w-full bg-white text-emerald-700`} onClick={() => send({ move: 'UNSTUCK' })}>{L('We solved it 💪', 'حلّيناها 💪')}</button> : <button type="button" disabled={busy} className={`${big} w-full bg-rose-100 text-rose-800`} onClick={() => (d.stuckReasons.length && !d.simple ? setStuck(!stuck) : send({ move: 'STUCK' }))}>🆘 {L('We are stuck', 'واقفين')}</button>)}
      {stuck && <div className="flex flex-wrap gap-2">{[...d.stuckReasons, L('Something else', 'حاجة تانية')].map((r) => <button key={r} type="button" disabled={busy} className={small} onClick={() => send({ move: 'STUCK', reason: r })}>{r}</button>)}</div>}
      {t.status === 'DONE' && <p className="rounded-2xl bg-emerald-100 p-3 text-center text-lg font-bold text-emerald-900">🎉 {L('Your team finished!', 'فريقكم خلّص!')}</p>}
      {t.rungs[t.rung] && (t.status === 'DONE' || t.rung > 0) && <p className="rounded-xl bg-white p-2 text-sm">🏔️ {t.rungs[t.rung]}</p>}
      {t.status === 'DONE' && t.rung + 1 < t.rungs.length && <button type="button" disabled={busy} className={`${big} w-full bg-violet-600 text-white`} onClick={() => send({ move: 'HARDER' })}>🚀 {L('A harder challenge', 'تحدي أصعب')}</button>}
      <div className="space-y-2 border-t border-indigo-100 pt-2">
        <p className="text-xs text-slate-600">{L('Show your work. In the picture: hands and the project only, no faces.', 'ورّونا شغلكم. في الصورة: الإيد والمشروع بس، من غير وشوش.')}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} className={small} onClick={() => camera.current?.click()}>📷 {L('Picture', 'صورة')}</button>
          <input ref={camera} type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { await send({ kind: 'PHOTO', photo: await smallPhoto(f) }) } catch { setMsg(L('This picture cannot be read', 'الصورة دي مش بتتقرا')) } }} />
          {!d.simple && (['CODE', 'SERIAL', 'LINK'] as const).map((k) => <button key={k} type="button" className={small} onClick={() => setWrite(write === k ? null : k)}>{{ CODE: L('Code', 'الكود'), SERIAL: 'Serial', LINK: L('Project link', 'لينك المشروع') }[k]}</button>)}
          {d.files.map((f) => <span key={f.id} className="inline-flex min-h-11 items-center rounded-xl bg-white px-2 text-sm">{f.kind === 'PHOTO' ? '📷' : '📄'}{f.status === 'APPROVED' ? '✅' : f.status === 'REFUSED' ? '↩️' : '⏳'}</span>)}
        </div>
        {write && <div className="space-y-2"><textarea dir="ltr" aria-label={write} className="min-h-24 w-full rounded-xl border border-slate-300 bg-white p-2 font-mono text-sm" maxLength={20000} value={text} onChange={(e) => setText(e.target.value)} /><button type="button" disabled={busy || !text.trim()} className={small} onClick={() => send({ kind: write, text })}>{L('Send', 'ابعت')}</button></div>}
      </div>
      {msg && <p role="status" className="text-center text-sm text-slate-800">{msg}</p>}
    </section>
  )
}
