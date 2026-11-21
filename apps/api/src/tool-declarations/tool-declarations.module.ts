import { Module } from '@nestjs/common';
import { FilesModule } from '../files/files.module.js';
import { ToolDeclarationsController } from './tool-declarations.controller.js';
import { ToolDeclarationsService } from './tool-declarations.service.js';

@Module({ imports: [FilesModule], controllers: [ToolDeclarationsController], providers: [ToolDeclarationsService] })
export class ToolDeclarationsModule {}
