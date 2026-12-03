import { useQuery } from '@tanstack/react-query';
import { api } from '../api/client';

export const useSettings = () => useQuery({ queryKey: ['settings'], queryFn: api.settings.get });
