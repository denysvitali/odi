import { useMemo, useState } from 'react'
import {
  ActionIcon,
  Button,
  Card,
  Group,
  Modal,
  Select,
  Stack,
  TagsInput,
  Text,
  Tooltip
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useQueryClient } from '@tanstack/react-query'
import { IconDownload, IconListCheck, IconRefresh, IconTags } from '@tabler/icons-react'
import { DocumentResults, emptyActions } from '@/components/documents/DocumentResults'
import { PageHeader } from '@/components/layout/PageHeader'
import { DateRangeFields } from '@/components/search/DateRangeFields'
import { useDocumentList, type DateRange } from '@/hooks/queries'
import { documentsToCsv, downloadBlob } from '@/lib/document'
import { formatNumber } from '@/lib/format'
import { allTags, tags as tagStore } from '@/stores/local'
import type { Document } from '@/types/documents'

function exportCsv(docs: Document[]) {
  downloadBlob(
    new Blob([documentsToCsv(docs)], { type: 'text/csv;charset=utf-8' }),
    `odi-documents-${new Date().toISOString().slice(0, 10)}.csv`
  )
}

export default function DocumentsPage() {
  const [range, setRange] = useState<DateRange>({})
  const [tag, setTag] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string> | null>(null)
  const [editing, editor] = useDisclosure(false)
  const list = useDocumentList(24, range)
  const client = useQueryClient()
  const tagMap = tagStore.use()
  const tagOptions = useMemo(() => allTags(tagMap), [tagMap])

  const visible = tag ? list.documents.filter((d) => tagMap[d._id]?.includes(tag)) : list.documents
  const chosen = visible.filter((d) => selected?.has(d._id))
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const clearSelection = () => setSelected(selected ? new Set() : null)
  const filter = (nextRange: DateRange, nextTag: string | null) => {
    clearSelection()
    setRange(nextRange)
    setTag(nextTag)
  }
  const loaded = `${formatNumber(list.documents.length)} of ${formatNumber(list.total)}${list.approximate ? '+' : ''} loaded`

  return (
    <Stack gap={0} maw={1200} mx="auto">
      <PageHeader
        title="All documents"
        description={
          list.isPending
            ? 'Loading…'
            : !list.documents.length && list.isError
              ? null
              : tag
                ? `${loaded} · ${formatNumber(visible.length)} tagged on this device`
                : loaded
        }
        actions={
          <>
            <Button
              px="sm"
              variant={selected ? 'light' : 'default'}
              leftSection={<IconListCheck size={17} />}
              aria-pressed={!!selected}
              disabled={!visible.length && !selected}
              onClick={() => setSelected(selected ? null : new Set())}
            >
              {selected ? 'Done' : 'Select'}
            </Button>
            {!selected && (
              <Tooltip label="Export the visible documents as CSV">
                <Button
                  px="sm"
                  variant="default"
                  leftSection={<IconDownload size={17} />}
                  disabled={!visible.length}
                  onClick={() => exportCsv(visible)}
                >
                  Export CSV ({formatNumber(visible.length)})
                </Button>
              </Tooltip>
            )}
            <Tooltip label="Refresh">
              <ActionIcon
                variant="default"
                size="lg"
                aria-label="Refresh"
                loading={list.isFetching && !list.isFetchingNextPage}
                onClick={() => {
                  clearSelection()
                  void client.resetQueries({ queryKey: ['documents'] })
                }}
              >
                <IconRefresh size={17} />
              </ActionIcon>
            </Tooltip>
          </>
        }
      />

      <DocumentResults
        title={
          <Group align="flex-end" gap="sm">
            <DateRangeFields
              from={range.from}
              to={range.to}
              onChange={(value) => filter(value, tag)}
            />
            {(tagOptions.length > 0 || tag) && (
              <Select
                size="xs"
                label="Tag on this device"
                placeholder="Any"
                clearable
                data={tagOptions}
                value={tag}
                onChange={(value) => filter(range, value)}
                w={160}
              />
            )}
            {(range.from || range.to || tag) && (
              <Button size="xs" variant="subtle" onClick={() => filter({}, null)}>
                Clear filters
              </Button>
            )}
          </Group>
        }
        documents={visible}
        loading={list.isPending}
        error={
          list.isError
            ? list.documents.length
              ? 'More documents could not be loaded.'
              : 'Documents could not be loaded.'
            : null
        }
        onRetry={() => (list.isFetchNextPageError ? list.fetchNextPage() : list.refetch())}
        hasMore={list.hasNextPage}
        loadingMore={list.isFetchingNextPage}
        onLoadMore={() => list.fetchNextPage()}
        infinite={!tag}
        selection={selected ? { selected, toggle } : undefined}
        empty={
          tag && list.hasNextPage
            ? {
                title: 'No matches in loaded documents',
                message: 'Load more to check for this tag on other documents.'
              }
            : range.from || range.to || tag
              ? { title: 'No documents match these filters' }
              : {
                  title: 'No documents yet',
                  message: 'Upload scans or PDFs to get started.',
                  action: emptyActions.upload
                }
        }
      />

      {selected && (
        <Card
          pos="sticky"
          bottom={12}
          mt="md"
          shadow="md"
          withBorder
          padding="sm"
          style={{ zIndex: 2 }}
        >
          <Group gap="xs" justify="space-between">
            <Group gap={4}>
              <Text size="sm" fw={600} role="status">
                {chosen.length} selected
              </Text>
              <Button
                size="xs"
                variant="subtle"
                disabled={!visible.length || chosen.length === visible.length}
                onClick={() => setSelected(new Set(visible.map((d) => d._id)))}
              >
                {tag ? 'Select visible' : 'Select all loaded'}
              </Button>
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                onClick={clearSelection}
                disabled={!chosen.length}
              >
                Clear
              </Button>
            </Group>
            <Group gap="xs">
              <Button
                size="xs"
                variant="default"
                disabled={!chosen.length}
                leftSection={<IconTags size={15} />}
                onClick={editor.open}
              >
                Edit tags
              </Button>
              <Button
                size="xs"
                disabled={!chosen.length}
                leftSection={<IconDownload size={15} />}
                onClick={() => exportCsv(chosen)}
              >
                Export selected
              </Button>
            </Group>
          </Group>
        </Card>
      )}
      <Modal opened={editing} onClose={editor.close} title="Edit tags" centered>
        {editing && (
          <EditTags
            ids={chosen.map((d) => d._id)}
            onClose={editor.close}
            onSave={() => {
              editor.close()
              clearSelection()
              if (tag && !allTags(tagStore.get()).includes(tag)) setTag(null)
            }}
          />
        )}
      </Modal>
    </Stack>
  )
}

function EditTags({
  ids,
  onClose,
  onSave
}: {
  ids: string[]
  onClose: () => void
  onSave: () => void
}) {
  const [shared] = useState(() => {
    const map = tagStore.get()
    return (map[ids[0]] ?? []).filter((tag) => ids.every((id) => map[id]?.includes(tag)))
  })
  const [tags, setTags] = useState(shared)
  const [error, setError] = useState(false)

  function save() {
    const next = { ...tagStore.get() }
    const removed = shared.filter((tag) => !tags.includes(tag))
    for (const id of ids) {
      const current = (next[id] ?? []).filter((tag) => !removed.includes(tag))
      const updated = [...new Set([...current, ...tags])]
      if (updated.length) next[id] = updated
      else delete next[id]
    }
    if (tagStore.set(next)) onSave()
    else setError(true)
  }

  return (
    <Stack>
      <TagsInput
        data-autofocus
        label={`Shared tags on ${ids.length} selected ${ids.length === 1 ? 'document' : 'documents'}`}
        description="Changes apply to all selected documents on this device. Other tags stay in place."
        placeholder="Type a tag and press Enter"
        data={allTags(tagStore.get())}
        value={tags}
        onChange={setTags}
        error={error && 'Could not save tags in this browser.'}
      />
      <Group justify="flex-end">
        <Button variant="default" onClick={onClose}>
          Cancel
        </Button>
        <Button onClick={save} disabled={!ids.length}>
          Save tags
        </Button>
      </Group>
    </Stack>
  )
}
