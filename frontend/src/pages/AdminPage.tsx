import { useState } from 'react'
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  PasswordInput,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title
} from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { useQueryClient } from '@tanstack/react-query'
import { IconDatabase, IconKey, IconRefresh } from '@tabler/icons-react'
import { ApiError, type ReindexStatus } from '@/api/client'
import { PageHeader } from '@/components/layout/PageHeader'
import { useReindex } from '@/hooks/queries'
import { STORAGE_KEYS } from '@/lib/constants'
import { formatDateTime, formatNumber } from '@/lib/format'

export default function AdminPage() {
  return (
    <Stack maw={860} mx="auto" gap="lg">
      <PageHeader title="Admin" description="Connection settings and index maintenance." />
      <ApiTokenCard />
      <ReindexCard />
    </Stack>
  )
}

function tokenSaved() {
  try {
    return Boolean(localStorage.getItem(STORAGE_KEYS.API_TOKEN))
  } catch {
    return null
  }
}

function ApiTokenCard() {
  const [saved, setSaved] = useState(tokenSaved)
  const [token, setToken] = useState('')
  const [message, setMessage] = useState('')
  const [failed, setFailed] = useState(false)
  const client = useQueryClient()

  const update = (value: string) => {
    try {
      if (value) localStorage.setItem(STORAGE_KEYS.API_TOKEN, value)
      else localStorage.removeItem(STORAGE_KEYS.API_TOKEN)
    } catch {
      setFailed(true)
      setMessage('')
      return
    }
    setToken('')
    setSaved(Boolean(value))
    setFailed(false)
    setMessage(value ? 'Token saved in this browser.' : 'Token removed from this browser.')
    void client.resetQueries()
  }

  return (
    <Card withBorder>
      <Stack gap="sm">
        <Group gap="xs">
          <ThemeIcon variant="light">
            <IconKey size={18} />
          </ThemeIcon>
          <Title order={2} size="lg">
            API access
          </Title>
          {saved && <Badge variant="light">Token saved</Badge>}
        </Group>
        <Text size="sm" c="dimmed">
          ODI stores the token in this browser and sends it with requests to your configured API.
        </Text>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (token.trim()) update(token.trim())
          }}
        >
          <Group align="flex-end" gap="sm">
            <PasswordInput
              style={{ flex: '1 1 250px' }}
              label="API token"
              placeholder={saved ? 'Enter a replacement token' : 'Enter a token'}
              value={token}
              onChange={(e) => {
                setToken(e.currentTarget.value)
                setMessage('')
              }}
              autoComplete="off"
              visibilityToggleButtonProps={{ 'aria-label': 'Toggle token visibility' }}
            />
            <Button type="submit" disabled={!token.trim()}>
              {saved ? 'Replace token' : 'Save token'}
            </Button>
            {saved && (
              <Button variant="default" type="button" onClick={() => update('')}>
                Remove token
              </Button>
            )}
          </Group>
        </form>
        {(saved === null || failed) && (
          <Alert color="orange" role="alert">
            Browser storage is unavailable. Allow site storage, then try again.
          </Alert>
        )}
        {message && (
          <Text size="sm" role="status">
            {message}
          </Text>
        )}
      </Stack>
    </Card>
  )
}

const STATE_COLOR: Record<ReindexStatus['state'], string> = {
  idle: 'gray',
  running: 'blue',
  completed: 'forest',
  failed: 'red'
}

function ReindexCard() {
  const { status, start } = useReindex()
  const [confirming, confirm] = useDisclosure(false)
  const s = status.data
  const running = s?.state === 'running'
  const unavailable = !s || !!status.error || running || start.isPending
  const startError =
    start.error instanceof ApiError && start.error.status === 409 ? null : start.error
  const error = status.error ?? startError
  const authError = error instanceof ApiError && [401, 403].includes(error.status)
  const unsupported = !status.error && startError instanceof ApiError && startError.status === 503

  return (
    <Card withBorder>
      <Stack gap="md">
        <Group justify="space-between">
          <Group gap="xs">
            <ThemeIcon variant="light">
              <IconDatabase size={18} />
            </ThemeIcon>
            <Title order={2} size="lg">
              Reindex from storage
            </Title>
            {s && (
              <Badge variant="light" color={s.failed && !running ? 'orange' : STATE_COLOR[s.state]}>
                {s.state === 'completed' && s.failed ? 'Completed with errors' : s.state}
              </Badge>
            )}
          </Group>
          <Group gap="xs">
            <Button
              variant="default"
              leftSection={<IconRefresh size={16} />}
              onClick={() => {
                start.reset()
                void status.refetch()
              }}
              disabled={start.isPending}
              loading={status.isFetching && !running}
            >
              Refresh
            </Button>
            <Button onClick={confirm.open} loading={start.isPending} disabled={unavailable}>
              Start reindex
            </Button>
          </Group>
        </Group>
        {status.isPending && (
          <Text role="status" size="sm">
            Checking reindex status…
          </Text>
        )}
        {error && (
          <Alert color="red" role="alert">
            {authError
              ? 'Access denied. Check the API token above, then refresh.'
              : unsupported
                ? 'Reindexing is unavailable. Check that OCR is enabled and storage supports listing pages.'
                : 'Could not verify the reindex status. Check your connection and refresh before trying again.'}
          </Alert>
        )}
        {s?.state === 'idle' && (
          <Text size="sm" c="dimmed">
            Rebuild the search index from stored pages after a restore or a change to OCR settings.
          </Text>
        )}
        {s && s.state !== 'idle' && <ReindexProgress status={s} />}
      </Stack>
      <Modal opened={confirming} onClose={confirm.close} title="Reindex all stored pages?" centered>
        <Stack>
          <Text size="sm">
            ODI will read every stored page and run indexing again using the configured OCR and
            optional AI services. This can take a while and continues if you leave this page.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={confirm.close} data-autofocus>
              Cancel
            </Button>
            <Button
              disabled={unavailable}
              onClick={() => {
                confirm.close()
                start.mutate()
              }}
            >
              Reindex all pages
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  )
}

function ReindexProgress({ status: s }: { status: ReindexStatus }) {
  const done = s.processed + s.duplicates + s.failed
  const percent = s.total ? Math.min(100, Math.round((done / s.total) * 100)) : 0
  const running = s.state === 'running'
  return (
    <>
      <div>
        <Text role="status" size="sm" mb={6}>
          {running && !s.total
            ? 'Finding stored pages…'
            : `${formatNumber(done)} of ${formatNumber(s.total)} pages checked`}
        </Text>
        {s.total > 0 && (
          <Progress aria-label="Reindex progress" value={percent} animated={running} />
        )}
        {s.currentPage && (
          <Text mt={6} c="dimmed" size="xs" truncate>
            {s.currentPage}
          </Text>
        )}
      </div>
      <SimpleGrid cols={{ base: 2, sm: 4 }}>
        <Stat label="Processed" value={s.processed} />
        <Stat label="Duplicates" value={s.duplicates} />
        <Stat label="Failed" value={s.failed} />
        <Stat label="Total" value={s.total} />
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        {s.startedAt && `Started ${formatDateTime(s.startedAt)}`}
        {s.finishedAt && ` · Finished ${formatDateTime(s.finishedAt)}`}
      </Text>
      {s.error && (
        <Alert color="red" variant="light" style={{ overflowWrap: 'anywhere' }}>
          {s.error}
        </Alert>
      )}
      {!!s.recentErrors?.length && (
        <Stack gap={4}>
          <Text size="sm" fw={500}>
            Recent errors
          </Text>
          {s.recentErrors.map((e) => (
            <Text key={e.page} size="xs" ff="monospace" style={{ overflowWrap: 'anywhere' }}>
              {e.page} · {e.error}
            </Text>
          ))}
        </Stack>
      )}
    </>
  )
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={600} size="xl">
        {formatNumber(value)}
      </Text>
    </div>
  )
}
