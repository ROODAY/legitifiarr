import { AppShell, Center, Group, Image, Loader, NavLink, Title } from '@mantine/core';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { lazy, Suspense } from 'react';

// Pages load on demand so the first bundle stays small.
const Dashboard = lazy(() => import('./pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Library = lazy(() => import('./pages/Library').then((m) => ({ default: m.Library })));
const TitleDetail = lazy(() => import('./pages/TitleDetail').then((m) => ({ default: m.TitleDetail })));
const Connectors = lazy(() => import('./pages/settings/Connectors').then((m) => ({ default: m.Connectors })));
const General = lazy(() => import('./pages/settings/General').then((m) => ({ default: m.General })));
const PriceSources = lazy(() => import('./pages/settings/PriceSources').then((m) => ({ default: m.PriceSources })));
const Profiles = lazy(() => import('./pages/settings/Profiles').then((m) => ({ default: m.Profiles })));

const NAV: { label: string; to: string }[] = [
  { label: 'Dashboard', to: '/' },
  { label: 'Movies', to: '/movies' },
  { label: 'Series', to: '/series' },
];
const SETTINGS_NAV: { label: string; to: string }[] = [
  { label: 'Connectors', to: '/settings/connectors' },
  { label: 'Price sources', to: '/settings/sources' },
  { label: 'Profiles', to: '/settings/profiles' },
  { label: 'General', to: '/settings/general' },
];

export function App() {
  const { pathname } = useLocation();
  const active = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  return (
    <AppShell header={{ height: 50 }} navbar={{ width: 220, breakpoint: 'sm' }} padding="md">
      <AppShell.Header p="xs">
        <Group gap="xs" wrap="nowrap">
          <Image src="/legitifiarr.svg" alt="" w={30} h={30} />
          <Title order={3}>Legitifiarr</Title>
        </Group>
      </AppShell.Header>
      <AppShell.Navbar p="xs">
        {NAV.map((n) => (
          <NavLink key={n.to} component={Link} to={n.to} label={n.label} active={active(n.to)} />
        ))}
        <NavLink label="Settings" defaultOpened childrenOffset={16} active={pathname.startsWith('/settings')}>
          {SETTINGS_NAV.map((n) => (
            <NavLink key={n.to} component={Link} to={n.to} label={n.label} active={active(n.to)} />
          ))}
        </NavLink>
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
        </Routes>
        </Suspense>
      </AppShell.Main>
    </AppShell>
  );
}
