import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { createGlobalValidationPipe } from '../src/common/bootstrap/global-validation';
import { setBcraE2eProcessEnv } from './set-bcra-e2e-env';

/** CUIT válido (checksum correcto) para pruebas de validación de entrada. */
const VALID_CUIT = '20000000001';
const INVALID_CUIT = '12345678901';

describe('zaga-bcra-proxy (e2e)', () => {
  let app: INestApplication;
  const apiKey = 'test-internal-key';

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = apiKey;
    setBcraE2eProcessEnv({ timeoutMs: '5000', maxRetries: '2' });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createGlobalValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(res.body).toEqual({ ok: true, service: 'zaga-bcra-proxy' });
  });

  it('GET /bcra/latest/:cuit rechaza CUIT inválido', async () => {
    const res = await request(app.getHttpServer())
      .get(`/bcra/latest/${INVALID_CUIT}`)
      .set('x-api-key', apiKey)
      .expect(400);

    expect(res.body).toMatchObject({
      error_code: 'INVALID_CUIT',
      ok: false,
      retryable: false,
    });
  });

  it('GET /bcra/latest/:cuit éxito (passthrough JSON)', async () => {
    const payload = { results: { periodos: [{ id: 'x' }] } };

    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    const res = await request(app.getHttpServer())
      .get(`/bcra/latest/${VALID_CUIT}`)
      .set('x-api-key', apiKey)
      .expect(200);

    expect(res.body).toEqual(payload);
    expect(fetchMock).toHaveBeenCalled();
    fetchMock.mockRestore();
  });

  it('GET /bcra/historical/:cuit éxito (passthrough JSON)', async () => {
    const payload = { results: { periodos: [{ id: 'h' }] } };

    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(JSON.stringify(payload), { status: 200 }));

    const res = await request(app.getHttpServer())
      .get(`/bcra/historical/${VALID_CUIT}`)
      .set('x-api-key', apiKey)
      .expect(200);

    expect(res.body).toEqual(payload);
    fetchMock.mockRestore();
  });

  it('GET /bcra/latest/:cuit mapea 404 de BCRA a { results: { periodos: [] } }', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('', { status: 404 }));

    const res = await request(app.getHttpServer())
      .get(`/bcra/latest/${VALID_CUIT}`)
      .set('x-api-key', apiKey)
      .expect(200);

    expect(res.body).toEqual({ results: { periodos: [] } });
    fetchMock.mockRestore();
  });

  it('GET /bcra/latest/:cuit error técnico retryable (503 tras agotar reintentos en 500)', async () => {
    const fetchMock = jest
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('upstream', { status: 500 })));

    const res = await request(app.getHttpServer())
      .get(`/bcra/latest/${VALID_CUIT}`)
      .set('x-api-key', apiKey)
      .expect(503);

    expect(res.body).toMatchObject({
      ok: false,
      error_type: 'TECHNICAL',
      retryable: true,
      error_code: 'BCRA_UNAVAILABLE',
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    fetchMock.mockRestore();
  }, 30_000);
});

describe('zaga-bcra-proxy (e2e) — timeout', () => {
  let app: INestApplication;
  const apiKey = 'test-internal-key-timeout';

  beforeAll(async () => {
    process.env.INTERNAL_API_KEY = apiKey;
    setBcraE2eProcessEnv({ timeoutMs: '50', maxRetries: '0' });

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(createGlobalValidationPipe());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /bcra/latest/:cuit timeout (AbortError) -> 503 retryable', async () => {
    const fetchMock = jest.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      const signal = init?.signal;
      return new Promise<Response>((_resolve, reject) => {
        const onAbort = (): void => {
          const err = new Error('The operation was aborted');
          err.name = 'AbortError';
          reject(err);
        };
        if (signal) {
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener('abort', onAbort, { once: true });
        }
      });
    });

    const res = await request(app.getHttpServer())
      .get(`/bcra/latest/${VALID_CUIT}`)
      .set('x-api-key', apiKey)
      .expect(503);

    expect(res.body).toMatchObject({
      ok: false,
      retryable: true,
      error_code: 'BCRA_UNAVAILABLE',
    });

    fetchMock.mockRestore();
  }, 30_000);
});
