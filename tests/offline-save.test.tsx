// @vitest-environment jsdom
/**
 * S2657 (25/12): the instructor pressed «save» for group A with no internet and opened group B. The waiting save read the screen
 * when the internet came back, so group B got «all present» and group A nothing. The real screen + the real query client.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MutationObserver, onlineManager, QueryClientProvider } from '@tanstack/react-query'
import type { ReactNode } from 'react'

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u1', role: 'TEACHER' } } }), signOut: vi.fn() }))
vi.mock('next/dynamic', () => ({ default: () => () => null }))
vi.mock('@/components/dashboard/TodaySessions', () => ({ TodaySessions: () => null }))
vi.mock('@/components/ui/select', () => ({
  Select: ({ value, onValueChange, children }: { value: string; onValueChange: (v: string) => void; children: ReactNode }) => <select data-testid="group" value={value} onChange={(e) => onValueChange(e.target.value)}><option value="" />{children}</select>,
  SelectTrigger: () => null, SelectValue: () => null, SelectContent: ({ children }: { children: ReactNode }) => <>{children}</>,
  SelectItem: ({ value }: { value: string }) => <option value={value}>{value}</option>,
}))
const said = vi.hoisted(() => ({ error: [] as string[] }))
vi.mock('@/lib/notify', () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: (m: string) => { said.error.push(m) } } }))
import { queryClient } from '@/lib/query-client'
import TeacherAttendancePage from '@/app/dashboard/teacher/attendance/page'

const row = (g: string) => ({ studentEnrollmentId: `kid-${g}`, student: { id: `s-${g}`, firstName: `Kid ${g}`, lastName: 'X', studentId: g }, todayStatus: null, excuse: null })
let online = true
const posts: { classSectionId: string }[] = []
const net = (up: boolean) => { online = up; act(() => { onlineManager.setOnline(up) }) }

beforeEach(() => {
  localStorage.clear(); posts.length = 0; said.error.length = 0; online = true; queryClient.clear()
  vi.spyOn(navigator, 'onLine', 'get').mockImplementation(() => online)
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch')
    if (o?.method === 'POST') { if (u === '/api/enrollment-attendance') posts.push(JSON.parse(String(o.body))); return new Response(JSON.stringify({ success: true, data: {} })) }
    const g = new URL(u, 'http://x').searchParams.get('classSectionId')
    const data = u.includes('/sections') ? ['A', 'B'].map((id) => ({ id, className: id, sectionName: '1' })) : u.includes('/roster') ? { enrollments: [row(g!)] } : []
    return new Response(JSON.stringify({ success: true, data }))
  }))
})
afterEach(() => { cleanup(); onlineManager.setOnline(true); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const pick = (g: string) => fireEvent.change(screen.getByTestId('group'), { target: { value: g } })
const saveButton = () => screen.getAllByRole('button').find((b) => /Save attendance|احفظ الحضور/i.test(b.textContent ?? '')) as HTMLButtonElement

describe('a save pressed with no internet', () => {
  it('group A pressed offline, group B opened, internet back: B gets nothing; A is kept on this phone with its own children, and the button works again', async () => {
    render(<QueryClientProvider client={queryClient}><TeacherAttendancePage /></QueryClientProvider>)
    await waitFor(() => expect(screen.getByTestId('group').querySelectorAll('option').length).toBe(3))
    pick('B'); await screen.findAllByText(/Kid B/)
    pick('A'); await screen.findAllByText(/Kid A/)
    net(false)
    fireEvent.click(saveButton())
    await act(async () => { await new Promise((r) => setTimeout(r, 30)) })
    pick('B'); await screen.findAllByText(/Kid B/)
    net(true)
    await act(async () => { await new Promise((r) => setTimeout(r, 80)) })
    expect(posts).toEqual([])
    // 2-هـ (S2785): kept, not refused; the band in the layout sends it (components/attendance/OfflineAttendance)
    const kept = Object.keys(localStorage).filter((k) => k.startsWith('tn_att_pending:u1:'))
    expect(kept).toHaveLength(1); expect(kept[0]).toContain(':A:')
    expect(JSON.parse(JSON.parse(localStorage.getItem(kept[0])!).body)).toMatchObject({ classSectionId: 'A', records: [{ studentEnrollmentId: 'kid-A', status: 'PRESENT' }], seen: { 'kid-A': null } })
    pick('A'); await screen.findAllByText(/Kid A/)
    expect(saveButton().disabled).toBe(false)
    fireEvent.click(saveButton())
    await waitFor(() => expect(posts.map((p) => p.classSectionId)).toEqual(['A']))
    await waitFor(() => expect(Object.keys(localStorage).filter((k) => k.startsWith('tn_att_pending:'))).toHaveLength(0)) // saved now: the older copy never goes over it
  })

  it('every mutation runs at once by default; only one that asks to wait may wait', async () => {
    net(false)
    const ran: string[] = []
    const press = (name: string, more = {}) => { const o = new MutationObserver(queryClient, { mutationFn: async () => { ran.push(name) }, ...more }); void o.mutate().catch(() => {}); return o }
    press('normal'); const quiz = press('quiz', { networkMode: 'online' })
    await new Promise((r) => setTimeout(r, 10))
    expect(ran).toEqual(['normal']); expect(quiz.getCurrentResult().isPaused).toBe(true)
  })
})
