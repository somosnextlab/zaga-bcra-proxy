import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { config as loadEnv } from 'dotenv';
import { AppModule } from './app.module';
import { createGlobalValidationPipe } from './common/bootstrap/global-validation';

loadEnv({ path: ['.env.local', '.env'] });

function resolveLogLevels(
  logLevel: string | undefined,
): ('error' | 'warn' | 'log' | 'debug' | 'verbose')[] {
  const normalized = (logLevel ?? 'log').toLowerCase();
  if (normalized === 'debug' || normalized === 'verbose') {
    return ['error', 'warn', 'log', 'debug', 'verbose'];
  }
  if (normalized === 'warn') {
    return ['error', 'warn'];
  }
  if (normalized === 'error') {
    return ['error'];
  }
  return ['error', 'warn', 'log'];
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, {
    logger: resolveLogLevels(process.env.LOG_LEVEL),
  });

  const config = app.get(ConfigService);
  const parsedPort = Number.parseInt(String(config.get('PORT', '3000')), 10);
  const port = Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : 3000;

  app.useGlobalPipes(createGlobalValidationPipe());

  if (process.env.NODE_ENV !== 'production') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('zaga-bcra-proxy')
      .setDescription('Adapter técnico HTTP hacia la API pública BCRA (latest / historical).')
      .setVersion('0.1.0')
      .addApiKey({ type: 'apiKey', name: 'x-api-key', in: 'header' }, 'internal-api-key')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('api/docs', app, document);
  }

  await app.listen(port);
}

void bootstrap();
