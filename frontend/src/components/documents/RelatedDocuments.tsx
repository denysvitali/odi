import { Alert, Button, Card, Group, Skeleton, Stack, Text } from '@mantine/core'
import { IconChevronRight } from '@tabler/icons-react'
import { useSimilarDocuments } from '@/hooks/queries'
import { useDocumentDrawer } from '@/hooks/useDocumentDrawer'
import { formatDate } from '@/lib/format'
import { DocumentThumbnail } from './DocumentThumbnail'

export function RelatedDocuments({ id }: { id: string }) {
  const related = useSimilarDocuments(id)
  const drawer = useDocumentDrawer()

  if (related.isPending) {
    return (
      <Stack gap="xs" aria-busy="true" aria-label="Finding related documents">
        {[0, 1, 2].map((i) => (
          <Skeleton h={56} key={i} />
        ))}
      </Stack>
    )
  }
  if (related.isError) {
    return (
      <Alert color="red" role="alert" title="Could not load related documents">
        <Button size="xs" variant="default" onClick={() => related.refetch()}>
          Try again
        </Button>
      </Alert>
    )
  }

  const documents = related.data.documents ?? []
  if (!documents.length) {
    return (
      <Text c="dimmed" size="sm" role="status">
        No similar documents found in other scans.
      </Text>
    )
  }

  return (
    <Stack gap="xs">
      <Text size="sm" c="dimmed">
        Other scans with similar text, titles or companies.
      </Text>
      {documents.map((doc) => {
        const meta = [doc.company, doc.docType, formatDate(doc.date)].filter(Boolean).join(' · ')
        return (
          <Card
            component="button"
            type="button"
            ta="left"
            className="mantine-focus-auto"
            style={{ cursor: 'pointer' }}
            key={doc.id}
            withBorder
            padding="xs"
            onClick={() => drawer.open(doc.id)}
          >
            <Group wrap="nowrap" gap="sm">
              <DocumentThumbnail id={doc.id} w={32} h={44} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <Text size="sm" fw={600} truncate>
                  {doc.title || 'Untitled document'}
                </Text>
                {meta && (
                  <Text size="xs" c="dimmed" truncate>
                    {meta}
                  </Text>
                )}
              </div>
              <IconChevronRight size={16} aria-hidden />
            </Group>
          </Card>
        )
      })}
    </Stack>
  )
}
