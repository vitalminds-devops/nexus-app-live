import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { FilesController } from './files.controller.js';
import { FilesService } from './files.service.js';

@Module({ imports: [CustomersModule], controllers: [FilesController], providers: [FilesService], exports: [FilesService] })
export class FilesModule {}
