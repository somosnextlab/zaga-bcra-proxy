import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BCRA_EMPTY_LATEST_BODY, bcraEnv } from './bcra.constants';
import { BcraRequestQueue } from './bcra-request-queue';
import type {
  BcraHistoricalResponse,
  BcraLatestResponse,
  BcraProxyTechnicalErrorBody,
} from './bcra.types';
import { maskCuit } from '../common/utils/mask-cuit';
import { readNonNegativeInt, readPositiveInt } from './utils/env-numbers';

function delayWithBackoffMs(attemptIndex: number): Promise<void> {
  const base = 250;
  const cap = 5000;
  const exp = Math.min(cap, base * 2 ** attemptIndex);
  const jitter = Math.floor(Math.random() * 250);
  return new Promise((resolve) => setTimeout(resolve, exp + jitter));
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
    const maxRetries = readNonNegativeInt(
      this.config.get<string | number>(bcraEnv.maxRetries.key),
      bcraEnv.maxRetries.defaultValue,
    );

    const started = Date.now();
    try {
      const payload = await this.queue.run(() =>
        this.fetchWithRetry({
          url: targetUrl,
          cuitMasked: masked,
          endpointKind,
          timeoutMs,
          maxRetries,
        }),
      );
      const durationMs = Date.now() - started;
      this.logger.log(
        `bcra.${endpointKind} final=ok cuit=${masked} durationMs=${durationMs} endpoint=${endpointKind}`,
      );
      return payload;
    } catch (error) {
      const durationMs = Date.now() - started;
      if (error instanceof HttpException) {
        this.logger.warn(
          `bcra.${endpointKind} final=http_error cuit=${masked} durationMs=${durationMs} endpoint=${endpointKind} status=${error.getStatus()}`,
        );
        throw error;
      }

      this.logger.warn(
        `bcra.${endpointKind} final=unavailable cuit=${masked} durationMs=${durationMs} endpoint=${endpointKind} error=${
          error instanceof Error ? error.message : String(error)
        }`,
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
  }): Promise<Record<string, unknown>> {
    const { url, cuitMasked, endpointKind, timeoutMs, maxRetries } = input;

    let lastError: unknown;

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const attemptLabel = attempt + 1;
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
            `bcra upstream=404 mapped=empty cuit=${cuitMasked} attempt=${attemptLabel} durationMs=${durationMs} endpoint=${endpointKind}`,
          );
          return { ...BCRA_EMPTY_LATEST_BODY };
        }

        const shouldRetryStatus =
          response.status >= 500 || response.status === 429 || response.status === 408;

        if (shouldRetryStatus && attempt < maxRetries) {
          this.logger.warn(
            `bcra upstream=${response.status} action=retry cuit=${cuitMasked} attempt=${attemptLabel} durationMs=${durationMs} endpoint=${endpointKind}`,
          );
          await delayWithBackoffMs(attempt);
          continue;
        }

        if (!response.ok) {
          const snippet = await response.text().then((t) => t.slice(0, 500));
          this.logger.warn(
            `bcra upstream=${response.status} action=fail cuit=${cuitMasked} attempt=${attemptLabel} durationMs=${durationMs} endpoint=${endpointKind} bodySnippet=${snippet}`,
          );

          if (shouldRetryStatus) {
            // Agotados los reintentos: misma semántica global que el backend actual (BCRA_UNAVAILABLE).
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
          `bcra upstream=200 cuit=${cuitMasked} attempt=${attemptLabel} durationMs=${durationMs} endpoint=${endpointKind}`,
        );
        return jsonUnknown as Record<string, unknown>;
      } catch (error) {
        clearTimeout(timer);
        const durationMs = Date.now() - t0;

        if (error instanceof HttpException) {
          throw error;
        }

        const retryable = isRetryableFetchError(error);
        if (retryable && attempt < maxRetries) {
          this.logger.warn(
            `bcra fetch action=retry cuit=${cuitMasked} attempt=${attemptLabel} durationMs=${durationMs} endpoint=${endpointKind} error=${
              error instanceof Error ? error.message : String(error)
            }`,
          );
          lastError = error;
          await delayWithBackoffMs(attempt);
          continue;
        }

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
