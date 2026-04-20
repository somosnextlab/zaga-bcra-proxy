/**
 * Tipos mínimos del payload BCRA (foto actual / histórico).
 * El proxy no valida el negocio del contenido: solo tipa lo necesario para passthrough estable.
 */
export type BcraLatestResponse = Record<string, unknown> & {
  results?: {
    periodos?: unknown[];
  };
};

export type BcraHistoricalResponse = Record<string, unknown> & {
  results?: {
    periodos?: unknown[];
  };
};

export type BcraProxyTechnicalErrorBody = {
  ok: false;
  error_type: 'TECHNICAL';
  retryable: boolean;
  error_code: string;
  message: string;
};
