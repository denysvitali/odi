import { Center, Image, type MantineStyleProp } from '@mantine/core'
import { IconFileText } from '@tabler/icons-react'
import { docTypeColor } from './DocTypeBadge'
import { useThumbnail } from '@/hooks/queries'
import { useObjectUrl } from '@/hooks/useObjectUrl'

interface Props {
  id: string
  w?: number | string
  h?: number | string
  docType?: string
  alt?: string
  radius?: string
  style?: MantineStyleProp
}

/** Thumbnails need the bearer token, so they are fetched as blobs rather than via <img src>. */
export function DocumentThumbnail({ id, w, h, docType, alt = '', radius = 'sm', style }: Props) {
  const { data } = useThumbnail(id)
  const url = useObjectUrl(data)
  const color = docType ? docTypeColor(docType) : 'forest'
  if (!url)
    return (
      <Center
        w={w}
        h={h}
        bg={`var(--mantine-color-${color}-light)`}
        style={[{ borderRadius: `var(--mantine-radius-${radius})`, flexShrink: 0 }, style]}
      >
        <IconFileText
          size={w === '100%' ? 38 : 22}
          stroke={1.5}
          color={`var(--mantine-color-${color}-light-color)`}
        />
      </Center>
    )
  return (
    <Image
      src={url}
      alt={alt}
      w={w}
      h={h}
      radius={radius}
      fit="cover"
      style={[{ flexShrink: 0 }, style]}
    />
  )
}
