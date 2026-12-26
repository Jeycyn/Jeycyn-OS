export type LogLevel = 'info' | 'warn' | 'error';

const SENSITIVE_KEY_PATTERN = /(key|token|secret|password|authorization|cookie|credential)/i;

function sanitizeMeta(meta?: Record<string, unknown>): Record<string, unknown> | undefined {
  if (!meta) return undefined;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(k)) {
      clean[k] = '[REDACTED]';
    } else if (v instanceof Error) {
      clean[k] = v.message;
    } else {
      clean[k] = v;
    }
  }
  return clean;
}

export function structuredLog(
  level: LogLevel,
  scope: string,
  event: string,
  meta?: Record<string, unknown>
): void {
  const entry = {
    ts: new Date().toISOString(),
    level,
    scope,
    event,
    ...(meta ? { meta: sanitizeMeta(meta) } : {}),
  };

  if (level === 'error') {
    console.error(JSON.stringify(entry));
  } else if (level === 'warn') {
    console.warn(JSON.stringify(entry));
  } else {
    console.info(JSON.stringify(entry));
  }
}

export async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  operationName: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Request timed out after ${timeoutMs}ms (${operationName}).`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isTransientReadError(err: unknown): boolean {
  const message =
    err instanceof Error ? err.message.toLowerCase() : String(err ?? '').toLowerCase();

  // Never retry auth, permission, RLS, validation, or missing-config failures
  if (
    message.includes('not configured') ||
    message.includes('permission') ||
    message.includes('row-level security') ||
    message.includes('unauthorized') ||
    message.includes('jwt') ||
    message.includes('invalid') ||
    message.includes('401') ||
    message.includes('403') ||
    message.includes('400')
  ) {
    return false;
  }

  return (
    message.includes('timed out') ||
    message.includes('network') ||
    message.includes('failed to fetch') ||
    message.includes('fetch failed') ||
    message.includes('502') ||
    message.includes('503') ||
    message.includes('504') ||
    message.includes('econnreset')
  );
}

/**
 * Retries strictly idempotent READ operations on transient network/timeout errors.
 * Never use this wrapper for destructive mutations or non-idempotent inserts.
 */
export async function retrySafeRead<T>(
  operation: () => Promise<T>,
  options?: {
    operationName?: string;
    maxAttempts?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
  }
): Promise<T> {
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 2);
  const baseDelayMs = options?.baseDelayMs ?? 250;
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const operationName = options?.operationName ?? 'read';

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await withTimeout(operation(), timeoutMs, operationName);
    } catch (err) {
      lastError = err;
      if (attempt >= maxAttempts || !isTransientReadError(err)) {
        throw err;
      }
      structuredLog('warn', 'reliability', 'retrying_transient_read', {
        operationName,
        attempt,
        error: err instanceof Error ? err.message : String(err),
      });
      await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
    }
  }
  throw lastError;
}
