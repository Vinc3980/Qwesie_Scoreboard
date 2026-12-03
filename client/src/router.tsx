import { createBrowserRouter } from 'react-router-dom';
import { appRoutes } from './routes.js';

/**
 * Data router. Required for useBlocker/useNavigation/loaders and for route
 * errorElement handling. Providers that need router hooks live in `routes.tsx`
 * (RootShell / ConsoleProviders); providers that do not need the router wrap
 * <RouterProvider> in `App.tsx`.
 */
export const router = createBrowserRouter(appRoutes);

export default router;
