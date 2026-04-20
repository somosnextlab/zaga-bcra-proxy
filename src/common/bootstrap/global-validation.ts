import { ValidationPipe } from '@nestjs/common';

/** Misma configuración global en `main` y en tests (cheatsheet: whitelist + forbidNonWhitelisted). */
export function createGlobalValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
}
