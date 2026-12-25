'use client'

/** The games tool: choose a template (cards), fill simple fields, see it on a phone beside it with the child's own player (S1913 / S1917). */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { GamePlayer } from '../GamePlayer'
import { GameIntro, mediaUrl } from '../Sym'
import { ArenaEditor } from '@/components/robot/RobotArena'
import { SKILLS, SKILL_NAMES, TEMPLATES, TEMPLATE_SKILL, type Round, type Skill } from '@/lib/daily/rules'
import { TEMPLATE_INFO, addSymbol, dataOf, takesSymbols, type Form } from './form'
import { PicturePicker, VoiceRecorder } from './MediaPicker'

const input = 'h-11 w-full rounded-xl border border-slate-200 px-3 text-sm'
type Preview = { round: Round; key: { answer: unknown }; result?: { correct: boolean; score: number; max: number } | null }

export function GameMaker({ start, onClose, onSaved }: { start: Form; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(start)
  const [seed, setSeed] = useState(1)
  const [preview, setPreview] = useState<Preview | null>(null)
  const [lib, setLib] = useState<'' | 'symbols' | 'picture'>('')
  const info = TEMPLATE_INFO[f.template]
  const save = useMutation({
    mutationFn: () => {
      const body = JSON.stringify({ template: f.template, titleAr: f.titleAr, titleEn: f.titleEn, skill: f.skill, ageMin: f.ageMin, ageMax: f.ageMax, difficulty: f.difficulty, data: dataOf(f), imageId: f.imageId, voiceId: f.voiceId })
      return f.id ? fetchApi(`/api/daily/games/${f.id}`, { method: 'PATCH', body }) : fetchApi('/api/daily/games', { method: 'POST', body })
    },
    onSuccess: () => { notify.success(L('Saved as a draft', 'اتحفظت مسودة')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const doPreview = async (s: number, answer?: unknown) => {
    try { setPreview(await fetchApi<Preview>('/api/daily/preview', { method: 'POST', body: JSON.stringify({ template: f.template, data: dataOf(f), difficulty: f.difficulty, seed: `p${s}`, ...(answer !== undefined ? { answer } : {}) }) })) } catch (e) { notify.error((e as Error).message) }
  }
  const noText = f.template === 'MAZE' || f.template === 'ROBOT' || (f.template === 'PATTERN' && f.mode === 'NUMBERS')
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-4 rounded-2xl border bg-white p-4">
        {!f.id && <div>
          <p className="mb-2 text-sm font-bold">1. {L('The kind of game', 'نوع اللعبة')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="radiogroup">{TEMPLATES.map((t) => { const i = TEMPLATE_INFO[t]; return (
            <button key={t} type="button" role="radio" aria-checked={f.template === t} data-testid={`daily-t-${t}`} onClick={() => { setF({ ...f, template: t, skill: TEMPLATE_SKILL[t], text: '' }); setPreview(null) }}
              className={`rounded-xl border-2 p-2 text-start ${f.template === t ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}`}><span className="text-xl">{i.icon}</span> <b className="text-sm">{L(i.name[0], i.name[1])}</b><span className="block text-[11px] text-slate-500">{L(i.what[0], i.what[1])}</span></button>) })}</div>
        </div>}
        <div className="space-y-3">
          <p className="text-sm font-bold">{f.id ? `${info.icon} ${L(info.name[0], info.name[1])}` : `2. ${L('What is inside', 'جواها إيه')}`}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm">{L('Title (Arabic)', 'العنوان بالعربي')}<input value={f.titleAr} onChange={(e) => setF({ ...f, titleAr: e.target.value })} className={input} data-testid="daily-title" /></label>
            <label className="text-sm">{L('Title (English)', 'العنوان بالإنجليزي')}<input value={f.titleEn} dir="ltr" onChange={(e) => setF({ ...f, titleEn: e.target.value })} className={input} /></label>
          </div>
          {f.template === 'PATTERN' && <label className="block text-sm">{L('Kind', 'النوع')}<select value={f.mode} onChange={(e) => setF({ ...f, mode: e.target.value as 'NUMBERS' })} className={input}><option value="SYMBOLS">{L('Symbols', 'رموز')}</option><option value="NUMBERS">{L('Numbers (made by itself)', 'أرقام (بتتعمل لوحدها)')}</option></select></label>}
          {f.template === 'MAZE' && <label className="block text-sm">{L('Walls', 'الحيطان')}: {Math.round(f.walls * 100)}%<input type="range" min={0} max={0.4} step={0.05} value={f.walls} onChange={(e) => setF({ ...f, walls: Number(e.target.value) })} className="w-full" /></label>}
          {f.template === 'ROBOT' && <><p className="text-sm">{L(info.help[0], info.help[1])}</p><ArenaEditor value={f.arena ?? {}} onChange={(arena) => setF((x) => ({ ...x, arena }))} /></>}
          {!noText && <div className="space-y-1">
            <label className="block text-sm">{L(info.help[0], info.help[1])}<textarea rows={5} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} className="w-full rounded-xl border border-slate-200 p-3 text-sm" data-testid="daily-text" /></label>
            <div className="flex flex-wrap gap-2">
              {!f.text.trim() && <button type="button" onClick={() => setF({ ...f, text: info.example })} className="min-h-10 rounded-xl border px-3 text-xs" data-testid="daily-example">✨ {L('Start from an example', 'ابدأ من مثال')}</button>}
              {takesSymbols(f.template) && <button type="button" onClick={() => setLib(lib === 'symbols' ? '' : 'symbols')} className="min-h-10 rounded-xl border px-3 text-xs" data-testid="daily-library">🖼️ {L('Icons and pictures', 'أيقونات وصور')}</button>}
            </div>
            {lib === 'symbols' && <PicturePicker onPick={(s) => setF((x) => ({ ...x, text: addSymbol(x.template, x.text, s) }))} />}
          </div>}
          {f.template === 'MEMORY' && <label className="block text-sm">{L('Seconds to look', 'ثواني الشوفان')}<input type="number" min={2} max={15} value={f.showSeconds} onChange={(e) => setF({ ...f, showSeconds: Number(e.target.value) })} className={input} /></label>}
        </div>
        <details className="rounded-xl border border-slate-200 p-3" open={!!(f.imageId || f.voiceId)}>
          <summary className="cursor-pointer text-sm font-bold">{f.id ? '' : '3. '}{L('A picture and a voice (for the young ones, optional)', 'صورة وصوت (للصغيرين، اختياري)')}</summary>
          <div className="mt-3 space-y-3">
            <VoiceRecorder voiceId={f.voiceId} onChange={(voiceId) => setF((x) => ({ ...x, voiceId }))} />
            <div className="flex items-center gap-2">{/* eslint-disable-next-line @next/next/no-img-element */}
              {f.imageId && <img src={mediaUrl(f.imageId)} alt="" className="h-14 w-14 rounded-lg border object-contain" />}
              <button type="button" onClick={() => setLib(lib === 'picture' ? '' : 'picture')} className="min-h-11 rounded-xl border px-4 text-sm">{f.imageId ? L('Change the picture', 'غيّر الصورة') : L('A picture above the game', 'صورة فوق اللعبة')}</button>
              {f.imageId && <button type="button" onClick={() => setF({ ...f, imageId: null })} className="min-h-11 px-2 text-sm text-rose-700">{L('Remove', 'شيلها')}</button>}</div>
            {lib === 'picture' && <PicturePicker onlyPictures onPick={(s) => { setF((x) => ({ ...x, imageId: s.replace('img:', '') })); setLib('') }} />}
          </div>
        </details>
        <div className="space-y-3">
          <p className="text-sm font-bold">{f.id ? '' : '4. '}{L('For whom', 'لمين')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="col-span-2 text-sm">{L('Skill', 'المهارة')}<select value={f.skill} onChange={(e) => setF({ ...f, skill: e.target.value as Skill })} className={input}>{SKILLS.map((k) => <option key={k} value={k}>{L(SKILL_NAMES[k][0], SKILL_NAMES[k][1])}</option>)}</select></label>
            <label className="text-sm">{L('Age from', 'السن من')}<input type="number" min={4} max={18} value={f.ageMin} onChange={(e) => setF({ ...f, ageMin: Number(e.target.value) })} className={input} /></label>
            <label className="text-sm">{L('to', 'لحد')}<input type="number" min={4} max={18} value={f.ageMax} onChange={(e) => setF({ ...f, ageMax: Number(e.target.value) })} className={input} /></label>
          </div>
          <label className="block text-sm">{L('Difficulty', 'الصعوبة')}: {f.difficulty}<input type="range" min={1} max={5} value={f.difficulty} onChange={(e) => setF({ ...f, difficulty: Number(e.target.value) })} className="w-full" /></label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => doPreview(seed)} className="h-11 rounded-xl border px-4 text-sm" data-testid="daily-preview">{L('Preview', 'معاينة')}</button>
          <button type="button" onClick={() => { setSeed(seed + 1); void doPreview(seed + 1) }} className="h-11 rounded-xl border px-4 text-sm">{L('Another copy', 'نسخة تانية')}</button>
          <button type="button" disabled={save.isPending || !f.titleAr.trim()} onClick={() => save.mutate()} className="h-11 rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50" data-testid="daily-save">{L('Save draft', 'احفظ مسودة')}</button>
          <button type="button" onClick={onClose} className="h-11 rounded-xl px-4 text-sm text-slate-500">{L('Cancel', 'إلغاء')}</button>
        </div>
      </div>
      <div className="h-fit rounded-[2rem] border-8 border-slate-800 bg-slate-50 p-4 lg:sticky lg:top-4" data-testid="daily-phone">
        {preview ? <>
          <GameIntro imageId={f.imageId} voiceId={f.voiceId} />
          <GamePlayer key={JSON.stringify(preview.round)} round={preview.round} onAnswer={(a) => doPreview(seed, a)} />
          {preview.result && <p className={`mt-3 rounded-xl p-2 text-center text-sm font-bold ${preview.result.correct ? 'bg-emerald-100' : 'bg-rose-100'}`} data-testid="daily-preview-result">{preview.result.correct ? L('Right ✅', 'صح ✅') : L(`Wrong (${preview.result.score}/${preview.result.max})`, `غلط (${preview.result.score}/${preview.result.max})`)}</p>}
        </> : <p className="py-16 text-center text-sm text-slate-400">{L('Press «Preview» to try the game like a child', 'دوس «معاينة» وجرّب اللعبة كأنك طفل')}</p>}
      </div>
    </section>
  )
}
