import React, { useCallback, useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';
import { AlertTriangle } from 'lucide-react';
import { Button } from '../components/ui/Button.js';

export interface UnsavedChangesGuard {
  /** True while a navigation is waiting for the user's decision. */
  blocked: boolean;
  /** Continue the blocked navigation (discard changes). */
  proceed: () => void;
  /** Cancel the blocked navigation and stay on the form. */
  reset: () => void;
  /**
   * Allow the next navigation without prompting. Call this immediately before
   * navigating after a successful save/delete, because React state updates are
   * batched and the blocker may still see `isDirty === true` from the previous
   * render.
   */
  bypassNext: () => void;
}

export interface UnsavedChangesGuardOptions {
  /** Optional title used by the shared dialog. */
  title?: string;
  /** Optional body copy used by the shared dialog. */
  message?: string;
}

/**
 * One guard for every full-page form.
 *
 * - Data-router navigation (sidebar, links, back/forward) is blocked while dirty.
 * - Browser reload/close is protected with `beforeunload`.
 * - Search-param-only changes (tabs, filters written to the URL) never prompt.
 * - `bypassNext()` lets a successful save navigate without a stale prompt.
 *
 * Must be used inside a data router (RouterProvider / createBrowserRouter).
 */
export function useUnsavedChangesGuard(
  isDirty: boolean,
  options: UnsavedChangesGuardOptions = {}
): UnsavedChangesGuard {
  const bypassUntilRef = useRef(0);

  const blocker = useBlocker(
    useCallback(
      ({ currentLocation, nextLocation }: { currentLocation: any; nextLocation: any }) => {
        if (!isDirty) return false;
        if (Date.now() < bypassUntilRef.current) return false;
        // Ignore search-param-only navigation: dialogs, filters and tabs should
        // not trigger an "unsaved changes" prompt.
        return (
          currentLocation.pathname !== nextLocation.pathname ||
          currentLocation.hash !== nextLocation.hash
        );
      },
      [isDirty]
    )
  );

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      // Legacy browsers require a truthy returnValue.
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  const proceed = useCallback(() => {
    bypassUntilRef.current = 0;
    blocker.proceed?.();
  }, [blocker]);

  const reset = useCallback(() => {
    blocker.reset?.();
  }, [blocker]);

  const bypassNext = useCallback(() => {
    bypassUntilRef.current = Date.now() + 3_000;
  }, []);

  return {
    blocked: blocker.state === 'blocked',
    proceed,
    reset,
    bypassNext,
  };
}

export interface UnsavedChangesDialogProps {
  guard: UnsavedChangesGuard;
  title?: string;
  message?: string;
  leaveLabel?: string;
  stayLabel?: string;
}

/** Shared confirmation dialog used by every form with an unsaved-changes guard. */
export const UnsavedChangesDialog: React.FC<UnsavedChangesDialogProps> = ({
  guard,
  title = 'Unsaved changes',
  message = 'You have unsaved changes. If you leave this page, your changes will be lost.',
  leaveLabel = 'Leave without saving',
  stayLabel = 'Stay on page',
}) => {
  useEffect(() => {
    if (!guard.blocked) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        guard.reset();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [guard.blocked, guard.reset]);

  if (!guard.blocked) return null;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60" role="presentation">
      <div
        className="w-full max-w-lg bg-surface-raised border border-border-strong rounded-[14px] shadow-xl overflow-hidden text-fg"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unsaved-changes-title"
        data-testid="unsaved-changes-dialog"
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <h2 id="unsaved-changes-title" className="text-xl font-bold text-fg font-display tracking-tight">{title}</h2>
        </div>
        <div className="p-5 space-y-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-sm text-fg">{message}</p>
          </div>
          <div className="flex justify-end gap-2">
            <Button autoFocus variant="outline" onClick={guard.reset}>
              {stayLabel}
            </Button>
            <Button variant="danger" onClick={guard.proceed}>
              {leaveLabel}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default useUnsavedChangesGuard;
