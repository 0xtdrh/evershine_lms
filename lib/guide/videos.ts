/**
 * S476 / fix batch 22/12 (ease item «▶ in the guide»): a short video next to a guide step. The videos are recorded later
 * (docs/video-guide); the owner pastes each link on the guide page and the ▶ «watch» button appears for everyone.
 * Kept in AppSetting `guide.videos` = { "<section>:<step title>": "<link>" }. Pure parts here (tests/guide-videos.test.ts).
 */
export const GUIDE_VIDEOS_KEY = 'guide.videos'
export type GuideVideos = Record<string, string>

export const stepKey = (section: string, title: string) => `${section}:${title}`.slice(0, 160)

/** A link we can play: https (YouTube / Cloudinary / Drive …) or a file of our own site (/…). Anything else is refused. */
export function cleanVideoUrl(u: string | null | undefined): string | null {
  const v = (u ?? '').trim()
  if (!v || v.length > 400) return null
  if (v.startsWith('/') && !v.startsWith('//')) return v
  try { const x = new URL(v); return x.protocol === 'https:' ? x.toString() : null } catch { return null }
}

/** How to show it: our own <video> for a file, an embed for YouTube, else open the link. */
export function videoKind(u: string): { kind: 'FILE' | 'YOUTUBE' | 'LINK'; src: string } {
  const yt = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/)
  if (yt) return { kind: 'YOUTUBE', src: `https://www.youtube-nocookie.com/embed/${yt[1]}` }
  if (/\.(mp4|webm|mov)(\?|$)/i.test(u)) return { kind: 'FILE', src: u }
  return { kind: 'LINK', src: u }
}
