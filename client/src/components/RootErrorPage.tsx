import React, { useEffect, useRef } from 'react';
import { isRouteErrorResponse, useNavigate, useRouteError } from 'react-router-dom';
import { AlertTriangle, ArrowLeft, RotateCw, WifiOff } from 'lucide-react';
import { Button } from './ui/Button.js';
import { isChunkLoadError } from '../utils/lazyWithRetry.js';
import { reportClientError } from '../utils/clientErrors.js';

function messageFor(error: unknown): string {
  if (isRouteErrorResponse(error)) {
    return `${error.status} ${error.statusText || 'Route error'}`;
  }
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === 'string' && error) return error;
  return 'An unexpected error occurred while rendering this page.';
}

/**
 * Data-router errorElement. Shown for render errors, lazy chunk failures and
 * loader/action errors. Never a white screen: readable message, Retry and a
 * safe way back to the console.
 */
export const RootErrorPage: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const error = useRouteError();
  const navigate = useNavigate();
  const reported = useRef(false);
  const chunkError = isChunkLoadError(error);
  const message = messageFor(error);

  useEffect(() => {
    if (reported.current) return;
    reported.current = true;
    reportClientError(error, {
      source: 'route-error',
      route: typeof window !== 'undefined' ? window.location.pathname : undefined,
      chunkError,
    });
  }, [error, chunkError]);

  return (
    <div className={compact ? 'p-4' : 'min-h-[60vh] flex items-center justify-center p-6 bg-background text-fg'}>
      <div className="w-full max-w-xl rounded-[14px] border border-border bg-surface-raised p-5 space-y-3" role="alert">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 text-danger">{chunkError ? <WifiOff className="w-5 h-5" /> : <AlertTriangle className="w-5 h-5" />}</span>
          <div className="min-w-0">
            <h1 className="text-lg font-bold font-display tracking-wide text-fg">
              {chunkError ? 'Page failed to load' : 'Something went wrong'}
            </h1>
            <p className="text-sm text-fg-muted mt-1">
              {chunkError
                ? 'This page bundle could not be loaded. This usually happens after an update or a brief network drop.'
                : 'This page hit an error while rendering. You can try again, or return to the dashboard and continue.'}
            </p>
          </div>
        </div>

        <pre className="text-xs whitespace-pre-wrap break-words rounded-[10px] border border-border bg-surface-sunken p-3 text-fg">
          {message}
        </pre>

        <div className="flex flex-wrap gap-2 pt-1">
          <Button variant="primary" onClick={() => window.location.reload()}>
            <RotateCw className="w-4 h-4" /> Retry
          </Button>
          <Button variant="outline" onClick={() => navigate('/overview', { replace: true })}>
            <ArrowLeft className="w-4 h-4" /> Back to dashboard
          </Button>
        </div>
      </div>
    </div>
  );
};

export default RootErrorPage;
