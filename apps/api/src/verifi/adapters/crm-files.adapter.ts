import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../auth/auth-user.js';
import { FilesService } from '../../files/files.service.js';
import type { Prisma } from '../../generated/prisma/client.js';
import type { FilesPort, JobFile } from '../ports/files.port.js';

const KIND = { photo: 'VERIFI_PHOTO', thumbnail: 'VERIFI_PHOTO_THUMBNAIL' } as const;

@Injectable()
export class CrmFilesAdapter implements FilesPort {
  constructor(private readonly files: FilesService) {}

  async store(tx: unknown, owner: { tenantId: string; jobId: string }, actorId: string, file: JobFile) {
    // storeBytes only reads the actor's id from the user.
    const actor = { id: actorId } as AuthUser;
    await this.files.storeBytes(tx as Prisma.TransactionClient, actor, { type: 'VERIFI_JOB', id: owner.jobId, tenantId: owner.tenantId }, KIND[file.kind], file.id, file.name, file.bytes);
  }

  discard(tenantId: string, ids: string[]) {
    return this.files.discardUnpublished(tenantId, ids);
  }

  open(jobId: string, fileId: string) {
    return this.files.download('VERIFI_JOB', jobId, fileId);
  }

  async read(jobId: string, fileId: string) {
    const chunks: Buffer[] = [];
    for await (const chunk of (await this.open(jobId, fileId)).getStream()) chunks.push(Buffer.from(chunk as Uint8Array));
    return Buffer.concat(chunks);
  }
}
