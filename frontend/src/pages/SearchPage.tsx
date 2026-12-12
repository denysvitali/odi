import { useState } from 'react'
import {
  ActionIcon,
  Alert,
  Anchor,
  Box,
  Button,
  Card,
  CloseButton,
  Drawer,
  Grid,
  Group,
  Indicator,
  Paper,
  Pill,
  Popover,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip
} from '@mantine/core'
import { useDisclosure, useDocumentTitle, useMediaQuery } from '@mantine/hooks'
import {
  IconAdjustments,
  IconArrowRight,
  IconBookmark,
  IconBuildingBank,
  IconFileInvoice,
  IconFileText,
  IconHistory,
  IconHeartbeat,
  IconSearch,
  IconX
} from '@tabler/icons-react'
import { Link, useSearchParams } from 'react-router'
import { ApiError, type SearchFilters as Filters } from '@/api/client'
import { DocumentResults, emptyActions } from '@/components/documents/DocumentResults'
import { SearchFilters } from '@/components/search/SearchFilters'
import { SavedSearches } from '@/components/search/SavedSearches'
import { Upcoming } from '@/components/search/Upcoming'
import { useDocumentList, useFacets, useSearch } from '@/hooks/queries'
import {
  archiveQuery,
  countFilters,
  hasArchiveSearch,
  parseArchiveQuery
} from '@/lib/archiveSearch'
import { formatNumber } from '@/lib/format'
import { addRecentSearch, recentSearches } from '@/stores/local'
import { saveSearch } from '@/stores/savedSearches'
import classes from './SearchPage.module.css'

const CATEGORIES = [
  { label: 'Invoices', type: 'invoice', icon: IconFileInvoice },
  { label: 'Contracts', type: 'contract', icon: IconFileText },
  { label: 'Banking', type: 'bank', icon: IconBuildingBank },
  { label: 'Medical', type: 'medical', icon: IconHeartbeat }
]

type Search = (term: string, filters: Filters) => void

export default function SearchPage() {
  const [params, setParams] = useSearchParams()
  const { term, filters } = parseArchiveQuery(params)
  const searching = hasArchiveSearch(term, filters)
  useDocumentTitle(searching ? 'Search · ODI' : 'ODI')

  const go: Search = (nextTerm, nextFilters) => {
    if (nextTerm.trim()) addRecentSearch(nextTerm)
    setParams(archiveQuery(nextTerm, nextFilters))
  }

  return (
    <Stack gap={searching ? 'lg' : 28} maw={1200} mx="auto">
      {searching ? (
        <>
          <Title order={1} size="1.9rem">
            Search
          </Title>
          <SearchBar key={term} term={term} onSearch={(t) => go(t, filters)} />
          <Results term={term} filters={filters} onChange={go} />
        </>
      ) : (
        <Overview onSearch={go} />
      )}
    </Stack>
  )
}

function SearchBar({
  term,
  onSearch,
  onFilter
}: {
  term: string
  onSearch: (term: string) => void
  onFilter?: Search
}) {
  const [value, setValue] = useState(term)
  const [opened, drawer] = useDisclosure(false)
  const compact = useMediaQuery('(max-width: 48em)')
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (value.trim() || !onFilter) onSearch(value)
        else drawer.open()
      }}
    >
      <Paper radius="lg" p={6} className={classes.search}>
        <Group gap={4} wrap="nowrap">
          <TextInput
            flex={1}
            miw={0}
            variant="unstyled"
            size="md"
            type="search"
            aria-label="Search documents"
            data-global-search
            placeholder={compact ? 'Search…' : 'Search documents, companies, keywords…'}
            autoComplete="off"
            leftSection={<IconSearch size={21} stroke={1.8} />}
            value={value}
            onChange={(e) => setValue(e.currentTarget.value)}
          />
          {onFilter && (
            <Tooltip label="Advanced filters">
              <ActionIcon
                variant="subtle"
                color="gray"
                size="lg"
                aria-label="Open search filters"
                onClick={drawer.open}
              >
                <IconAdjustments size={20} />
              </ActionIcon>
            </Tooltip>
          )}
          <Button type="submit" size="md" px={{ base: 12, sm: 19 }} aria-label="Search">
            <Box component="span" visibleFrom="sm" fz="sm" mr="xs">
              Search
            </Box>
            <IconArrowRight size={18} />
          </Button>
        </Group>
      </Paper>
      {onFilter && (
        <Drawer opened={opened} onClose={drawer.close} title="Search filters" position="right">
          <FilterSearch term={value} onSearch={onFilter} />
        </Drawer>
      )}
    </form>
  )
}

function FacetError({ retry }: { retry: () => void }) {
  return (
    <Alert color="orange" mb="sm" role="alert">
      Some filter options could not be loaded.
      <Button size="compact-sm" mt="xs" variant="subtle" onClick={retry}>
        Retry filters
      </Button>
    </Alert>
  )
}

function FilterSearch({ term, onSearch }: { term: string; onSearch: Search }) {
  const [filters, setFilters] = useState<Filters>({})
  const facets = useFacets(term, {}, true)
  return (
    <Stack>
      {facets.isError && <FacetError retry={() => facets.refetch()} />}
      <SearchFilters immediateTitle filters={filters} onChange={setFilters} facets={facets.data} />
      <Paper pos="sticky" bottom={0} py="sm">
        <Button
          fullWidth
          disabled={!hasArchiveSearch(term, filters)}
          onClick={() => onSearch(term, filters)}
        >
          Show results
        </Button>
      </Paper>
    </Stack>
  )
}

function AccessRequired() {
  return (
    <>
      This archive requires a valid API token.{' '}
      <Anchor component={Link} to="/admin" size="sm" underline="always">
        Open Admin settings
      </Anchor>
    </>
  )
}

function Overview({ onSearch }: { onSearch: Search }) {
  const recent = useDocumentList(8)
  const history = recentSearches.use()
  return (
    <>
      <Box className={classes.landscape} p={{ base: 'md', sm: 28, lg: 38 }}>
        <Stack gap="lg" w={{ base: '100%', md: '67%', lg: '62%' }}>
          <Title
            order={1}
            fz={{ base: 26, sm: 32, lg: 36 }}
            maw={{ base: '60%', sm: '100%' }}
            mih={{ base: 58, sm: 0 }}
            lh={1.12}
          >
            Search your archive
          </Title>
          <SearchBar term="" onSearch={(t) => onSearch(t, {})} onFilter={onSearch} />
          <Group
            gap={8}
            display={{ base: 'grid', sm: 'flex' }}
            style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}
          >
            {CATEGORIES.map(({ label, type, icon: Icon }) => (
              <Button
                key={type}
                size="sm"
                variant="default"
                fw={550}
                px={12}
                h={35}
                radius="xl"
                leftSection={
                  <Icon size={16} stroke={1.7} color="var(--mantine-primary-color-light-color)" />
                }
                onClick={() => onSearch('', { docTypes: [type] })}
              >
                {label}
              </Button>
            ))}
          </Group>
        </Stack>
      </Box>
      {history.length > 0 && (
        <Group gap="xs">
          <IconHistory size={17} color="var(--mantine-color-dimmed)" />
          <Text size="sm" c="dimmed">
            Recent searches
          </Text>
          {history.slice(0, 4).map((t) => (
            <Button
              key={t}
              size="compact-sm"
              maw="100%"
              variant="light"
              fw={500}
              onClick={() => onSearch(t, {})}
            >
              {t}
            </Button>
          ))}
          <CloseButton aria-label="Clear recent searches" onClick={() => recentSearches.set([])} />
        </Group>
      )}
      <Grid gap="lg">
        <Grid.Col span={{ base: 12, md: 8 }}>
          <Group justify="space-between" mb="md">
            <Title order={2} size="1.28rem">
              Recently added
            </Title>
            <Anchor component={Link} to="/documents" size="sm" fw={600}>
              <Group gap={6}>
                View all
                {recent.total
                  ? ` ${formatNumber(recent.total)}${recent.approximate ? '+' : ''}`
                  : ''}
                <IconArrowRight size={16} />
              </Group>
            </Anchor>
          </Group>
          <DocumentResults
            bare
            documents={recent.documents.slice(0, 8)}
            loading={recent.isPending}
            error={
              recent.error instanceof ApiError && recent.error.status === 401 ? (
                <AccessRequired />
              ) : recent.isError ? (
                'Documents could not be loaded.'
              ) : null
            }
            onRetry={() => recent.refetch()}
            empty={{
              title: 'Your archive starts here',
              message: 'Upload a scan or PDF to make it searchable.',
              action: emptyActions.upload
            }}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 4 }}>
          <Stack gap="lg">
            <Upcoming />
            <SavedSearches onSelect={(s) => onSearch(s.term, s.filters)} />
          </Stack>
        </Grid.Col>
      </Grid>
    </>
  )
}

function ActiveFilters({
  filters,
  onChange
}: {
  filters: Filters
  onChange: (filters: Filters) => void
}) {
  const items = (
    ['companies', 'docTypes', 'tags', 'titleFilter', 'dateFrom', 'dateTo', 'hasBarcode'] as const
  ).flatMap((key) => {
    const value = filters[key]
    if (value === undefined) return []
    const prefix = {
      companies: 'Company',
      docTypes: 'Type',
      tags: 'Tag',
      titleFilter: 'Title',
      dateFrom: 'From',
      dateTo: 'To',
      hasBarcode: ''
    }[key]
    return (Array.isArray(value) ? value : [value]).map((item) => ({
      label:
        typeof item === 'boolean'
          ? item
            ? 'With barcode'
            : 'Without barcode'
          : `${prefix}: ${item}`,
      remove: () =>
        onChange({
          ...filters,
          [key]: Array.isArray(value) ? value.filter((v) => v !== item) : undefined
        })
    }))
  })
  return (
    <Group gap={6} mb="md">
      {items.map(({ label, remove }) => (
        <Pill
          key={label}
          size="md"
          withRemoveButton
          onRemove={remove}
          removeButtonProps={{ tabIndex: 0, 'aria-hidden': false, 'aria-label': `Remove ${label}` }}
          maw="100%"
        >
          {label}
        </Pill>
      ))}
      <Button
        size="compact-xs"
        variant="subtle"
        aria-label="Clear search filters"
        onClick={() => onChange({})}
      >
        Clear filters
      </Button>
    </Group>
  )
}

function Results({
  term,
  filters,
  onChange
}: {
  term: string
  filters: Filters
  onChange: (term: string, filters: Filters) => void
}) {
  const search = useSearch(term, filters)
  const facets = useFacets(term, filters)
  const [filtersOpen, filtersDrawer] = useDisclosure(false)
  // The sidebar replaces the drawer from the md breakpoint up.
  const wide = useMediaQuery('(min-width: 62em)')
  if (wide && filtersOpen) filtersDrawer.close()
  const active = countFilters(filters)
  const setFilters = (next: Filters) => onChange(term, next)
  const panel = (
    <>
      {facets.isError && <FacetError retry={() => facets.refetch()} />}
      <SearchFilters filters={filters} facets={facets.data} onChange={setFilters} />
    </>
  )

  return (
    <Grid gap="lg">
      <Grid.Col span={{ base: 12, md: 3 }} visibleFrom="md">
        <Card
          withBorder
          padding="md"
          pos="sticky"
          top={88}
          mah="calc(100dvh - 104px)"
          style={{ overflowY: 'auto' }}
        >
          {panel}
        </Card>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 9 }}>
        {active > 0 && <ActiveFilters filters={filters} onChange={setFilters} />}
        <DocumentResults
          title={
            <Group gap="xs">
              <Title order={2} size="lg" aria-live="polite">
                {search.isError && !search.documents.length
                  ? 'Results unavailable'
                  : search.isPending
                    ? 'Searching…'
                    : `${formatNumber(search.total)}${search.approximate ? '+' : ''} result${search.total === 1 && !search.approximate ? '' : 's'}`}
              </Title>
            </Group>
          }
          actions={
            <>
              <Indicator disabled={!active} size={8} hiddenFrom="md">
                <ActionIcon
                  variant="default"
                  aria-label="Open search filters"
                  onClick={filtersDrawer.open}
                >
                  <IconAdjustments size={16} />
                </ActionIcon>
              </Indicator>
              <SaveSearchButton term={term} filters={filters} />
              <Tooltip label="Clear search">
                <ActionIcon
                  variant="default"
                  aria-label="Clear search"
                  onClick={() => onChange('', {})}
                >
                  <IconX size={16} />
                </ActionIcon>
              </Tooltip>
            </>
          }
          documents={search.documents}
          loading={search.isPending}
          error={
            search.error instanceof ApiError && search.error.status === 401 ? (
              <AccessRequired />
            ) : search.isError ? (
              search.documents.length ? (
                'More results could not be loaded.'
              ) : (
                'Search could not be loaded. Check your connection and try again.'
              )
            ) : null
          }
          onRetry={() => (search.isFetchNextPageError ? search.fetchNextPage() : search.refetch())}
          hasMore={search.hasNextPage}
          loadingMore={search.isFetchingNextPage}
          onLoadMore={() => search.fetchNextPage()}
          empty={{
            title: term ? `No results for “${term}”` : 'No matching documents',
            message: 'Try different words or remove some filters.',
            action: emptyActions.browse
          }}
        />
      </Grid.Col>
      <Drawer
        opened={filtersOpen}
        onClose={filtersDrawer.close}
        title="Search filters"
        position="bottom"
        size="85%"
      >
        <Box pb="md">{panel}</Box>
      </Drawer>
    </Grid>
  )
}

function SaveSearchButton({ term, filters }: { term: string; filters: Filters }) {
  const [opened, popover] = useDisclosure(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  return (
    <Popover
      opened={opened}
      onChange={(o) => (o ? popover.open() : popover.close())}
      position="bottom-end"
      trapFocus
      withArrow
    >
      <Popover.Target>
        <Tooltip label="Save search">
          <ActionIcon
            variant="default"
            aria-label="Save search"
            aria-expanded={opened}
            onClick={() => {
              setName(term || 'Filtered documents')
              setError('')
              popover.toggle()
            }}
          >
            <IconBookmark size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            const result = saveSearch(name, term, filters)
            if (result.ok) popover.close()
            else setError(result.error)
          }}
        >
          <Stack gap="xs" w={240}>
            <TextInput
              size="xs"
              label="Search name"
              maxLength={80}
              required
              data-autofocus
              value={name}
              error={error || undefined}
              onChange={(e) => setName(e.currentTarget.value)}
            />
            <Text size="xs" c="dimmed">
              Saved in this browser only.
            </Text>
            <Button size="xs" type="submit">
              Save
            </Button>
          </Stack>
        </form>
      </Popover.Dropdown>
    </Popover>
  )
}
