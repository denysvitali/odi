import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api } from '@/api/client'
import { DocumentDrawer } from '@/components/documents/DocumentDrawer'
import { favorites, tags } from '@/stores/local'
import { renderWithApp } from '@/test/render'

beforeEach(() => {
  vi.spyOn(api, 'getThumbnail').mockRejectedValue(new Error('none'))
  favorites.reload()
  tags.reload()
})
afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('DocumentDrawer', () => {
  it('opens from the URL, shows details and the cached summary', async () => {
    vi.spyOn(api, 'getDocumentDetails').mockResolvedValue({
      id: 'scan_1',
      title: 'Electricity bill',
      text: 'Total CHF 12',
      company: { name: 'Power AG' },
      summary: 'Monthly power bill.',
      keyFacts: [{ label: 'Amount', value: 'CHF 12' }]
    })
    renderWithApp(<DocumentDrawer />, '/documents?doc=scan_1')
    expect(await screen.findByText('Electricity bill')).toBeInTheDocument()
    expect(screen.getByText('Power AG')).toBeInTheDocument()
    expect(screen.getByText('Monthly power bill.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Regenerate summary' })).toBeInTheDocument()
  })

  it('stars and closes, removing the doc param', async () => {
    vi.spyOn(api, 'getDocumentDetails').mockResolvedValue({ id: 'scan_1', title: 'Doc' })
    const { router } = renderWithApp(<DocumentDrawer />, '/?q=x&doc=scan_1')
    await userEvent.click(await screen.findByRole('button', { name: 'Star document' }))
    expect(favorites.get()).toEqual(['scan_1'])
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.search).toBe('?q=x'))
  })

  it('loads related scans only on demand and resets the viewer while keeping search filters', async () => {
    vi.spyOn(api, 'getDocumentDetails').mockImplementation(async (id) => ({
      id,
      title: id === 'a_1' ? 'Statement' : 'Prior statement'
    }))
    const related = vi.spyOn(api, 'getSimilarDocuments').mockResolvedValue({
      documents: [{ id: 'b_1', title: 'Earlier statement', company: 'Example' }]
    })
    const { router } = renderWithApp(<DocumentDrawer />, '/?q=tax&doc=a_1')
    const tab = await screen.findByRole('tab', { name: 'Related' })
    expect(related).not.toHaveBeenCalled()
    await userEvent.click(tab)
    const result = await screen.findByRole('button', { name: /Earlier statement/ })
    expect(related).toHaveBeenCalledWith('a_1', expect.any(AbortSignal))
    result.focus()
    await userEvent.keyboard('{Enter}')
    expect(await screen.findByText('Prior statement')).toBeInTheDocument()
    expect(router.state.location.search).toBe('?q=tax&doc=b_1')
    expect(screen.getByRole('dialog')).toHaveFocus()
    expect(screen.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    expect(related).toHaveBeenCalledTimes(1)
  })

  it('recovers from a related document lookup failure without losing document details', async () => {
    vi.spyOn(api, 'getDocumentDetails').mockResolvedValue({ id: 'a_1', title: 'Statement' })
    vi.spyOn(api, 'getSimilarDocuments')
      .mockRejectedValueOnce(new Error('Unavailable'))
      .mockResolvedValue({ documents: [] })
    renderWithApp(<DocumentDrawer />, '/documents?doc=a_1')
    await userEvent.click(await screen.findByRole('tab', { name: 'Related' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load related documents')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText(/No similar documents/)).toBeInTheDocument()
    expect(screen.getByText('Statement')).toBeInTheDocument()
  })

  it('copies a direct document link without search terms or private filters', async () => {
    const user = userEvent.setup()
    vi.spyOn(api, 'getDocumentDetails').mockResolvedValue({ id: 'a_1', title: 'Statement' })
    renderWithApp(<DocumentDrawer />, '/?q=tax&companies=Example&doc=a_1')
    await user.click(await screen.findByRole('button', { name: 'Copy link' }))
    expect(await navigator.clipboard.readText()).toBe(window.location.origin + '/documents?doc=a_1')
  })

  it('shows a retryable error', async () => {
    const details = vi.spyOn(api, 'getDocumentDetails').mockRejectedValueOnce(new Error('Gone'))
    renderWithApp(<DocumentDrawer />, '/?doc=scan_1')
    expect(await screen.findByRole('alert')).toHaveTextContent('Gone')
    details.mockResolvedValue({ id: 'scan_1', title: 'Recovered' })
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Recovered')).toBeInTheDocument()
  })
})
