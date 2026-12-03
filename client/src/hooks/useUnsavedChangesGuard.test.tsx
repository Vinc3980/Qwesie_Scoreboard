// @vitest-environment happy-dom
import React from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, Link, RouterProvider, useNavigate } from 'react-router-dom';
import { useUnsavedChangesGuard, UnsavedChangesDialog } from './useUnsavedChangesGuard.js';

afterEach(() => {
  cleanup();
});

function LinkHost({ dirty, to }: { dirty: boolean; to: string }) {
  const guard = useUnsavedChangesGuard(dirty);
  return (
    <div>
      <Link to={to}>Go</Link>
      <UnsavedChangesDialog guard={guard} />
    </div>
  );
}

function SaveHost() {
  const guard = useUnsavedChangesGuard(true);
  const navigate = useNavigate();
  return (
    <div>
      <UnsavedChangesDialog guard={guard} />
      <button
        type="button"
        onClick={() => {
          guard.bypassNext();
          navigate('/other');
        }}
      >
        Save and continue
      </button>
    </div>
  );
}

function mounted(initial: string, element: React.ReactElement, to = '/other') {
  const router = createMemoryRouter(
    [
      { path: '/', element },
      { path: '/other', element: <div>Other page</div> },
    ],
    { initialEntries: [initial] }
  );
  render(<RouterProvider router={router} />);
  return { router, to };
}

describe('useUnsavedChangesGuard', () => {
  it('shows the shared dialog and blocks navigation while dirty', async () => {
    const { router } = mounted('/', <LinkHost dirty to="/other" />);
    fireEvent.click(screen.getByText('Go'));

    expect(await screen.findByText('Unsaved changes')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');

    fireEvent.click(screen.getByText('Leave without saving'));
    await waitFor(() => expect(screen.getByText('Other page')).toBeTruthy());
    expect(router.state.location.pathname).toBe('/other');
  });

  it('stays on the form when the user cancels', async () => {
    const { router } = mounted('/', <LinkHost dirty to="/other" />);
    fireEvent.click(screen.getByText('Go'));
    expect(await screen.findByText('Unsaved changes')).toBeTruthy();

    fireEvent.click(screen.getByText('Stay on page'));
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull());
    expect(router.state.location.pathname).toBe('/');
  });

  it('does not prompt when the form is clean', async () => {
    const { router } = mounted('/', <LinkHost dirty={false} to="/other" />);
    fireEvent.click(screen.getByText('Go'));

    await waitFor(() => expect(screen.getByText('Other page')).toBeTruthy());
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(router.state.location.pathname).toBe('/other');
  });

  it('ignores search-param-only changes', async () => {
    const { router } = mounted('/?tab=one', <LinkHost dirty to="/?tab=two" />);
    fireEvent.click(screen.getByText('Go'));

    await waitFor(() => expect(router.state.location.search).toBe('?tab=two'));
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(router.state.location.pathname).toBe('/');
  });

  it('allows navigation after a successful save via bypassNext()', async () => {
    const { router } = mounted('/', <SaveHost />);
    fireEvent.click(screen.getByText('Save and continue'));

    await waitFor(() => expect(screen.getByText('Other page')).toBeTruthy());
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    expect(router.state.location.pathname).toBe('/other');
  });

  it('registers a beforeunload handler while dirty', async () => {
    const { router } = mounted('/', <LinkHost dirty to="/other" />);
    router.state.matches.length; // ensure render settled

    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});
