import { Module } from '@nestjs/common';
import { InternalApiKeyGuard } from '../common/guards/internal-api-key.guard';
import { ParseCuitPipe } from '../common/pipes/parse-cuit.pipe';
import { BcraController } from './bcra.controller';
import { BcraService } from './bcra.service';

@Module({
  controllers: [BcraController],
  providers: [BcraService, InternalApiKeyGuard, ParseCuitPipe],
})
export class BcraModule {}
