import { useEffect, useRef, useState } from 'react'
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Image,
  Loader,
  Progress,
  SimpleGrid,
  Stack,
  Text,
  ThemeIcon,
  Title
} from '@mantine/core'
import { Dropzone } from '@mantine/dropzone'
import { useQueryClient } from '@tanstack/react-query'
import { IconCamera, IconCheck, IconCloudUpload, IconX } from '@tabler/icons-react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/layout/PageHeader'
import { useDocumentDrawer } from '@/hooks/useDocumentDrawer'
import { useObjectUrl } from '@/hooks/useObjectUrl'
import { formatBytes } from '@/lib/format'
import { splitPdf } from '@/lib/pdfSplitter'
import {
  isPdf,
  MAX_CHUNK_BYTES,
  takeStashedFiles,
  uploadFiles,
  type UploadResult
} from '@/lib/upload'
import { errorMessage } from '@/lib/utils'

interface Page {
  key: string
  file: File
}

let nextKey = 0

export default function UploadPage() {
  const [pages, setPages] = useState<Page[]>([])
  const [splitting, setSplitting] = useState<{ name: string; done: number; total: number } | null>(
    null
  )
  const [progress, setProgress] = useState(0)
  const [attempt, setAttempt] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [result, setResult] = useState<UploadResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const abort = useRef<AbortController | null>(null)
  const client = useQueryClient()

  const add = async (files: File[]) => {
    setError(null)
    for (const file of files) {
      if (!isPdf(file)) {
        setPages((p) => [...p, { key: String(nextKey++), file }])
        continue
      }
      setSplitting({ name: file.name, done: 0, total: 0 })
      try {
        const split = await splitPdf(file, (done, total) =>
          setSplitting({ name: file.name, done, total })
        )
        setPages((p) => [
          ...p,
          ...split.files.map((f) => ({
            key: String(nextKey++),
            file: f
          }))
        ])
      } catch (err) {
        setError(`Failed to process “${file.name}”: ${errorMessage(err, String(err))}`)
      } finally {
        setSplitting(null)
      }
    }
  }

  useEffect(() => {
    const stashed = takeStashedFiles()
    // Files dropped on another page: an external hand-off, consumed once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (stashed.length) void add(stashed)
    return () => abort.current?.abort()
  }, [])

  const upload = async () => {
    const controller = new AbortController()
    abort.current = controller
    setUploading(true)
    setError(null)
    setProgress(0)
    setAttempt(0)
    try {
      const res = await uploadFiles(
        pages.map((p) => p.file),
        { signal: controller.signal, onProgress: setProgress, onAttempt: setAttempt }
      )
      setResult(res)
    } catch (err) {
      const reason = controller.signal.aborted
        ? 'Upload canceled.'
        : errorMessage(err, 'Upload failed.')
      setError(reason + ' Your queue is intact. Upload again to skip any pages already indexed.')
    } finally {
      // Earlier chunks may already be searchable after an interrupted upload.
      void client.invalidateQueries({ queryKey: ['documents'] })
      void client.invalidateQueries({ queryKey: ['reminders'] })
      setUploading(false)
    }
  }

  const reset = () => {
    setPages([])
    setResult(null)
    setError(null)
  }

  const totalSize = pages.reduce((n, p) => n + p.file.size, 0)
  const busy = uploading || !!splitting
  const oversized = pages.some((page) => page.file.size > MAX_CHUNK_BYTES)

  return (
    <Stack maw={960} mx="auto" gap={0}>
      <PageHeader
        title="Upload"
        description="Review your pages before sending them to your archive for text recognition."
      />

      {result ? (
        <UploadSummary
          result={result}
          pages={pages}
          onReset={reset}
          onReview={(failed) => {
            setPages(failed)
            setResult(null)
          }}
        />
      ) : (
        <Stack gap="lg">
          <Dropzone
            onDrop={add}
            accept={[
              'image/png',
              'image/jpeg',
              'image/webp',
              'image/tiff',
              'image/heic',
              'image/heif',
              'application/pdf'
            ]}
            onReject={() => setError('Some files were skipped. Choose supported images or PDFs.')}
            disabled={busy}
            inputProps={{ 'aria-label': 'Select files' }}
            py={pages.length ? 'lg' : 48}
            px="md"
            radius="lg"
          >
            <Stack align="center" gap="xs" ta="center" style={{ pointerEvents: 'none' }}>
              <Dropzone.Accept>
                <IconCheck size={40} color="var(--mantine-primary-color-filled)" />
              </Dropzone.Accept>
              <Dropzone.Reject>
                <IconX size={40} color="var(--mantine-color-red-6)" />
              </Dropzone.Reject>
              <Dropzone.Idle>
                <ThemeIcon variant="light" size={56} radius="xl">
                  <IconCloudUpload size={30} stroke={1.6} />
                </ThemeIcon>
              </Dropzone.Idle>
              <Text fw={650} size="lg">
                {pages.length ? 'Add more pages' : 'Drop images or PDFs here'}
              </Text>
              <Text size="sm" c="dimmed">
                PDFs are split into pages in your browser. Each page can be up to 199 MiB.
              </Text>
              <Button component="span" mt={4} variant={pages.length ? 'default' : 'filled'}>
                Browse files
              </Button>
            </Stack>
          </Dropzone>
          <Group justify="center" hiddenFrom="sm">
            <CameraButton onCapture={(f) => add([f])} disabled={busy} />
          </Group>

          {splitting && (
            <Group gap="sm" role="status" style={{ overflowWrap: 'anywhere' }}>
              <Loader size="xs" />
              <Text size="sm">
                Splitting {splitting.name}… {splitting.done}/{splitting.total || '?'} pages
              </Text>
            </Group>
          )}

          {error && (
            <Alert color="red" variant="light" role="alert">
              <Text size="sm" style={{ overflowWrap: 'anywhere' }}>
                {error}
              </Text>
            </Alert>
          )}

          {pages.length > 0 && (
            <Card withBorder>
              <Group justify="space-between" mb="md">
                <div>
                  <Title order={2} size="lg">
                    Upload queue
                  </Title>
                  <Text c="dimmed" size="sm" aria-live="polite">
                    {pages.length} page{pages.length === 1 ? '' : 's'} · {formatBytes(totalSize)}
                  </Text>
                </div>
                <Button size="xs" variant="subtle" color="gray" disabled={busy} onClick={reset}>
                  Clear all
                </Button>
              </Group>
              {oversized && (
                <Alert mb="md" color="orange" role="alert">
                  Remove pages larger than 199 MiB to continue.
                </Alert>
              )}
              <SimpleGrid
                cols={{ base: 2, xs: 3, sm: 4, md: 5 }}
                spacing="xs"
                mah={420}
                style={{ overflow: 'auto' }}
              >
                {pages.map((p, i) => (
                  <PagePreview
                    key={p.key}
                    page={p}
                    number={i + 1}
                    disabled={busy}
                    onRemove={() => setPages((all) => all.filter((x) => x.key !== p.key))}
                  />
                ))}
              </SimpleGrid>
              {uploading ? (
                <Stack gap={4} mt="md">
                  <Progress value={progress} animated aria-label="Upload progress" />
                  <Group justify="space-between">
                    <Text size="sm" role="status">
                      {progress === 100 ? 'Processing pages…' : `Uploading… ${progress}%`}
                      {attempt > 1 ? ` · attempt ${attempt}` : ''}
                    </Text>
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      onClick={() => abort.current?.abort()}
                    >
                      Cancel
                    </Button>
                  </Group>
                </Stack>
              ) : (
                <Button
                  fullWidth
                  mt="md"
                  onClick={upload}
                  disabled={!!splitting || oversized}
                  aria-label={`Upload ${pages.length} file(s)`}
                  leftSection={<IconCloudUpload size={16} />}
                >
                  Upload {pages.length} {pages.length === 1 ? 'page' : 'pages'}
                </Button>
              )}
            </Card>
          )}
        </Stack>
      )}
    </Stack>
  )
}

function PagePreview({
  page,
  number,
  disabled,
  onRemove
}: {
  page: Page
  number: number
  disabled: boolean
  onRemove: () => void
}) {
  const url = useObjectUrl(page.file)
  return (
    <Stack gap={4} miw={0}>
      <Card padding={0} withBorder pos="relative" h={138} radius="md" bg="var(--archive-canvas)">
        {url && <Image src={url} alt="" h="100%" fit="contain" />}
        <Badge size="sm" variant="default" pos="absolute" top={6} left={6}>
          {number}
        </Badge>
        <ActionIcon
          size="md"
          variant="default"
          pos="absolute"
          top={6}
          right={6}
          aria-label={`Remove ${page.file.name}`}
          disabled={disabled}
          onClick={onRemove}
        >
          <IconX size={16} />
        </ActionIcon>
      </Card>
      <Text size="sm" fw={500} truncate title={page.file.name}>
        {page.file.name}
      </Text>
      <Text size="xs" c={page.file.size > MAX_CHUNK_BYTES ? 'red' : 'dimmed'}>
        {formatBytes(page.file.size)}
      </Text>
    </Stack>
  )
}

function CameraButton({
  onCapture,
  disabled
}: {
  onCapture: (f: File) => void
  disabled: boolean
}) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        aria-label="Capture from camera"
        onChange={(e) => {
          const file = e.currentTarget.files?.[0]
          if (file) onCapture(file)
          e.currentTarget.value = ''
        }}
      />
      <Button
        variant="default"
        leftSection={<IconCamera size={16} />}
        disabled={disabled}
        onClick={() => input.current?.click()}
      >
        Take a photo
      </Button>
    </>
  )
}

function UploadSummary({
  result,
  pages,
  onReset,
  onReview
}: {
  result: UploadResult
  pages: Page[]
  onReset: () => void
  onReview: (pages: Page[]) => void
}) {
  const drawer = useDocumentDrawer()
  // The server returns sequence IDs starting at 1 across the entire scan.
  const failures = new Set(
    result.pages.filter((p) => p.status === 'failed').map((p) => p.sequenceID)
  )
  const failedPages = pages.filter((_, i) => failures.has(i + 1))
  return (
    <Card withBorder>
      <Stack gap="lg">
        <Alert
          color={result.failed ? 'orange' : 'forest'}
          variant="light"
          role="status"
          title={
            result.failed
              ? result.processed
                ? 'Some pages need attention'
                : 'Pages could not be indexed'
              : 'Upload complete'
          }
        >
          <Text size="sm">
            {result.processed} indexed · {result.duplicates}{' '}
            {result.duplicates === 1 ? 'duplicate' : 'duplicates'} skipped · {result.failed} failed
          </Text>
        </Alert>
        <Stack gap="sm" mah={420} style={{ overflow: 'auto' }}>
          {result.pages.map((p) => {
            const indexed = p.status === 'indexed'
            const docId = indexed ? `${result.scanID}_${p.sequenceID}` : p.duplicateOf
            return (
              <Group key={p.sequenceID} wrap="nowrap">
                <div style={{ flex: 1, minWidth: 0 }}>
                  <Text size="sm" fw={600} truncate>
                    {pages[p.sequenceID - 1]?.file.name ?? `Page ${p.sequenceID}`}
                  </Text>
                  <Text size="xs" c={p.status === 'failed' ? 'red' : 'dimmed'}>
                    {indexed
                      ? 'Indexed'
                      : p.status === 'duplicate'
                        ? 'Already in your archive'
                        : p.error || 'Failed'}
                  </Text>
                </div>
                {docId && (
                  <Button
                    size="xs"
                    variant="light"
                    aria-label={`Open page ${p.sequenceID}`}
                    onClick={() => drawer.open(docId)}
                  >
                    Open
                  </Button>
                )}
              </Group>
            )
          })}
        </Stack>
        <Group gap="xs">
          {failedPages.length > 0 && (
            <Button onClick={() => onReview(failedPages)}>Review failed pages</Button>
          )}
          <Button variant={failedPages.length ? 'default' : 'filled'} onClick={onReset}>
            Upload more
          </Button>
          <Button component={Link} variant="default" to="/documents">
            View documents
          </Button>
        </Group>
      </Stack>
    </Card>
  )
}
