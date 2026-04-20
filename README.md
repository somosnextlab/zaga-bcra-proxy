# zaga-bcra-proxy

Servicio HTTP **stateless** y **mínimo** (NestJS) que actúa como **adapter técnico** entre el backend principal de ZAGA y la API pública del BCRA.

## Qué hace

- Expone `GET /bcra/latest/:cuit` y `GET /bcra/historical/:cuit` que consultan BCRA con:
  - **timeout** configurable
  - **reintentos** con backoff + jitter ante fallas típicamente transitorias (red, `5xx`, `429`, `408`)
  - **cola de concurrencia** para limitar requests salientes simultáneas
- Devuelve el **JSON de BCRA en passthrough** cuando la respuesta es `200` (misma forma que esperaría el backend si llamara directo a BCRA).
- Ante **`404` upstream** devuelve **`200`** con `{ "results": { "periodos": [] } }` para mantener compatibilidad con el contrato actual del cliente interno (el backend principal sigue clasificando negocio, p.ej. `BCRA_NO_DATA`).
- Ante fallas **técnicas** aguas arriba (p.ej. agotar reintentos por `5xx`, timeouts, errores de red) responde **`503`** con cuerpo consistente (`BCRA_UNAVAILABLE`, `retryable: true`).
- Logging con **CUIT enmascarado** (nunca loguea el CUIT completo).
- Protege rutas `/bcra/*` con header **`x-api-key`** (variable `INTERNAL_API_KEY`).
- Expone `GET /health` sin API key (útil para orquestadores / healthchecks).

## Qué no hace (explícito)

- No calcula **ZCORE** ni ningún score.
- No persiste en **base de datos**.
- No toca dominios de negocio (`users`, `prequals`, `cases`, `loans`, etc.).
- No integra **n8n**.
- No clasifica outcomes de producto: **no** etiqueta `BCRA_NO_DATA` como regla de negocio; solo devuelve datos o errores técnicos.

## Requisitos

- Node.js **20+** (recomendado **22**; el `Dockerfile` usa **22-alpine**).

## Variables de entorno

Ver `.env.example`. Mínimas:

| Variable | Uso |
|----------|-----|
| `PORT` | Puerto HTTP del servicio |
| `INTERNAL_API_KEY` | API key compartida con el backend principal |
| `BCRA_API_LATEST_URL` | Base URL del endpoint “latest” **sin** el CUIT final |
| `BCRA_API_HISTORICAL_URL` | Base URL del endpoint histórico **sin** el CUIT final |
| `BCRA_API_TIMEOUT_MS` | Timeout por intento |
| `BCRA_MAX_CONCURRENT_REQUESTS` | Concurrencia máxima saliente hacia BCRA |
| `BCRA_MAX_RETRIES` | Reintentos **adicionales** para **historical** (intentos = `1 + BCRA_MAX_RETRIES`) |
| `BCRA_MAX_RETRIES_LATEST` | Reintentos **adicionales** solo para **latest** (default mayor en código; ver `bcraEnv`) |
| `LOG_LEVEL` | `error` \| `warn` \| `log` \| `debug` \| `verbose` |

## Cómo correrlo local

```bash
cp .env.example .env
# editar INTERNAL_API_KEY y URLs si aplica

npm install
npm run start:dev
```

Swagger (`/api/docs`) solo se habilita si **`NODE_ENV` ≠ `production`** (buena práctica operativa).

## Endpoints

- `GET /health`
- `GET /bcra/latest/:cuit` (requiere `x-api-key`)
- `GET /bcra/historical/:cuit` (requiere `x-api-key`)

## Ejemplos

### Request (latest)

```bash
curl -sS ^
  -H "x-api-key: %INTERNAL_API_KEY%" ^
  http://localhost:3000/bcra/latest/20-00000000-1
```

> El CUIT puede enviarse con o sin guiones; el proxy normaliza a dígitos y valida el dígito verificador.

### Respuesta exitosa (passthrough)

La respuesta es el JSON devuelto por BCRA (ejemplo ilustrativo):

```json
{
  "status": 200,
  "results": {
    "periodos": []
  }
}
```

### Respuesta técnica retryable (ejemplo)

```json
{
  "ok": false,
  "error_type": "TECHNICAL",
  "retryable": true,
  "error_code": "BCRA_UNAVAILABLE",
  "message": "Error consultando BCRA"
}
```

## Docker

### Build imagen

```bash
docker build -t zaga-bcra-proxy:local .
```

### Run

```bash
docker run --rm -p 3000:3000 --env-file .env zaga-bcra-proxy:local
```

### Compose (mínimo)

```bash
docker compose up --build
```

## Tests

```bash
npm run test:e2e
```

## Rollback / reversibilidad

El backend principal puede volver a apuntar directamente a BCRA ajustando sus URLs (`BCRA_API_LATEST_URL` / `BCRA_API_HISTORICAL_URL` internas) y omitiendo el header `x-api-key` si ya no hay proxy intermedio.
