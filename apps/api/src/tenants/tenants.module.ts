import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { LocationsModule } from '../locations/locations.module.js';
import { TenantsController } from './tenants.controller.js';
import { TenantsService } from './tenants.service.js';

@Module({ imports: [LocationsModule, FilesModule], controllers: [TenantsController], providers: [TenantsService] })
export class TenantsModule {}
