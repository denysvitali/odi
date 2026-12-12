import {
  ActionIcon,
  Button,
  Card,
  createTheme,
  localStorageColorSchemeManager,
  NavLink,
  Title
} from '@mantine/core'
import { STORAGE_KEYS } from '@/lib/constants'

export const theme = createTheme({
  colors: {
    forest: [
      '#e3f5ef',
      '#c7ebe0',
      '#91d6c3',
      '#62c0a7',
      '#39a78e',
      '#248b75',
      '#12745f',
      '#0b6452',
      '#0c5346',
      '#0c433a'
    ]
  },
  primaryColor: 'forest',
  primaryShade: { light: 7, dark: 5 },
  black: '#182e2b',
  defaultRadius: 'md',
  radius: { sm: '0.4rem', md: '0.625rem', lg: '0.875rem', xl: '1.125rem' },
  cursorType: 'pointer',
  fontFamily: '"DM Sans Variable", ui-sans-serif, system-ui, sans-serif',
  headings: { fontWeight: '700' },
  components: {
    Title: Title.extend({ styles: { root: { letterSpacing: '-0.025em' } } }),
    Card: Card.extend({ defaultProps: { radius: 'lg', padding: 'lg' } }),
    Button: Button.extend({ defaultProps: { radius: 'md' } }),
    ActionIcon: ActionIcon.extend({ defaultProps: { radius: 'sm' } }),
    NavLink: NavLink.extend({
      defaultProps: { px: 'sm', py: 11 },
      styles: {
        root: { borderRadius: 'var(--mantine-radius-md)' },
        label: { fontSize: '0.94rem', fontWeight: 550 },
        section: { marginInlineEnd: '0.75rem' }
      }
    })
  }
})

export const colorSchemeManager = localStorageColorSchemeManager({ key: STORAGE_KEYS.COLOR_SCHEME })
