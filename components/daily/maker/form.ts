/** The games tool: simple fields ⇄ the template's data (no code for the curriculum team). Pure (tests/daily-more-games.test.ts). */
import type { Skill, Template } from '@/lib/daily/rules'

export type Form = { id?: string; template: Template; titleAr: string; titleEn: string; skill: Skill; ageMin: number; ageMax: number; difficulty: number; text: string; mode: 'NUMBERS' | 'SYMBOLS'; walls: number; showSeconds: number; arena: unknown; imageId: string | null; voiceId: string | null }
export const EMPTY: Form = { template: 'ORDER', titleAr: '', titleEn: '', skill: 'SEQUENCE', ageMin: 5, ageMax: 10, difficulty: 2, text: '', mode: 'SYMBOLS', walls: 0.25, showSeconds: 4, arena: null, imageId: null, voiceId: null }

/** icon · name · help for the writer (null = no text to write) · an example the button puts in */
export const TEMPLATE_INFO: Record<Template, { icon: string; name: [string, string]; what: [string, string]; help: [string, string]; example: string }> = {
  ORDER: { icon: '🔢', name: ['Order the steps', 'رتّب الخطوات'], what: ['Puts steps in the right order', 'يرتّب خطوات بالترتيب الصح'], help: ['One step per line, in the RIGHT order: Arabic | English', 'خطوة في كل سطر بالترتيب الصح: عربي | English'], example: 'وصّل البطارية | Connect the battery\nاكتب الكود | Write the code\nجرّب الروبوت | Try the robot' },
  PATTERN: { icon: '🔁', name: ['Pattern', 'النمط'], what: ['What comes next?', 'إيه اللي بعده؟'], help: ['Symbols separated by spaces (e.g. 🔴 🔵 🟢)', 'رموز بينها مسافة (مثلًا 🔴 🔵 🟢)'], example: '🔴 🔵 🟢' },
  ODD_ONE: { icon: '🕵️', name: ['Spot the odd one', 'اكتشف الغلط'], what: ['One of them is wrong', 'واحد فيهم غلط'], help: ['One question per line: items with commas ; the odd one ; why', 'سؤال في كل سطر: الاختيارات بفواصل ; اللي مش زيهم ; ليه'], example: '🍎, 🍌, 🚗, 🍇 ; 🚗 ; الباقي فاكهة' },
  MAZE: { icon: '🧭', name: ['Maze', 'المتاهة'], what: ['A new maze every day', 'متاهة جديدة كل يوم'], help: ['The maze is made by itself each day; choose how many walls', 'المتاهة بتتعمل لوحدها كل يوم؛ اختار كمية الحيطان'], example: '' },
  MEMORY: { icon: '🧠', name: ['Memory', 'الذاكرة'], what: ['Sees an order and repeats it', 'يشوف ترتيب ويعيده'], help: ['Symbols separated by spaces; the child sees an order and repeats it', 'رموز بينها مسافة؛ الطفل يشوف ترتيب ويعيده'], example: '🍎 🚀 ⭐ 🐱 🎈' },
  SORT: { icon: '📦', name: ['Sort into boxes', 'صنّف في الصناديق'], what: ['Puts each thing in its box', 'يحط كل حاجة في صندوقها'], help: ['One box per line: Arabic name | English ; things with commas (2 to 4 boxes)', 'صندوق في كل سطر: اسمه بالعربي | English ; الحاجات بفواصل (من 2 لـ 4 صناديق)'], example: 'حيوانات | Animals ; 🐱, 🐶, 🐢, 🐝\nأكل | Food ; 🍎, 🍌, 🍕, 🥕' },
  CIPHER: { icon: '🔐', name: ['Secret word', 'الكلمة السرية'], what: ['Every sign is a letter', 'كل علامة بحرف'], help: ['One word per line: the word ; a hint in Arabic | English', 'كلمة في كل سطر: الكلمة ; تلميح بالعربي | English'], example: 'روبوت ; بيتحرك بالكود | It moves with code\nLED ; بينوّر | It lights up' },
  BALANCE: { icon: '⚖️', name: ['Balance', 'الميزان'], what: ['How many weigh the same?', 'كام واحدة وزنهم زي بعض؟'], help: ['At least 3 symbols separated by spaces; the weights are made by themselves', '3 رموز على الأقل بينها مسافة؛ الأوزان بتتعمل لوحدها'], example: '🍉 🍎 🍓 🍇' },
  DIFF: { icon: '🔍', name: ['Find the differences', 'الفرق بين الصورتين'], what: ['Two pictures that are nearly the same', 'صورتين شبه بعض'], help: ['At least 4 symbols separated by spaces; the two pictures are made by themselves', '4 رموز على الأقل بينها مسافة؛ الصورتين بيتعملوا لوحدهم'], example: '🌳 🏠 🚗 🐱 ⭐ 🌸 🎈 🐶' },
  ROBOT: { icon: '🤖', name: ['Robot', 'الروبوت'], what: ['Programs a robot in an arena', 'يبرمج روبوت في ساحة'], help: ['Draw the arena, then choose what the child may use', 'ارسم الساحة، وبعدها اختار الطفل يستخدم إيه'], example: '' },
}

const words = (s: string) => s.split(/\s+/).filter(Boolean)
const list = (s: string | undefined) => (s ?? '').split(',').map((x) => x.trim()).filter(Boolean)
const both = (s: string | undefined) => { const [ar, en] = (s ?? '').split('|'); return { ar: ar.trim(), en: (en ?? '').trim() } }
const line = (t: { ar: string; en: string }) => `${t.ar}${t.en ? ` | ${t.en}` : ''}`

export function dataOf(f: Form): unknown {
  const lines = f.text.split('\n').map((l) => l.trim()).filter(Boolean)
  switch (f.template) {
    case 'ORDER': return { steps: lines.map(both) }
    case 'PATTERN': return f.mode === 'NUMBERS' ? { mode: 'NUMBERS' } : { mode: 'SYMBOLS', symbols: words(f.text) }
    case 'ODD_ONE': return { sets: lines.map((l) => { const [items, odd, why] = l.split(';'); return { items: list(items), odd: (odd ?? '').trim(), why: { ar: (why ?? '').trim() || '—', en: '' } } }) }
    case 'MAZE': return { walls: f.walls }
    case 'SORT': return { groups: lines.map((l) => { const [name, items] = l.split(';'); return { name: both(name), items: list(items) } }) }
    case 'CIPHER': return { words: lines.map((l) => { const [word, hint] = l.split(';'); return { word: word.trim(), hint: both(hint) } }) }
    case 'BALANCE': case 'DIFF': return { symbols: words(f.text) }
    case 'ROBOT': return { arena: f.arena ?? {} }
    default: return { symbols: words(f.text), showSeconds: f.showSeconds }
  }
}

type T = { ar: string; en: string }
export function textOf(template: Template, data: Record<string, unknown>): string {
  const d = data as { steps?: T[]; sets?: { items: string[]; odd: string; why: T }[]; groups?: { name: T; items: string[] }[]; words?: { word: string; hint: T }[]; symbols?: string[] }
  if (template === 'ORDER') return (d.steps ?? []).map(line).join('\n')
  if (template === 'ODD_ONE') return (d.sets ?? []).map((s) => `${s.items.join(', ')} ; ${s.odd} ; ${s.why.ar}`).join('\n')
  if (template === 'SORT') return (d.groups ?? []).map((g) => `${line(g.name)} ; ${g.items.join(', ')}`).join('\n')
  if (template === 'CIPHER') return (d.words ?? []).map((w) => `${w.word} ; ${line(w.hint)}`).join('\n')
  return (d.symbols ?? []).join(' ')
}
/** a picture or an icon chosen from the library goes at the end of the text, the way this template is written */
export function addSymbol(template: Template, text: string, s: string): string {
  const t = text.replace(/\s+$/, '')
  if (!t) return s
  return ['SORT', 'ODD_ONE'].includes(template) ? `${t}${/[;,]$/.test(t) ? ' ' : ', '}${s}` : `${t} ${s}`
}
export const takesSymbols = (t: Template) => ['PATTERN', 'MEMORY', 'BALANCE', 'DIFF', 'SORT', 'ODD_ONE'].includes(t)
