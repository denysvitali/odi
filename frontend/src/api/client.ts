import { getApiUrl } from '@/lib/config'
import { STORAGE_KEYS } from '@/lib/constants'
import { logger } from '@/lib/logger'
import type { Document, DocumentDetails, Reminder, SearchResult } from '@/types/documents'
import { documentDetails, type DocumentSource } from './documentDetails'

export interface SearchFilters {
  companies?: string[]
  dateFrom?: string
  dateTo?: string
  hasBarcode?: boolean
  titleFilter?: string
  docTypes?: string[]
  tags?: string[]
}

export interface OsBucket {
  key: string | number
  key_as_string?: string
  doc_count: number
}
export interface OsFacetResponse {
  hits?: { total?: { value: number } }
  aggregations?: {
    companies?: { buckets: OsBucket[] }
    docTypes?: { buckets: OsBucket[] }
    tags?: { buckets: OsBucket[] }
    barcode_count?: { doc_count: number }
  }
}

export interface ChatRequest {
  question: string
  filters?: SearchFilters
}

export interface ChatResponse {
  answer: string
  citations: string[]
}

export interface KeyFact {
  label: string
  value: string
}

export interface DocumentSummaryResult {
  summary: string
  keyFacts: KeyFact[]
}

export interface CreateShareOptions {
  scanID: string
  sequenceID: number
  expiresInHours?: number
  maxViews?: number
  passphrase?: string
}

export interface CreateShareResult {
  token: string
}

export interface Share {
  token: string
  scanID: string
  sequenceID: number
  expiresAt: number
  maxViews: number
  viewCount: number
  hasPassphrase: boolean
}

export interface ReindexPageError {
  page: string
  error: string
}

export interface RemindersResult {
  reminders: Reminder[]
  days: number
}

export interface SimilarDocument {
  id: string
  title: string
  date?: string
  company?: string
  docType?: string
}

export interface ReindexStatus {
  state: 'idle' | 'running' | 'completed' | 'failed'
  startedAt?: string
  finishedAt?: string
  total: number
  processed: number
  duplicates: number
  failed: number
  currentPage?: string
  recentErrors?: ReindexPageError[]
  error?: string
}

export class ApiError extends Error {
  status: number
  retryable: boolean
  code: string
  constructor(message: string, status: number, code = 'API_ERROR') {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.code = code
    this.retryable = status === 0 || status >= 500 || status === 408 || status === 429
  }
}

interface RequestOptions extends RequestInit {
  retries?: number
  retryDelayMs?: number
  skipCache?: boolean
  responseType?: 'blob'
}

function getApiToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEYS.API_TOKEN)
  } catch (err) {
    logger.warn('api: failed to read API token from localStorage', err)
    return null
  }
}

export function buildHeaders(init: RequestInit | undefined): HeadersInit | undefined {
  const token = getApiToken()
  if (!token) return init?.headers
  // Merge existing headers with the Authorization header so callers can still
  // set Content-Type, Accept, etc. without losing the bearer token.
  const headers = new Headers(init?.headers ?? {})
  if (!headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`)
  }
  return headers
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const {
    retries = options.method && options.method !== 'GET' ? 0 : 2,
    retryDelayMs = 400,
    responseType,
    ...init
  } = options
  const base = getApiUrl()
  if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) {
    throw new ApiError('API paths must be relative', 0, 'INVALID_PATH')
  }
  const url = `${base.replace(/\/$/, '')}${path}`

  let lastError: Error | null = null
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { ...init, redirect: 'error', headers: buildHeaders(init) })
      if (!res.ok) {
        const err = new ApiError(`Request failed: ${res.status} ${res.statusText}`, res.status)
        if (!err.retryable || attempt === retries) throw err
        lastError = err
      } else {
        if (responseType === 'blob') return (await res.blob()) as T
        if (res.status === 204) return undefined as unknown as T
        const ct = res.headers.get('content-type') || ''
        if (ct.includes('application/json')) return (await res.json()) as T
        return (await res.text()) as unknown as T
      }
    } catch (err) {
      if (init.signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err
      if (err instanceof ApiError && !err.retryable) throw err
      lastError = err as Error
      if (attempt === retries) break
    }
    await new Promise((r) => setTimeout(r, retryDelayMs * Math.pow(2, attempt)))
  }
  if (lastError instanceof ApiError) throw lastError
  throw new ApiError(lastError?.message || 'Network error', 0, 'NETWORK_ERROR')
}

// Search, facet counts and grounded questions accept the same top-level fields.
function filterFields(f: SearchFilters = {}) {
  return {
    companies: f.companies?.length ? f.companies : undefined,
    dateFrom: f.dateFrom || undefined,
    dateTo: f.dateTo || undefined,
    hasBarcode: f.hasBarcode,
    title: f.titleFilter || undefined,
    docTypes: f.docTypes?.length ? f.docTypes : undefined,
    tags: f.tags?.length ? f.tags : undefined
  }
}

export const api = {
  listDocuments(
    params: { size?: number; scrollId?: string; dateFrom?: string; dateTo?: string } = {},
    signal?: AbortSignal
  ): Promise<SearchResult<Document>> {
    const qs = new URLSearchParams()
    if (params.size) qs.set('size', String(params.size))
    if (params.scrollId) qs.set('scroll_id', params.scrollId)
    if (params.dateFrom) qs.set('date_from', params.dateFrom)
    if (params.dateTo) qs.set('date_to', params.dateTo)
    return request(`/documents?${qs.toString()}`, { signal, retries: params.scrollId ? 0 : 2 })
  },

  search(
    params: {
      searchTerm?: string
      scrollId?: string
      size?: number
      filters?: SearchFilters
    },
    signal?: AbortSignal
  ): Promise<SearchResult<Document>> {
    const { filters, ...rest } = params
    return request('/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...rest, ...filterFields(filters) }),
      signal
    })
  },

  searchFacets(
    params: { searchTerm?: string; filters?: SearchFilters },
    signal?: AbortSignal
  ): Promise<OsFacetResponse> {
    return request('/search/facets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ searchTerm: params.searchTerm, ...filterFields(params.filters) }),
      signal
    })
  },

  // Caching/deduplication is React Query's job (see hooks/queries.ts).
  async getDocumentDetails(id: string): Promise<DocumentDetails> {
    const source = await request<DocumentSource>(`/documents/${encodeURIComponent(id)}`)
    return documentDetails(id, source)
  },

  getSimilarDocuments(id: string, signal?: AbortSignal): Promise<{ documents: SimilarDocument[] }> {
    return request(`/documents/${encodeURIComponent(id)}/similar`, { signal })
  },

  getThumbnail(id: string, signal?: AbortSignal): Promise<Blob> {
    return request(`/thumbnails/${encodeURIComponent(id)}`, { responseType: 'blob', signal })
  },

  getFile(id: string, signal?: AbortSignal): Promise<Blob> {
    return request(`/files/${encodeURIComponent(id).replace(/_/g, '/')}`, {
      responseType: 'blob',
      signal
    })
  },

  // getReminders fetches the upcoming-deadlines list. The optional window (in
  // days) is only sent when provided so the backend applies its own default.
  getReminders(days?: number): Promise<RemindersResult> {
    const qs = new URLSearchParams()
    if (days !== undefined) qs.set('days', String(days))
    const query = qs.toString()
    return request(`/reminders${query ? `?${query}` : ''}`)
  },

  getReindexStatus(): Promise<ReindexStatus> {
    return request('/admin/reindex')
  },

  startReindex(): Promise<ReindexStatus> {
    return request('/admin/reindex', { method: 'POST' })
  },

  chat(params: ChatRequest): Promise<ChatResponse> {
    const body = { question: params.question, ...filterFields(params.filters) }
    return request('/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })
  },

  summarizeDocument(id: string): Promise<DocumentSummaryResult> {
    return request(`/documents/${encodeURIComponent(id)}/summary`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' }
    })
  },

  createShare(opts: CreateShareOptions): Promise<CreateShareResult> {
    return request('/shares', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts)
    })
  },

  async listShares(): Promise<Share[]> {
    const result = await request<{ shares: Share[] } | Share[]>('/shares')
    return Array.isArray(result) ? result : result.shares
  },

  revokeShare(token: string): Promise<void> {
    return request(`/shares/${encodeURIComponent(token)}`, { method: 'DELETE' })
  },

  // The public, unauthenticated share page lives at the server root (NOT under
  // /api/v1). Derive the server origin by stripping the API path segment from
  // getApiUrl(), then append /share/<token>.
  shareUrl(token: string): string {
    const apiUrl = getApiUrl()
    const root = apiUrl.replace(/\/api\/v\d+\/?$/, '').replace(/\/$/, '')
    return `${root}/share/${encodeURIComponent(token)}`
  }
}
