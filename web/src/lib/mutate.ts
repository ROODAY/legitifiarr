import { notifications } from '@mantine/notifications';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';

/** Mutation that invalidates the given query keys on success and shows API errors as notifications. */
export function useApiMutation<A, R>(fn: (arg: A) => Promise<R>, invalidate: QueryKey[], onDone?: (r: R) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r) => {
      for (const queryKey of invalidate) void qc.invalidateQueries({ queryKey });
      onDone?.(r);
    },
    onError: (e: Error) => notifications.show({ color: 'red', title: 'Error', message: e.message }),
  });
}
