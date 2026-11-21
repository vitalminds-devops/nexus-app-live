import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { CollectionsController } from './collections.controller.js';
import { CollectionsService } from './collections.service.js';

@Module({ imports: [FilesModule], controllers: [CollectionsController], providers: [CollectionsService] })
export class CollectionsModule {}
