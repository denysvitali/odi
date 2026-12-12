import { useId, useState } from 'react'
import { Button, Card, Group, NavLink, Stack, Text, ThemeIcon, Title } from '@mantine/core'
import {
  IconCalendarEvent,
  IconChevronDown,
  IconChevronUp,
  IconChevronRight
} from '@tabler/icons-react'
import { useReminders } from '@/hooks/queries'
import { useDocumentDrawer } from '@/hooks/useDocumentDrawer'

const VISIBLE = 3

/** Deadlines the backend extracted from document dates and key facts. */
export function Upcoming() {
  const { data, isPending, isError, refetch } = useReminders(90)
  const drawer = useDocumentDrawer()
  const reminders = data?.reminders ?? []
  const [expanded, setExpanded] = useState(false)
  const listId = useId()

  return (
    <Card withBorder padding="lg">
      <Group gap="xs" mb="sm">
        <ThemeIcon color="orange" variant="light" size={32}>
          <IconCalendarEvent size={19} stroke={1.8} />
        </ThemeIcon>
        <Title order={2} size="1.125rem">
          Upcoming
        </Title>
      </Group>
      {isPending ? (
        <Text size="sm" c="dimmed">
          Checking upcoming dates…
        </Text>
      ) : isError ? (
        <Group gap="xs">
          <Text size="sm" c="dimmed">
            Upcoming dates are unavailable.
          </Text>
          <Button size="compact-sm" variant="subtle" onClick={() => refetch()}>
            Retry
          </Button>
        </Group>
      ) : reminders.length === 0 ? (
        <Text size="sm" c="dimmed">
          No deadlines found in the next 90 days.
        </Text>
      ) : (
        <>
          <Stack id={listId} gap={2} mx={-8}>
            {(expanded ? reminders : reminders.slice(0, VISIBLE)).map((r) => (
              <NavLink
                component="button"
                key={r.id}
                p={8}
                onClick={() => drawer.open(r.id)}
                leftSection={<DueDate date={r.dueDate} />}
                noWrap
                label={r.title || 'Untitled document'}
                title={r.title || undefined}
                description={[r.company || r.docType, r.amountDue].filter(Boolean).join(' · ')}
                rightSection={<IconChevronRight size={14} color="var(--mantine-color-dimmed)" />}
                styles={{ label: { fontWeight: 600, fontSize: 'var(--mantine-font-size-sm)' } }}
              />
            ))}
          </Stack>
          {reminders.length > VISIBLE && (
            <Button
              size="compact-sm"
              variant="subtle"
              mt="xs"
              aria-controls={listId}
              aria-expanded={expanded}
              rightSection={expanded ? <IconChevronUp size={14} /> : <IconChevronDown size={14} />}
              onClick={() => setExpanded(!expanded)}
            >
              {expanded ? 'Show fewer' : `Show ${reminders.length - VISIBLE} more`}
            </Button>
          )}
        </>
      )}
    </Card>
  )
}

function DueDate({ date }: { date: string }) {
  const d = new Date(date)
  const valid = !Number.isNaN(d.getTime())
  return (
    <Stack
      component="time"
      aria-label={
        valid
          ? d.toLocaleDateString(undefined, { dateStyle: 'long', timeZone: 'UTC' })
          : 'No due date'
      }
      gap={1}
      align="center"
      w={40}
      py={5}
      bdrs="sm"
      bg="var(--mantine-color-orange-light)"
    >
      <Text
        size="10px"
        tt="uppercase"
        fw={700}
        c="light-dark(var(--mantine-color-orange-9), var(--mantine-color-orange-3))"
        lh={1.2}
      >
        {valid ? d.toLocaleDateString(undefined, { month: 'short', timeZone: 'UTC' }) : 'Due'}
      </Text>
      <Text fw={700} lh={1.1}>
        {valid ? d.getUTCDate() : '—'}
      </Text>
    </Stack>
  )
}
