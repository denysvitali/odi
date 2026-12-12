import { afterEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import * as upload from '@/lib/upload'
import { renderWithApp } from '@/test/render'
import UploadPage from '../UploadPage'

vi.mock('@/lib/pdfSplitter', () => ({ splitPdf: vi.fn() }))
vi.mock('@/hooks/useObjectUrl', () => ({ useObjectUrl: () => undefined }))

afterEach(() => vi.restoreAllMocks())

describe('upload review', () => {
  it('opens indexed documents and puts only failed pages back in the queue', async () => {
    const files = ['one', 'two', 'three'].map(
      (name) => new File(['synthetic'], name + '.png', { type: 'image/png' })
    )
    upload.stashFiles(files)
    const submit = vi.spyOn(upload, 'uploadFiles').mockResolvedValue({
      scanID: 'abc',
      processed: 1,
      duplicates: 1,
      failed: 1,
      pages: [
        { sequenceID: 1, status: 'indexed' },
        { sequenceID: 2, status: 'duplicate', duplicateOf: 'fff_4' },
        { sequenceID: 3, status: 'failed', error: 'Processing failed' }
      ]
    })
    const { router } = renderWithApp(<UploadPage />, '/upload')
    await userEvent.click(await screen.findByRole('button', { name: 'Upload 3 file(s)' }))
    expect(await screen.findByText('Processing failed')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Open page 1' }))
    expect(router.state.location.search).toEqual('?doc=abc_1')
    await userEvent.click(screen.getByRole('button', { name: 'Open page 2' }))
    expect(router.state.location.search).toEqual('?doc=fff_4')
    await userEvent.click(screen.getByRole('button', { name: 'Review failed pages' }))
    expect(screen.getByText('three.png')).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Upload 1 file(s)' }))
    expect(submit.mock.calls[1][0]).toEqual([files[2]])
  })
})
