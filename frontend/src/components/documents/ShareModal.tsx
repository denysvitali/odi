import { useState } from 'react'
import {
  Alert,
  Button,
  SimpleGrid,
  Group,
  Modal,
  NumberInput,
  PasswordInput,
  Stack,
  Text,
  TextInput
} from '@mantine/core'
import { useClipboard } from '@mantine/hooks'
import { IconLink } from '@tabler/icons-react'
import { api } from '@/api/client'
import { useCreateShare } from '@/hooks/queries'
import { parseDocumentId } from '@/lib/document'

export function ShareModal({
  docId,
  opened,
  onClose
}: {
  docId: string
  opened: boolean
  onClose: () => void
}) {
  return (
    <Modal opened={opened} onClose={onClose} title="Share document">
      {/* Remount per open so the form starts fresh. */}
      {opened && <ShareForm docId={docId} onClose={onClose} />}
    </Modal>
  )
}

function ShareForm({ docId, onClose }: { docId: string; onClose: () => void }) {
  const clipboard = useClipboard()
  const target = parseDocumentId(docId)
  const create = useCreateShare()
  const [hours, setHours] = useState<number | string>(24)
  const [maxViews, setMaxViews] = useState<number | string>(0)
  const [passphrase, setPassphrase] = useState('')

  const tooLong = new TextEncoder().encode(passphrase).length > 72
  const valid =
    typeof hours === 'number' &&
    hours > 0 &&
    Number.isSafeInteger(hours) &&
    typeof maxViews === 'number' &&
    maxViews >= 0 &&
    Number.isSafeInteger(maxViews) &&
    !tooLong

  if (!target) return <Text c="dimmed">This document can’t be shared.</Text>

  if (create.data) {
    const url = api.shareUrl(create.data.token)
    return (
      <Stack>
        <Alert icon={<IconLink size={18} />} title="Link created" role="status">
          Valid for {hours} {hours === 1 ? 'hour' : 'hours'} ·{' '}
          {maxViews === 0 ? 'Unlimited views' : `${maxViews} ${maxViews === 1 ? 'view' : 'views'}`}
        </Alert>
        <TextInput
          label="Share link"
          value={url}
          readOnly
          error={
            clipboard.error
              ? 'Clipboard unavailable. Select and copy the link manually.'
              : undefined
          }
          onFocus={(e) => e.currentTarget.select()}
        />
        {passphrase && (
          <Text size="xs" c="dimmed">
            Send the passphrase separately — it isn’t part of the link.
          </Text>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={() => clipboard.copy(url)}>
            {clipboard.copied ? 'Copied' : 'Copy link'}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </Group>
      </Stack>
    )
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid || create.isPending) return
        create.mutate({
          scanID: target.scanID,
          sequenceID: target.sequenceID,
          expiresInHours: hours,
          maxViews,
          passphrase: passphrase || undefined
        })
      }}
    >
      <Stack>
        <Text size="sm" c="dimmed">
          Anyone with the link can view this page. Add a passphrase to restrict access.
        </Text>
        <SimpleGrid cols={{ base: 1, xs: 2 }}>
          <NumberInput
            label="Expires after"
            description="Hours"
            min={1}
            disabled={create.isPending}
            allowDecimal={false}
            value={hours}
            onChange={setHours}
          />
          <NumberInput
            label="Max views"
            description="0 = unlimited"
            disabled={create.isPending}
            allowDecimal={false}
            min={0}
            value={maxViews}
            onChange={setMaxViews}
          />
        </SimpleGrid>
        <PasswordInput
          label="Passphrase"
          autoComplete="new-password"
          disabled={create.isPending}
          error={tooLong ? 'Use a shorter passphrase (up to 72 bytes).' : undefined}
          placeholder="Optional"
          value={passphrase}
          onChange={(e) => setPassphrase(e.currentTarget.value)}
        />
        {create.isError && (
          <Alert color="red" variant="light" role="alert">
            Unable to create a share link. Check that sharing is enabled and try again.
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={create.isPending}>
            Cancel
          </Button>
          <Button type="submit" loading={create.isPending} disabled={!valid}>
            Create link
          </Button>
        </Group>
      </Stack>
    </form>
  )
}
