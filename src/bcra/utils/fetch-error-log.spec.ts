import {
  formatErrorTechnicalFieldsForLog,
  formatFetchErrorDiagnostics,
  getFetchErrorDiagnostics,
} from './fetch-error-log';

describe('fetch-error-log', () => {
  it('extrae cause en TypeError típico de fetch (Node)', () => {
    const inner = new Error('socket hang up') as Error & { code?: string };
    inner.code = 'ECONNRESET';
    const err = new TypeError('fetch failed') as TypeError & { cause?: unknown };
    err.cause = inner;

    const d = getFetchErrorDiagnostics(err);
    expect(d.name).toBe('TypeError');
    expect(d.message).toBe('fetch failed');
    expect(d.causeName).toBe('Error');
    expect(d.causeCode).toBe('ECONNRESET');
    expect(d.causeMessage).toBe('socket hang up');

    const line = formatFetchErrorDiagnostics(d);
    expect(line).toContain('ECONNRESET');
    expect(line).toContain('fetch failed');
  });

  it('maneja error no-Error', () => {
    const d = getFetchErrorDiagnostics('boom');
    expect(d.nonError).toBe('boom');
  });

  it('formatErrorTechnicalFieldsForLog incluye name, message y cause', () => {
    const inner = new Error('socket hang up') as Error & { code?: string };
    inner.code = 'ECONNRESET';
    const err = new TypeError('fetch failed') as TypeError & { cause?: unknown };
    err.cause = inner;

    const line = formatErrorTechnicalFieldsForLog(err);
    expect(line).toContain('errName=TypeError');
    expect(line).toContain('errMsg=fetch failed');
    expect(line).toContain('causeCode=ECONNRESET');
    expect(line).toContain('causeMsg=socket hang up');
  });
});
