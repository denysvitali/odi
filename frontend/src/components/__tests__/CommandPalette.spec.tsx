import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { spotlight } from '@mantine/spotlight'
import { useNavigate } from 'react-router'
import { api } from '@/api/client'
import { savedSearches } from '@/stores/savedSearches'
import { renderWithApp } from '@/test/render'
import { CommandPalette } from '../layout/CommandPalette'
import { useGoShortcuts } from '../layout/useGoShortcuts'

function Palette() {
  useGoShortcuts(useNavigate())
  return <CommandPalette onShowShortcuts={vi.fn()} />
}

afterEach(() => {
  spotlight.close()
  vi.restoreAllMocks()
  localStorage.clear()
  savedSearches.reload()
})

it('opens a saved filter-only search with the keyboard', async () => {
  savedSearches.set([
    { id: 'saved', name: 'Saved receipts', term: '', filters: { hasBarcode: false } }
  ])
  const { router } = renderWithApp(<Palette />, '/documents')
  const user = userEvent.setup()
  await user.keyboard('{Control>}k{/Control}')
  const input = await screen.findByLabelText('Command palette input')
  await user.click(input)
  await user.keyboard('{ArrowDown}{Enter}')
  await waitFor(() => expect(router.state.location.search).toBe('?hasBarcode=false'))
})

it('hides outdated results while typing and distinguishes no matches from a failed search', async () => {
  vi.spyOn(api, 'getThumbnail').mockRejectedValue(new Error('none'))
  vi.spyOn(api, 'search')
    .mockResolvedValueOnce({
      hits: {
        hits: [{ _id: 'doc_1', _source: { title: 'Example document', text: '' } }],
        total: { value: 1, relation: 'eq' }
      }
    })
    .mockResolvedValueOnce({ hits: { hits: [], total: { value: 0, relation: 'eq' } } })
    .mockRejectedValueOnce(new Error('Offline'))
  const { router } = renderWithApp(<Palette />)
  const user = userEvent.setup()
  await user.keyboard('{Control>}k{/Control}')
  const input = await screen.findByLabelText('Command palette input')
  await user.type(input, 'shar')
  expect(await screen.findByText('Example document')).toBeVisible()
  await user.type(input, 'e')
  expect(screen.queryByText('Example document')).toBeNull()
  expect(await screen.findByText('No matching documents')).toBeVisible()
  await user.type(input, 's')
  expect(await screen.findByText(/Document search is unavailable/)).toBeVisible()
  await user.click(screen.getByRole('button', { name: 'Shares' }))
  await waitFor(() => expect(router.state.location.pathname).toBe('/shares'))
})

function WithDialog() {
  const [open, setOpen] = useState(true)
  return (
    <>
      <Palette />
      {open && (
        <div role="dialog">
          <button onClick={() => setOpen(false)}>Dismiss</button>
        </div>
      )}
    </>
  )
}

it('suspends global shortcuts while a dialog is open', async () => {
  const { router } = renderWithApp(<WithDialog />)
  const user = userEvent.setup()
  const dismiss = screen.getByRole('button', { name: 'Dismiss' })
  dismiss.focus()
  await user.keyboard('{Control>}k{/Control}gs')
  expect(screen.queryByLabelText('Command palette input')).toBeNull()
  expect(router.state.location.pathname).toBe('/')
  await user.click(dismiss)
  await user.keyboard('gs')
  await waitFor(() => expect(router.state.location.pathname).toBe('/shares'))
})
