import { useRef, useState } from 'react'
import {
  Alert,
  Button,
  Card,
  Group,
  Kbd,
  Loader,
  SimpleGrid,
  Stack,
  Text,
  Textarea,
  ThemeIcon,
  Title
} from '@mantine/core'
import {
  IconCalendarEvent,
  IconFileInvoice,
  IconFileText,
  IconMessageCircle,
  IconSend
} from '@tabler/icons-react'
import { Link } from 'react-router'
import { ApiError } from '@/api/client'
import { DocumentResults } from '@/components/documents/DocumentResults'
import { PageHeader } from '@/components/layout/PageHeader'
import { useAsk, useDocumentsById } from '@/hooks/queries'

const examples = [
  { icon: IconFileInvoice, question: 'What is the total on my electricity bill?' },
  { icon: IconCalendarEvent, question: 'When does my insurance policy renew?' },
  { icon: IconFileText, question: 'What is the notice period in my lease?' }
]

export default function ChatPage() {
  const [question, setQuestion] = useState('')
  const input = useRef<HTMLTextAreaElement>(null)
  const chat = useAsk()
  const citations = chat.data?.citations ?? []
  const sources = useDocumentsById(citations)
  const ask = () => {
    if (question.trim() && !chat.isPending) chat.mutate(question.trim())
  }

  return (
    <Stack maw={860} mx="auto" gap="lg">
      <div>
        <PageHeader
          title="Ask your archive"
          description="Your configured language model receives your question and excerpts from matching documents."
        />
        <Card withBorder padding="md">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              ask()
            }}
          >
            <Textarea
              ref={input}
              aria-label="Question"
              placeholder="Ask about an amount, deadline or contract term…"
              size="md"
              autosize
              minRows={3}
              maxRows={8}
              value={question}
              onChange={(e) => setQuestion(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault()
                  ask()
                }
              }}
            />
            <Group justify="flex-end" mt="xs">
              <Text size="xs" c="dimmed" visibleFrom="sm" mr="auto">
                <Kbd size="xs">Ctrl/⌘</Kbd> + <Kbd size="xs">Enter</Kbd> to send
              </Text>
              {(question || !chat.isIdle) && (
                <Button
                  variant="subtle"
                  color="gray"
                  disabled={chat.isPending}
                  onClick={() => {
                    chat.reset()
                    setQuestion('')
                    input.current?.focus()
                  }}
                >
                  Clear
                </Button>
              )}
              <Button
                type="submit"
                leftSection={<IconSend size={16} />}
                loading={chat.isPending}
                disabled={!question.trim()}
              >
                Ask
              </Button>
            </Group>
          </form>
        </Card>
      </div>

      {chat.isIdle && !question && (
        <div>
          <Title order={2} size="lg" mb="sm">
            Try an example
          </Title>
          <SimpleGrid cols={{ base: 1, sm: 3 }} spacing="sm">
            {examples.map(({ question, icon: Icon }) => (
              <Card
                key={question}
                withBorder
                component="button"
                type="button"
                ta="left"
                className="mantine-focus-auto"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setQuestion(question)
                  input.current?.focus()
                }}
              >
                <ThemeIcon variant="light" mb="xs">
                  <Icon size={18} />
                </ThemeIcon>
                <Text size="sm" fw={500}>
                  {question}
                </Text>
              </Card>
            ))}
          </SimpleGrid>
        </div>
      )}
      {chat.isPending && (
        <Group gap="xs" role="status">
          <Loader size="xs" />
          <Text size="sm">Looking for an answer in your archive…</Text>
        </Group>
      )}
      {chat.isError && (
        <Alert color="orange" title="Unable to answer" role="alert">
          {chat.error instanceof ApiError && chat.error.status === 503
            ? 'Ask is unavailable. Check the language model configuration on your server.'
            : 'Check your connection and try asking again.'}
          <Button
            component={Link}
            to="/"
            variant="default"
            size="xs"
            mt="sm"
            display="flex"
            w="fit-content"
          >
            Search your archive
          </Button>
        </Alert>
      )}
      {chat.data && (
        <Card withBorder role="status" style={{ overflowWrap: 'anywhere' }}>
          <Group gap="xs" mb="xs">
            <IconMessageCircle size={20} />
            <Title order={2} size="lg">
              Answer
            </Title>
          </Group>
          <Text size="sm" c="dimmed" mb="sm">
            {chat.variables}
          </Text>
          <Text style={{ whiteSpace: 'pre-wrap' }} lh={1.6}>
            {chat.data.answer || 'The model returned an empty answer.'}
          </Text>
          <Text size="sm" c="dimmed" mt="md">
            {citations.length
              ? 'Check important details against the original documents below.'
              : 'Try fewer words or include a company name from your documents.'}
          </Text>
        </Card>
      )}
      {citations.length > 0 && (
        <div>
          <Title order={2} size="lg" mb="sm">
            Sources
          </Title>
          <DocumentResults
            bare
            documents={sources.documents}
            loading={sources.pending > 0 && !sources.documents.length}
            skeletons={2}
            error={sources.failed ? 'Some sources could not be loaded.' : null}
            onRetry={sources.retry}
          />
        </div>
      )}
    </Stack>
  )
}
