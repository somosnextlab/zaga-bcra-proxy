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

function compactOneLine(value: string, maxLen: number): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

/**
 * Campos explícitos pedidos para logs técnicos (nombre/mensaje del error y causa).
 * No incluye URLs ni datos sensibles.
 */
export function formatErrorTechnicalFieldsForLog(error: unknown): string {
  if (!(error instanceof Error)) {
    return `nonError=${compactOneLine(String(error), 240)}`;
  }
  const parts: string[] = [
    `errName=${compactOneLine(error.name, 120)}`,
    `errMsg=${compactOneLine(error.message, 280)}`,
  ];
  const cause = (error as Error & { cause?: unknown }).cause;
  if (cause !== undefined && cause !== null) {
    if (typeof cause === 'object' && 'code' in cause) {
      const code = (cause as { code?: unknown }).code;
      if (code !== undefined) {
        parts.push(`causeCode=${compactOneLine(String(code), 80)}`);
      }
    }
    if (cause instanceof Error) {
      parts.push(`causeMsg=${compactOneLine(cause.message, 280)}`);
    } else if (typeof cause === 'object' && 'message' in cause) {
      const m = (cause as { message?: unknown }).message;
      if (typeof m === 'string') {
        parts.push(`causeMsg=${compactOneLine(m, 280)}`);
      }
    }
  }
  return parts.join(' ');
}
