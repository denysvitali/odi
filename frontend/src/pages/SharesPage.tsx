import { useState } from 'react'
import {
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  Skeleton,
  Stack,
  Text,
  TextInput,
  ThemeIcon
} from '@mantine/core'
import { useClipboard, useInterval } from '@mantine/hooks'
import { IconCheck, IconCopy, IconLink, IconLock, IconRefresh } from '@tabler/icons-react'
import { Link } from 'react-router'
import { api, type Share } from '@/api/client'
import { PageHeader } from '@/components/layout/PageHeader'
import { useRevokeShare, useShares } from '@/hooks/queries'
import { useDocumentDrawer } from '@/hooks/useDocumentDrawer'
import { formatDateTime } from '@/lib/format'

export default function SharesPage() {
  const shares = useShares()
  const revoke = useRevokeShare()
  const [target, setTarget] = useState<Share | null>(null)
  const [now, setNow] = useState(Date.now)
  useInterval(() => setNow(Date.now()), 30000, { autoInvoke: true })
  const list = shares.data ?? []
  const close = () => {
    if (revoke.isPending) return
    setTarget(null)
    revoke.reset()
  }

  return (
    <Stack maw={1000} mx="auto" gap={0}>
      <PageHeader
        title="Shares"
        description="Review access to individual pages and revoke links you no longer need."
        actions={
          <Button
            variant="default"
            leftSection={<IconRefresh size={16} />}
            loading={shares.isFetching}
            onClick={() => shares.refetch()}
          >
            Refresh
          </Button>
        }
      />
      {shares.isError && (
        <Alert color="red" mb="md" role="alert">
          Could not refresh links. Check your connection and try again.
        </Alert>
      )}
      {shares.isPending ? (
        <Stack role="status" aria-label="Loading shares">
          <Skeleton h={96} />
          <Skeleton h={96} />
        </Stack>
      ) : !list.length && !shares.isError ? (
        <Card withBorder py="xl">
          <Stack gap="xs" align="center" ta="center">
            <ThemeIcon size={48} radius="xl" variant="light">
              <IconLink />
            </ThemeIcon>
            <Text fw={650} size="lg">
              No active share links
            </Text>
            <Text size="sm" c="dimmed">
              Open a document and select Share to create a time-limited link.
            </Text>
            <Button component={Link} to="/documents" mt="xs" variant="light">
              Browse documents
            </Button>
          </Stack>
        </Card>
      ) : (
        <Stack gap="sm">
          {list.map((share) => (
            <ShareCard
              key={share.token}
              share={share}
              now={now}
              onRevoke={() => setTarget(share)}
            />
          ))}
        </Stack>
      )}
      <Modal
        opened={!!target}
        onClose={close}
        title="Revoke this link?"
        centered
        withCloseButton={!revoke.isPending}
      >
        {target && (
          <Stack>
            <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
              Anyone using this link to {target.scanID}_{target.sequenceID} will lose access. The
              document and its other links will remain available.
            </Text>
            {revoke.isError && (
              <Alert color="red" role="alert">
                Could not revoke the link. Try again.
              </Alert>
            )}
            <Group justify="flex-end">
              <Button data-autofocus variant="default" onClick={close} disabled={revoke.isPending}>
                Cancel
              </Button>
              <Button
                color="red"
                loading={revoke.isPending}
                onClick={() => revoke.mutate(target.token, { onSuccess: () => setTarget(null) })}
              >
                Revoke link
              </Button>
            </Group>
          </Stack>
        )}
      </Modal>
    </Stack>
  )
}

function ShareCard({ share, now, onRevoke }: { share: Share; now: number; onRevoke: () => void }) {
  const drawer = useDocumentDrawer()
  const clipboard = useClipboard()
  const id = `${share.scanID}_${share.sequenceID}`
  const expires = share.expiresAt * 1000
  const [expiredOnCopy, setExpiredOnCopy] = useState(false)
  const expired = expiredOnCopy || expires <= now
  const exhausted = share.maxViews > 0 && share.viewCount >= share.maxViews
  const inactive = exhausted || expired
  const copy = () => {
    if (expires <= Date.now()) setExpiredOnCopy(true)
    else if (!inactive) clipboard.copy(api.shareUrl(share.token))
  }

  return (
    <Card withBorder>
      <Group justify="space-between" gap="md">
        <Stack gap={6} miw={0}>
          <Group gap="xs">
            <Anchor
              component="button"
              ta="left"
              fw={600}
              size="sm"
              style={{ overflowWrap: 'anywhere' }}
              onClick={() => drawer.open(id)}
            >
              {id}
            </Anchor>
            {inactive && (
              <Badge variant="light" color="orange">
                {expired ? 'Expired' : 'View limit reached'}
              </Badge>
            )}
            {share.hasPassphrase && (
              <Badge variant="light" color="gray" leftSection={<IconLock size={12} />}>
                Passphrase
              </Badge>
            )}
          </Group>
          <Group gap="sm">
            <Text size="sm" c="dimmed">
              {expired ? 'Expired' : 'Expires'} {formatDateTime(new Date(expires))}
            </Text>
            <Text size="sm" c="dimmed">
              {share.viewCount}{' '}
              {share.maxViews > 0 ? `of ${share.maxViews} views` : 'views · Unlimited'}
            </Text>
          </Group>
        </Stack>
        <Group gap="xs">
          <Button
            size="sm"
            variant="light"
            onClick={copy}
            disabled={inactive}
            leftSection={clipboard.copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
          >
            {clipboard.copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button size="sm" variant="subtle" color="red" onClick={onRevoke}>
            Revoke
          </Button>
        </Group>
      </Group>
      {clipboard.error && !inactive && (
        <TextInput
          mt="sm"
          readOnly
          label="Clipboard unavailable. Copy the link manually."
          value={api.shareUrl(share.token)}
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
    </Card>
  )
}
