import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isValidCuitChecksum, normalizeCuitInput } from '../utils/cuit';

@Injectable()
export class ParseCuitPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    const normalized = normalizeCuitInput(value);
    if (!isValidCuitChecksum(normalized)) {
      throw new BadRequestException({
        ok: false,
        error_type: 'TECHNICAL',
        retryable: false,
        error_code: 'INVALID_CUIT',
        message: 'CUIT inválido',
      });
    }
    return normalized;
  }
}
