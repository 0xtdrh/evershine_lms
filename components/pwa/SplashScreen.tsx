'use client'

/**
 * Owner 5/12 — the opening screen of the installed app, design ج «التجميع» (the TN pieces snap together like a robot,
 * sparks, then the word mark, the light bulb and the line). Only when the app runs installed (standalone), once per
 * opening (sessionStorage), never on the public home page. About 2.8 s; a tap skips it. Reduced motion = a short fade.
 * The line is SPLASH_LINE (the owner picks it).
 */
import { useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'

export const SPLASH_LINE = { en: 'Where Ideas Become Reality', ar: 'هنا الأفكار بتبقى حقيقة' }
const KEY = 'tn_splash_seen'

const css = `
@keyframes tnUp{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes tnDrop{from{opacity:0;transform:translateY(-70px)}to{opacity:1;transform:none}}
@keyframes tnL{from{opacity:0;transform:translateX(80px)}to{opacity:1;transform:none}}
@keyframes tnR{from{opacity:0;transform:translateX(-80px)}to{opacity:1;transform:none}}
@keyframes tnSpin{from{opacity:0;transform:rotate(-90deg) scale(.3)}to{opacity:1;transform:none}}
@keyframes tnPop{0%{opacity:0;transform:scale(.4)}70%{transform:scale(1.1)}100%{opacity:1;transform:scale(1)}}
@keyframes tnOut{to{opacity:0;visibility:hidden}}
.tn-sp .a{opacity:0;animation-fill-mode:forwards;transform-box:fill-box;transform-origin:center}
@media (prefers-reduced-motion: reduce){.tn-sp .a{animation:tnUp .2s forwards !important}}
`
const snap = 'cubic-bezier(.3,1.6,.5,1)'

export function SplashScreen() {
  const path = usePathname()
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (path === '/') return
    const installed = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone
    const force = new URLSearchParams(window.location.search).has('splash') // to look at it in a normal browser tab
    if (!force && (!installed || sessionStorage.getItem(KEY))) return
    sessionStorage.setItem(KEY, '1')
    setShow(true)
    const t = setTimeout(() => setShow(false), 3300)
    return () => clearTimeout(t)
  }, [path])
  if (!show) return null
  return (
    <div className="tn-sp keep-light fixed inset-0 z-[100] flex items-center justify-center" style={{ background: '#E8F6FA', animation: 'tnOut .4s 2.9s forwards' }} onClick={() => setShow(false)} role="presentation" data-testid="splash">
      <style>{css}</style>
      <svg viewBox="0 0 200 300" className="h-[70vh] max-h-[520px] w-auto" aria-label="TechNova">
        <g transform="translate(40,40)">
          <rect className="a" x="0" y="0" width="70" height="20" fill="#0B3A5B" style={{ animation: `tnR .5s .2s ${snap} forwards` }} />
          <rect className="a" x="23" y="20" width="24" height="70" fill="#0B3A5B" style={{ animation: `tnDrop .5s .5s ${snap} forwards` }} />
          <rect className="a" x="58" y="22" width="16" height="68" fill="#46C8DE" style={{ animation: 'tnSpin .5s .8s ease-out forwards' }} />
          <polygon className="a" points="58,0 76,0 120,90 102,90" fill="#1F7FA0" style={{ animation: 'tnSpin .5s 1s ease-out forwards' }} />
          <rect className="a" x="102" y="0" width="18" height="90" fill="#1F7FA0" style={{ animation: `tnL .5s 1.2s ${snap} forwards` }} />
          <g className="a" fill="#FFD84D" style={{ animation: 'tnPop .4s 1.7s forwards' }}>
            <circle cx="125" cy="-6" r="4" /><circle cx="-6" cy="96" r="3" /><circle cx="64" cy="-10" r="2.5" />
          </g>
        </g>
        <text x="100" y="175" textAnchor="middle" fontSize="28" fontWeight="700" className="a" style={{ animation: 'tnUp .5s 1.8s forwards', fontFamily: 'inherit' }}>
          <tspan fill="#0B3A5B">Tech</tspan><tspan fill="#1F7FA0">Nova</tspan>
        </text>
        <g className="a" transform="translate(100,208)" style={{ animation: 'tnPop .5s 2.1s forwards' }}>
          <circle r="11" fill="#FFD84D" stroke="#0B3A5B" strokeWidth="2" /><rect x="-5" y="10" width="10" height="6" rx="1.5" fill="#0B3A5B" />
        </g>
        <text x="100" y="250" textAnchor="middle" fontSize="12.5" fill="#0B3A5B" className="a" style={{ animation: 'tnUp .5s 2.3s forwards' }}>{SPLASH_LINE.en}</text>
        <text x="100" y="270" textAnchor="middle" fontSize="12" fill="#1F7FA0" className="a" style={{ animation: 'tnUp .5s 2.45s forwards' }}>{SPLASH_LINE.ar}</text>
      </svg>
    </div>
  )
}
