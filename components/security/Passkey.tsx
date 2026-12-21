'use client'
/**
 * Passkey (schools part ب piece 3, owner 16/12): sign in with the phone's fingerprint / face.
 *  - <PasskeySignInButton> on the sign-in page (shown only when the browser can do it);
 *  - <PasskeyCard> «sign in next time with your fingerprint» + my devices (families; staff see nothing).
 * The fingerprint never leaves the phone — the browser library only passes the phone's signed answer to us.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { WebAuthnAbortService, browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser'
import { signIn } from 'next-auth/react'
import { Fingerprint, Lock, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'

/** «EN · AR» server message → the screen's language */
const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[L('en', 'ar') === 'ar' ? 1 : 0] : m)

const useSupported = () => {
  const [ok, setOk] = useState(false)
  useEffect(() => { setOk(browserSupportsWebAuthn()) }, [])
  return ok
}

/** The phone said «no» / the person closed the sheet: not an error worth shouting about. */
const cancelled = (e: unknown) => e instanceof Error && (e.name === 'NotAllowedError' || e.name === 'AbortError')

/** 17/12 (browser test): a browser that never shows the fingerprint sheet (some in-app browsers) would leave the button stuck
 *  on «waiting» — give up after 70 s, cancel the request, and say so (a real phone answers or cancels long before that). */
const TIMEOUT_MS = 70_000
const NO_ANSWER = 'NO_ANSWER'
function withTimeout<T>(p: Promise<T>): Promise<T> {
  let t: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => { t = setTimeout(() => { WebAuthnAbortService.cancelCeremony(); reject(new Error(NO_ANSWER)) }, TIMEOUT_MS) })
  return Promise.race([p, late]).finally(() => clearTimeout(t))
}
const noAnswerText = () => L('No answer from the phone — try again (or use your password).', 'ماوصلناش رد من الموبايل — جرّب تاني (أو ادخل بالباسورد).')

export function PasskeySignInButton({ onDone, onError }: { onDone: () => void; onError: (message: string) => void }) {
  const ok = useSupported()
  const [busy, setBusy] = useState(false)
  if (!ok) return null
  const go = async () => {
    setBusy(true)
    try {
      const o = await fetchApi<{ challengeId: string; options: Parameters<typeof startAuthentication>[0]['optionsJSON'] }>('/api/public/passkey', { method: 'POST' })
      const answer = await withTimeout(startAuthentication({ optionsJSON: o.options }))
      const r = await signIn('passkey', { redirect: false, challengeId: o.challengeId, response: JSON.stringify(answer) })
      if (r?.error) {
        onError((r as { code?: string }).code === 'too_many_attempts'
          ? L('Too many tries — wait a little and try again.', 'محاولات كتير — استنى شوية وجرّب تاني.')
          : L('This fingerprint is not linked to an account here. Sign in with your password, then turn it on from «My account».', 'البصمة دي مش مربوطة بحساب هنا. ادخل بالباسورد، وفعّلها من «حسابي».'))
        return
      }
      onDone()
    } catch (e) {
      if ((e as Error).message === NO_ANSWER) onError(noAnswerText())
      else if (!cancelled(e)) onError(bi((e as Error).message) || L('Fingerprint sign-in did not work.', 'الدخول بالبصمة ماتمّش.'))
    } finally { setBusy(false) }
  }
  return (
    <Button type="button" variant="outline" className="h-12 w-full gap-2 rounded-2xl text-base" disabled={busy} onClick={go} data-testid="passkey-signin">
      <Fingerprint className="h-5 w-5" />{busy ? L('Waiting for your phone…', 'مستني الموبايل…') : L('Sign in with fingerprint / face', 'ادخل بالبصمة أو الوش')}
    </Button>
  )
}

type Device = { id: string; deviceName: string; createdAt: string; lastUsedAt: string | null }
const day = (d: string) => new Date(d).toLocaleDateString('ar-EG-u-nu-latn', { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

/** `offer` = the small home card (hidden once a device exists or after «later»); otherwise the full list for «My account». */
export function PasskeyCard({ offer = false }: { offer?: boolean }) {
  const ok = useSupported()
  const qc = useQueryClient()
  const [later, setLater] = useState(false)
  useEffect(() => { try { setLater(localStorage.getItem('tn_passkey_later') === '1') } catch { /* private mode */ } }, [])
  const q = useQuery({ queryKey: ['passkeys'], queryFn: () => fetchApi<{ allowed: boolean; devices: Device[] }>('/api/passkeys'), enabled: ok })
  const done = () => qc.invalidateQueries({ queryKey: ['passkeys'] })
  const add = useMutation({
    mutationFn: async () => {
      const o = await fetchApi<{ challengeId: string; options: Parameters<typeof startRegistration>[0]['optionsJSON'] }>('/api/passkeys/options', { method: 'POST' })
      const answer = await withTimeout(startRegistration({ optionsJSON: o.options }))
      return fetchApi('/api/passkeys', { method: 'POST', body: JSON.stringify({ challengeId: o.challengeId, response: answer }) })
    },
    onSuccess: () => { notify.success(L('Done — next time sign in with your fingerprint', 'تمام — المرة الجاية ادخل ببصمتك')); done() },
    onError: (e) => { if ((e as Error).message === NO_ANSWER) notify.error(noAnswerText()); else if (!cancelled(e)) notify.error(bi((e as Error).message)) },
  })
  const remove = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/passkeys/${id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Removed', 'اتمسح')); done() },
    onError: (e) => notify.error(bi((e as Error).message)),
  })
  if (!ok || !q.data?.allowed) return null
  const devices = q.data.devices
  if (offer && (devices.length || later)) return null

  if (offer) return (
    <div className="flex items-center gap-3 rounded-2xl border border-indigo-200 bg-indigo-50 p-3" data-testid="passkey-offer">
      <Fingerprint className="h-8 w-8 shrink-0 text-indigo-600" />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-indigo-900">{L('Sign in next time with your fingerprint', 'ادخل المرة الجاية ببصمتك')}</p>
        <p className="text-xs text-indigo-800">{L('No password to remember.', 'من غير باسورد تفتكره.')}</p>
        {/* S1109 (owner 17/12): a lock + the reassuring line, so parents trust it */}
        <p className="mt-0.5 flex items-center gap-1 text-xs text-indigo-700"><Lock className="h-3 w-3 shrink-0" />{L('Your data is not sent to us — the fingerprint stays on your phone.', 'بياناتك مش بتتبعت لينا — البصمة بتفضل على موبايلك.')}</p>
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        <Button size="sm" disabled={add.isPending} onClick={() => add.mutate()}>{L('Turn on', 'فعّلها')}</Button>
        <button type="button" className="min-h-10 px-2 text-sm text-indigo-700 underline" onClick={() => { setLater(true); try { localStorage.setItem('tn_passkey_later', '1') } catch { /* ignore */ } }}>{L('Later', 'بعدين')}</button>
      </div>
    </div>
  )

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="passkey-card">
      <div className="flex items-center gap-2"><Fingerprint className="h-5 w-5 text-indigo-600" /><h3 className="font-bold text-slate-900">{L('Fingerprint / face sign-in', 'الدخول بالبصمة أو الوش')}</h3></div>
      <p className="text-sm text-slate-600">{L('Each device you turn it on is listed here. Remove a device you lost or sold — it stops at once.', 'كل جهاز فعّلت عليه البصمة متسجّل هنا. لو موبايل ضاع أو اتباع امسحه، وهيقف على طول.')}</p>
      {devices.length ? (
        <ul className="space-y-1.5">
          {devices.map((d) => (
            <li key={d.id} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
              <span className="min-w-0"><b className="block truncate">{d.deviceName}</b><span className="text-xs text-slate-500">{d.lastUsedAt ? L(`Last used ${day(d.lastUsedAt)}`, `آخر استخدام ${day(d.lastUsedAt)}`) : L(`Added ${day(d.createdAt)}`, `اتضاف ${day(d.createdAt)}`)}</span></span>
              <Button size="sm" variant="outline" aria-label={L('Remove', 'امسح')} disabled={remove.isPending}
                onClick={async () => { if (await ask(L('It will not sign in with the fingerprint any more.', 'مش هيقدر يدخل بالبصمة تاني.'), { title: L('Remove this device?', 'تمسح الجهاز ده؟'), yes: L('Remove', 'امسح'), danger: true })) remove.mutate(d.id) }}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-slate-500">{L('Not turned on yet.', 'لسه مش متفعّلة.')}</p>}
      <Button className="h-11 w-full gap-2" disabled={add.isPending} onClick={() => add.mutate()}><Fingerprint className="h-4 w-4" />{L('Turn on for this device', 'فعّلها على الجهاز ده')}</Button>
    </div>
  )
}
