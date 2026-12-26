/**
 * API Client utilities
 *
 * WHY two helpers:
 * - fetchApi: for single-resource endpoints. Unwraps { success, data } → T
 * - fetchPaginatedApi: for list endpoints. Returns { data: T[], pagination } intact.
 *   The backend paginatedResponse returns { success, data: T[], pagination, meta }.
 *   Pages must receive BOTH data and pagination to render page controls.
 *
 * WHY ApiValidationError class:
 * - Server returns { error: { code, message, details: [{field, message}] } } on 400.
 * - A flat Error string discards field names, preventing react-hook-form `setError` mapping.
 * - ApiValidationError preserves the details array so callers can show inline field errors.
 */

import { hasUnsavedTyping, installTypedGuard, SESSION_HOLD_EVENT } from './ui/typed-guard'
import { browserLang, localizeFieldMessage, localizeMessage, networkMessage, validationSummary } from './i18n/api-messages'
import { DB_DOWN_EVENT, checkDatabaseAfterError, noteRequestWorked } from './db/health-client'
import { ENDED_HEADER, KEY_LIFE_MS, MAYBE_SAVED, newRequestKey, NOT_SENT, ONCE_HEADER, OTHER_TRY, pressEnded, REPEATED_HEADER, savesOnce } from './http/once-rules'
import { notify } from './notify'
import { noteServerTime } from './ui/phone-clock'
import { announceFieldErrors } from './ui/field-errors'
import { perfRequestEnd, perfRequestStart } from './perf/client'

export interface Pagination {
  page: number
  limit: number
  total: number
  totalPages: number
}

export interface PaginatedResult<T> {
  data: T[]
  pagination: Pagination
}

export interface ApiFieldError {
  field: string
  message: string
}

/**
 * Thrown by fetchApi / fetchPaginatedApi when the server returns a non-2xx response.
 * `fieldErrors` is populated for 400 VALIDATION_ERROR responses, allowing callers
 * to map errors back to individual form fields via react-hook-form's setError.
 */
/** For a student's answers on a weak net: the same save is tried again 3 times unless the server really refused it. */
export const retrySave = (tries: number, e: unknown) => {
  const status = e instanceof ApiError ? e.status : 0
  return tries < 3 && (status === 0 || status === 408 || status === 429 || status >= 500)
}

export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly fieldErrors: ApiFieldError[]

  constructor(message: string, status: number, code: string, fieldErrors: ApiFieldError[] = []) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.fieldErrors = fieldErrors
  }

  /** Returns true when the server returned field-level validation errors. */
  get hasFieldErrors(): boolean {
    return this.fieldErrors.length > 0
  }
}

const LEGACY_CLIENT_HEADER = 'X-Legacy-Academic-Client'

function withLegacyClientHeader(options?: RequestInit): RequestInit {
  return {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      [LEGACY_CLIENT_HEADER]: '1',
      ...options?.headers,
    },
  }
}

/**
 * Final test 22/11: when the server ends a session (password changed, account stopped, signed out on another device)
 * every request answers 401, and the dashboard stayed a BLANK page asking the session again and again. Now the first
 * 401 inside the dashboard signs the person out cleanly and sends them to the sign-in page with a short explanation.
 */
let leavingExpiredSession = false
function leaveExpiredSession(endpoint: string) {
  if (leavingExpiredSession || typeof window === 'undefined') return
  if (endpoint.startsWith('/api/auth') || !window.location.pathname.startsWith('/dashboard')) return
  leavingExpiredSession = true
  // Q03 / S899 (owner 15/12): something typed and not saved → keep the page; sign in again in a new tab, then save again
  if (hasUnsavedTyping()) {
    window.dispatchEvent(new CustomEvent(SESSION_HOLD_EVENT, { detail: { endpoint } }))
    return
  }
  signOutToLogin()
}

/** Q03: the session-hold window calls these — «I signed in again» (keep working) or «leave» (the old way) */
export function sessionHoldResolved() { leavingExpiredSession = false }
export function signOutToLogin() {
  leavingExpiredSession = true
  // S55: back to the same page after signing in again
  const back = encodeURIComponent(window.location.pathname + window.location.search)
  // S843: ask WHY before the cookie is cleared (password changed on another device / account stopped) and carry it to the sign-in page
  const go = (why: string | null) => {
    const to = `/login?expired=1${why ? `&why=${why}` : ''}&callbackUrl=${back}`
    import('next-auth/react').then(({ signOut }) => signOut({ callbackUrl: to })).catch(() => { window.location.href = to })
  }
  fetch('/api/public/session-reason', { cache: 'no-store' }).then((r) => r.json()).then((j: { why?: string | null }) => go(j?.why === 'PASSWORD_CHANGED' || j?.why === 'STOPPED' || j?.why === 'OTHER_DEVICE' ? j.why : null)).catch(() => go(null))
}

/**
 * night hunt 7/12 (S477): a double click sends the SAME change twice at the same moment (two payments, two bookings…). While
 * one identical change (same method, address and text body) is still on its way, the second click gets the first one's
 * answer instead of sending again. Reads (GET) and file uploads are never merged; a change sent again AFTER the answer is
 * a new change as usual.
 */
const inFlight = new Map<string, Promise<any>>()
/** Night 25/12: a POST whose answer never came keeps its key, so sending it again never saves twice (lib/http/once-rules.ts). */
const unanswered = new Map<string, { key: string; at: number; told?: boolean }>()

/** S861: fired after any saved change (POST / PUT / PATCH / DELETE that worked). */
export const DATA_WROTE_EVENT = 'tn-data-wrote'
if (typeof window !== 'undefined') installTypedGuard(DATA_WROTE_EVENT)

function baseRequest(endpoint: string, options: RequestInit = {}): Promise<any> {
  const method = (options.method ?? 'GET').toUpperCase()
  if (method === 'GET' || method === 'HEAD' || (options.body != null && typeof options.body !== 'string')) return sendRequest(endpoint, options)
  const key = `${method} ${endpoint} ${options.body ?? ''}`
  const running = inFlight.get(key)
  if (running) return running
  if (method !== 'POST') return track(key, sendRequest(endpoint, options))
  const old = unanswered.get(key), kept = old && Date.now() - old.at <= KEY_LIFE_MS ? old : undefined
  // S2657: offline before the press → do not even try, so «it was not sent» is certain. Not while an earlier try to the same place
  // still has no answer (or is on its way): that one may be saved, so the old sentence and its key stay.
  if (savesOnce(endpoint) && offline() && !waitingFor(endpoint).length && !onItsWay(endpoint)) return Promise.reject(new ApiError(NOT_SENT(endpoint)[browserLang()], 0, 'NETWORK'))
  const press = kept ?? { key: newRequestKey(), at: Date.now() }, said: Said = {}
  return track(key, sendRequest(endpoint, { ...options, headers: { ...(options.headers as Record<string, string>), [ONCE_HEADER]: press.key } }, said)
    .then((r) => { unanswered.delete(key); if (kept && said.repeated) sayRepeated(kept.at); else if (savesOnce(endpoint)) sayOtherTry(endpoint); return r }, (e) => {
      if (e instanceof ApiError && pressEnded({ status: e.status, code: e.code, ended: !!said.ended }, !!kept)) unanswered.delete(key); else unanswered.set(key, press)
      throw maybeSaved(endpoint, e) ? new ApiError(MAYBE_SAVED[browserLang()], e.status, e.code) : e
    }))
}
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false
/** A try with other details is still on its way: it may be saved, so nobody may say «the payment was not sent» yet. */
const onItsWay = (endpoint: string) => [...inFlight.keys()].some((k) => k.startsWith(`POST ${endpoint} `))
const waitingFor = (endpoint: string) => [...unanswered].filter(([k, v]) => k.startsWith(`POST ${endpoint} `) && Date.now() - v.at <= KEY_LIFE_MS)
/** «Try again» is not enough on a payment: the first question is «was it saved?». A reason the server knows (a closed month…) stays. */
const maybeSaved = (endpoint: string, e: unknown): e is ApiError => e instanceof ApiError && savesOnce(endpoint)
  && (e.code === 'NETWORK' || (e.status >= 500 && ['INTERNAL_ERROR', 'UNKNOWN_ERROR'].includes(e.code)))
const at = (t: number) => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
/** Saved now, while an earlier try to the same place with other details never got its answer: said once. */
function sayOtherTry(endpoint: string) {
  const others = waitingFor(endpoint).filter(([, v]) => !v.told)
  if (!others.length) return
  others.forEach(([, v]) => { v.told = true })
  const [title, text] = OTHER_TRY[browserLang()]
  notify.warning(title, { id: 'request-other-try', duration: 20_000, description: text(at(Math.max(...others.map(([, v]) => v.at)))) })
}
/** What the server said about the press beside its answer. */
interface Said { ended?: boolean; repeated?: boolean }
/** The person may have meant a second, equal one (the first is in the list already): say that nothing new was recorded. */
function sayRepeated(first: number) {
  const ar = browserLang() === 'ar', when = at(first)
  notify.warning(ar ? 'دي كانت متسجّلة من المرة الأولى' : 'This was already saved the first time', { id: 'request-repeated', duration: 20_000, description: ar ? `اتسجّلت ${when}، وماتسجّلش حاجة جديدة دلوقتي. لو عايز تسجّل واحدة كمان زيها، سجّلها من جديد.` : `Saved ${when}. Nothing new was recorded now. To record another one like it, enter it again.` })
}
function track(key: string, sent: Promise<any>): Promise<any> {
  const p = sent.finally(() => inFlight.delete(key))
  inFlight.set(key, p)
  return p
}

async function sendRequest(endpoint: string, options: RequestInit = {}, said: Said = {}): Promise<any> {
  const headers = {
    'Accept': 'application/json',
    ...options.headers,
  } as Record<string, string>

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = headers['Content-Type'] ?? 'application/json'
  } else {
    delete headers['Content-Type']
  }

  // S334: how long each request takes, as the person feels it (never breaks the request)
  const t0 = perfRequestStart(endpoint)
  let response: Response
  try {
    response = await fetch(endpoint, {
      credentials: 'include',
      ...options,
      headers,
    })
  } catch (e) {
    // S327: no connection — say what to do (an aborted request keeps its own error)
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError(networkMessage(browserLang()), 0, 'NETWORK')
  } finally {
    perfRequestEnd(endpoint, t0)
  }

  said.ended = response.headers?.get?.(ENDED_HEADER) === '1'
  said.repeated = response.headers?.get?.(REPEATED_HEADER) === '1'
  if (endpoint === '/api/security/policy') noteServerTime(response.headers?.get?.('date'))

  if (!response.ok) {
    if (response.status === 401) leaveExpiredSession(endpoint)
    let errorMessage = `Request failed (${response.status})`
    let code = 'UNKNOWN_ERROR'
    let fieldErrors: ApiFieldError[] = []

    try {
      const errorData = await response.json()
      // a few older routes answer { error: 'a sentence' } — its reason was lost and the person saw «Request failed (400)»
      errorMessage = (typeof errorData.error === 'string' ? errorData.error : errorData.error?.message) || errorData.message || errorMessage
      code = errorData.error?.code || code

      // Preserve field-level details from Zod validation errors
      if (
        Array.isArray(errorData.error?.details) &&
        errorData.error.details.length > 0
      ) {
        fieldErrors = errorData.error.details
          .filter((d: any) => d.field !== undefined)
          .map((d: any) => ({ field: String(d.field || ''), message: String(d.message || '') }))

        // Append a human-readable summary only when there are no named fields
        if (fieldErrors.length === 0) {
          const summary = errorData.error.details.map((d: any) => d.message).join('; ')
          if (summary) errorMessage += `: ${summary}`
        }
      }
    } catch {
      // an empty 500: the route stopped without an answer. Ask why (too long, a closed month…), and never show «Request failed (500)»
      if (response.status === 500 && typeof window !== 'undefined') {
        errorMessage = (options.method ?? 'GET').toUpperCase() === 'GET' ? 'This did not load. Try again; if it happens again, tell the administration · دي ماحمّلتش. جرّب تاني، ولو اتكررت بلّغ الإدارة' : 'Something went wrong and it was not saved. Try again; if it happens again, tell the administration · حصلت مشكلة وماتسجّلتش. جرّب تاني، ولو اتكررت بلّغ الإدارة'
        try {
          const why = await fetch('/api/me/last-refusal', { credentials: 'include' }).then((r) => r.json())
          if (why?.data?.message) { errorMessage = why.data.message; code = why.data.code }
        } catch { /* the general sentence stays */ }
      }
    }

    // final test 14/11: show the server's message in the screen language ("EN · AR" pairs, common English messages)
    const lang = browserLang()
    // final test 14/12: the older English-only refusals have their Arabic in a list that is loaded only here (no screen gets heavier)
    if (lang === 'ar') {
      try {
        const { serverMessageAr } = await import('./i18n/server-messages-ar')
        errorMessage = serverMessageAr(errorMessage) ?? errorMessage
        fieldErrors = fieldErrors.map((f) => ({ ...f, message: serverMessageAr(f.message) ?? f.message }))
      } catch { /* the list did not load (weak net): the English sentence is still shown */ }
    }
    const fields = fieldErrors.map((f) => ({ ...f, message: localizeFieldMessage(f.message, lang) }))
    // S327: name the fields and say what to do; the screen colours them red (components/layout/FieldErrorMarker.tsx)
    if (fields.length) announceFieldErrors(fields)
    // S336: the database is down — the banner (components/layout/DbDownBanner.tsx) shows it and waits for it to come back
    if ((code === 'DB_UNAVAILABLE' || code === 'DATABASE_UNAVAILABLE') && typeof window !== 'undefined') window.dispatchEvent(new Event(DB_DOWN_EVENT))
    else if (response.status >= 500) checkDatabaseAfterError()
    const message = code === 'VALIDATION_ERROR' && fields.length ? validationSummary(fields, lang) : localizeMessage(errorMessage, lang)
    throw new ApiError(message, response.status, code, fields)
  }

  noteRequestWorked() // S336: the database answers again → the «not available» bar goes away at once
  // S861 (12/12): a change was saved → the key numbers above the screen reload fresh (components/ui/key-numbers.tsx)
  const m = (options.method ?? 'GET').toUpperCase()
  if (m !== 'GET' && m !== 'HEAD' && typeof window !== 'undefined' && !endpoint.startsWith('/api/perf') && !endpoint.startsWith('/api/activity')) window.dispatchEvent(new Event(DATA_WROTE_EVENT))
  if (m !== 'POST') return response.json()
  // the line was cut in the middle of the answer: the change is not known to the person, so it counts as unanswered
  return response.json().catch((e) => { throw e instanceof DOMException && e.name === 'AbortError' ? e : new ApiError(networkMessage(browserLang()), 0, 'NETWORK') })
}

/**
 * Fetch a single resource or perform a mutation.
 * Unwraps the { success: true, data: T } envelope and returns T directly.
 */
export async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const json = await baseRequest(endpoint, options)
  return json.data as T
}

/**
 * Fetch a paginated list resource.
 * Returns { data: T[], pagination } so the calling page can render page controls.
 * Uses the shape: { success, data: T[], pagination: { page, limit, total, totalPages }, meta }
 */
export async function fetchPaginatedApi<T>(
  endpoint: string,
  options?: RequestInit
): Promise<PaginatedResult<T>> {
  const json = await baseRequest(endpoint, options)
  return {
    data: (json.data ?? []) as T[],
    pagination: json.pagination ?? { page: 1, limit: 50, total: 0, totalPages: 1 },
  }
}

/**
 * S2657: the few places that call `fetch` themselves (a file, an export). A dead connection gave the browser's own «Failed to
 * fetch» in English. A receipt has no request key: after it went out nobody knows if it arrived, so she looks before sending again.
 */
export async function fetchDirect(url: string, init: RequestInit, what: 'RECEIPT' | 'FILE' = 'FILE'): Promise<Response> {
  const lang = browserLang(), wasOffline = offline()
  try {
    if (wasOffline) throw new TypeError('offline')
    const res = await fetch(url, init)
    // a 5xx that is not our own answer (the gateway gave up waiting): the receipt may have arrived
    if (what === 'RECEIPT' && res.status >= 500 && !(await res.clone().json().catch(() => null))?.error) throw new TypeError('no answer from the system')
    return res
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    if (what !== 'RECEIPT') throw new ApiError(networkMessage(lang), 0, 'NETWORK')
    throw new ApiError(wasOffline
      ? (lang === 'ar' ? 'مفيش نت، الإيصال ماتبعتش. اللي كتبته لسه موجود، دوس تاني لما النت يرجع.' : 'No internet: the receipt was not sent. What you typed is still here; press again when the internet is back.')
      : (lang === 'ar' ? 'الرد ماوصلش، ومش عارفين الإيصال وصل ولا لأ. قبل ما تبعته تاني، افتح الصفحة من جديد وشوف لو مكتوب إن فيه إيصال بيتراجع.' : 'No answer came back, so we do not know if the receipt arrived. Before sending it again, reload the page and see if a receipt is waiting to be checked.'), 0, 'NETWORK')
  }
}

/** Legacy class-based attendance/timetable — sends header so mutations stay allowed when needed. */
export async function fetchLegacyApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const json = await baseRequest(endpoint, withLegacyClientHeader(options))
  return json.data as T
}

export async function fetchPaginatedLegacyApi<T>(
  endpoint: string,
  options?: RequestInit
): Promise<PaginatedResult<T>> {
  const json = await baseRequest(endpoint, withLegacyClientHeader(options))
  return {
    data: (json.data ?? []) as T[],
    pagination: json.pagination ?? { page: 1, limit: 50, total: 0, totalPages: 1 },
  }
}

