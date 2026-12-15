import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StandardSchemaValidationPipe,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { Permission } from '../../auth/decorators.js';
import { CurrentVerifiUser } from '../access/current-verifi-user.decorator.js';
import { VerifiAuthGuard } from '../access/verifi-auth.guard.js';
import type { VerifiUser } from '../ports/current-user.port.js';
import { NoStoreInterceptor } from '../shared/no-store.interceptor.js';
import { VerifiExceptionFilter } from '../shared/verifi-exception.filter.js';
import { activationBody, listJobsQuery, scenariosBody, type ActivationBody, type ListJobsQuery, type ScenariosBody } from './jobs.dto.js';
import { JobsService } from './jobs.service.js';

const validate = [new StandardSchemaValidationPipe()];

@Controller('verifi/jobs')
@UseGuards(VerifiAuthGuard)
@UseFilters(VerifiExceptionFilter)
@UseInterceptors(NoStoreInterceptor)
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Permission('VERIFI', 'R')
  @Get()
  list(@CurrentVerifiUser() user: VerifiUser, @Query({ schema: listJobsQuery, pipes: validate }) q: ListJobsQuery) {
    return this.jobs.list(user, q);
  }

  @Permission('VERIFI', 'R')
  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.jobs.get(id, user);
  }

  @Permission('VERIFI', 'U')
  @Post(':id/start')
  @HttpCode(200)
  start(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.jobs.start(id, user);
  }

  @Permission('VERIFI', 'U')
  @Post(':id/submit')
  @HttpCode(200)
  submit(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser) {
    return this.jobs.submit(id, user);
  }

  @Permission('VERIFI', 'U')
  @Put(':id/scenarios')
  scenarios(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser, @Body({ schema: scenariosBody, pipes: validate }) body: ScenariosBody) {
    return this.jobs.updateScenarios(id, user, body);
  }

  @Permission('VERIFI', 'U')
  @Put(':id/activation')
  activation(@Param('id', ParseUUIDPipe) id: string, @CurrentVerifiUser() user: VerifiUser, @Body({ schema: activationBody, pipes: validate }) body: ActivationBody) {
    return this.jobs.saveActivation(id, user, body);
  }
}
