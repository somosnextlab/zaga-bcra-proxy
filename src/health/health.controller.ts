import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';

@ApiTags('health')
@Controller('health')
export class HealthController {
  @Get()
  @ApiOperation({ summary: 'Healthcheck operativo del servicio' })
  getHealth(): { ok: true; service: string } {
    return { ok: true, service: 'zaga-bcra-proxy' };
  }
}
