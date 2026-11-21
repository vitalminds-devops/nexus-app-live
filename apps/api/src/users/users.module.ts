import { Module } from '@nestjs/common';
import { SalesSettingsModule } from '../sales-settings/sales-settings.module.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({ imports: [SalesSettingsModule], controllers: [UsersController], providers: [UsersService] })
export class UsersModule {}
