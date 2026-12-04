import { notifications } from '@mantine/notifications';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { api } from '../api/client';

/** "Refresh prices" for every title whose prices are missing or stale; polls while the server runs it. */
export function useRefreshPrices() {
  const qc = useQueryClient();
  const status = useQuery({
    queryKey: ['prices-refresh'],
    queryFn: api.prices.refreshStatus,
    refetchInterval: (q) => (q.state.data?.running ? 3000 : false),
  });
  const running = status.data?.running ?? false;
  const wasRunning = useRef(false);
  useEffect(() => {
    if (running || wasRunning.current) {
      // Show prices as they arrive, and once more when the run ends.
      void qc.invalidateQueries({ queryKey: ['summary'] });
      void qc.invalidateQueries({ queryKey: ['titles'] });
    }
    if (wasRunning.current && !running) notifications.show({ color: 'green', message: 'Price refresh finished' });
    wasRunning.current = running;
  }, [running, status.dataUpdatedAt, qc]);
  const start = async () => {
    try {
      await api.prices.refreshAll();
    } catch {
      // already running: just follow it
    }
    qc.setQueryData(['prices-refresh'], { running: true });
  };
  return { running, start: () => void start() };
}
