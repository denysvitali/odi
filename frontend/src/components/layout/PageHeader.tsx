import type { ReactNode } from 'react'
import { Group, Text, Title } from '@mantine/core'
import { useDocumentTitle } from '@mantine/hooks'

export function PageHeader({
  title,
  description,
  actions
}: {
  title: string
  description?: ReactNode
  actions?: ReactNode
}) {
  useDocumentTitle(`${title} · ODI`)
  return (
    <Group justify="space-between" align="center" mb="lg" gap="sm">
      <div>
        <Title order={1} size="1.9rem">
          {title}
        </Title>
        {description && (
          <Text c="dimmed" mt={4} size="sm">
            {description}
          </Text>
        )}
      </div>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  )
}
