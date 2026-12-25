// @vitest-environment jsdom
/** S2570 (25/12, seen on 3100): after «approve» the request leaves the «waiting» list, and the absent instructor was offered as his own substitute. */
import { afterEach, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: { user: { id: 'u', role: 'ADMIN' } } }) }))
vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => '/x', useSearchParams: () => new URLSearchParams() }))
vi.mock('@/lib/notify', () => ({ notify: { success: vi.fn(), warning: vi.fn(), error: vi.fn() } }))
vi.mock('@/hooks/use-my-permissions', () => ({ useMyPermissions: () => ({ can: () => true }) }))
vi.mock('@/components/teachers/StaffAbsenceForm', () => ({ StaffAbsenceForm: () => null }))
import AbsenceRequestsPage from '@/app/dashboard/absence-requests/page'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })
it('approve → the window offers everybody but the absent instructor', async () => {
  let approved = false
  const T = (id: string) => ({ id, firstName: id, lastName: 'X' })
  vi.stubGlobal('fetch', vi.fn(async (u: string, o?: RequestInit) => {
    if (o?.method === 'POST') approved = true
    const list = /teacher-absences\?/.test(u)
    const data = list ? (approved ? [] : [{ id: 'r1', teacher: T('Absent'), date: '2027-01-08T00:00:00.000Z', scope: 'SINGLE_SESSION', reason: 'ill', status: 'PENDING', requestedAt: '2026-12-25T00:00:00.000Z', isForceMajeure: false, substitutes: [], substituteAssignments: [], classSection: null }])
      : u.includes('substitute-suggestions') ? [{ classSectionId: 'g', groupLabel: 'G', time: '18:00', courseName: 'C', levelName: 'L', existingAssignment: null, candidates: [] }]
      : u.includes('/api/teachers') ? [T('Absent'), T('Other')] : {}
    return new Response(JSON.stringify({ success: true, data }))
  }))
  render(<QueryClientProvider client={new QueryClient()}><AbsenceRequestsPage /></QueryClientProvider>)
  fireEvent.click(await screen.findByRole('button', { name: /^(Approve|موافقة)$/ }))
  await waitFor(() => expect(screen.getByRole('option', { name: 'Other X' })).toBeTruthy())
  await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
  expect(screen.queryByRole('option', { name: 'Absent X' })).toBeNull()
})
