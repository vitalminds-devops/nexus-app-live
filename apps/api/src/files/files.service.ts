/// <reference types="multer" />
import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { createHash, randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import type { FileKind, FileOwnerType } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CSV_ONLY, DOCUMENTS, IMAGE_OR_PDF, LOGO_IMAGES, XLSX, sniff } from './sniff.js';

/** 0006: allowed types per kind, detected from the bytes, never from the declared type. Everything else is JPEG, PNG or PDF. */
const ALLOWED: Partial<Record<FileKind, string[]>> = { DELIVERY_DOCUMENT: DOCUMENTS, IBAS_EXPORT: CSV_ONLY, REPORT_EXPORT: [XLSX], TENANT_LOGO: LOGO_IMAGES };
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const PUBLIC_FIELDS = { id: true, kind: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true, createdById: true } as const;

/** The record a file hangs off. Callers check the user may see/update it before calling in here. */
export interface FileOwner {
  type: FileOwnerType;
  id: string;
  tenantId: string;
}

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disk: StorageDisk,
  ) {}

  /** The sniffed type of an acceptable upload; throws otherwise. Callers storing several files check them all first. */
  check(upload: Express.Multer.File | undefined, kind?: FileKind): string {
    if (!upload?.size) throw new BadRequestException('A non-empty file is required');
    const allowed = (kind && ALLOWED[kind]) ?? IMAGE_OR_PDF;
    const mimeType = sniff(upload.buffer, upload.originalname);
    if (!mimeType || !allowed.includes(mimeType)) {
      const message = allowed === IMAGE_OR_PDF ? 'Only JPEG, PNG or PDF files are accepted' : allowed === LOGO_IMAGES ? 'Only PNG or JPEG images are accepted' : 'File type not accepted';
      throw new BadRequestException(message);
    }
    return mimeType;
  }

  async store(user: AuthUser, owner: FileOwner, kind: FileKind, upload: Express.Multer.File | undefined) {
    const mimeType = this.check(upload, kind);
    upload = upload!;

    const id = randomUUIDv7();
    const storageKey = `${owner.tenantId}/${id}`;
    // Object first, row second: a failed insert leaves an unreferenced object, never a row without bytes.
    await this.disk.put(storageKey, upload.buffer, { contentType: mimeType });
    return this.prisma.file.create({
      data: {
        id,
        tenantId: owner.tenantId,
        ownerType: owner.type,
        ownerId: owner.id,
        kind,
        originalName: upload.originalname.slice(0, 255),
        mimeType,
        sizeBytes: upload.size,
        sha256: createHash('sha256').update(upload.buffer).digest('hex'),
        storageKey,
        createdById: user.id,
        updatedById: user.id,
      },
      select: PUBLIC_FIELDS,
    });
  }

  list(ownerType: FileOwnerType, ownerId: string) {
    return this.prisma.file.findMany({ where: { ownerType, ownerId, deletedAt: null }, orderBy: { id: 'asc' }, select: PUBLIC_FIELDS });
  }

  async download(ownerType: FileOwnerType, ownerId: string, id: string) {
    const file = await this.find(ownerType, ownerId, id);
    const { body } = await this.disk.get(file.storageKey);
    const inline = file.mimeType.startsWith('image/') || file.mimeType === 'application/pdf';
    return new StreamableFile(body, {
      type: file.mimeType,
      length: file.sizeBytes,
      disposition: `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    });
  }

  /** Soft delete only. The object stays until a retention purge (Q0006-1: purge nothing yet). */
  async remove(user: AuthUser, ownerType: FileOwnerType, ownerId: string, id: string) {
    await this.find(ownerType, ownerId, id);
    await this.prisma.file.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id } });
  }

  /** KYC kinds of `kinds` the customer has no live file for. */
  async missingKyc(customerId: string, kinds: readonly FileKind[]): Promise<FileKind[]> {
    if (!kinds.length) return [];
    const present = await this.prisma.file.findMany({
      where: { ownerType: 'CUSTOMER_KYC', ownerId: customerId, kind: { in: [...kinds] }, deletedAt: null },
      select: { kind: true },
      distinct: ['kind'],
    });
    return kinds.filter((k) => !present.some((p) => p.kind === k));
  }

  private async find(ownerType: FileOwnerType, ownerId: string, id: string) {
    const file = await this.prisma.file.findFirst({ where: { id, ownerType, ownerId, deletedAt: null } });
    if (!file) throw new NotFoundException();
    return file;
  }
}
