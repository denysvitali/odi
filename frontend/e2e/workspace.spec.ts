import { expect, test, type Page } from '@playwright/test'

const docs = [
  {
    _id: 'synthetic_0',
    _source: {
      title: 'Synthetic invoice',
      text: 'Synthetic fixture',
      docType: 'invoice',
      date: '2026-10-01'
    }
  },
  {
    _id: 'synthetic_1',
    _source: {
      title: 'Synthetic contract',
      text: 'Synthetic fixture',
      docType: 'contract',
      date: '2026-09-01'
    }
  }
]
async function setup(page: Page, fail = false) {
  const queries: Record<string, unknown>[] = []
  await page.route('**/settings.json', (route) =>
    route.fulfill({ json: { apiUrl: 'http://127.0.0.1:4173/api/v1', opensearchUrl: '' } })
  )
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/reminders')) return route.fulfill({ json: { reminders: [], days: 90 } })
    if (path.endsWith('/search/facets'))
      return route.fulfill({ json: { hits: { total: { value: 2 } }, aggregations: {} } })
    if (path.endsWith('/search')) {
      queries.push(route.request().postDataJSON())
      if (fail) return route.fulfill({ status: 503, json: { error: 'Synthetic failure' } })
    }
    if (path.endsWith('/documents') || path.endsWith('/search'))
      return route.fulfill({ json: { hits: { hits: docs, total: { value: 2, relation: 'eq' } } } })
    return route.fulfill({ status: 404, json: { error: 'No synthetic media' } })
  })
  return queries
}

test('saves a filter-only search, restores it after reload, and removes it', async ({ page }) => {
  const queries = await setup(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Invoices', exact: true }).click()
  await expect(page.getByRole('heading', { name: '2 results' })).toBeVisible()
  expect(queries.at(-1)).toMatchObject({ searchTerm: '', docTypes: ['invoice'] })
  await page.getByRole('button', { name: 'Save search', exact: true }).click()
  await page.getByLabel('Search name').fill('Saved invoices')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByLabel('Search name')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear search', exact: true }).click()
  await page.reload()
  await page.getByRole('button', { name: 'Saved invoices', exact: true }).click()
  await expect(page.getByRole('heading', { name: '2 results' })).toBeVisible()
  expect(queries.at(-1)).toMatchObject({ searchTerm: '', docTypes: ['invoice'] })
  await page.getByRole('button', { name: 'Clear search', exact: true }).click()
  await page.getByRole('button', { name: 'Remove saved search Saved invoices' }).click()
  await expect(page.getByRole('button', { name: 'Saved invoices', exact: true })).toHaveCount(0)
})

test('supports list sorting, grid switching, navigation, dark mode, and small screens', async ({
  page
}, testInfo) => {
  await setup(page)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByText('Synthetic invoice', { exact: true })).toBeVisible()
  await page.goto('/documents')
  await page.getByRole('button', { name: 'Sort loaded documents' }).click()
  await page.getByRole('menuitem', { name: 'Title A–Z' }).click()
  await expect(page.locator('.document-title').first()).toHaveText('Synthetic contract')
  await page.getByRole('button', { name: 'Grid view', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Grid view', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await page.getByRole('button', { name: 'List view', exact: true }).click()
  await page.goto('/')
  const html = page.locator('html')
  const nav = page.getByRole('navigation', { name: 'Primary', exact: true })
  if (testInfo.project.name === 'mobile')
    await page.getByRole('button', { name: 'Open navigation' }).click()
  await nav.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'dark')
  await nav.getByRole('button', { name: 'Switch to light mode' }).click()
  await expect(html).toHaveAttribute('data-mantine-color-scheme', 'light')
  if (testInfo.project.name === 'mobile') {
    await nav.getByRole('link', { name: 'All documents' }).click()
    await expect(page).toHaveURL(/\/documents$/)
    await expect(nav).not.toBeInViewport()
    await page.setViewportSize({ width: 320, height: 740 })
  } else {
    await page
      .getByRole('navigation', { name: 'Primary', exact: true })
      .getByRole('link', { name: 'All documents' })
      .click()
    await expect(page).toHaveURL(/\/documents$/)
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  expect(errors).toEqual([])
})

test('renders a retryable search failure without a false empty state', async ({ page }) => {
  await setup(page, true)
  await page.goto('/?q=synthetic')
  await expect(
    page.getByRole('alert').filter({ hasText: 'Search could not be loaded' })
  ).toBeVisible()
  await expect(page.getByRole('button', { name: 'Try again', exact: true })).toBeVisible()
  await expect(page.getByText('No documents found', { exact: true })).toHaveCount(0)
})

test('starts a filter-only search from home and removes a single constraint', async ({ page }) => {
  const queries = await setup(page)
  let fail = true
  await page.route('**/api/v1/search/facets', (route) => {
    if (fail) {
      fail = false
      return route.fulfill({ status: 503, json: {} })
    }
    return route.fulfill({
      json: { aggregations: { companies: { buckets: [{ key: 'Example AG', doc_count: 2 }] } } }
    })
  })
  await page.goto('/')
  await page.getByRole('button', { name: 'Open search filters' }).click()
  const dialog = page.getByRole('dialog', { name: 'Search filters' })
  await dialog.getByRole('button', { name: 'Retry filters' }).click()
  await dialog.getByLabel(/Example AG/).click()
  await dialog.getByText('Without', { exact: true }).click()
  await dialog.getByLabel('Document title').fill('Statement')
  await dialog.getByRole('button', { name: 'Show results' }).click()
  await expect
    .poll(() => queries.at(-1))
    .toMatchObject({
      companies: ['Example AG'],
      hasBarcode: false,
      title: 'Statement'
    })
  await page.getByRole('button', { name: 'Remove Without barcode' }).click()
  await expect.poll(() => queries.length).toBe(2)
  expect(queries.at(-1)).not.toHaveProperty('hasBarcode')
  expect(queries.at(-1)).toMatchObject({ companies: ['Example AG'], title: 'Statement' })
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Clear search filters' }).click()
  await expect(page.getByRole('heading', { name: 'Search your archive' })).toBeVisible()
})

test('keeps the first page and stops automatic pagination on error until retry', async ({
  page
}) => {
  await setup(page)
  let attempts = 0
  await page.route('**/api/v1/documents?**', (route) => {
    const continuing = new URL(route.request().url()).searchParams.has('scroll_id')
    if (continuing && ++attempts === 1) return route.fulfill({ status: 400, json: {} })
    return route.fulfill({
      json: {
        _scroll_id: continuing ? undefined : 'synthetic-cursor',
        hits: { hits: [docs[continuing ? 1 : 0]], total: { value: 1, relation: 'gte' } }
      }
    })
  })
  await page.goto('/documents')
  await expect(page.getByRole('alert')).toContainText('More documents could not be loaded')
  await expect(page.getByText('Synthetic invoice', { exact: true })).toBeVisible()
  await expect(page.getByText('1 of 1+ loaded')).toBeVisible()
  await expect(page.getByText('Synthetic contract')).toHaveCount(0)
  expect(attempts).toBe(1)
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByText('Synthetic contract')).toBeVisible()
  expect(attempts).toBe(2)
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('opens related documents on demand and keeps the original search on Back', async ({
  page
}) => {
  await setup(page)
  let lookups = 0
  await page.route('**/api/v1/documents/*', (route) => {
    const doc = route.request().url().endsWith('synthetic_0') ? docs[0] : docs[1]
    return route.fulfill({ json: { ...doc._source, barcode: { text: 'Sample code' } } })
  })
  await page.route('**/api/v1/documents/synthetic_0/similar', (route) => {
    lookups++
    return route.fulfill({
      json: { documents: [{ id: 'synthetic_1', title: 'Synthetic contract' }] }
    })
  })
  await page.goto('/?docTypes=invoice')
  await page.getByText('Synthetic invoice', { exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('tab', { name: /Barcodes/ }).click()
  await expect(dialog).toContainText('Sample code')
  expect(lookups).toBe(0)
  await dialog.getByRole('tab', { name: 'Related' }).click()
  await dialog.getByRole('button', { name: /Synthetic contract/ }).click()
  await expect(page).toHaveURL(/docTypes=invoice&doc=synthetic_1/)
  await expect(page.getByRole('dialog', { name: 'Synthetic contract' })).toBeVisible()
  expect(lookups).toBe(1)
  await page.goBack()
  await expect(page.getByRole('dialog', { name: 'Synthetic invoice' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\?docTypes=invoice$/)
})
