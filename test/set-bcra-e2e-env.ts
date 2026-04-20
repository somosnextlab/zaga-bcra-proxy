import { bcraEnv } from '../src/bcra/bcra.constants';

const E2E_UPSTREAM_LATEST = 'https://example.test/latest';
const E2E_UPSTREAM_HISTORICAL = 'https://example.test/historical';

/** Alinea `process.env` con las mismas keys que `bcraEnv` (sin repetir nombres mágicos). */
export function setBcraE2eProcessEnv(input: {
  timeoutMs: string;
  maxRetries: string;
  maxConcurrentRequests?: string;
  /** Si no se define, usa el mismo valor que `maxRetries` (tests deterministas). */
  maxRetriesLatest?: string;
}): void {
  const maxConcurrent = input.maxConcurrentRequests ?? '5';
  const latestRetries = input.maxRetriesLatest ?? input.maxRetries;
  Object.assign(process.env, {
    [bcraEnv.latestUrl.key]: E2E_UPSTREAM_LATEST,
    [bcraEnv.historicalUrl.key]: E2E_UPSTREAM_HISTORICAL,
    [bcraEnv.apiTimeoutMs.key]: input.timeoutMs,
    [bcraEnv.maxConcurrentRequests.key]: maxConcurrent,
    [bcraEnv.maxRetries.key]: input.maxRetries,
    [bcraEnv.maxRetriesLatest.key]: latestRetries,
  });
}
