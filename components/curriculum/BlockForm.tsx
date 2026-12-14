'use client'

/** LMS L1: add / edit form of one curriculum content block (type-specific fields + upload to private Cloudinary). */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ProtectedUploader, type UploadedVideo } from '@/components/videos/ProtectedUploader'
import { InteractiveEditor } from '@/components/videos/InteractiveEditor'
import { useState } from 'react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { COMING_TYPES, EMBED_HOSTS, type BlockType } from '@/lib/curriculum/blocks'
import { ToolPicker } from './ToolPicker'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Loader2, Upload } from 'lucide-react'
import { Markdown } from './BlockView'
import { AssignmentForm, blankAssignment } from '@/components/assignments/AssignmentForm'
import { QuizForm, blankQuiz } from '@/components/quizzes/QuizForm'
import { L } from '@/lib/i18n/client'
import { Label } from '@/components/ui/label'

interface Sign { timestamp: number; signature: string; cloudName: string; apiKey: string; folder: string; allowedFormats: string; type: string }
export interface Media { publicId: string; resourceType: 'image' | 'video' | 'raw'; format?: string; bytes?: number; originalName?: string }

const MAX_MB = 100

/** Uploads one file straight to Cloudinary (private) with a server signature. */
export async function uploadCurriculumFile(file: File): Promise<Media> {
  if (file.size > MAX_MB * 1024 * 1024) throw new Error(L(`The file is larger than ${MAX_MB} MB`, `الملف أكبر من ${MAX_MB} ميجا`))
  const s = await fetchApi<Sign>('/api/curriculum/media/sign', { method: 'POST' })
  const fd = new FormData()
  fd.append('file', file)
  fd.append('api_key', s.apiKey)
  fd.append('timestamp', String(s.timestamp))
  fd.append('signature', s.signature)
  fd.append('folder', s.folder)
  fd.append('allowed_formats', s.allowedFormats)
  fd.append('type', s.type)
  const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/auto/upload`, { method: 'POST', body: fd })
  const j = await res.json()
  if (!res.ok) throw new Error(j?.error?.message || L('Upload failed', 'الرفع فشل'))
  return { publicId: j.public_id, resourceType: j.resource_type, format: j.format, bytes: j.bytes, originalName: file.name.slice(0, 200) }
}

export interface BlockDraft { type: BlockType; audience: string; titleEn: string; titleAr: string; data: Record<string, unknown> }

export const TYPE_LABELS: Record<BlockType, string> = {
  TEXT: 'Text', IMAGE: 'Image', VIDEO: 'Video', FILE: 'File / PDF', LINK: 'Link', CODE: 'Code', EMBED: 'Embedded tool',
  H5P: 'Interactive activity (H5P)', HTML: 'HTML file (slides / activity)', QUIZ: 'Quiz', ASSIGNMENT: 'Assignment', TOOL: 'Tool (Scratch, Wokwi, Tinkercad…)',
}
const TYPE_AR: Record<BlockType, string> = {
  TEXT: 'نص', IMAGE: 'صورة', VIDEO: 'فيديو', FILE: 'ملف / PDF', LINK: 'لينك', CODE: 'كود', EMBED: 'أداة مدمجة',
  H5P: 'نشاط تفاعلي (H5P)', HTML: 'ملف HTML (عرض / نشاط)', QUIZ: 'كويز', ASSIGNMENT: 'واجب', TOOL: 'أداة (Scratch، Wokwi، Tinkercad…)',
}
/** Content type name in the page language. */
export const blockTypeLabel = (t: BlockType) => L(TYPE_LABELS[t] ?? t, TYPE_AR[t] ?? t)

export function blankData(type: BlockType): Record<string, unknown> {
  if (type === 'TEXT') return { textEn: '', textAr: '' }
  if (type === 'CODE') return { language: 'python', code: '' }
  if (type === 'EMBED') return { url: '', height: 480 }
  if (type === 'LINK') return { url: '' }
  if (type === 'TOOL') return { url: '', height: 600, instructionsEn: '', instructionsAr: '' }
  if (type === 'H5P') return { height: 640 }
  if (type === 'HTML') return { height: 640, doneButton: true }
  if (type === 'FILE') return { downloadable: false }
  if (type === 'ASSIGNMENT') return blankAssignment()
  if (type === 'QUIZ') return blankQuiz()
  return {}
}

const area = 'min-h-[160px] w-full rounded-md border border-slate-200 bg-white p-2 text-sm'

export function BlockForm({ value, onChange, subjectId }: { value: BlockDraft; onChange: (v: BlockDraft) => void; subjectId?: string }) {
  const [uploading, setUploading] = useState(false)
  // S91: the check shown after an HTML file is uploaded
  const [htmlCheck, setHtmlCheck] = useState<{ bytes: number; gzBytes: number; questions: number; optionButtons: number; blocked: string[]; usesTechNova: boolean; slides: number } | null>(null)
  const [showPreview, setShowPreview] = useState(false)
  const d = value.data
  const set = (patch: Record<string, unknown>) => onChange({ ...value, data: { ...d, ...patch } })
  const media = d.media as Media | undefined

  const pickFile = async (accept: string) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      setUploading(true)
      try { set({ media: await uploadCurriculumFile(f) }); notify.success(L('Uploaded', 'اترفع')) } catch (e) { notify.error((e as Error).message) } finally { setUploading(false) }
    }
    input.click()
  }
  const uploadBtn = (accept: string) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" size="sm" variant="outline" className="gap-1" disabled={uploading} onClick={() => pickFile(accept)}>
        {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {media ? L('Replace file', 'غيّر الملف') : L('Upload file', 'ارفع ملف')}
      </Button>
      {media && <span className="text-xs text-slate-500">{media.originalName ?? media.publicId} {media.bytes ? `· ${(media.bytes / 1024 / 1024).toFixed(1)} MB` : ''}</span>}
    </div>
  )

  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('Title (English, optional)', 'العنوان (إنجليزي، اختياري)')}</span><Input value={value.titleEn} onChange={(e) => onChange({ ...value, titleEn: e.target.value })} /></label>
        <label className="space-y-1" dir="rtl"><span className="text-xs text-slate-500">العنوان (عربي، اختياري)</span><Input value={value.titleAr} onChange={(e) => onChange({ ...value, titleAr: e.target.value })} /></label>
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('Who sees it', 'مين يشوفه')}</span>
          <Select value={value.audience} onValueChange={(a) => onChange({ ...value, audience: a })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="BOTH">{L('Instructor + students', 'المدرب والطلبة')}</SelectItem>
              <SelectItem value="INSTRUCTOR">{L('Instructor only', 'المدرب بس')}</SelectItem>
              <SelectItem value="STUDENT">{L('Students only', 'الطلبة بس')}</SelectItem>
            </SelectContent>
          </Select>
        </label>
      </div>

      {value.type === 'TEXT' && (
        <>
          <div className="flex justify-between text-xs text-slate-500"><span>{L('Markdown: **bold**, # heading, - list, [link](https://…), tables.', 'Markdown: **عريض**، # عنوان، - قائمة، [لينك](https://…)، جداول.')}</span><button type="button" className="text-indigo-600" onClick={() => setShowPreview(!showPreview)}>{showPreview ? L('Edit', 'تعديل') : L('Preview', 'معاينة')}</button></div>
          {showPreview ? (
            <div className="grid gap-3 sm:grid-cols-2"><Markdown text={(d.textEn as string) || ''} /><div dir="rtl"><Markdown text={(d.textAr as string) || ''} /></div></div>
          ) : (
            <div className="grid gap-2 sm:grid-cols-2">
              <textarea className={area} placeholder={L('English', 'إنجليزي')} value={(d.textEn as string) ?? ''} onChange={(e) => set({ textEn: e.target.value })} />
              <textarea className={area} dir="rtl" placeholder="عربي" value={(d.textAr as string) ?? ''} onChange={(e) => set({ textAr: e.target.value })} />
            </div>
          )}
        </>
      )}
      {value.type === 'IMAGE' && (
        <>
          {uploadBtn('image/*')}
          <div className="grid gap-2 sm:grid-cols-2">
            <Input placeholder={L('Caption (English)', 'التعليق (إنجليزي)')} value={(d.captionEn as string) ?? ''} onChange={(e) => set({ captionEn: e.target.value })} />
            <Input dir="rtl" placeholder="التعليق (عربي)" value={(d.captionAr as string) ?? ''} onChange={(e) => set({ captionAr: e.target.value })} />
          </div>
        </>
      )}
      {value.type === 'VIDEO' && (
        <>
          <p className="text-xs text-slate-500">{L('Upload a protected video: it is encrypted on this computer, then uploaded. A YouTube / Vimeo link is not protected, and a paid recorded course refuses it.', 'ارفع فيديو محمي: بيتشفر على الجهاز ده وبعدين بيترفع. لينك YouTube / Vimeo مش محمي، والكورس المسجل المدفوع بيرفضه.')}</p>
          <ProtectedUploader current={(d.protected as UploadedVideo | undefined) ?? null} onDone={(v) => set({ protected: v, media: undefined, url: undefined })} />
          {!!d.media && !d.protected && <p className="text-xs font-semibold text-amber-700">{L('This is an old unprotected file. Upload it again to protect it.', 'ده ملف قديم مش محمي. ارفعه تاني علشان يتحمى.')}</p>}
          <Input placeholder="https://www.youtube.com/watch?v=…" value={(d.url as string) ?? ''} onChange={(e) => set({ url: e.target.value || undefined, ...(e.target.value ? { protected: undefined } : {}) })} />
          {/* S75: questions / notes / chapters inside the video */}
          <InteractiveEditor value={d.interactive} onChange={(v) => set({ interactive: v ?? undefined })} subjectId={subjectId} />
        </>
      )}
      {value.type === 'FILE' && (
        <>
          {uploadBtn('.pdf,.pptx,.docx,.xlsx,.zip,.ino,.py,.sb3,.stl,.mp3,.wav')}
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={!!d.downloadable} onChange={(e) => set({ downloadable: e.target.checked })} /> {L('Allow download (otherwise a PDF opens inside the page only)', 'اسمح بالتحميل (غير كده الـ PDF بيتفتح جوه الصفحة بس)')}</label>
        </>
      )}
      {value.type === 'LINK' && <div className="space-y-1"><Label>{L('Link', 'اللينك')}</Label><Input dir="ltr" placeholder="https://…" value={(d.url as string) ?? ''} onChange={(e) => set({ url: e.target.value })} /></div>}
      {value.type === 'CODE' && (
        <>
          <Select value={(d.language as string) ?? 'python'} onValueChange={(l) => set({ language: l })}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>{['python', 'cpp', 'arduino', 'javascript', 'html', 'css', 'java', 'text'].map((l) => <SelectItem key={l} value={l}>{l}</SelectItem>)}</SelectContent>
          </Select>
          <textarea dir="ltr" className={`${area} font-mono text-xs`} value={(d.code as string) ?? ''} onChange={(e) => set({ code: e.target.value })} />
        </>
      )}
      {value.type === 'EMBED' && (
        <>
          <Input placeholder="https://scratch.mit.edu/projects/…/embed" value={(d.url as string) ?? ''} onChange={(e) => set({ url: e.target.value })} />
          <label className="flex items-center gap-2 text-xs">{L('Height (px)', 'الارتفاع (px)')} <Input type="number" className="h-8 w-24" value={Number(d.height) || 480} onChange={(e) => set({ height: Number(e.target.value) || 480 })} /></label>
          <p className="text-xs text-slate-400">{L('Allowed sites', 'المواقع المسموحة')}: {EMBED_HOSTS.join(', ')} {L('+ the tools list (use "Tool" for those)', '+ قايمة الأدوات (استخدم «أداة» ليها)')}</p>
        </>
      )}
      {value.type === 'H5P' && (
        <>
          <p className="text-xs text-slate-500">{L('Make the activity with the free Lumi editor (lumi.education) or h5p.org, save it as a .h5p file and upload it here. Students play it inside the lesson; their score is saved.', 'اعمل النشاط ببرنامج Lumi المجاني (lumi.education) أو h5p.org، احفظه كملف ‎.h5p‎ وارفعه هنا. الطلبة بيلعبوه جوه الدرس ودرجتهم بتتسجل.')}</p>
          {uploadBtn('.h5p')}
          <label className="flex items-center gap-2 text-xs">{L('Height (px)', 'الارتفاع (px)')} <Input type="number" className="h-8 w-24" value={Number(d.height) || 640} onChange={(e) => set({ height: Number(e.target.value) || 640 })} /></label>
        </>
      )}
      {value.type === 'HTML' && (
        <>
          <p className="text-xs text-slate-500">{L('Upload a single .html file (slides or an activity, pictures inside the file, up to 10 MB). It runs inside the lesson in a closed frame: it cannot reach the internet or the student account (Google fonts are allowed). To tick the lesson by itself, the file calls TechNova.done(score, max).', 'ارفع ملف ‎.html‎ واحد (عرض أو نشاط، الصور جوه الملف، لحد 10 ميجا). بيشتغل جوه الدرس في إطار مقفول: مايقدرش يوصل للإنترنت ولا لحساب الطالب (خطوط جوجل مسموحة). علشان الدرس يتعلّم لوحده الملف ينادي TechNova.done(score, max).')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="outline" className="gap-1" disabled={uploading} onClick={() => {
              const input = document.createElement('input'); input.type = 'file'; input.accept = '.html,.htm'
              input.onchange = async () => {
                const f = input.files?.[0]; if (!f) return
                setUploading(true)
                try {
                  // S84: the file goes to our own server (kept compressed in the database, private)
                  const r = await fetch('/api/curriculum/html-files', { method: 'POST', headers: { 'Content-Type': 'text/html', 'x-file-name': encodeURIComponent(f.name) }, body: f })
                  const j = await r.json().catch(() => null)
                  if (!r.ok || !j?.success) throw new Error(j?.error?.message || L('Upload failed', 'الرفع فشل'))
                  set({ fileId: j.data.fileId, name: j.data.name, bytes: j.data.bytes }); setHtmlCheck(j.data.check ?? null); notify.success(L('Uploaded', 'اترفع'))
                } catch (e) { notify.error((e as Error).message) } finally { setUploading(false) }
              }
              input.click()
            }}>
              {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />} {d.fileId ? L('Replace file', 'غيّر الملف') : L('Upload file', 'ارفع ملف')}
            </Button>
            {d.fileId ? <span className="text-xs text-slate-500">{String(d.name ?? '')} {d.bytes ? `· ${(Number(d.bytes) / 1024 / 1024).toFixed(1)} MB` : ''}</span> : null}
          </div>
          {htmlCheck && (
            <div className="space-y-1 rounded-lg border border-sky-200 bg-sky-50 p-2 text-xs text-slate-700">
              <p className="font-semibold text-slate-900">{L('File check', 'فحص الملف')}</p>
              <p>{L(`${htmlCheck.slides} slide(s) · ${htmlCheck.questions} question(s) found (answers are saved by themselves) · ${(htmlCheck.bytes / 1024 / 1024).toFixed(1)} MB (${(htmlCheck.gzBytes / 1024 / 1024).toFixed(1)} MB stored)`, `${htmlCheck.slides} شريحة · لقيت ${arCount(htmlCheck.questions, AR_NOUN.question)} (الإجابات بتتسجل لوحدها) · ${(htmlCheck.bytes / 1024 / 1024).toFixed(1)} ميجا (${(htmlCheck.gzBytes / 1024 / 1024).toFixed(1)} ميجا بعد الضغط)`)}</p>
              {htmlCheck.usesTechNova && <p className="text-emerald-700">{L('The file talks to TechNova (save / answers / done).', 'الملف بيكلّم TechNova (حفظ / إجابات / خلّصت).')}</p>}
              {htmlCheck.blocked.length > 0 ? <p className="text-rose-700">{L(`Will be blocked (from outside): ${htmlCheck.blocked.join(', ')} — put these inside the file.`, `هيتمنع (جاي من برا): ${htmlCheck.blocked.join('، ')} — حطه جوه الملف.`)}</p> : <p className="text-emerald-700">{L('Nothing from outside: it works offline in the closed frame.', 'مفيش حاجة من برا: هيشتغل كامل في الإطار المقفول.')}</p>}
            </div>
          )}
          <label className="flex items-center gap-2 text-xs">{L('Height (px)', 'الارتفاع (px)')} <Input type="number" className="h-8 w-24" value={Number(d.height) || 640} onChange={(e) => set({ height: Number(e.target.value) || 640 })} /></label>
          <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={d.doneButton !== false} onChange={(e) => set({ doneButton: e.target.checked })} /> {L('Show a «I finished» button under it', 'اظهر زرار «خلّصت» تحته')}</label>
        </>
      )}
      {value.type === 'TOOL' && <ToolPicker data={d} onChange={(patch) => set(patch)} />}
      {value.type === 'QUIZ' && <QuizForm data={d} onChange={(nd) => onChange({ ...value, data: nd })} subjectId={subjectId} />}
      {value.type === 'ASSIGNMENT' && <AssignmentForm data={d} onChange={(nd) => onChange({ ...value, data: nd })} subjectId={subjectId} />}
      {COMING_TYPES.includes(value.type) && (
        <>
          <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">{L('This type is built in a later stage. You can add a placeholder now (with a note) and fill it later.', 'النوع ده هيتعمل في مرحلة جاية. تقدر تضيفه دلوقتي بملاحظة وتكمّله بعدين.')}</p>
          <Input placeholder={L('Note', 'ملاحظة')} value={(d.note as string) ?? ''} onChange={(e) => set({ note: e.target.value })} />
        </>
      )}
    </div>
  )
}
