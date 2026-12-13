'use client'

/**
 * The photos and videos of a course (owner 13/12): one big picture with its words, the rest as small ones under it. Used by
 * the website course page and by the family's course page. A video loads only when it is chosen.
 */
import { useState } from 'react'
import type { PublicMedia } from '@/lib/site/course-page'
import { youtubeEmbed } from '@/lib/site/items'

export function CourseMedia({ media, ar, title }: { media: PublicMedia[]; ar: boolean; title: string }) {
  const [at, setAt] = useState(0)
  const m = media[at] ?? media[0]
  if (!m) return null
  const say = (x: PublicMedia) => (ar ? x.title.ar : x.title.en)
  const yt = m.kind === 'VIDEO' ? youtubeEmbed(m.url) : null
  const box = { width: '100%', aspectRatio: '16 / 9', borderRadius: 18, border: 0, display: 'block', background: '#0f172a' } as const
  return (
    <div data-testid="course-media">
      {yt ? <iframe src={yt} title={say(m) || title} style={box} loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture" allowFullScreen />
        : m.kind === 'VIDEO' ? <video key={m.url} src={m.url} style={box} controls playsInline preload="metadata" />
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={m.url} alt={say(m) || title} style={{ ...box, objectFit: 'cover' }} />}
      {say(m) ? <p style={{ margin: '8px 2px 0', fontSize: 14 }}>{say(m)}</p> : null}
      {media.length > 1 ? (
        <div role="group" aria-label={ar ? 'صور وفيديوهات الكورس' : 'Photos and videos'} style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBlock: 10 }}>
          {media.map((x, i) => (
            <button key={x.url} type="button" aria-pressed={i === at} aria-label={say(x) || `${x.kind === 'VIDEO' ? (ar ? 'فيديو' : 'Video') : (ar ? 'صورة' : 'Photo')} ${i + 1}`} onClick={() => setAt(i)}
              style={{ flex: '0 0 92px', height: 60, padding: 0, borderRadius: 12, overflow: 'hidden', cursor: 'pointer', background: '#0f172a', border: `3px solid ${i === at ? '#2563eb' : 'transparent'}` }}>
              {x.kind === 'VIDEO' ? <span aria-hidden style={{ color: '#fff', fontSize: 22 }}>▶</span>
                // eslint-disable-next-line @next/next/no-img-element
                : <img src={x.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
