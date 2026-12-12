import { useEffect, useRef, useState } from 'react'
import { useHref } from 'react-router'
import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  CopyButton,
  Divider,
  Drawer,
  Grid,
  Group,
  Skeleton,
  Stack,
  Tabs,
  TagsInput,
  Text,
  Tooltip,
  UnstyledButton
} from '@mantine/core'
import { IconCheck, IconDownload, IconExternalLink, IconLink, IconShare } from '@tabler/icons-react'
import { useDocumentDetails } from '@/hooks/queries'
import { useDocumentDrawer } from '@/hooks/useDocumentDrawer'
import { useDocumentFile } from '@/hooks/useDocumentFile'
import { getOpensearchUrl } from '@/lib/config'
import { extractCompanyFromText, extractTitleFromText } from '@/lib/documentMetadata'
import { formatDate, formatDateTime } from '@/lib/format'
import { errorMessage } from '@/lib/utils'
import { addTag, removeTag, tags as tagStore } from '@/stores/local'
import type { DocumentDetails } from '@/types/documents'
import { BarcodeCard } from './BarcodeCard'
import { DocTypeBadge } from './DocTypeBadge'
import { DocumentText } from './DocumentText'
import { DocumentThumbnail } from './DocumentThumbnail'
import { RelatedDocuments } from './RelatedDocuments'
import { ShareModal } from './ShareModal'
import { StarButton } from './StarButton'
import { SummaryPanel } from './SummaryPanel'

export function DocumentDrawer() {
  const { openId, close } = useDocumentDrawer()
  const details = useDocumentDetails(openId)
  const heading = useRef<HTMLSpanElement>(null)
  const previousId = useRef(openId)

  // Related links and browser history can replace the document inside an open
  // drawer. Its original focus trap only runs on the first open.
  useEffect(() => {
    if (openId && previousId.current) {
      const dialog = heading.current?.closest<HTMLElement>('[role="dialog"]')
      if (dialog) {
        dialog.scrollTop = 0
        dialog.focus()
      }
    }
    previousId.current = openId
  }, [openId])

  const title = details.data
    ? details.data.title || extractTitleFromText(details.data.text || '') || 'Untitled document'
    : 'Document'

  return (
    <Drawer
      opened={!!openId}
      onClose={close}
      position="right"
      size={920}
      padding="clamp(14px, 2vw, 28px)"
      closeButtonProps={{ 'aria-label': 'Close document', size: 'lg' }}
      styles={{ title: { minWidth: 0 } }}
      title={
        <Text
          component="span"
          ref={heading}
          size="lg"
          fw={700}
          lineClamp={2}
          style={{ overflowWrap: 'anywhere' }}
          aria-live="polite"
        >
          {title}
        </Text>
      }
    >
      {openId &&
        (details.isPending ? (
          <Stack>
            <Skeleton h={320} />
            <Skeleton h={20} w="60%" />
            <Skeleton h={20} w="40%" />
          </Stack>
        ) : details.isError ? (
          <Alert color="red" variant="light" title="Unable to open document" role="alert">
            <Text size="sm" mb="xs">
              {errorMessage(details.error, 'Failed to load document details')}
            </Text>
            <Button size="xs" variant="default" onClick={() => details.refetch()}>
              Try again
            </Button>
          </Alert>
        ) : (
          <DocumentBody key={openId} id={openId} details={details.data} />
        ))}
    </Drawer>
  )
}

function DocumentBody({ id, details }: { id: string; details: DocumentDetails }) {
  const file = useDocumentFile(id)
  const path = useHref({
    pathname: '/documents',
    search: new URLSearchParams({ doc: id }).toString()
  })
  const [shareOpen, setShareOpen] = useState(false)
  const docTags = tagStore.use()[id] ?? []
  const company = details.company?.name || extractCompanyFromText(details.text || '')
  const barcodes = details.barcodes ?? []

  return (
    <Stack gap="md" style={{ overflowWrap: 'anywhere' }}>
      <Group gap={6} aria-label="Document actions" role="group">
        <StarButton id={id} size="lg" />
        <Button
          variant="default"
          size="sm"
          px="xs"
          aria-label="Download document"
          leftSection={<IconDownload size={16} />}
          onClick={file.download}
        >
          Download
        </Button>
        <Button
          variant="light"
          size="sm"
          px="xs"
          aria-label="Share document"
          leftSection={<IconShare size={16} />}
          onClick={() => setShareOpen(true)}
        >
          Share
        </Button>
        <CopyButton value={new URL(path, window.location.origin).href}>
          {({ copied, copy }) => (
            <Tooltip label={copied ? 'Copied' : 'Copy link to this document'}>
              <ActionIcon
                variant="subtle"
                color={copied ? 'teal' : 'gray'}
                size="lg"
                aria-label={copied ? 'Link copied' : 'Copy link'}
                onClick={copy}
              >
                {copied ? <IconCheck size={18} /> : <IconLink size={18} />}
              </ActionIcon>
            </Tooltip>
          )}
        </CopyButton>
        {getOpensearchUrl() && (
          <Tooltip label="Open in OpenSearch Dashboards">
            <ActionIcon
              component="a"
              href={`${getOpensearchUrl()}/app/discover#/doc/*/odi-*?id=${encodeURIComponent(id)}`}
              target="_blank"
              rel="noopener noreferrer"
              variant="subtle"
              color="gray"
              size="lg"
              aria-label="Open in OpenSearch"
            >
              <IconExternalLink size={18} />
            </ActionIcon>
          </Tooltip>
        )}
      </Group>

      {file.error && (
        <Alert color="red" variant="light" role="alert">
          {file.error}
        </Alert>
      )}

      <Grid gap={{ base: 'md', sm: 'xl' }}>
        <Grid.Col span={{ base: 12, sm: 5 }}>
          <UnstyledButton
            w="100%"
            onClick={file.open}
            aria-label="Open document image"
            style={{
              border: '1px solid var(--mantine-color-default-border)',
              borderRadius: 'var(--mantine-radius-md)',
              overflow: 'hidden'
            }}
          >
            <DocumentThumbnail
              id={id}
              w="100%"
              h="clamp(160px, min(45vh, 50vw), 420px)"
              alt={`Preview for document ${id}`}
              style={{ objectFit: 'contain', background: 'var(--mantine-color-default-hover)' }}
            />
            <Group justify="center" py="xs" gap="xs">
              <IconExternalLink size={16} />
              <Text size="sm" fw={600}>
                Open full image
              </Text>
            </Group>
          </UnstyledButton>
          <Text mt="xs" size="xs" c="dimmed" ff="monospace" truncate title={id}>
            {id}
          </Text>
        </Grid.Col>
        <Grid.Col span={{ base: 12, sm: 7 }}>
          <Tabs
            defaultValue="summary"
            keepMounted={false}
            styles={{ tab: { paddingInline: 5, fontSize: 'var(--mantine-font-size-sm)' } }}
          >
            <Tabs.List grow aria-label="Document information">
              <Tabs.Tab value="summary">Summary</Tabs.Tab>
              <Tabs.Tab value="text">Text</Tabs.Tab>
              {barcodes.length > 0 && (
                <Tabs.Tab
                  value="barcodes"
                  rightSection={
                    <Badge size="xs" variant="light" circle>
                      {barcodes.length}
                    </Badge>
                  }
                >
                  Barcodes
                </Tabs.Tab>
              )}
              <Tabs.Tab value="related">Related</Tabs.Tab>
            </Tabs.List>
            <Tabs.Panel value="summary" pt="md" keepMounted>
              <Stack gap="md">
                <SummaryPanel id={id} initial={details} />
                {details.dates && details.dates.length > 1 && (
                  <Group gap={4} mt="md">
                    <Text size="xs" c="dimmed" mr={4}>
                      Dates found
                    </Text>
                    {details.dates.map((d) => (
                      <Badge key={d} variant="outline" color="gray" size="sm" tt="none">
                        {formatDate(d)}
                      </Badge>
                    ))}
                  </Group>
                )}
                <Divider label="Document details" labelPosition="left" />
                <Stack gap="xs">
                  {details.primaryDate && <Row label="Date">{formatDate(details.primaryDate)}</Row>}
                  {company && (
                    <Row label="Company">
                      {company}
                      {details.company?.uri && (
                        <Anchor
                          href={`https://www.zefix.ch/de/search/entity/list?name=${encodeURIComponent(company)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          size="xs"
                          ml={6}
                        >
                          Zefix <IconExternalLink size={12} style={{ verticalAlign: 'middle' }} />
                        </Anchor>
                      )}
                      {details.company?.locality && (
                        <Text size="xs" c="dimmed">
                          {details.company.locality}
                        </Text>
                      )}
                    </Row>
                  )}
                  {details.docType && (
                    <Row label="Type">
                      <DocTypeBadge type={details.docType} />
                    </Row>
                  )}
                  {details.indexedAt && (
                    <Row label="Indexed">{formatDateTime(details.indexedAt)}</Row>
                  )}
                </Stack>

                <TagsInput
                  label="Tags"
                  description="Saved on this device"
                  placeholder="Add tag…"
                  size="sm"
                  value={docTags}
                  onChange={(next) => {
                    next.filter((t) => !docTags.includes(t)).forEach((t) => addTag(id, t))
                    docTags.filter((t) => !next.includes(t)).forEach((t) => removeTag(id, t))
                  }}
                  clearable
                />
              </Stack>
            </Tabs.Panel>
            <Tabs.Panel value="text" pt="sm">
              <DocumentText text={details.text || ''} />
            </Tabs.Panel>
            <Tabs.Panel value="barcodes" pt="sm">
              <Stack>
                {barcodes.map((b, i) => (
                  <BarcodeCard key={i} barcode={b} />
                ))}
              </Stack>
            </Tabs.Panel>
            <Tabs.Panel value="related" pt="md">
              <RelatedDocuments id={id} />
            </Tabs.Panel>
          </Tabs>
        </Grid.Col>
      </Grid>
      <ShareModal docId={id} opened={shareOpen} onClose={() => setShareOpen(false)} />
    </Stack>
  )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <Group gap="sm" wrap="nowrap" align="flex-start">
      <Text size="sm" c="dimmed" w={80} style={{ flexShrink: 0 }}>
        {label}
      </Text>
      <Text size="sm" component="div" style={{ minWidth: 0 }}>
        {children}
      </Text>
    </Group>
  )
}
