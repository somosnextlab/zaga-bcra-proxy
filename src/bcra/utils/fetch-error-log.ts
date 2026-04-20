/**
 * Extrae campos seguros para logs (sin URLs ni secretos).
 * Cubre TypeError "fetch failed" con `cause` (p. ej. ECONNRESET, ETIMEDOUT, cert TLS).
 */
export type FetchErrorDiagnostics = {
  name?: string;
  message?: string;
  code?: string;
  causeName?: string;
  causeCode?: string;
  causeMessage?: string;
  nonError?: string;
};

function readCode(value: unknown): string | undefined {
  if (value && typeof value === 'object' && 'code' in value) {
    const c = (value as { code?: unknown }).code;
    if (typeof c === 'string' || typeof c === 'number') {
      return String(c);
    }
  }
  return undefined;
}

export function getFetchErrorDiagnostics(error: unknown): FetchErrorDiagnostics {
  if (!(error instanceof Error)) {
    return { nonError: String(error) };
  }

  const diag: FetchErrorDiagnostics = {
    name: error.name,
    message: error.message,
  };

  const topCode = readCode(error);
  if (topCode !== undefined) {
    diag.code = topCode;
  }

  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause instanceof Error) {
    diag.causeName = cause.name;
    diag.causeMessage = cause.message;
    const cc = readCode(cause);
    if (cc !== undefined) {
      diag.causeCode = cc;
    }
  } else if (cause !== undefined && cause !== null) {
    if (typeof cause === 'object') {
      const o = cause as Record<string, unknown>;
      if (typeof o.name === 'string') {
        diag.causeName = o.name;
      }
      if (typeof o.message === 'string') {
        diag.causeMessage = o.message;
      }
      const cc = readCode(cause);
      if (cc !== undefined) {
        diag.causeCode = cc;
      }
    } else {
      diag.causeMessage = String(cause);
    }
  }

  return diag;
}

/** Una línea estable para Logger (JSON compacto, sin PII). */
export function formatFetchErrorDiagnostics(diag: FetchErrorDiagnostics): string {
  const entries = Object.entries(diag).filter(([, v]) => v !== undefined && v !== '');
  return JSON.stringify(Object.fromEntries(entries));
}
