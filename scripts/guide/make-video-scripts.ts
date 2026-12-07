/**
 * Video user guide (owner 7/12 night: «جهّز دليل مستخدم كفيديو لكل حاجة… للحاجات اللي خلصت بس»).
 * Turns every step of the in-app guide (lib/guide/content.ts — the single source, kept up to date with each feature) into a
 * recording script: scenes = what to show on the screen + the Egyptian-Arabic voice-over + the words written on the screen.
 * Features still being changed are POSTPONED (listed in the index with the reason), so nobody records a screen that will move.
 *
 *   npx tsx scripts/guide/make-video-scripts.ts        → docs/video-guide/ (index README.md + one file per video)
 *
 * Re-run after the guide changes; hand-written notes belong in docs/video-guide/notes/ (never overwritten).
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { GUIDE, type GuideRole, type GuideStep } from '../../lib/guide/content'

const OUT = join(process.cwd(), 'docs', 'video-guide')

/** Screens / features that will still change before launch (docs/PLAN.md §1) — no video yet. */
const POSTPONED: { test: (s: GuideStep, role: GuideRole) => boolean; why: string }[] = [
  { test: (s) => /\/dashboard\/website|\/new-home|website-visitors/.test(s.href ?? '') || /الموقع وطلباته|زوار الموقع/.test(s.title), why: 'الموقع الرئيسي لسه هيتغيّر (الخطة خطوة 2)' },
  { test: (_s, r) => r === 'PARENT', why: 'صفحة ولي الأمر الرئيسية هتترسم من جديد (الخطة خطوة 3) — فيديوهات الأهالي بعدها' },
  { test: (s) => /reports-center|\/reports\/|business-growth|owner-board/.test(s.href ?? '') || /تقرير/.test(s.title), why: 'مراجعة كل التقارير لسه (الخطة خطوة 4)' },
  { test: (s) => /partner/.test(s.href ?? '') && /بوابة/.test(s.body), why: 'بوابة الشريك لسه (الخطة خطوة 6)' },
]

const ROLE_INFO: Record<GuideRole, { folder: string; login: string; who: string }> = {
  SETUP: { folder: '1-setup-owner', login: 'سوبر أدمن (نسخة التجربة)', who: 'المالك / الأدمن' },
  SECRETARY: { folder: '2-front-desk', login: 'سكرتيرة (نسخة التجربة)', who: 'الاستقبال' },
  ACCOUNTANT: { folder: '3-money', login: 'محاسب (نسخة التجربة)', who: 'المحاسب' },
  BRANCH_MANAGER: { folder: '4-branch-manager', login: 'مدير فرع (نسخة التجربة)', who: 'مدير الفرع' },
  TEACHER: { folder: '5-instructor', login: 'مدرب (نسخة التجربة)', who: 'المدرب' },
  PARENT: { folder: '6-parents', login: 'ولي أمر (نسخة التجربة)', who: 'ولي الأمر' },
  STUDENT: { folder: '7-students', login: 'طالب (نسخة التجربة)', who: 'الطالب' },
  FAQ: { folder: '8-common-questions', login: 'حسب السؤال', who: 'الكل' },
}

/** Sentences of a guide body; «A ← B ← C» paths and «quoted» buttons are kept whole. */
export function sentences(body: string): string[] {
  return body
    .split(/(?<=[.!؟?])\s+|(?<=:)\s+(?=[^«]*$)|\s*—\s*(?=[^»]*$)/u)
    .flatMap((x) => x.split(/(?<=\.)\s+/))
    .map((x) => x.trim())
    .filter((x) => x.length > 1)
}

/** What the viewer should SEE for one sentence: a path to click, buttons to highlight, or the screen itself. */
export function onScreen(sentence: string): { action: string; text: string } {
  const quoted = [...sentence.matchAll(/«([^»]{1,40})»/g)].map((m) => m[1])
  if (sentence.includes('←')) {
    const path = sentence.split(/[:.]/)[0].split('←').map((x) => x.replace(/[«»]/g, '').trim()).filter(Boolean)
    return { action: `اضغط بالترتيب: ${path.join(' ← ')} (الماوس يتحرك ببطء، وكل زرار يتعلّم بدايرة قبل الضغط)`, text: path.slice(-1)[0] ?? '' }
  }
  if (quoted.length) return { action: `علّم ${quoted.map((q) => `«${q}»`).join(' و')} على الشاشة (zoom خفيف) واضغط لو ده زرار`, text: quoted[0] }
  return { action: 'خليك على نفس الشاشة، الماوس يشاور على الجزء اللي بيتكلم عنه الكلام', text: '' }
}

/** ~2.3 spoken words a second in Egyptian Arabic, + 2 s for each click on screen. */
export function seconds(voice: string[], clicks: number): number {
  const words = voice.join(' ').split(/\s+/).filter(Boolean).length
  return Math.round(words / 2.3 + clicks * 2)
}

const slug = (_s: string, i: number) => `${String(i + 1).padStart(2, '0')}`
/** A file name the owner can read in Explorer: «01-صلّح البيانات كل أسبوع.md» (no characters Windows refuses). */
const fileName = (n: string, title: string) => `${n}-${title.replace(/[\/:*?"<>|«»]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60)}.md`

/** What is SAID: arrows are read as «and then», quote marks are not read. */
export function spoken(s: string): string {
  return s.replace(/\s*←\s*/g, ' وبعدين ').replace(/[«»]/g, '').replace(/\s*\/\s*/g, ' أو ').replace(/…/g, '، وغيرهم').replace(/\s+/g, ' ').trim()
}

function script(step: GuideStep, role: GuideRole, n: string): { md: string; secs: number } {
  const info = ROLE_INFO[role]
  const parts = sentences(step.body)
  const scenes = parts.map((p) => ({ voice: spoken(p), ...onScreen(p) }))
  const clicks = scenes.filter((s) => s.action.startsWith('اضغط') || s.action.includes('واضغط')).length
  const intro = `في الفيديو ده هنشوف: ${step.title}.`
  const outro = step.href ? `ولو نسيت أي خطوة، الشرح مكتوب في «دليل الاستخدام» جوه السيستم.` : 'ولو لسه فيه مشكلة كلّم الأدمن.'
  const secs = seconds([intro, ...parts, outro], clicks) + 6 // + logo in / out
  const rows = [
    `| 0 | لوجو TechNova (3 ثواني) ثم ${step.href ? `الشاشة \`${step.href}\`` : 'الرئيسية'} | ${intro} | ${step.title} |`,
    ...scenes.map((s, i) => `| ${i + 1} | ${s.action} | ${s.voice.replace(/\|/g, '/')} | ${s.text} |`),
    `| ${scenes.length + 1} | ارجع للشاشة الأولى + لوجو TechNova | ${outro} | — |`,
  ]
  const md = [
    `# ${n}. ${step.title}`,
    '',
    `- **لمين:** ${info.who}`,
    `- **المدة التقريبية:** ${Math.max(30, secs)} ثانية`,
    `- **الشاشة:** ${step.href ? `\`${step.href}\`` : 'حسب السؤال'}`,
    `- **ادخل بـ:** ${info.login}`,
    `- **قبل ما تسجّل:** نسخة التجربة فيها بيانات تجربة (طلاب وجروبات وفواتير). مفيش بيانات عائلات حقيقية على الشاشة أبدًا.`,
    '',
    '## المشاهد',
    '',
    '| # | على الشاشة | التعليق الصوتي (مصري) | كلام مكتوب على الشاشة |',
    '|---|---|---|---|',
    ...rows,
    '',
    '## النص كامل (للتسجيل الصوتي مرة واحدة)',
    '',
    [intro, ...scenes.map((x) => x.voice), spoken(outro)].join(' '),
    '',
  ].join('\n')
  return { md, secs: Math.max(30, secs) }
}

function main() {
  if (existsSync(OUT)) for (const d of readdirSync(OUT)) if (d !== 'notes') rmSync(join(OUT, d), { recursive: true, force: true })
  mkdirSync(OUT, { recursive: true })
  const index: string[] = []
  const later: string[] = []
  let total = 0
  let count = 0
  for (const section of GUIDE) {
    const info = ROLE_INFO[section.key]
    const made: string[] = []
    section.steps.forEach((step, i) => {
      const skip = POSTPONED.find((p) => p.test(step, section.key))
      if (skip) { later.push(`| ${section.ar} | ${step.title} | ${skip.why} |`); return }
      const n = slug(step.title, made.length)
      const { md, secs } = script(step, section.key, n)
      mkdirSync(join(OUT, info.folder), { recursive: true })
      const file = fileName(n, step.title)
      writeFileSync(join(OUT, info.folder, file), md, 'utf8')
      made.push(`| ${n} | [${step.title}](${encodeURI(`${info.folder}/${file}`)}) | ${Math.round(secs / 6) / 10} دقيقة |`)
      total += secs
      count++
      void i
    })
    if (made.length) index.push(`### ${section.ar} — ${section.en}`, '', '| # | الفيديو | المدة |', '|---|---|---|', ...made, '')
  }
  const readme = [
    '# دليل الاستخدام بالفيديو — اسكريبتات التسجيل',
    '',
    `${count} فيديو (حوالي ${Math.round(total / 60)} دقيقة كلهم). كل فيديو = ميزة واحدة خلصت، من 30 ثانية لـ 3 دقايق.`,
    'المصدر: «دليل الاستخدام» جوه السيستم (`lib/guide/content.ts`) — نفس الكلام اللي الموظف بيقراه، فالفيديو والدليل دايمًا متطابقين.',
    'اتعمل بالأمر: `npx tsx scripts/guide/make-video-scripts.ts` (اعمله تاني بعد أي تعديل في الدليل). ملاحظاتك اليدوية حطها في `notes/`.',
    '',
    '## إزاي تسجّل (نفس الطريقة لكل الفيديوهات)',
    '',
    '1. **نسخة التجربة بس** (`E2E_KEEP=1` أو النسخة المحلية ببيانات تجربة) — ممنوع أي بيانات عائلات حقيقية على الشاشة.',
    '2. **الشاشة:** 1920×1080، زووم المتصفح 125%، الوضع الفاتح، اللغة عربي، اقفل الإشعارات اللي مالهاش علاقة.',
    '3. **التسجيل:** OBS (مجاني) — الماوس بيتحرك ببطء، ودايرة حوالين كل زرار قبل ما تضغطه (OBS cursor highlight).',
    '4. **الصوت:** اقرا «النص كامل» مرة واحدة بهدوء وبصوت واضح، وبعدين ركّب المشاهد عليه. موسيقى خفيفة جدًا تحت.',
    '5. **الشكل الثابت:** لوجو TechNova 3 ثواني في الأول والآخر، العنوان مكتوب أول 3 ثواني، والكلام المكتوب في عمود «كلام مكتوب على الشاشة» يظهر تحت (مش على الزرار).',
    '6. **الموبايل:** فيديوهات المدرب والطالب سجّل منها نسخة موبايل كمان (الشاشة 390×844 من وضع الموبايل في المتصفح) — أغلبهم هيستخدموه من الموبايل.',
    '7. **فين يتحط:** جوه السيستم جنب كل خطوة في «دليل الاستخدام» (زرار ▶ — نضيفه لما الفيديوهات تخلص)، وقايمة يوتيوب «Unlisted» للتدريب.',
    '',
    '## الفيديوهات',
    '',
    ...index,
    '## مؤجّل (الشاشة لسه هتتغيّر — مانسجّلهاش دلوقتي)',
    '',
    '| القسم | الميزة | ليه |',
    '|---|---|---|',
    ...later,
    '',
  ].join('\n')
  writeFileSync(join(OUT, 'README.md'), readme, 'utf8')
  console.log(`video scripts: ${count} made, ${later.length} postponed, ~${Math.round(total / 60)} min → docs/video-guide`)
}

if (process.argv[1]?.includes('make-video-scripts')) main()
