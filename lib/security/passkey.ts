/**
 * Passkey (schools part ب piece 3, owner 16/12): add a device, list / rename / remove it, sign in with it.
 * Standard WebAuthn through the free @simplewebauthn/server library: the phone asks the fingerprint / face itself and
 * signs our one-time challenge; we keep only the PUBLIC key + a counter. Families only (rules in passkey-rules.ts).
 * A passkey never opens a switched-off account, and a removed device stops working at once.
 */
import {
  generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse,
  type AuthenticationResponseJSON, type AuthenticatorTransport, type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { prisma } from '@/lib/prisma'
import { publicOrigin } from '@/lib/http/origin'
import { cairoToday } from '@/lib/dates/cairo'
import { CHALLENGE_MINUTES, MAX_PASSKEYS, canUsePasskey, cleanDeviceName, deviceLabel, rpFrom } from './passkey-rules'

export class PasskeyError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const RP_NAME = 'TechNova'

/** The site the person is on (the passkey is tied to it by the browser). */
export function siteOf(request: Request): { rpID: string; origin: string } {
  const origin = publicOrigin(request.headers, new URL(request.url).origin, process.env)
  const rp = rpFrom(origin)
  if (!rp) throw new PasskeyError('NOT_SECURE', 'Fingerprint sign-in needs the secure site (https) · الدخول بالبصمة محتاج الموقع الآمن (https)')
  return rp
}

async function newChallenge(kind: 'ADD' | 'SIGNIN', challenge: string, userId: string | null) {
  // old rows are dropped now and then (they are useless after 5 minutes)
  if (Math.random() < 0.05) await prisma.passkeyChallenge.deleteMany({ where: { expiresAt: { lt: new Date(Date.now() - 86_400_000) } } }).catch(() => 0)
  const row = await prisma.passkeyChallenge.create({ data: { kind, challenge, userId, expiresAt: new Date(Date.now() + CHALLENGE_MINUTES * 60_000) }, select: { id: true } })
  return row.id
}

/** Takes the challenge ONCE (a second use is refused even within the 5 minutes). */
async function takeChallenge(id: string, kind: 'ADD' | 'SIGNIN', userId: string | null): Promise<string | null> {
  const row = await prisma.passkeyChallenge.findUnique({ where: { id } })
  if (!row || row.kind !== kind || row.usedAt || row.expiresAt < new Date() || (userId !== null && row.userId !== userId)) return null
  const claimed = await prisma.passkeyChallenge.updateMany({ where: { id, usedAt: null }, data: { usedAt: new Date() } })
  return claimed.count === 1 ? row.challenge : null
}

const transportsOf = (raw: string | null) => (raw ? raw.split(',').filter(Boolean) as AuthenticatorTransport[] : undefined)

// ── adding a device (signed in) ─────────────────────────────────────────────
export async function addOptions(user: { id: string; role: string; email: string; name?: string | null }, request: Request) {
  if (!canUsePasskey(user.role)) throw new PasskeyError('FORBIDDEN', 'Fingerprint sign-in is for families · الدخول بالبصمة للأهالي والطلاب بس', 403)
  const mine = await prisma.passkey.findMany({ where: { userId: user.id }, select: { credentialId: true, transports: true } })
  if (mine.length >= MAX_PASSKEYS) throw new PasskeyError('TOO_MANY', `At most ${MAX_PASSKEYS} devices — remove one first · أقصى حاجة ${MAX_PASSKEYS} أجهزة، امسح واحد الأول`, 409)
  const { rpID } = siteOf(request)
  const options = await generateRegistrationOptions({
    rpName: RP_NAME, rpID,
    userID: new TextEncoder().encode(user.id),
    userName: user.email, userDisplayName: user.name || user.email,
    attestationType: 'none',
    excludeCredentials: mine.map((m) => ({ id: m.credentialId, transports: transportsOf(m.transports) })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  })
  return { challengeId: await newChallenge('ADD', options.challenge, user.id), options }
}

export async function addDevice(user: { id: string; role: string }, request: Request, body: { challengeId?: unknown; response?: unknown; name?: unknown }) {
  if (!canUsePasskey(user.role)) throw new PasskeyError('FORBIDDEN', 'Fingerprint sign-in is for families · الدخول بالبصمة للأهالي والطلاب بس', 403)
  const challenge = typeof body.challengeId === 'string' ? await takeChallenge(body.challengeId, 'ADD', user.id) : null
  if (!challenge) throw new PasskeyError('EXPIRED', 'Too late — try again · الوقت خلص، جرّب تاني')
  if (!body.response || typeof body.response !== 'object') throw new PasskeyError('INVALID', 'Missing answer from the phone · مفيش رد من الموبايل')
  const { rpID, origin } = siteOf(request)
  let v
  try {
    v = await verifyRegistrationResponse({ response: body.response as RegistrationResponseJSON, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpID, requireUserVerification: true })
  } catch { throw new PasskeyError('INVALID', 'The phone answer could not be checked · رد الموبايل ماتأكدش') }
  if (!v.verified || !v.registrationInfo) throw new PasskeyError('INVALID', 'The phone answer could not be checked · رد الموبايل ماتأكدش')
  const c = v.registrationInfo.credential
  if (await prisma.passkey.findUnique({ where: { credentialId: c.id }, select: { id: true } })) throw new PasskeyError('CONFLICT', 'This device is already added · الجهاز ده متضاف قبل كده', 409)
  const label = deviceLabel(request.headers.get('user-agent'), cairoToday())
  const row = await prisma.passkey.create({
    data: { userId: user.id, credentialId: c.id, publicKey: Buffer.from(c.publicKey), counter: c.counter, transports: c.transports?.join(',') ?? null, deviceName: cleanDeviceName(body.name) ?? label.ar },
    select: { id: true, deviceName: true, createdAt: true },
  })
  return row
}

export const listDevices = (userId: string) =>
  prisma.passkey.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, select: { id: true, deviceName: true, createdAt: true, lastUsedAt: true } })

export async function renameDevice(userId: string, id: string, raw: unknown) {
  const name = cleanDeviceName(raw)
  if (!name) throw new PasskeyError('INVALID', 'Write a name (2–60 letters) · اكتب اسم (من 2 لـ 60 حرف)')
  const r = await prisma.passkey.updateMany({ where: { id, userId }, data: { deviceName: name } })
  if (!r.count) throw new PasskeyError('NOT_FOUND', 'Device not found · الجهاز مش موجود', 404)
}

export async function removeDevice(userId: string, id: string) {
  const r = await prisma.passkey.deleteMany({ where: { id, userId } })
  if (!r.count) throw new PasskeyError('NOT_FOUND', 'Device not found · الجهاز مش موجود', 404)
}

// ── signing in (no session yet) ─────────────────────────────────────────────
/** No account is named: the phone shows the accounts saved on it (discoverable passkeys). */
export async function signInOptions(request: Request) {
  const { rpID } = siteOf(request)
  const options = await generateAuthenticationOptions({ rpID, userVerification: 'required', allowCredentials: [] })
  return { challengeId: await newChallenge('SIGNIN', options.challenge, null), options }
}

/** The user the phone's answer proves, or null (wrong / old / used challenge, unknown device, switched-off or staff account). */
export async function verifySignIn(request: Request, challengeId: string, raw: string): Promise<{ id: string; email: string; role: string; mustChangePassword: boolean } | null> {
  let response: AuthenticationResponseJSON
  try { response = JSON.parse(raw) as AuthenticationResponseJSON } catch { return null }
  if (!response?.id) return null
  const challenge = await takeChallenge(challengeId, 'SIGNIN', null)
  if (!challenge) return null
  const key = await prisma.passkey.findUnique({ where: { credentialId: response.id } })
  if (!key) return null
  const user = await prisma.user.findUnique({ where: { id: key.userId }, select: { id: true, email: true, role: true, isActive: true, mustChangePassword: true } })
  if (!user?.isActive || !canUsePasskey(String(user.role))) return null
  let rp
  try { rp = siteOf(request) } catch { return null }
  try {
    const v = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge, expectedOrigin: rp.origin, expectedRPID: rp.rpID, requireUserVerification: true,
      credential: { id: key.credentialId, publicKey: new Uint8Array(key.publicKey), counter: key.counter, transports: transportsOf(key.transports) },
    })
    if (!v.verified) return null
    await prisma.passkey.update({ where: { id: key.id }, data: { counter: v.authenticationInfo.newCounter, lastUsedAt: new Date() } })
  } catch { return null }
  return { id: user.id, email: user.email, role: String(user.role), mustChangePassword: user.mustChangePassword }
}
