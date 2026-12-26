// @vitest-environment jsdom
/** S2721 (25/12): marks that are not saved yet stay when the data loads again by itself; a waiting copy keeps the time it saw. */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

const h = vi.hoisted(() => ({ posts: [] as Record<string, unknown>[], busy: false }))
vi.mock('@/lib/notify', () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }))
vi.mock('@/lib/api-client', () => {
  class ApiError extends Error { status = 503 }
  return { ApiError, fetchApi: async (_u: string, o?: { body: string }) => {
    if (o) { h.posts.push(JSON.parse(o.body)); if (h.busy) throw new ApiError('busy'); return { saved: 1, stars: 0, newer: 0, asOf: new Date().toISOString() } }
    return { sessionNumber: 1, titleAr: '', titleEn: '', canEdit: true, asOf: `${new Date().toISOString()}#${Math.random()}`, marks: [], children: [{ studentId: 'k1', name: 'Kid', absent: false, saved: false, ticks: [], face: null, focus: [] }] }
  } }
})
import { SessionMarksPanel } from '@/components/session-marks/SessionMarksPanel'

const KEY = 'tn_marks_pending:G:2026-12-24', seen = '2026-12-24T10:00:00.000Z'
const open = async () => {
  const qc = new QueryClient()
  render(<QueryClientProvider client={qc}><SessionMarksPanel groupId="G" date="2026-12-24" /></QueryClientProvider>)
  await screen.findByText('😀')
  return qc
}
const save = () => fireEvent.click(screen.getByText(/Save the marks|احفظ العلامات/))

describe('session marks on a phone', () => {
  beforeEach(() => { document.body.innerHTML = ''; h.posts.length = 0; h.busy = false; localStorage.clear() })
  it('a face pressed and not saved stays when the data loads again', async () => {
    const qc = await open()
    fireEvent.click(screen.getByText('😀'))
    await act(async () => { await qc.refetchQueries() })
    save()
    await waitFor(() => expect(h.posts).toHaveLength(1))
    expect(h.posts[0].entries).toEqual([{ studentId: 'k1', ticks: [], face: 'HAPPY' }])
    expect(h.posts[0].seen).toBeUndefined()
  })
  it('a save on top of a waiting copy goes with the time of that copy, not the time the page was opened', async () => {
    localStorage.setItem(KEY, JSON.stringify({ date: '2026-12-24', entries: [{ studentId: 'k1', ticks: [], face: 'SAD' }], seen }))
    h.busy = true
    await open()
    await waitFor(() => expect(h.posts).toHaveLength(1))
    h.busy = false
    fireEvent.click(screen.getByText('😀')); save()
    await waitFor(() => expect(h.posts).toHaveLength(2))
    expect(h.posts[1].seen).toBe(seen)
  })
})
