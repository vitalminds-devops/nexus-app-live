import { Module } from '@nestjs/common';
import { VerifiAccessModule } from '../access/verifi-access.module.js';
import { VerifiJobsModule } from '../jobs/jobs.module.js';
import { VerifiConfigModule } from '../verifi-config.module.js';
import { PhotosController } from './photos.controller.js';
import { PhotosRepository } from './photos.repository.js';
import { PhotosService } from './photos.service.js';

@Module({
  imports: [VerifiAccessModule, VerifiConfigModule, VerifiJobsModule],
  controllers: [PhotosController],
  providers: [PhotosRepository, PhotosService],
  exports: [PhotosService],
})
export class VerifiPhotosModule {}
