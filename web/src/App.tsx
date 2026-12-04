import { ActionIcon, AppShell, Burger, Center, Image, Loader, Select, Tooltip, useComputedColorScheme, useMantineColorScheme } from '@mantine/core';
import { useDebouncedValue, useDisclosure } from '@mantine/hooks';
import { IconDeviceDesktopAnalytics, IconDeviceTv, IconLayoutDashboard, IconMoon, IconMovie, IconSearch, IconSettings, IconSun, type Icon } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api/client';

// Pages load on demand so the first bundle stays small.
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Library = lazy(() => import('./pages/Library').then((m) => ({ default: m.Library })));
const TitleDetail = lazy(() => import('./pages/TitleDetail').then((m) => ({ default: m.TitleDetail })));
const Connectors = lazy(() => import('./pages/settings/Connectors').then((m) => ({ default: m.Connectors })));
const General = lazy(() => import('./pages/settings/General').then((m) => ({ default: m.General })));
const PriceSources = lazy(() => import('./pages/settings/PriceSources').then((m) => ({ default: m.PriceSources })));
const Profiles = lazy(() => import('./pages/settings/Profiles').then((m) => ({ default: m.Profiles })));
const SystemStatus = lazy(() => import('./pages/system/Status').then((m) => ({ default: m.SystemStatus })));

interface NavItem { label: string; to: string; icon: Icon; children?: { label: string; to: string }[] }

const NAV: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: IconLayoutDashboard },
  { label: 'Movies', to: '/movies', icon: IconMovie },
  { label: 'Series', to: '/series', icon: IconDeviceTv },
  {
    label: 'Settings', to: '/settings', icon: IconSettings,
    children: [
      { label: 'Connectors', to: '/settings/connectors' },
      { label: 'Price sources', to: '/settings/sources' },
      { label: 'Profiles', to: '/settings/profiles' },
      { label: 'General', to: '/settings/general' },
    ],
  },
  { label: 'System', to: '/system', icon: IconDeviceDesktopAnalytics, children: [{ label: 'Status', to: '/system/status' }] },
];

/** Header search: jumps to a title in the library, like the *arrs' series/movie search. */
function TitleSearch() {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [debounced] = useDebouncedValue(search.trim(), 200);
  const results = useQuery({
    queryKey: ['titles', 'search', debounced],
    queryFn: () => api.titles.list({ search: debounced, sort: 'title' }),
    enabled: debounced.length > 0,
  });
  const data = (results.data ?? []).slice(0, 20).map((t) => ({
    value: String(t.id),
    label: `${t.title}${t.year ? ` (${t.year})` : ''} · ${t.kind === 'movie' ? 'Movie' : 'Series'}`,
  }));
  const open = (id: string) => {
    setSearch('');
    navigate(`/titles/${id}`);
  };
  return (
    <Select
      className="legit-header-search"
      aria-label="Search the library"
      placeholder="Search"
      leftSection={<IconSearch size={16} color="rgba(255,255,255,0.7)" />}
      searchable
      selectFirstOptionOnChange
      searchValue={search}
      onSearchChange={setSearch}
      data={data}
      value={null}
      filter={({ options }) => options}
      nothingFoundMessage={debounced && !results.isFetching ? 'No results' : undefined}
      onChange={(id) => id && open(id)}
      // Results arrive after typing, so nothing may be highlighted yet: Enter opens the first one.
      onKeyDown={(e) => {
        if (e.key === 'Enter' && data[0] && !e.defaultPrevented) {
          e.preventDefault();
          open(data[0].value);
          e.currentTarget.blur();
        }
      }}
      comboboxProps={{ width: 400, position: 'bottom-start' }}
      rightSection={<></>}
    />
  );
}

function ColorSchemeToggle() {
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('dark');
  const next = scheme === 'dark' ? 'light' : 'dark';
  return (
    <Tooltip label={`Switch to ${next} theme`}>
      <ActionIcon variant="transparent" className="legit-header-icon" size="lg" aria-label={`Switch to ${next} theme`} onClick={() => setColorScheme(next)}>
        {scheme === 'dark' ? <IconSun size={20} stroke={1.6} /> : <IconMoon size={20} stroke={1.6} />}
      </ActionIcon>
    </Tooltip>
  );
}

function Sidebar({ onNavigate }: { onNavigate: () => void }) {
  const { pathname } = useLocation();
  const inSection = (to: string) => (to === '/' ? pathname === '/' : pathname === to || pathname.startsWith(`${to}/`));
  return (
    <nav aria-label="Main">
      {NAV.map(({ label, to, icon: NavIcon, children }) => {
        const active = inSection(to);
        return (
          <div key={to}>
            <Link
              to={children ? children[0]!.to : to}
              className="legit-nav-item"
              data-active={active || undefined}
              aria-current={active && !children ? 'page' : undefined}
              onClick={onNavigate}
            >
              <NavIcon size={18} stroke={1.6} />
              {label}
            </Link>
            {children && active && (
              <div className="legit-nav-children">
                {children.map((c) => (
                  <Link
                    key={c.to}
                    to={c.to}
                    className="legit-nav-child"
                    data-active={pathname.startsWith(c.to) || undefined}
                    aria-current={pathname.startsWith(c.to) ? 'page' : undefined}
                    onClick={onNavigate}
                  >
                    {c.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function App() {
  const [opened, { toggle, close }] = useDisclosure();
  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 210, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding={0}
    >
      <AppShell.Header className="legit-header">
        <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" color="#fff" ml="md" aria-label="Toggle navigation" />
        <Link to="/" className="legit-header-logo">
          <Image src="/legitifiarr.svg" alt="" w={32} h={32} />
          <span>Legitifiarr</span>
        </Link>
        <TitleSearch />
        <div className="legit-header-right">
          <ColorSchemeToggle />
        </div>
      </AppShell.Header>
      <AppShell.Navbar className="legit-sidebar">
        <Sidebar onNavigate={close} />
      </AppShell.Navbar>
      <AppShell.Main>
        <Suspense fallback={<Center p="xl"><Loader /></Center>}>
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/movies" element={<Library key="movie" kind="movie" />} />
            <Route path="/series" element={<Library key="series" kind="series" />} />
            <Route path="/titles/:id" element={<TitleDetail />} />
            <Route path="/settings" element={<Navigate to="/settings/connectors" replace />} />
            <Route path="/settings/connectors" element={<Connectors />} />
            <Route path="/settings/sources" element={<PriceSources />} />
            <Route path="/settings/profiles" element={<Profiles />} />
            <Route path="/settings/general" element={<General />} />
            <Route path="/system" element={<Navigate to="/system/status" replace />} />
            <Route path="/system/status" element={<SystemStatus />} />
          </Routes>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
