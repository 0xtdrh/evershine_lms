import { ApiError, fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'

/** S2671: save; when the server says the time clashes and this person may go on, show what is in the way and send it again. */
export async function saveAskingClash<T>(path: string, body: Record<string, unknown>, method = 'POST'): Promise<T> {
  const send = (more?: object) => fetchApi<T>(path, { method, body: JSON.stringify({ ...body, ...more }) })
  try { return await send() } catch (e) {
    if (!(e instanceof ApiError) || e.code !== 'CLASH_ASK' || !(await ask(`${e.message}\n\n${L('Go on anyway?', 'تكمّل برضه؟')}`))) throw e
    return send({ goAhead: true })
  }
}
