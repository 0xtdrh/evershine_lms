/** S1917: the pictures and voices of the games tool — PURE: the real kind from the first bytes, the limits, the ready icons. */
import { sniffImage } from '@/lib/certificates/assets'

export const MAX_IMAGE = 1_500_000
export const MAX_VOICE = 2_000_000
export function sniffAudio(b: Uint8Array): 'audio/webm' | 'audio/ogg' | 'audio/mp4' | 'audio/mpeg' | 'audio/wav' | null {
  if (b.length < 16) return null
  const s = (i: number, t: string) => [...t].every((c, k) => b[i + k] === c.charCodeAt(0))
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm'
  if (s(0, 'OggS')) return 'audio/ogg'
  if (s(4, 'ftyp')) return 'audio/mp4'
  if (s(0, 'ID3') || (b[0] === 0xff && (b[1] & 0xe6) === 0xe2)) return 'audio/mpeg'
  if (s(0, 'RIFF') && s(8, 'WAVE')) return 'audio/wav'
  return null
}
export type MediaKind = 'IMAGE' | 'VOICE'
export function checkMedia(kind: MediaKind, b: Uint8Array): { ok: true; mime: string } | { ok: false; error: string } {
  const max = kind === 'IMAGE' ? MAX_IMAGE : MAX_VOICE
  if (b.length > max) return { ok: false, error: kind === 'IMAGE' ? 'The picture is too big (1.5 MB at most) · الصورة كبيرة (1.5 ميجا بالكتير)' : 'The recording is too long (about a minute at most) · التسجيل طويل (دقيقة بالكتير)' }
  const mime = kind === 'IMAGE' ? sniffImage(b) : sniffAudio(b)
  return mime ? { ok: true, mime } : { ok: false, error: kind === 'IMAGE' ? 'Only PNG, JPG or WEBP · صور PNG أو JPG أو WEBP بس' : 'Not an audio file · ده مش ملف صوت' }
}
/** ready icons by subject: one tap puts them in the game */
export const ICON_SETS: { key: string; en: string; ar: string; icons: string[] }[] = [
  { key: 'robot', en: 'Robots & tools', ar: 'روبوتات وعدة', icons: ['🤖', '🔋', '💡', '⚙️', '🔧', '🔩', '🧲', '🔌', '📡', '🕹️', '🚗', '🚀', '🛰️', '🖥️', '📷', '⏰'] },
  { key: 'animals', en: 'Animals', ar: 'حيوانات', icons: ['🐱', '🐶', '🐰', '🐢', '🐠', '🐬', '🦀', '🐪', '🦁', '🐘', '🐝', '🦋', '🐦', '🐸', '🐴', '🐑'] },
  { key: 'food', en: 'Food', ar: 'أكل', icons: ['🍎', '🍌', '🍉', '🍓', '🍇', '🍊', '🥕', '🌽', '🍕', '🍪', '🧀', '🥚', '🍞', '🥛', '🍋', '🍦'] },
  { key: 'nature', en: 'Nature', ar: 'طبيعة', icons: ['🌳', '🌸', '🌵', '🌊', '⛰️', '☀️', '🌙', '⭐', '☁️', '🌈', '❄️', '🔥', '🍃', '🐚', '🪨', '🌍'] },
  { key: 'shapes', en: 'Shapes & colours', ar: 'أشكال وألوان', icons: ['🔴', '🔵', '🟢', '🟡', '🟣', '🟠', '⚫', '⚪', '🟥', '🟦', '🟩', '🟨', '🔺', '🔷', '⬛', '⬜'] },
  { key: 'things', en: 'Things', ar: 'حاجات', icons: ['🏠', '🚲', '🚌', '✈️', '⚽', '🎈', '🎁', '📚', '✏️', '🎒', '🪑', '🔑', '☂️', '👟', '🧢', '🎵'] },
]
