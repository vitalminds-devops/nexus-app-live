import { Module } from '@nestjs/common';
import { RoleRestrictionsController, RoleRestrictionsService } from './role-restrictions.controller.js';

@Module({ controllers: [RoleRestrictionsController], providers: [RoleRestrictionsService] })
export class RoleRestrictionsModule {}
