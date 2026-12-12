import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api } from '@/api/client'
import { SavedSearches } from '@/components/search/SavedSearches'
import { Upcoming } from '@/components/search/Upcoming'
import { saveSearch, savedSearches } from '@/stores/savedSearches'
import { renderWithApp } from '@/test/render'

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
  savedSearches.reload()
})

describe('Archive cards', () => {
  it('expands upcoming dates and opens a previously hidden document', async () => {
    vi.spyOn(api, 'getReminders').mockResolvedValue({
      days: 90,
      reminders: Array.from({ length: 5 }, (_, i) => ({
        id: `test_${i}`,
        title: `Reminder ${i}`,
        dueDate: `2026-12-0${i + 1}T00:00:00Z`
      }))
    })
    const { router } = renderWithApp(<Upcoming />)
    const toggle = await screen.findByRole('button', { name: 'Show 2 more' })
    expect(screen.queryByText('Reminder 4')).not.toBeInTheDocument()
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    await userEvent.click(screen.getByRole('button', { name: /Reminder 4/ }))
    await waitFor(() => expect(router.state.location.search).toBe('?doc=test_4'))
    await userEvent.click(toggle)
    expect(screen.queryByText('Reminder 4')).not.toBeInTheDocument()
  })

  it('returns focus after canceling a rename and preserves the original filters', async () => {
    saveSearch('Example', '', { hasBarcode: false })
    const select = vi.fn()
    renderWithApp(<SavedSearches onSelect={select} />)
    await userEvent.click(screen.getByRole('button', { name: 'Rename saved search Example' }))
    await userEvent.type(screen.getByLabelText('Search name'), ' edited')
    await userEvent.click(screen.getByRole('button', { name: 'Cancel rename' }))
    expect(screen.getByRole('button', { name: 'Rename saved search Example' })).toHaveFocus()
    await userEvent.click(screen.getByRole('button', { name: 'Example' }))
    expect(select).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Example', filters: { hasBarcode: false } })
    )
  })
})
