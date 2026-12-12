import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { SearchFilters } from '@/components/search/SearchFilters'
import { renderWithApp } from '@/test/render'

const facets = {
  companies: [{ key: 'Sample AG', count: 3 }],
  docTypes: [{ key: 'invoice', count: 2 }],
  tags: [],
  barcodeCount: 1,
  totalHits: 3
}

describe('SearchFilters', () => {
  it('toggles companies and keeps selected values without a facet bucket', async () => {
    const onChange = vi.fn()
    renderWithApp(
      <SearchFilters filters={{ companies: ['Gone GmbH'] }} facets={facets} onChange={onChange} />
    )
    expect(screen.getByLabelText('Gone GmbH')).toBeChecked()
    await userEvent.click(screen.getByLabelText(/Sample AG/))
    expect(onChange).toHaveBeenLastCalledWith({ companies: ['Gone GmbH', 'Sample AG'] })
  })

  it('sets date bounds and clears all filters', async () => {
    const onChange = vi.fn()
    renderWithApp(
      <SearchFilters filters={{ hasBarcode: true }} facets={facets} onChange={onChange} />
    )
    await userEvent.type(screen.getByLabelText('From'), '2026-01-01')
    expect(onChange).toHaveBeenLastCalledWith({
      hasBarcode: true,
      dateFrom: '2026-01-01',
      dateTo: undefined
    })
    await userEvent.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(onChange).toHaveBeenLastCalledWith({})
  })

  it('keeps selected companies visible when collapsing long lists', async () => {
    const companies = Array.from({ length: 9 }, (_, i) => ({ key: 'Company ' + i, count: 1 }))
    const onChange = vi.fn()
    renderWithApp(
      <SearchFilters
        filters={{ companies: ['Company 8', 'Missing'] }}
        facets={{ ...facets, companies }}
        onChange={onChange}
      />
    )
    expect(screen.queryByLabelText(/Company 6/)).not.toBeInTheDocument()
    const toggle = screen.getByRole('button', { name: 'Show 3 more' })
    await userEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByLabelText(/Company 6/)).toBeVisible()
    await userEvent.click(toggle)
    expect(screen.getByLabelText(/Company 8/)).toBeChecked()
    expect(screen.getByLabelText('Missing')).toBeChecked()
    await userEvent.click(screen.getByLabelText(/Company 8/))
    expect(onChange).toHaveBeenLastCalledWith({ companies: ['Missing'] })
  })

  it('cancels a pending title search on clear', () => {
    vi.useFakeTimers()
    try {
      const onChange = vi.fn()
      renderWithApp(<SearchFilters filters={{}} onChange={onChange} />)
      const input = screen.getByLabelText('Document title')
      fireEvent.change(input, { target: { value: 'Draft' } })
      expect(onChange).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', { name: 'Clear all' }))
      vi.advanceTimersByTime(500)
      expect(input).toHaveValue('')
      expect(onChange).toHaveBeenCalledExactlyOnceWith({})
    } finally {
      vi.useRealTimers()
    }
  })

  it('allows submitting a draft immediately after entering a title', () => {
    const onChange = vi.fn()
    renderWithApp(<SearchFilters immediateTitle filters={{}} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Document title'), { target: { value: ' Terms ' } })
    expect(onChange).toHaveBeenCalledExactlyOnceWith({ titleFilter: 'Terms' })
  })
})
