/**
 * 9-ب batch 3 (10/12): one side of a certificate (front or back) — background + fields placed in % of the page.
 * Used by the print page and the designer preview (same drawing → what you see is what prints).
 */
import { fieldLines, type Side, type TemplateDesign, type PrintData, type LayoutItem } from '@/lib/certificates/design'

const shift = (a: LayoutItem['align']) => (a === 'left' ? 'translate(0,-50%)' : a === 'right' ? 'translate(-100%,-50%)' : 'translate(-50%,-50%)')

export function CertificateSide({ side, design, data, qr, plain, logos, unit = 'mm', heightUnits, onItemPointerDown, selected }: {
  side: Side
  design: TemplateDesign
  data: PrintData
  qr: string | null
  /** the event partners' logos: a small row at the foot */
  logos?: string[]
  /** no design → a clean built-in frame */
  plain?: boolean
  /** 'mm' = a real A4 page; 'cqh' = scales with its box (designer preview) */
  unit?: 'mm' | 'cqh'
  heightUnits?: number
  onItemPointerDown?: (index: number, e: React.PointerEvent) => void
  selected?: number | null
}) {
  const H = heightUnits ?? (unit === 'mm' ? (design.orientation === 'landscape' ? 210 : 297) : 100)
  const len = (pct: number) => `${(pct * H) / 100}${unit}`
  return (
    <div className={unit === 'mm' ? 'tn-cert-page' : ''} style={{ position: 'relative', ...(unit === 'cqh' ? { width: '100%', height: '100%', containerType: 'size' } : {}), background: '#fff' }}>
      {side.backgroundUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={side.backgroundUrl} alt="" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : plain ? (
        <div style={{ position: 'absolute', inset: len(3), border: `${len(0.6)} double #1e3a8a`, borderRadius: len(1.5) }} />
      ) : null}
      {!!logos?.length && (
        <div style={{ position: 'absolute', left: '50%', bottom: len(4.5), transform: 'translateX(-50%)', display: 'flex', alignItems: 'center', gap: len(2) }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logos.map((l) => <img key={l} src={l} alt="" style={{ height: len(6), maxWidth: len(20), objectFit: 'contain' }} />)}
        </div>
      )}
      {side.layout.map((f, i) => {
        const base: React.CSSProperties = {
          position: 'absolute', left: `${f.x}%`, top: `${f.y}%`, transform: shift(f.align), color: f.color,
          fontWeight: f.bold ? 700 : 400, whiteSpace: 'nowrap', textAlign: f.align, lineHeight: 1.2,
          fontFamily: 'var(--font-arabic, "IBM Plex Sans Arabic"), "Segoe UI", sans-serif',
          outline: selected === i ? '2px dashed #6366f1' : undefined, cursor: onItemPointerDown ? 'move' : undefined, touchAction: onItemPointerDown ? 'none' : undefined,
        }
        const down = onItemPointerDown ? (e: React.PointerEvent) => onItemPointerDown(i, e) : undefined
        if (f.key === 'qrCode') {
          return qr
            // eslint-disable-next-line @next/next/no-img-element
            ? <img key={i} src={qr} alt="QR" onPointerDown={down} style={{ ...base, width: len(f.size), height: len(f.size) }} />
            : <div key={i} onPointerDown={down} style={{ ...base, width: len(f.size), height: len(f.size), border: '1px dashed #94a3b8', fontSize: len(1.5), display: 'flex', alignItems: 'center', justifyContent: 'center' }}>QR</div>
        }
        if (f.key.startsWith('signature')) {
          const s = design.signatures[Number(f.key.slice(-1)) - 1]
          return (
            <div key={i} onPointerDown={down} style={{ ...base, width: len(f.size * 2.2), textAlign: 'center' }}>
              {s?.imageUrl
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={s.imageUrl} alt="" style={{ height: len(f.size * 0.6), maxWidth: '100%', objectFit: 'contain', display: 'block', margin: '0 auto' }} />
                : <div style={{ height: len(f.size * 0.6) }} />}
              <div style={{ borderTop: `${len(0.15)} solid ${f.color}`, marginTop: len(0.3), paddingTop: len(0.3), fontSize: len(f.size * 0.17), fontWeight: 700 }} dir="auto">{s?.name ?? '—'}</div>
              <div style={{ fontSize: len(f.size * 0.14), fontWeight: 400 }} dir="auto">{s?.title ?? ''}</div>
            </div>
          )
        }
        const lines = fieldLines(f.key, data, design.language, f.text)
        return (
          <div key={i} dir="auto" onPointerDown={down} style={{ ...base, fontSize: len(f.size) }}>
            {lines.length > 1 ? lines.map((t, k) => <div key={k} dir="auto" style={{ textAlign: f.align, ...(k ? { fontSize: '0.8em' } : {}) }}>{t}</div>) : lines[0] ?? (onItemPointerDown ? `[${f.key}]` : '')}
          </div>
        )
      })}
    </div>
  )
}
