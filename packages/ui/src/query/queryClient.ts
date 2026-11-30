import { QueryClient } from '@tanstack/react-query';

export function shouldRetryQuery(failureCount: number, error: { status?: number } | null | undefined): boolean {
  if (error?.status === 401 || error?.status === 403 || error?.status === 404) {
    return false;
  }
  return failureCount < 2;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30, // 30 seconds
      retry: (failureCount, error) => shouldRetryQuery(failureCount, error as { status?: number }),
      refetchOnWindowFocus: true,
    },
    mutations: {
      retry: false, // Do not automatically retry financial mutations to prevent duplicate attempts
    },
  },
});
