import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';

/**
 * Data-router-only APIs. Routing in this app is a data router
 * (createBrowserRouter + RouterProvider); importing these outside the approved
 * wrappers is what caused "useBlocker must be used within a data router".
 */
const DATA_ROUTER_ONLY = [
  'useBlocker',
  'usePrompt',
  'unstable_usePrompt',
  'useNavigation',
  'useLoaderData',
  'useActionData',
  'useRouteLoaderData',
  'useRevalidator',
  'useFetcher',
  'useFetchers',
  'useSubmit',
  'useMatches',
  'useRouteError',
  'useAsyncValue',
  'Await',
  'ScrollRestoration',
];

const restrictedImportMessage =
  'Data-router-only API. Import it only in an approved wrapper (router.tsx, routes.tsx, ' +
  'components/RootErrorPage.tsx, hooks/useUnsavedChangesGuard.tsx). For unsaved forms use ' +
  'useUnsavedChangesGuard() from hooks/useUnsavedChangesGuard.';

const restrictedPaths = [
  { name: 'react-router-dom', importNames: DATA_ROUTER_ONLY, message: restrictedImportMessage },
  { name: 'react-router', importNames: DATA_ROUTER_ONLY, message: restrictedImportMessage },
];

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/build/**',
      '**/coverage/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/*.d.ts',
    ],
  },
  {
    files: ['client/src/**/*.{ts,tsx}'],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
      },
    },
    plugins: {
      // Registered so existing `eslint-disable react-hooks/exhaustive-deps`
      // comments resolve; the data-router import rule below is what this
      // config enforces today.
      'react-hooks': reactHooks,
    },
    linterOptions: {
      reportUnusedDisableDirectives: 'off',
    },
    rules: {
      'no-restricted-imports': ['error', { paths: restrictedPaths }],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // Approved wrappers: the only files allowed to touch data-router APIs.
    files: [
      'client/src/routes.tsx',
      'client/src/router.tsx',
      'client/src/components/RootErrorPage.tsx',
      'client/src/hooks/useUnsavedChangesGuard.tsx',
    ],
    rules: {
      'no-restricted-imports': 'off',
    },
  },
];
