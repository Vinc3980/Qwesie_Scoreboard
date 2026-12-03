/**
 * Fire-and-forget client error reporter.
 *
 * Rate limited on the browser (and again on the server) so a render loop can't
 * flood the API. Never throws, never blocks the error UI, and uses `keepalive`
 * so a reload does not cancel the report.
 */
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 10;
const MIN_GAP_MS = 1_000;

let windowStartedAt = 0;
let sentInWindow = 0;
let lastSentAt = 0;

export type ClientErrorContext = {
  route?: string;
  source?: string;
  [key: string]: unknown;
};

function describe(error: unknown) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack || null };
  }
  if (typeof error === 'string') return { name: 'Error', message: error, stack: null };
  try {
    return { name: 'UnknownError', message: JSON.stringify(error), stack: null };
  } catch {
    return { name: 'UnknownError', message: String(error), stack: null };
  }
}

export function reportClientError(error: unknown, context: ClientErrorContext = {}) {
  // Always log locally first; the console is the primary diagnostic channel.
  try {
    // eslint-disable-next-line no-console
    console.error('[qwesie:client-error]', error, context);
  } catch {
    // ignore
  }

  try {
    const now = Date.now();
    if (now - windowStartedAt > WINDOW_MS) {
      windowStartedAt = now;
      sentInWindow = 0;
    }
    if (sentInWindow >= MAX_PER_WINDOW) return;
    if (lastSentAt && now - lastSentAt < MIN_GAP_MS) return;
    lastSentAt = now;
    sentInWindow += 1;

    const body = JSON.stringify({
      ...describe(error),
      context,
      url: typeof window !== 'undefined' ? window.location.href : undefined,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      timestamp: new Date().toISOString(),
    });

    void fetch('/api/v1/client-errors', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      keepalive: true,
    }).catch(() => {
      // Reporting must never surface another error.
    });
  } catch {
    // ignore
  }
}
