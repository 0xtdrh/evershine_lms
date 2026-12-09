'use client'

/**
 * 2026-10-19 the TechNova ID card (85.6 × 54 mm, credit-card size). Always light (print).
 * 9/12 (S626 / S627): FRONT = photo (track-colour frame), the Arabic name big + the English one small, number, place,
 * track, and the QR (link to /card/<code>) so the door reads it without turning the card. BACK = emergency phone,
 * valid until, «if found», a bigger QR copy. Less small English. The level is still NOT printed (owner 10/19: the card
 * lasts a year, the level changes — the QR tells staff).
 */

import { useEffect, useState } from 'react'
import QRCode from 'qrcode'

export interface IdCardData {
  kind: 'STUDENT' | 'STAFF'; id: string; code: string
  nameEn: string; nameAr: string | null; number: string; place: string; role: string | null
  track: string | null; color: string; photo: string | null; emergency: string | null
  issuedAt: string; validUntil: string
}

const dmy = (iso: string) => { const d = new Date(iso); return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}` }
function useQr(c: IdCardData, origin?: string) {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => {
    const o = origin ?? (typeof window !== 'undefined' ? window.location.origin : '')
    QRCode.toDataURL(`${o}/card/${encodeURIComponent(c.code)}`, { margin: 1, width: 300, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr(null))
  }, [c.code, origin])
  return qr
}
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

const CARD: React.CSSProperties = { width: '85.6mm', height: '54mm', borderRadius: '3mm', overflow: 'hidden', position: 'relative', boxSizing: 'border-box', fontFamily: 'Tahoma, Arial, sans-serif', background: '#ffffff', color: '#0f172a', border: '0.2mm solid #e2e8f0' }

export function CardFront({ c, origin }: { c: IdCardData; origin?: string }) {
  const qr = useQr(c, origin)
  const label = c.kind === 'STUDENT' ? 'طالب · STUDENT' : 'موظف · STAFF'
  return (
    <div className="keep-light" style={CARD}>
      <div style={{ background: c.color, height: '10mm', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 3mm', color: '#fff' }}>
        <img src="/brand/bglogo.png" alt="TechNova" style={{ height: '6.5mm', background: '#fff', borderRadius: '1.5mm', padding: '0.5mm 1mm' }} />
        <span style={{ fontSize: '2.8mm', fontWeight: 700 }}>{label}</span>
      </div>
      <div style={{ display: 'flex', gap: '2.5mm', padding: '2.5mm 3mm', alignItems: 'flex-start' }}>
        <div style={{ width: '19mm', height: '24mm', borderRadius: '2mm', overflow: 'hidden', background: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, border: `0.7mm solid ${c.color}` }}>
          {c.photo ? <img src={c.photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span style={{ fontSize: '7mm', fontWeight: 700, color: '#94a3b8' }}>{initials(c.nameEn)}</span>}
        </div>
        <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: '0.7mm' }}>
          <div dir="auto" style={{ fontSize: '3.8mm', fontWeight: 700, lineHeight: 1.15 }}>{c.nameAr || c.nameEn}</div>
          {c.nameAr && <div style={{ fontSize: '2.5mm', color: '#475569', lineHeight: 1.2 }}>{c.nameEn}</div>}
          <div style={{ fontSize: '2.9mm', fontWeight: 700, marginTop: '0.8mm' }} dir="ltr">{c.number}</div>
          {c.place && <div style={{ fontSize: '2.5mm', color: '#475569' }}>{c.place}</div>}
          {(c.track || c.role) && <div style={{ marginTop: '0.6mm', alignSelf: 'flex-start', background: c.color, color: '#fff', borderRadius: '5mm', padding: '0.4mm 2.2mm', fontSize: '2.5mm', fontWeight: 700 }}>{c.track ?? c.role}</div>}
        </div>
        <div style={{ width: '17mm', height: '17mm', flexShrink: 0, background: '#fff', alignSelf: 'center' }}>{qr && <img src={qr} alt="QR" style={{ width: '100%', height: '100%' }} />}</div>
      </div>
    </div>
  )
}

export function CardBack({ c, origin }: { c: IdCardData; origin: string }) {
  const qr = useQr(c, origin)
  const line: React.CSSProperties = { display: 'flex', justifyContent: 'space-between', gap: '2mm', borderBottom: '0.2mm solid #e2e8f0', padding: '1mm 0' }
  return (
    <div className="keep-light" dir="rtl" style={{ ...CARD, display: 'flex', flexDirection: 'column' }}>
      <div style={{ background: c.color, height: '3mm' }} />
      <div style={{ display: 'flex', gap: '3mm', padding: '3mm', flex: 1, alignItems: 'center' }}>
        <div style={{ flex: 1, minWidth: 0, fontSize: '3mm', lineHeight: 1.3 }}>
          <div style={{ fontWeight: 700, fontSize: '3.6mm', color: c.color, marginBottom: '1mm' }}>TechNova</div>
          {c.emergency && <div style={line}><span style={{ color: '#475569' }}>طوارئ</span><b dir="ltr">{c.emergency}</b></div>}
          <div style={line}><span style={{ color: '#475569' }}>صالح لحد</span><b dir="ltr">{dmy(c.validUntil)}</b></div>
          <div style={{ marginTop: '1.5mm', fontSize: '2.8mm' }}>لو لقيته رجّعه لـ TechNova</div>
          <div style={{ fontSize: '2.2mm', color: '#64748b' }}>If found, please return it to TechNova.</div>
        </div>
        <div style={{ width: '24mm', height: '24mm', flexShrink: 0, background: '#fff' }}>{qr && <img src={qr} alt="QR" style={{ width: '100%', height: '100%' }} />}</div>
      </div>
    </div>
  )
}
