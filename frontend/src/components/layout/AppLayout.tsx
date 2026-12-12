import { Suspense, useEffect, useRef, useState } from 'react'
import {
  AppShell,
  Badge,
  Box,
  Burger,
  Button,
  Center,
  Divider,
  Group,
  Kbd,
  Loader,
  NavLink,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme
} from '@mantine/core'
import { useDisclosure, useHotkeys, useMediaQuery, useNetwork } from '@mantine/hooks'
import { spotlight } from '@mantine/spotlight'
import {
  IconFiles,
  IconKeyboard,
  IconLink,
  IconMessageCircle,
  IconMoon,
  IconSearch,
  IconSettings,
  IconStar,
  IconSun,
  IconUpload,
  IconWifiOff
} from '@tabler/icons-react'
import { Link, NavLink as RouterNavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { favorites } from '@/stores/local'
import { DocumentDrawer } from '@/components/documents/DocumentDrawer'
import { CommandPalette } from './CommandPalette'
import { DropOverlay } from './DropOverlay'
import { ShortcutsModal } from './ShortcutsModal'
import { useGoShortcuts } from './useGoShortcuts'

const LIBRARY = [
  { to: '/', label: 'Search', icon: IconSearch, end: true },
  { to: '/documents', label: 'All documents', icon: IconFiles },
  { to: '/favorites', label: 'Favorites', icon: IconStar },
  { to: '/shares', label: 'Shares', icon: IconLink }
]
const TOOLS = [
  { to: '/chat', label: 'Ask your archive', icon: IconMessageCircle },
  { to: '/admin', label: 'Admin', icon: IconSettings }
]

export function AppLayout() {
  const [navOpen, { toggle, close }] = useDisclosure(false)
  const [shortcutsOpen, shortcuts] = useDisclosure(false)
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const favoriteCount = favorites.use().length
  const { online } = useNetwork()
  const mobile = useMediaQuery('(width < 48em)')
  const burger = useRef<HTMLButtonElement>(null)
  const focusSearch = useRef(false)
  const { setColorScheme } = useMantineColorScheme()
  const dark = useComputedColorScheme('light') === 'dark'

  useEffect(() => {
    if (pathname === '/' && !navOpen && focusSearch.current) {
      focusSearch.current = false
      document.querySelector<HTMLInputElement>('input[data-global-search]')?.focus()
    }
  }, [pathname, navOpen])

  useEffect(() => {
    close()
  }, [pathname, close])

  const showShortcuts = () => {
    if (mobile && navOpen) {
      close()
      burger.current?.focus()
    }
    shortcuts.open()
  }

  useHotkeys([
    [
      'shift+?',
      () => {
        if (!document.querySelector('[role="dialog"]')) showShortcuts()
      }
    ],
    [
      'Escape',
      () => {
        if (navOpen && !document.querySelector('[role="dialog"]')) {
          close()
          burger.current?.focus()
        }
      }
    ],
    [
      '/',
      () => {
        if (document.querySelector('[role="dialog"]')) return
        close()
        const input = document.querySelector<HTMLInputElement>('input[data-global-search]')
        if (input && !navOpen) input.focus()
        else {
          focusSearch.current = true
          if (!input) navigate('/')
        }
      }
    ]
  ])
  useGoShortcuts(navigate)

  const link = (item: (typeof LIBRARY)[number]) => (
    <NavLink
      key={item.to}
      component={RouterNavLink}
      to={item.to}
      onClick={close}
      end={item.end}
      label={item.label}
      leftSection={<item.icon size={20} stroke={1.7} />}
      rightSection={
        item.to === '/favorites' && favoriteCount > 0 ? (
          <Badge size="sm" variant="light" color="gray">
            {favoriteCount}
          </Badge>
        ) : undefined
      }
    />
  )

  return (
    <AppShell
      header={{ height: { base: 62, sm: 72 } }}
      navbar={{ width: 236, breakpoint: 'sm', collapsed: { mobile: !navOpen } }}
      padding={{ base: 'sm', sm: 'lg', md: 30 }}
    >
      <AppShell.Header>
        <Group h="100%" px={{ base: 'sm', sm: 'xl' }} gap="sm" wrap="nowrap">
          <Burger
            ref={burger}
            opened={navOpen}
            onClick={toggle}
            hiddenFrom="sm"
            size="sm"
            aria-expanded={navOpen}
            aria-controls="navigation"
            aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
          />
          <Box w={{ sm: 222 }}>
            <Link
              to="/"
              onClick={close}
              style={{ color: 'inherit', textDecoration: 'none' }}
              aria-label="ODI home"
            >
              <Group gap="xs" wrap="nowrap" w="fit-content">
                <img src={import.meta.env.BASE_URL + 'odi.svg'} alt="" width={34} height={34} />
                <Text size="1.45rem" fw={800} style={{ letterSpacing: '-0.04em' }}>
                  ODI
                </Text>
              </Group>
            </Link>
          </Box>
          <Group flex={1} gap="sm" wrap="nowrap" justify="space-between">
            <SearchTrigger />
            <Group gap="xs" wrap="nowrap">
              {!online && (
                <Tooltip label="You are offline">
                  <IconWifiOff size={18} color="var(--mantine-color-red-6)" aria-label="Offline" />
                </Tooltip>
              )}
              <Button
                component={Link}
                to="/upload"
                onClick={close}
                leftSection={<IconUpload size={17} />}
              >
                Upload
              </Button>
            </Group>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar
        px="md"
        py="lg"
        aria-label="Primary"
        id="navigation"
        inert={mobile && !navOpen}
      >
        <AppShell.Section grow component={ScrollArea}>
          <NavSection title="Library" />
          <Stack gap={4}>{LIBRARY.map(link)}</Stack>
          <NavSection title="Tools" />
          <Stack gap={4}>{TOOLS.map(link)}</Stack>
        </AppShell.Section>
        <AppShell.Section>
          <Divider my="sm" />
          <NavLink
            component="button"
            label="Keyboard shortcuts"
            leftSection={<IconKeyboard size={19} stroke={1.7} />}
            onClick={showShortcuts}
          />
          <NavLink
            component="button"
            aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
            label={dark ? 'Light mode' : 'Dark mode'}
            leftSection={
              dark ? <IconSun size={19} stroke={1.7} /> : <IconMoon size={19} stroke={1.7} />
            }
            onClick={() => setColorScheme(dark ? 'light' : 'dark')}
          />
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main inert={mobile && navOpen} id="main" bg="var(--archive-canvas)">
        <Suspense
          fallback={
            <Center py="xl">
              <Loader size="sm" />
            </Center>
          }
        >
          <Outlet />
        </Suspense>
      </AppShell.Main>

      <DocumentDrawer />
      <CommandPalette onShowShortcuts={showShortcuts} />
      <ShortcutsModal opened={shortcutsOpen} onClose={shortcuts.close} />
      <DropOverlay />
    </AppShell>
  )
}

function NavSection({ title }: { title: string }) {
  return (
    <Text
      size="xs"
      tt="uppercase"
      fw={700}
      c="dimmed"
      px="sm"
      mb={10}
      mt={title === 'Library' ? 4 : 30}
      style={{ letterSpacing: '0.1em' }}
    >
      {title}
    </Text>
  )
}

function SearchTrigger() {
  const [mac] = useState(() => /Mac|iPhone|iPad/.test(navigator.platform))
  return (
    <UnstyledButton
      onClick={spotlight.open}
      aria-label="Open command palette"
      ml={{ base: 'auto', sm: 0 }}
      px="xs"
      py={6}
      w={{ base: 'auto', sm: 280 }}
      style={{
        border: '1px solid var(--mantine-color-default-border)',
        borderRadius: 'var(--mantine-radius-md)'
      }}
    >
      <Group gap="xs" wrap="nowrap">
        <IconSearch size={17} color="var(--mantine-color-dimmed)" />
        <Text size="sm" c="dimmed" visibleFrom="sm" flex={1}>
          Quick find
        </Text>
        <Kbd size="xs" visibleFrom="sm">
          {mac ? '⌘' : 'Ctrl'} K
        </Kbd>
      </Group>
    </UnstyledButton>
  )
}
