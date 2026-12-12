import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api } from '@/api/client'
import { favorites, tags } from '@/stores/local'
import * as documentHelpers from '@/lib/document'
import { renderWithApp } from '@/test/render'
import DocumentsPage from '../DocumentsPage'
import FavoritesPage from '../FavoritesPage'

beforeEach(() => {
  favorites.reload()
  tags.reload()
  vi.spyOn(api, 'getThumbnail').mockRejectedValue(new Error('missing'))
  vi.spyOn(api, 'listDocuments').mockResolvedValue({
    hits: {
      total: { value: 8, relation: 'eq' },
      hits: ['a_0', 'b_0'].map((_id) => ({ _id, _source: { title: _id, text: '' } }))
    },
    _scroll_id: 'cursor'
  })
})
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('exports only loaded rows and clears selection on filter changes', async () => {
  const user = userEvent.setup()
  renderWithApp(<DocumentsPage />)
  expect(await screen.findByText('2 of 8 loaded')).toBeInTheDocument()
  const download = vi.spyOn(documentHelpers, 'downloadBlob').mockImplementation(() => {})
  await user.click(screen.getByRole('button', { name: 'Export CSV (2)' }))
  const csv = await download.mock.calls[0][0].text()
  expect(csv.split('\n')).toHaveLength(3)
  expect(csv).toContain('a_0')
  expect(csv).toContain('b_0')
  await user.click(screen.getByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Select all loaded' }))
  expect(screen.getByText('2 selected')).toBeInTheDocument()
  await user.type(screen.getByLabelText('From'), '2026-02-01')
  expect(screen.getByText('0 selected')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Export selected' })).toBeDisabled()
})

it('edits shared tags with a single write and preserves document-specific tags', async () => {
  const user = userEvent.setup()
  tags.set({ a_0: ['old', 'one'], b_0: ['old', 'two'], c_0: ['other'] })
  const save = vi.spyOn(tags, 'set')
  renderWithApp(<DocumentsPage />)
  await screen.findByText('a_0')
  await user.click(screen.getByRole('button', { name: 'Select' }))
  await user.click(screen.getByRole('button', { name: 'Select all loaded' }))
  await user.click(screen.getByRole('button', { name: 'Edit tags' }))
  const input = await screen.findByRole('combobox', { name: 'Shared tags on 2 selected documents' })
  await user.type(input, '{Backspace}new{Enter}')
  await user.click(screen.getByRole('button', { name: 'Save tags' }))
  expect(save).toHaveBeenCalledTimes(1)
  expect(tags.get()).toEqual({ a_0: ['one', 'new'], b_0: ['two', 'new'], c_0: ['other'] })
})

it('only clears favorites after confirmation', async () => {
  const user = userEvent.setup()
  favorites.set(['a_0'])
  vi.spyOn(api, 'getDocumentDetails').mockResolvedValue({ id: 'a_0', title: 'Sample' })
  renderWithApp(<FavoritesPage />)
  await screen.findByText('Sample')
  const clear = screen.getByRole('button', { name: 'Clear all' })
  await user.click(clear)
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
  )
  expect(favorites.get()).toEqual(['a_0'])
  await user.click(clear)
  await user.click(await screen.findByRole('button', { name: 'Clear favorites' }))
  expect(favorites.get()).toEqual([])
  expect(await screen.findByText('No favorites yet')).toBeInTheDocument()
})
