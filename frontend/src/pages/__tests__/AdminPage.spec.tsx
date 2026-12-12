import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, ApiError } from '@/api/client'
import { STORAGE_KEYS } from '@/lib/constants'
import { renderWithApp } from '@/test/render'
import AdminPage from '../AdminPage'

const idle = { state: 'idle', total: 0, processed: 0, duplicates: 0, failed: 0 } as const

beforeEach(() => {
  vi.spyOn(api, 'getReindexStatus').mockResolvedValue(idle)
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

it('keeps stored values out of the form and refreshes status after changes', async () => {
  const user = userEvent.setup()
  localStorage.setItem(STORAGE_KEYS.API_TOKEN, 'synthetic')
  renderWithApp(<AdminPage />)
  const field = screen.getByLabelText('API token')
  expect(field).toHaveValue('')
  await user.type(field, 'sample')
  await user.click(screen.getByRole('button', { name: 'Replace token' }))
  expect(field).toHaveValue('')
  expect(localStorage.getItem(STORAGE_KEYS.API_TOKEN)).toBe('sample')
  await waitFor(() => expect(api.getReindexStatus).toHaveBeenCalledTimes(2))
  await user.click(screen.getByRole('button', { name: 'Remove token' }))
  expect(localStorage.getItem(STORAGE_KEYS.API_TOKEN)).toBeNull()
  expect(screen.getByRole('button', { name: 'Save token' })).toBeDisabled()
})

it('recovers from blocked browser storage and guides users through access errors', async () => {
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw new Error('storage blocked')
  })
  vi.mocked(api.getReindexStatus).mockRejectedValueOnce(new ApiError('denied', 401))
  renderWithApp(<AdminPage />)
  expect(screen.getByText(/Browser storage is unavailable/)).toBeInTheDocument()
  expect(await screen.findByText(/Access denied/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Start reindex' })).toBeDisabled()
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }))
  expect(await screen.findByText('idle')).toBeInTheDocument()
})

it('requests confirmation and reports partial reindex failures', async () => {
  const user = userEvent.setup()
  const start = vi.spyOn(api, 'startReindex').mockResolvedValue({
    ...idle,
    state: 'completed',
    total: 3,
    failed: 1,
    processed: 1,
    duplicates: 1
  })
  renderWithApp(<AdminPage />)
  await screen.findByText('idle')
  const show = screen.getByRole('button', { name: 'Start reindex' })
  await user.click(show)
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  await waitFor(() =>
    expect(screen.queryByRole('dialog', { hidden: true })).not.toBeInTheDocument()
  )
  expect(start).not.toHaveBeenCalled()
  await user.click(show)
  await user.click(await screen.findByRole('button', { name: 'Reindex all pages' }))
  expect(await screen.findByText('Completed with errors')).toBeInTheDocument()
  expect(screen.getByText('3 of 3 pages checked')).toBeInTheDocument()
  expect(start).toHaveBeenCalledTimes(1)
})
