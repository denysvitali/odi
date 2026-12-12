import { useEffect, useRef, useState } from 'react'
import {
  ActionIcon,
  Card,
  Group,
  NavLink,
  Stack,
  Text,
  TextInput,
  ThemeIcon,
  Title
} from '@mantine/core'
import { IconBookmark, IconCheck, IconPencil, IconSearch, IconX } from '@tabler/icons-react'
import { removeSearch, renameSearch, savedSearches, type SavedSearch } from '@/stores/savedSearches'

export function SavedSearches({ onSelect }: { onSelect: (s: SavedSearch) => void }) {
  const searches = savedSearches.use()
  const [editing, setEditing] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [removeError, setRemoveError] = useState('')
  const [refocus, setRefocus] = useState<string | null>(null)
  const renameButton = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (refocus) renameButton.current?.focus()
  }, [refocus])
  const stopEditing = (id: string) => {
    setEditing(null)
    setError('')
    setRefocus(id)
  }

  return (
    <Card withBorder padding="lg">
      <Group gap="xs" mb="sm">
        <ThemeIcon variant="light" size={32}>
          <IconBookmark size={19} stroke={1.8} />
        </ThemeIcon>
        <Title order={2} size="1.125rem">
          Saved searches
        </Title>
      </Group>
      {searches.length === 0 && (
        <Text size="sm" c="dimmed">
          Use the bookmark button on your results to save a search in this browser.
        </Text>
      )}
      {removeError && (
        <Text role="alert" c="red" size="sm">
          {removeError}
        </Text>
      )}
      <Stack gap={2}>
        {searches.map((s) =>
          editing === s.id ? (
            <form
              key={s.id}
              onSubmit={(e) => {
                e.preventDefault()
                const result = renameSearch(s.id, name)
                if (result.ok) stopEditing(s.id)
                else setError(result.error)
              }}
            >
              <TextInput
                label="Search name"
                maxLength={80}
                autoFocus
                value={name}
                error={error || undefined}
                onChange={(e) => setName(e.currentTarget.value)}
                onKeyDown={(e) => e.key === 'Escape' && stopEditing(s.id)}
                rightSectionWidth={68}
                rightSection={
                  <Group gap={2}>
                    <ActionIcon type="submit" variant="subtle" aria-label="Save name">
                      <IconCheck size={16} />
                    </ActionIcon>
                    <ActionIcon
                      type="button"
                      color="gray"
                      variant="subtle"
                      aria-label="Cancel rename"
                      onClick={() => stopEditing(s.id)}
                    >
                      <IconX size={16} />
                    </ActionIcon>
                  </Group>
                }
              />
            </form>
          ) : (
            <Group key={s.id} gap={2} wrap="nowrap" mx={-6}>
              <NavLink
                component="button"
                p={8}
                flex={1}
                miw={0}
                title={s.name}
                noWrap
                label={s.name}
                styles={{ label: { fontSize: 'var(--mantine-font-size-sm)' } }}
                leftSection={<IconSearch size={16} color="var(--mantine-color-dimmed)" />}
                onClick={() => onSelect(s)}
              />
              <ActionIcon
                size="lg"
                variant="subtle"
                color="gray"
                aria-label={`Rename saved search ${s.name}`}
                ref={s.id === refocus ? renameButton : undefined}
                onClick={() => {
                  setRefocus(null)
                  setEditing(s.id)
                  setName(s.name)
                  setError('')
                }}
              >
                <IconPencil size={16} />
              </ActionIcon>
              <ActionIcon
                size="lg"
                variant="subtle"
                color="gray"
                aria-label={`Remove saved search ${s.name}`}
                onClick={() => {
                  const result = removeSearch(s.id)
                  setRemoveError(result.ok ? '' : result.error)
                }}
              >
                <IconX size={16} />
              </ActionIcon>
            </Group>
          )
        )}
      </Stack>
    </Card>
  )
}
