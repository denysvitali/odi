import { useEffect, useState } from 'react'
import {
  Button,
  Checkbox,
  Chip,
  Group,
  SegmentedControl,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { useDebouncedCallback } from '@mantine/hooks'
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react'
import type { SearchFilters as Filters } from '@/api/client'
import type { Bucket, Facets } from '@/hooks/queries'
import { countFilters } from '@/lib/archiveSearch'
import { DateRangeFields } from './DateRangeFields'

interface Props {
  filters: Filters
  facets?: Facets
  onChange: (next: Filters) => void
  /** Draft forms can update on every keystroke without issuing a network request. */
  immediateTitle?: boolean
}

export function SearchFilters({ filters, facets, onChange, immediateTitle }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch })
  const title = filters.titleFilter ?? ''
  const [local, setLocal] = useState(title)
  const [synced, setSynced] = useState(title)
  const setTitle = (v: string) => set({ titleFilter: v.trim() || undefined })
  const commit = useDebouncedCallback(setTitle, 400)

  // An external title change (including removing a filter pill) supersedes pending edits.
  useEffect(() => () => commit.cancel(), [title, commit])
  if (title !== synced) {
    setSynced(title)
    if (local.trim() !== title) setLocal(title)
  }

  return (
    <Stack gap="lg">
      <Group justify="space-between">
        <Text fw={700} size="md">
          Filters
        </Text>
        {(countFilters(filters) > 0 || local.trim()) && (
          <Button
            size="compact-xs"
            variant="subtle"
            onClick={() => {
              commit.cancel()
              setLocal('')
              onChange({})
            }}
          >
            Clear all
          </Button>
        )}
      </Group>

      <FacetList
        label="Type"
        buckets={facets?.docTypes}
        value={filters.docTypes}
        onChange={(docTypes) => set({ docTypes })}
      />

      <FacetList
        label="Company"
        buckets={facets?.companies}
        value={filters.companies}
        onChange={(companies) => set({ companies })}
        checkboxes
      />

      <Section label="Date">
        <DateRangeFields
          stacked
          from={filters.dateFrom}
          to={filters.dateTo}
          onChange={({ from, to }) => set({ dateFrom: from, dateTo: to })}
        />
      </Section>

      <Section label="Barcode">
        <SegmentedControl
          size="xs"
          fullWidth
          styles={{ label: { paddingInline: 2, paddingBlock: 5 } }}
          aria-label="Barcode presence"
          value={filters.hasBarcode === undefined ? 'any' : String(filters.hasBarcode)}
          onChange={(v) => set({ hasBarcode: v === 'any' ? undefined : v === 'true' })}
          data={[
            { value: 'any', label: 'Any' },
            { value: 'true', label: 'With' },
            { value: 'false', label: 'Without' }
          ]}
        />
        {facets && facets.barcodeCount > 0 && (
          <Text size="xs" c="dimmed" mt={4}>
            {facets.barcodeCount} with barcode
          </Text>
        )}
      </Section>

      <Section label="Title">
        <TextInput
          size="sm"
          aria-label="Document title"
          placeholder="Title contains…"
          value={local}
          onChange={(e) => {
            const next = e.currentTarget.value
            setLocal(next)
            if (immediateTitle) setTitle(next)
            else commit(next)
          }}
        />
      </Section>

      <FacetList
        label="Tags"
        buckets={facets?.tags}
        value={filters.tags}
        onChange={(tags) => set({ tags })}
      />
    </Stack>
  )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label}>
      <Text size="sm" fw={600} mb="xs">
        {label}
      </Text>
      {children}
    </div>
  )
}

const VISIBLE = 5

function FacetList({
  label,
  buckets = [],
  value = [],
  checkboxes,
  onChange
}: {
  label: string
  buckets?: Bucket[]
  value?: string[]
  checkboxes?: boolean
  onChange: (v: string[] | undefined) => void
}) {
  const [expanded, setExpanded] = useState(false)
  // A selected option must remain removable even outside the top buckets or after a refresh.
  const all = [
    ...buckets,
    ...value.filter((k) => !buckets.some((b) => b.key === k)).map((key) => ({ key, count: 0 }))
  ]
  if (!all.length) return null
  const collapsed = all.filter((b, i) => i < VISIBLE || value.includes(b.key))
  const visible = expanded ? all : collapsed
  const hidden = all.length - collapsed.length
  const change = (next: string[]) => onChange(next.length ? next : undefined)
  return (
    <Section label={label}>
      {checkboxes ? (
        <Checkbox.Group value={value} onChange={change}>
          <Stack gap="xs">
            {visible.map(({ key, count }) => (
              <Checkbox
                key={key}
                value={key}
                size="xs"
                radius={4}
                styles={{ labelWrapper: { minWidth: 0, flex: 1 } }}
                label={
                  <Group gap={6} wrap="nowrap" justify="space-between">
                    <Text
                      span
                      size="sm"
                      lineClamp={2}
                      title={key}
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {key}
                    </Text>
                    {count > 0 && (
                      <Text span size="xs" c="dimmed">
                        {count}
                      </Text>
                    )}
                  </Group>
                }
              />
            ))}
          </Stack>
        </Checkbox.Group>
      ) : (
        <Chip.Group multiple value={value} onChange={change}>
          <Group gap={6}>
            {visible.map(({ key, count }) => (
              <Chip
                key={key}
                value={key}
                size="xs"
                tt="capitalize"
                styles={{
                  root: { maxWidth: '100%' },
                  label: { maxWidth: '100%', height: 'auto', minHeight: 27, paddingInline: 10 }
                }}
              >
                <Text inherit span truncate title={key}>
                  {key}
                  {count > 0 ? ` ${count}` : ''}
                </Text>
              </Chip>
            ))}
          </Group>
        </Chip.Group>
      )}
      {hidden > 0 && (
        <Button
          size="compact-xs"
          mt="xs"
          variant="subtle"
          aria-expanded={expanded}
          rightSection={expanded ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Show less' : `Show ${hidden} more`}
        </Button>
      )}
    </Section>
  )
}
