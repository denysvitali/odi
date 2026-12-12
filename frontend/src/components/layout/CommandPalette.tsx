import { useState } from 'react'
import {
  CloseButton,
  Group,
  Kbd,
  Loader,
  Text,
  useComputedColorScheme,
  useMantineColorScheme
} from '@mantine/core'
import { useDebouncedValue, useHotkeys } from '@mantine/hooks'
import { Spotlight, spotlight } from '@mantine/spotlight'
import {
  IconBookmark,
  IconFiles,
  IconHistory,
  IconKeyboard,
  IconLink,
  IconMessageCircle,
  IconMoon,
  IconSearch,
  IconSettings,
  IconStar,
  IconUpload
} from '@tabler/icons-react'
import { useNavigate } from 'react-router'
import { useSearch } from '@/hooks/queries'
import { useDocumentDrawer } from '@/hooks/useDocumentDrawer'
import { archiveQuery } from '@/lib/archiveSearch'
import { documentCompany, documentTitle } from '@/lib/document'
import { formatDate } from '@/lib/format'
import { recentSearches } from '@/stores/local'
import { savedSearches } from '@/stores/savedSearches'
import { DocumentThumbnail } from '@/components/documents/DocumentThumbnail'

const icon = (Icon: typeof IconSearch) => <Icon size={18} stroke={1.6} />

export function CommandPalette({ onShowShortcuts }: { onShowShortcuts: () => void }) {
  const [query, setQuery] = useState('')
  const term = query.trim()
  const [debounced] = useDebouncedValue(term, 200)
  const navigate = useNavigate()
  const drawer = useDocumentDrawer()
  const recent = recentSearches.use()
  const { setColorScheme } = useMantineColorScheme()
  const dark = useComputedColorScheme('light') === 'dark'
  const settled = term === debounced
  const docs = useSearch(settled ? term : '', {}, 5)
  const saved = savedSearches.use()

  useHotkeys([
    [
      'mod + K',
      () => {
        if (!document.querySelector('[role="dialog"]')) spotlight.open()
      }
    ]
  ])

  const commands = [
    { label: 'Search', icon: IconSearch, run: () => navigate('/') },
    { label: 'All documents', icon: IconFiles, run: () => navigate('/documents') },
    { label: 'Favorites', icon: IconStar, run: () => navigate('/favorites') },
    { label: 'Upload documents', icon: IconUpload, run: () => navigate('/upload') },
    { label: 'Ask your archive', icon: IconMessageCircle, run: () => navigate('/chat') },
    { label: 'Shares', icon: IconLink, run: () => navigate('/shares') },
    { label: 'Admin', icon: IconSettings, run: () => navigate('/admin') },
    {
      label: dark ? 'Switch to light mode' : 'Switch to dark mode',
      icon: IconMoon,
      run: () => setColorScheme(dark ? 'light' : 'dark')
    },
    { label: 'Keyboard shortcuts', icon: IconKeyboard, run: onShowShortcuts }
  ]
  const q = term.toLowerCase()
  const matches = (label: string) => label.toLowerCase().includes(q)
  const matching = commands.filter((c) => matches(c.label))
  const bookmarks = saved.filter((s) => matches(s.name))
  const history = recent.filter(matches).slice(0, 5)

  return (
    <Spotlight.Root
      query={query}
      shortcut={null}
      onQueryChange={setQuery}
      scrollable
      maxHeight="58dvh"
      yOffset="10dvh"
      styles={{ actionLabel: { overflowWrap: 'anywhere' } }}
    >
      <Spotlight.Search
        placeholder="Search documents or type a command…"
        aria-label="Command palette input"
        leftSection={<IconSearch size={18} />}
        rightSection={<CloseButton aria-label="Close command palette" onClick={spotlight.close} />}
      />
      <Spotlight.ActionsList>
        {q && (
          <Spotlight.Action
            label={`Search all documents for “${query.trim()}”`}
            leftSection={icon(IconSearch)}
            onClick={() => navigate({ pathname: '/', search: archiveQuery(query).toString() })}
          />
        )}
        {bookmarks.length > 0 && (
          <Spotlight.ActionsGroup label="Saved searches">
            {bookmarks.map((s) => (
              <Spotlight.Action
                key={s.id}
                label={s.name}
                leftSection={icon(IconBookmark)}
                onClick={() =>
                  navigate({ pathname: '/', search: archiveQuery(s.term, s.filters).toString() })
                }
              />
            ))}
          </Spotlight.ActionsGroup>
        )}
        {matching.length > 0 && (
          <Spotlight.ActionsGroup label="Commands">
            {matching.map((c) => (
              <Spotlight.Action
                key={c.label}
                label={c.label}
                leftSection={icon(c.icon)}
                onClick={c.run}
              />
            ))}
          </Spotlight.ActionsGroup>
        )}
        {q && (
          <Spotlight.ActionsGroup label="Documents">
            {!settled || docs.isPending ? (
              <Group p="sm" gap="xs" role="status">
                <Loader size="xs" />
                <Text size="sm" c="dimmed">
                  Searching…
                </Text>
              </Group>
            ) : docs.isError ? (
              <Text role="status" p="sm" size="sm" c="dimmed">
                Document search is unavailable. Commands and saved searches still work.
              </Text>
            ) : !docs.documents.length ? (
              <Text role="status" p="sm" size="sm" c="dimmed">
                No matching documents
              </Text>
            ) : (
              docs.documents.slice(0, 5).map((doc) => (
                <Spotlight.Action key={doc._id} onClick={() => drawer.open(doc._id)}>
                  <Group wrap="nowrap" gap="sm" w="100%">
                    <DocumentThumbnail id={doc._id} w={32} h={42} />
                    <div style={{ minWidth: 0 }}>
                      <Text size="sm" truncate>
                        {documentTitle(doc)}
                      </Text>
                      <Text size="xs" c="dimmed" truncate>
                        {[documentCompany(doc), formatDate(doc._source.date)]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                    </div>
                  </Group>
                </Spotlight.Action>
              ))
            )}
          </Spotlight.ActionsGroup>
        )}
        {history.length > 0 && (
          <Spotlight.ActionsGroup label="Recent searches">
            {history.map((item) => (
              <Spotlight.Action
                key={item}
                label={item}
                leftSection={icon(IconHistory)}
                onClick={() => navigate({ pathname: '/', search: archiveQuery(item).toString() })}
              />
            ))}
          </Spotlight.ActionsGroup>
        )}
      </Spotlight.ActionsList>
      <Spotlight.Footer visibleFrom="sm">
        <Group gap="xs" c="dimmed" fz="xs">
          <Kbd size="xs">↑ ↓</Kbd> Navigate
          <Kbd size="xs">Enter</Kbd> Open
          <Kbd size="xs">Esc</Kbd> Close
        </Group>
      </Spotlight.Footer>
    </Spotlight.Root>
  )
}
