import { AppShell, NavLink, Title } from '@mantine/core';
import { Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Dashboard } from './pages/Dashboard';
import { Library } from './pages/Library';
import { TitleDetail } from './pages/TitleDetail';
import { Connectors } from './pages/settings/Connectors';
import { General } from './pages/settings/General';
import { PriceSources } from './pages/settings/PriceSources';
import { Profiles } from './pages/settings/Profiles';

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
        <Title order={3}>Legitifiarr</Title>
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
      </AppShell.Main>
    </AppShell>
  );
}
