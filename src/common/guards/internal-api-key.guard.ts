import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

@Injectable()
export class InternalApiKeyGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const expected = this.config.get<string>('INTERNAL_API_KEY');
    if (!expected) {
      throw new UnauthorizedException({
        ok: false,
        error_type: 'TECHNICAL',
        retryable: false,
        error_code: 'MISSING_INTERNAL_API_KEY_CONFIG',
        message: 'INTERNAL_API_KEY no está configurada en el proxy',
      });
    }

    const headerValue = request.header('x-api-key');
    if (headerValue !== expected) {
      throw new UnauthorizedException({
        ok: false,
        error_type: 'TECHNICAL',
        retryable: false,
        error_code: 'INVALID_API_KEY',
        message: 'API key inválida',
      });
    }

    return true;
  }
}
