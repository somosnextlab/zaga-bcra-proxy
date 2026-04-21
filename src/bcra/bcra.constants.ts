/**
 * Única fuente de nombres de variables de entorno y valores por defecto para BCRA
 * (evita duplicar strings entre servicio, tests y documentación operativa).
 */
export const bcraEnv = {
  latestUrl: {
    key: 'BCRA_API_LATEST_URL' as const,
    defaultValue: 'https://api.bcra.gob.ar/centraldedeudores/v1.0/deudas',
  },
  historicalUrl: {
    key: 'BCRA_API_HISTORICAL_URL' as const,
    defaultValue: 'https://api.bcra.gob.ar/centraldedeudores/v1.0/deudas/historicas',
  },
  apiTimeoutMs: {
    key: 'BCRA_API_TIMEOUT_MS' as const,
    defaultValue: 15_000,
  },
  maxConcurrentRequests: {
    key: 'BCRA_MAX_CONCURRENT_REQUESTS' as const,
    defaultValue: 5,
  },
  /** Reintentos *adicionales* tras el primer intento (política prudente ante control por IP del BCRA). */
  maxRetries: {
    key: 'BCRA_MAX_RETRIES' as const,
    defaultValue: 1,
  },
  /** `latest`: mismo techo que `historical`; el default puede ser algo mayor si hace falta tolerar micro-cortes. */
  maxRetriesLatest: {
    key: 'BCRA_MAX_RETRIES_LATEST' as const,
    defaultValue: 2,
  },
} as const;

/**
 * Enfriamiento en memoria tras varios fallos técnicos finales en `latest` (503 agotando reintentos).
 * No usa env: valores fijos KISS; los reintentos sí se gobiernan con `BCRA_MAX_RETRIES_LATEST` / `BCRA_MAX_RETRIES`.
 */
export const bcraLatestPrudentCooldown = {
  failWindowMs: 22_000,
  failThreshold: 3,
  cooldownMs: 4_000,
} as const;

/** Respuesta vacía equivalente a la normalización usada ante 404 en el cliente actual. */
export const BCRA_EMPTY_LATEST_BODY: Readonly<{ results: { periodos: unknown[] } }> = {
  results: { periodos: [] },
};
