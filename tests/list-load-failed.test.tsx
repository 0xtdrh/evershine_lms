// @vitest-environment jsdom
/** S959 (owner 15/12): a list that did not load says so and offers «try again» — never «nothing here». */
import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ListEmpty } from '@/components/ui/list-empty'

describe('ListEmpty when the list did not load', () => {
  it('shows the failure and a retry button instead of the empty text', () => {
    const retry = vi.fn()
    render(<ListEmpty failed onRetry={retry} title="No students yet" />)
    expect(screen.queryByText('No students yet')).toBeNull()
    expect(screen.getByTestId('load-failed')).toBeTruthy()
    fireEvent.click(screen.getByTestId('load-retry'))
    expect(retry).toHaveBeenCalledTimes(1)
  })
  it('a list that loaded and is empty still says «nothing here»', () => {
    render(<ListEmpty title="No students yet" />)
    expect(screen.getByText('No students yet')).toBeTruthy()
    expect(screen.queryByTestId('load-failed')).toBeNull()
  })
})
