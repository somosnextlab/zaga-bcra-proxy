import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiParam, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { InternalApiKeyGuard } from '../common/guards/internal-api-key.guard';
import { ParseCuitPipe } from '../common/pipes/parse-cuit.pipe';
import { BcraService } from './bcra.service';

@ApiTags('bcra')
@ApiSecurity('internal-api-key')
@ApiHeader({
  name: 'x-api-key',
  required: true,
  description: 'API key interna compartida (INTERNAL_API_KEY)',
})
@UseGuards(InternalApiKeyGuard)
@Controller('bcra')
export class BcraController {
  constructor(private readonly bcra: BcraService) {}

  @Get('latest/:cuit')
  @ApiOperation({ summary: 'Consulta “latest” en BCRA para un CUIT' })
  @ApiParam({ name: 'cuit', description: 'CUIT (con o sin guiones)' })
  getLatest(@Param('cuit', ParseCuitPipe) cuit: string) {
    return this.bcra.fetchLatest(cuit);
  }

  @Get('historical/:cuit')
  @ApiOperation({ summary: 'Consulta histórico en BCRA para un CUIT' })
  @ApiParam({ name: 'cuit', description: 'CUIT (con o sin guiones)' })
  getHistorical(@Param('cuit', ParseCuitPipe) cuit: string) {
    return this.bcra.fetchHistorical(cuit);
  }
}
