import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import type { AuthUser } from '../auth/auth-user.js';
import { CurrentUser, Permission } from '../auth/decorators.js';
import { BoardQuery, CreateCrewDto, DispatchSummaryQuery, ListCrewsQuery, SequenceDto, UpdateCrewDto, UpdateDispatchRowDto } from './dispatch.dto.js';
import { DispatchService } from './dispatch.service.js';

// Dispatching itself is the FOR_DISPATCH → DISPATCHED transition (job-orders); this is crews and the board.
@Controller()
export class DispatchController {
  constructor(private readonly dispatch: DispatchService) {}

  @Permission('DISPATCH', 'R')
  @Get('crews')
  listCrews(@CurrentUser() user: AuthUser, @Query() q: ListCrewsQuery) {
    return this.dispatch.listCrews(user, q.includeInactive);
  }

  @Permission('DISPATCH', 'C')
  @Post('crews')
  createCrew(@CurrentUser() user: AuthUser, @Body() dto: CreateCrewDto) {
    return this.dispatch.createCrew(user, dto);
  }

  @Permission('DISPATCH', 'U')
  @Patch('crews/:id')
  updateCrew(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateCrewDto) {
    return this.dispatch.updateCrew(user, id, dto);
  }

  @Permission('DISPATCH', 'R')
  @Get('dispatches')
  board(@CurrentUser() user: AuthUser, @Query() q: BoardQuery) {
    return this.dispatch.board(user, q);
  }

  @Permission('DISPATCH', 'R')
  @Get('dispatches/summary')
  summary(@CurrentUser() user: AuthUser, @Query() q: DispatchSummaryQuery) {
    return this.dispatch.summary(user, q);
  }

  @Permission('DISPATCH', 'U')
  @Put('dispatches/sequence')
  setSequence(@CurrentUser() user: AuthUser, @Body() dto: SequenceDto) {
    return this.dispatch.setSequence(user, dto);
  }

  @Permission('DISPATCH', 'U')
  @Patch('dispatches/:id')
  updateRow(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateDispatchRowDto) {
    return this.dispatch.updateRow(user, id, dto);
  }

  @Permission('TECHNICIAN_PORTAL', 'R')
  @Get('technician/today')
  today(@CurrentUser() user: AuthUser) {
    return this.dispatch.today(user);
  }
}
