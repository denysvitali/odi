import { useState } from 'react'
import { Alert, Button, Group, Modal, Stack, Text } from '@mantine/core'
import { useDisclosure } from '@mantine/hooks'
import { IconStarOff } from '@tabler/icons-react'
import { DocumentResults, emptyActions } from '@/components/documents/DocumentResults'
import { PageHeader } from '@/components/layout/PageHeader'
import { useDocumentsById } from '@/hooks/queries'
import { favorites } from '@/stores/local'

export default function FavoritesPage() {
  const ids = favorites.use()
  const { documents, pending, failed, retry } = useDocumentsById(ids)
  const [opened, confirm] = useDisclosure(false)
  const [error, setError] = useState(false)
  const close = () => {
    setError(false)
    confirm.close()
  }

  return (
    <Stack gap={0} maw={1200} mx="auto">
      <PageHeader
        title="Favorites"
        description={`${ids.length} starred on this device`}
        actions={
          ids.length > 0 && (
            <Button
              leftSection={<IconStarOff size={16} />}
              variant="default"
              onClick={confirm.open}
            >
              Clear all
            </Button>
          )
        }
      />
      <Modal opened={opened} onClose={close} title="Clear all favorites?" centered>
        <Stack>
          <Text size="sm">
            This removes every star on this device. Your documents will stay in the archive.
          </Text>
          {error && (
            <Alert role="alert" color="red">
              Could not clear favorites in this browser.
            </Alert>
          )}
          <Group justify="flex-end">
            <Button data-autofocus variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              color="red"
              onClick={() => {
                if (favorites.set([])) close()
                else setError(true)
              }}
            >
              Clear favorites
            </Button>
          </Group>
        </Stack>
      </Modal>
      {failed > 0 && (
        <Alert color="orange" variant="light" mb="md" role="alert">
          <Text size="sm" mb="xs">
            {failed} {failed === 1 ? 'favorite' : 'favorites'} could not be loaded. Your stars are
            still saved.
          </Text>
          <Button size="xs" variant="default" onClick={retry} disabled={pending > 0}>
            Retry
          </Button>
        </Alert>
      )}
      {(documents.length > 0 || !failed || pending > 0) && (
        <DocumentResults
          documents={documents}
          loading={pending > 0 && documents.length === 0}
          skeletons={Math.min(ids.length, 6)}
          empty={{
            title: 'No favorites yet',
            message: 'Star documents to keep them here.',
            action: emptyActions.browse
          }}
        />
      )}
    </Stack>
  )
}
