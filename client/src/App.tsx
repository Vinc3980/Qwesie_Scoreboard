import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NotificationProvider } from './contexts/NotificationContext.js';
import { AuthProvider } from './contexts/AuthContext.js';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 15_000,
      gcTime: 5 * 60_000,
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,
    },
  },
});

/**
 * Providers that do NOT need the router stay outside <RouterProvider>:
 * - QueryClientProvider: data cache, no navigation.
 * - AuthProvider: session state; redirects are done by AuthRedirector inside
 *   the router (ConsoleProviders).
 * - NotificationProvider: renders its toast portal here, so notifications are
 *   available on console, public and error pages alike.
 *
 * Router-dependent providers (CurrentMatchProvider, AuthRedirector) are inside
 * the root route in `routes.tsx`, below <RouterProvider>.
 */
export const AppProviders: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <NotificationProvider>{children}</NotificationProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default AppProviders;
