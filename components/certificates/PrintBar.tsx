'use client'

/** 9-ب batch 3: the bar above the printed certificates (not printed): print, front only / both sides, and the print is written in each certificate's history. */
import { useState } from 'react'
import { Printer } from 'lucide-react'
import { LANG_LABELS, LANGS, type Lang } from '@/lib/certificates/design'

export function PrintBar({ ids, count, skipped, anyBack, both, family = false, noLog = false, lang = null }: { ids: string[]; count: number; skipped: number; anyBack: boolean; both: boolean; family?: boolean; noLog?: boolean; lang?: Lang | null }) {
  const [busy, setBusy] = useState(false)
  const [refused, setRefused] = useState<string | null>(null)
  const go = async () => {
    if (noLog) { window.print(); return } // an instructor certificate: nothing to count
    setBusy(true)
    if (family) {
      // owner 11/12: the family's print is counted first; refused = no print left (ask the branch)
      const r = await fetch('/api/certificates/mine/print', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) }).catch(() => null)
      setBusy(false)
      if (!r || !r.ok) { setRefused('الطباعة مش متاحة دلوقتي — اطلبها من الفرع'); return }
      window.print()
      return
    }
    try { await fetch('/api/certificates/bulk', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'print', ids }) }) } catch { /* the print still goes on */ }
    setBusy(false)
    window.print()
  }
  const url = (sides: string) => { const u = new URL(window.location.href); u.searchParams.set('sides', sides); return u.toString() }
  const pickLang = (v: string) => { const u = new URL(window.location.href); if (v) u.searchParams.set('lang', v); else u.searchParams.delete('lang'); window.location.href = u.toString() }
  return (
    <div className="tn-no-print" dir="rtl" style={{ position: 'sticky', top: 0, zIndex: 10, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', justifyContent: 'center', padding: 12, background: '#0f172a', color: '#fff', fontFamily: 'sans-serif' }}>
      <b>{count} شهادة</b>
      {refused ? <span style={{ color: '#fca5a5' }}>{refused}</span> : null}
      {skipped > 0 && !family ? <span style={{ color: '#fbbf24' }}>{skipped} مش هتتطبع (ملغية أو مستنية موافقة / دفع أو مش في أماكنك)</span> : null}
      {anyBack ? (
        <span>
          <a href={both ? undefined : url('both')} style={{ color: both ? '#a5b4fc' : '#fff', marginInline: 6 }}>الوش والضهر</a>·
          <a href={both ? url('front') : undefined} style={{ color: !both ? '#a5b4fc' : '#fff', marginInline: 6 }}>الوش بس</a>
        </span>
      ) : null}
      {!family && !noLog ? (
        <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}>اللغة
          <select value={lang ?? ''} onChange={(e) => pickLang(e.target.value)} style={{ minHeight: 40, borderRadius: 8, padding: '0 8px', color: '#0f172a', background: '#fff' }}>
            <option value="">زي التصميم</option>
            {LANGS.map((l) => <option key={l} value={l}>{LANG_LABELS[l][1]}</option>)}
          </select>
        </label>
      ) : null}
      <button type="button" disabled={busy || !count} onClick={go} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', background: '#4f46e5', color: '#fff', border: 0, borderRadius: 10, padding: '10px 18px', fontWeight: 700, cursor: 'pointer' }}>
        <Printer size={18} /> اطبع
      </button>
      <span style={{ fontSize: 12, color: '#cbd5e1' }}>في نافذة الطباعة: A4 بالعرض، الهوامش «بلا»، وفعّل «رسومات الخلفية». لو الضهر شغال: اطبع على الوجهين (اقلب على الحافة القصيرة).</span>
    </div>
  )
}
