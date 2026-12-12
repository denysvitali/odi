import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api } from '@/api/client'
import { ShareModal } from '@/components/documents/ShareModal'
import { renderWithApp } from '@/test/render'
import SharesPage from '../SharesPage'

const share = {
  scanID: 'synthetic',
  sequenceID: 1,
  token: 'synthetic-link',
  expiresAt: 4102444800,
  maxViews: 3,
  viewCount: 1,
  hasPassphrase: true
}
beforeEach(() => {
  window._settings = { apiUrl: 'https://api.test/api/v1', opensearchUrl: '' }
})
afterEach(() => {
  vi.restoreAllMocks()
})

it('loads the server envelope and requires confirmation to revoke a link', async () => {
  const user = userEvent.setup()
  const fetch = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValueOnce(Response.json({ shares: [share] }))
    .mockResolvedValueOnce(Response.json({ status: 'revoked' }))
    .mockResolvedValueOnce(Response.json({ shares: [] }))
  renderWithApp(<SharesPage />)
  const button = await screen.findByRole('button', { name: 'Revoke' })
  await user.click(button)
  await user.click(await screen.findByRole('button', { name: 'Cancel' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(fetch).toHaveBeenCalledTimes(1)
  await user.click(button)
  await user.click(await screen.findByRole('button', { name: 'Revoke link' }))
  expect(await screen.findByText('No active share links')).toBeInTheDocument()
  expect(fetch.mock.calls[1][1]?.method).toBe('DELETE')
})

it('disables copying expired links and exhausted links', async () => {
  vi.spyOn(api, 'listShares').mockResolvedValue([
    { ...share, expiresAt: 1000 },
    { ...share, token: 'synthetic-second', viewCount: 3 }
  ])
  renderWithApp(<SharesPage />)
  expect(await screen.findByText('View limit reached')).toBeInTheDocument()
  expect(screen.getByText('Expired')).toBeInTheDocument()
  for (const button of screen.getAllByRole('button', { name: 'Copy link' })) {
    expect(button).toBeDisabled()
  }
})

it('never silently changes a blank view limit to unlimited', async () => {
  const user = userEvent.setup()
  const create = vi.spyOn(api, 'createShare').mockResolvedValue({ token: 'synthetic-link' })
  renderWithApp(<ShareModal opened docId="synthetic_1" onClose={() => {}} />)
  const limit = await screen.findByLabelText('Max views')
  await user.clear(limit)
  const submit = screen.getByRole('button', { name: 'Create link' })
  expect(submit).toBeDisabled()
  await user.type(limit, '2')
  await user.click(submit)
  expect(await screen.findByLabelText('Share link')).toBeInTheDocument()
  expect(create).toHaveBeenCalledWith(
    expect.objectContaining({ maxViews: 2, expiresInHours: 24 }),
    expect.anything()
  )
})
