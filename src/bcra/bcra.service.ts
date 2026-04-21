import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BCRA_EMPTY_LATEST_BODY, bcraEnv, bcraLatestPrudentCooldown } from './bcra.constants';
import { BcraRequestQueue } from './bcra-request-queue';
import type {
  BcraHistoricalResponse,
  BcraLatestResponse,
  BcraProxyTechnicalErrorBody,
} from './bcra.types';
import { maskCuit } from '../common/utils/mask-cuit';
import {
  formatErrorTechnicalFieldsForLog,
  formatFetchErrorDiagnostics,
  getFetchErrorDiagnostics,
} from './utils/fetch-error-log';
import { readNonNegativeInt, readPositiveInt } from './utils/env-numbers';

const recentLatestTechnicalFailureAtMs: number[] = [];

function pruneLatestTechnicalFailures(nowMs: number): void {
  while (
    recentLatestTechnicalFailureAtMs.length > 0 &&
    nowMs - recentLatestTechnicalFailureAtMs[0] > bcraLatestPrudentCooldown.failWindowMs
  ) {
    recentLatestTechnicalFailureAtMs.shift();
  }
}

async function sleepLatestCooldownIfNeeded(cuitMasked: string, logger: Logger): Promise<void> {
  const now = Date.now();
  pruneLatestTechnicalFailures(now);
  if (recentLatestTechnicalFailureAtMs.length < bcraLatestPrudentCooldown.failThreshold) {
    return;
  }
  logger.warn(
    `bcra outcome=latest_prudent_cooldown cuit=${cuitMasked} sleepMs=${bcraLatestPrudentCooldown.cooldownMs} failsInWindow=${recentLatestTechnicalFailureAtMs.length} windowMs=${bcraLatestPrudentCooldown.failWindowMs}`,
  );
  await new Promise<void>((resolve) => {
    setTimeout(resolve, bcraLatestPrudentCooldown.cooldownMs);
  });
}

function recordLatestTechnicalFailure(): void {
  const now = Date.now();
  recentLatestTechnicalFailureAtMs.push(now);
  pruneLatestTechnicalFailures(now);
}

function clearLatestTechnicalFailureWindow(): void {
  recentLatestTechnicalFailureAtMs.length = 0;
}

/**
 * Backoff exponencial acotado + piso mínimo + mezcla de jitter para evitar ráfagas
 * sincronizadas y reintentos “pegados” contra el mismo upstream.
 */
function delayWithBackoffMs(
  attemptIndex: number,
  endpointKind: 'latest' | 'historical',
): Promise<void> {
  const profile =
    endpointKind === 'latest'
      ? { baseMs: 950, capMs: 12_000, floorMs: 520, jitterSpreadMs: 950 }
      : { baseMs: 800, capMs: 9_000, floorMs: 480, jitterSpreadMs: 800 };
  const expCapped = Math.min(profile.capMs, profile.baseMs * 2 ** attemptIndex);
  const expWithSpread = Math.floor(expCapped * (0.52 + Math.random() * 0.48));
  const waitMs =
    Math.max(profile.floorMs, expWithSpread) + Math.floor(Math.random() * profile.jitterSpreadMs);
  return new Promise((resolve) => setTimeout(resolve, waitMs));
}

function isRetryableFetchError(error: unknown): boolean {
  if (error instanceof TypeError) {
    return true;
  }
  if (typeof error === 'object' && error !== null && 'name' in error) {
    return (error as { name?: string }).name === 'AbortError';
  }
  return false;
}

@Injectable()
export class BcraService {
  private readonly logger = new Logger(BcraService.name);
  private readonly queue: BcraRequestQueue;

  constructor(private readonly config: ConfigService) {
    const maxConcurrent = readPositiveInt(
      this.config.get<string | number>(bcraEnv.maxConcurrentRequests.key),
      bcraEnv.maxConcurrentRequests.defaultValue,
    );
    this.queue = new BcraRequestQueue(maxConcurrent);
  }

  async fetchLatest(cuit: string): Promise<BcraLatestResponse> {
    const urlBase = this.resolveBcraString(bcraEnv.latestUrl);
    return this.fetchBcraPassThrough({ cuit, urlBase, endpointKind: 'latest' });
  }

  async fetchHistorical(cuit: string): Promise<BcraHistoricalResponse> {
    const urlBase = this.resolveBcraString(bcraEnv.historicalUrl);
    return this.fetchBcraPassThrough({ cuit, urlBase, endpointKind: 'historical' });
  }

  private resolveBcraString(entry: { key: string; defaultValue: string }): string {
    return this.config.get<string>(entry.key, entry.defaultValue);
  }

  private resolveMaxRetries(endpointKind: 'latest' | 'historical'): number {
    if (endpointKind === 'latest') {
      return readNonNegativeInt(
        this.config.get<string | number>(bcraEnv.maxRetriesLatest.key),
        bcraEnv.maxRetriesLatest.defaultValue,
      );
    }
    return readNonNegativeInt(
      this.config.get<string | number>(bcraEnv.maxRetries.key),
      bcraEnv.maxRetries.defaultValue,
    );
  }

  private async fetchBcraPassThrough(params: {
    cuit: string;
    urlBase: string;
    endpointKind: 'latest' | 'historical';
  }): Promise<Record<string, unknown>> {
    const { cuit, urlBase, endpointKind } = params;
    const masked = maskCuit(cuit);
    const targetUrl = `${urlBase.replace(/\/$/, '')}/${cuit}`;

    const timeoutMs = readPositiveInt(
      this.config.get<string | number>(bcraEnv.apiTimeoutMs.key),
      bcraEnv.apiTimeoutMs.defaultValue,
    );
    const maxRetries = this.resolveMaxRetries(endpointKind);
    const maxAttempts = maxRetries + 1;

    const started = Date.now();
    try {
      if (endpointKind === 'latest') {
        await sleepLatestCooldownIfNeeded(masked, this.logger);
      }
      const payload = await this.queue.run(() =>
        this.fetchWithRetry({
          url: targetUrl,
          cuitMasked: masked,
          endpointKind,
          timeoutMs,
          maxRetries,
          maxAttempts,
        }),
      );
      const durationMs = Date.now() - started;
      if (endpointKind === 'latest') {
        clearLatestTechnicalFailureWindow();
      }
      this.logger.log(
        `bcra outcome=passThrough_ok cuit=${masked} endpoint=${endpointKind} wallDurationMs=${durationMs} maxAttemptsConfigured=${maxAttempts}`,
      );
      return payload;
    } catch (error) {
      const durationMs = Date.now() - started;
      if (error instanceof HttpException) {
        this.logger.warn(
          `bcra outcome=client_http_error cuit=${masked} endpoint=${endpointKind} durationMs=${durationMs} status=${error.getStatus()} maxAttempts=${maxAttempts}`,
        );
        throw error;
      }

      if (endpointKind === 'latest') {
        recordLatestTechnicalFailure();
      }

      const diag = formatFetchErrorDiagnostics(getFetchErrorDiagnostics(error));
      const errFields = formatErrorTechnicalFieldsForLog(error);
      this.logger.warn(
        `bcra outcome=final_unavailable cuit=${masked} endpoint=${endpointKind} durationMs=${durationMs} maxAttempts=${maxAttempts} will_retry_to_client=true ${errFields} diag=${diag}`,
      );

      const body: BcraProxyTechnicalErrorBody = {
        ok: false,
        error_type: 'TECHNICAL',
        retryable: true,
        error_code: 'BCRA_UNAVAILABLE',
        message: 'Error consultando BCRA',
      };
      throw new HttpException(body, HttpStatus.SERVICE_UNAVAILABLE);
    }
  }

  private async fetchWithRetry(input: {
    url: string;
    cuitMasked: string;
    endpointKind: 'latest' | 'historical';
    timeoutMs: number;
    maxRetries: number;
    maxAttempts: number;
  }): Promise<Record<string, unknown>> {
    const { url, cuitMasked, endpointKind, timeoutMs, maxRetries, maxAttempts } = input;

    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const attemptNumber = attempt + 1;
      const t0 = Date.now();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: { accept: 'application/json' },
          signal: controller.signal,
        });
        clearTimeout(timer);

        const durationMs = Date.now() - t0;

        if (response.status === 404) {
          this.logger.log(
            `bcra outcome=upstream_404_empty cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} upstreamStatus=404`,
          );
          return { ...BCRA_EMPTY_LATEST_BODY };
        }

        if (response.status === 400) {
          const snippet = await response.text().then((t) => t.slice(0, 500));
          this.logger.warn(
            `bcra outcome=upstream_400_no_retry cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} upstreamStatus=400 bodySnippetLen=${snippet.length}`,
          );
          const body: BcraProxyTechnicalErrorBody = {
            ok: false,
            error_type: 'TECHNICAL',
            retryable: false,
            error_code: 'BCRA_HTTP_400',
            message: 'Respuesta no exitosa desde BCRA',
          };
          throw new HttpException(body, HttpStatus.BAD_GATEWAY);
        }

        const shouldRetryStatus =
          response.status >= 500 || response.status === 429 || response.status === 408;

        if (shouldRetryStatus && attempt < maxRetries) {
          this.logger.warn(
            `bcra outcome=upstream_5xx_retry will_retry=true cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} upstreamStatus=${response.status}`,
          );
          await delayWithBackoffMs(attempt, endpointKind);
          continue;
        }

        if (!response.ok) {
          const snippet = await response.text().then((t) => t.slice(0, 500));
          this.logger.warn(
            `bcra outcome=upstream_non_ok cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} upstreamStatus=${response.status} bodySnippetLen=${snippet.length}`,
          );

          if (shouldRetryStatus) {
            this.logger.warn(
              `bcra outcome=upstream_5xx_final will_retry=false cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} upstreamStatus=${response.status}`,
            );
            throw new Error('BCRA_UNAVAILABLE');
          }

          const body: BcraProxyTechnicalErrorBody = {
            ok: false,
            error_type: 'TECHNICAL',
            retryable: false,
            error_code: `BCRA_HTTP_${response.status}`,
            message: 'Respuesta no exitosa desde BCRA',
          };
          throw new HttpException(body, HttpStatus.BAD_GATEWAY);
        }

        let jsonUnknown: unknown;
        try {
          jsonUnknown = await response.json();
        } catch {
          throw this.invalidBcraPayloadException();
        }

        if (typeof jsonUnknown !== 'object' || jsonUnknown === null) {
          throw this.invalidBcraPayloadException();
        }

        this.logger.log(
          `bcra outcome=upstream_200_ok cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} upstreamStatus=200`,
        );
        return jsonUnknown as Record<string, unknown>;
      } catch (error) {
        clearTimeout(timer);
        const durationMs = Date.now() - t0;

        if (error instanceof HttpException) {
          throw error;
        }

        const retryable = isRetryableFetchError(error);
        const diag = formatFetchErrorDiagnostics(getFetchErrorDiagnostics(error));
        const errFields = formatErrorTechnicalFieldsForLog(error);

        if (retryable && attempt < maxRetries) {
          this.logger.warn(
            `bcra outcome=network_error_retry will_retry=true cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} retryable=true ${errFields} diag=${diag}`,
          );
          lastError = error;
          await delayWithBackoffMs(attempt, endpointKind);
          continue;
        }

        this.logger.warn(
          `bcra outcome=network_error_final will_retry=false cuit=${cuitMasked} endpoint=${endpointKind} attempt=${attemptNumber}/${maxAttempts} durationMs=${durationMs} retryable=${retryable} ${errFields} diag=${diag}`,
        );
        lastError = error;
        break;
      }
    }

    throw lastError ?? new Error('BCRA_UNAVAILABLE');
  }

  private invalidBcraPayloadException(): HttpException {
    const body: BcraProxyTechnicalErrorBody = {
      ok: false,
      error_type: 'TECHNICAL',
      retryable: false,
      error_code: 'BCRA_INVALID_PAYLOAD',
      message: 'Payload JSON inválido desde BCRA',
    };
    return new HttpException(body, HttpStatus.BAD_GATEWAY);
  }
}
