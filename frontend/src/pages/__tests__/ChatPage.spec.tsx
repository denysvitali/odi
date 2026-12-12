import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { api, ApiError } from '@/api/client'
import { renderWithApp } from '@/test/render'
import ChatPage from '../ChatPage'

// Mantine autosize listens for web fonts. jsdom omits the FontFaceSet.
Object.defineProperty(document, 'fonts', { value: new EventTarget(), configurable: true })

afterEach(() => vi.restoreAllMocks())

describe('Ask your archive', () => {
  it('lets the user review a draft before sending and renders the answer literally', async () => {
    const ask = vi.spyOn(api, 'chat').mockResolvedValue({ answer: '<b>Example</b>', citations: [] })
    const user = userEvent.setup()
    renderWithApp(<ChatPage />)
    const example = screen.getByRole('button', { name: /electricity bill/ })
    const question = example.textContent
    await user.click(example)
    const field = screen.getByRole('textbox', { name: 'Question' })
    expect(field).toHaveValue(question)
    expect(field).toHaveFocus()
    expect(ask).not.toHaveBeenCalled()
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(await screen.findByText('<b>Example</b>')).toBeVisible()
    expect(ask).toHaveBeenCalledWith({ question })
    await user.click(screen.getByRole('button', { name: 'Clear' }))
    expect(field).toHaveValue('')
    expect(screen.queryByText('<b>Example</b>')).toBeNull()
  })

  it('retries failed sources without repeating the question or discarding loaded documents', async () => {
    const ask = vi
      .spyOn(api, 'chat')
      .mockResolvedValue({ answer: 'Example', citations: ['a_1', 'b_2'] })
    vi.spyOn(api, 'getThumbnail').mockRejectedValue(new Error())
    vi.spyOn(api, 'getDocumentDetails')
      .mockResolvedValueOnce({ id: 'a_1', title: 'First source' })
      .mockRejectedValueOnce(new Error())
      .mockResolvedValueOnce({ id: 'b_2', title: 'Second source' })
    const user = userEvent.setup()
    renderWithApp(<ChatPage />)
    await user.type(screen.getByRole('textbox'), 'Example')
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Some sources')
    expect(await screen.findByText('First source')).toBeVisible()
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Second source')).toBeVisible()
    expect(ask).toHaveBeenCalledTimes(1)
  })

  it('offers search when the service is unavailable and retains the draft', async () => {
    vi.spyOn(api, 'chat').mockRejectedValue(new ApiError('Unavailable', 503))
    const user = userEvent.setup()
    renderWithApp(<ChatPage />)
    await user.type(screen.getByRole('textbox'), 'Sample')
    await user.click(screen.getByRole('button', { name: 'Ask' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('language model configuration')
    expect(screen.getByRole('textbox')).toHaveValue('Sample')
    expect(screen.getByRole('link', { name: 'Search your archive' })).toHaveAttribute('href', '/')
  })
})
