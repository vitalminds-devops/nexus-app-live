/// <reference types="multer" />
import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { StorageDisk } from '@nestjs/storage';
import { createHash, randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import type { FileKind, FileOwnerType, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CSV_OR_XLSX, DOCUMENTS, IMAGE_OR_PDF, LOGO_IMAGES, XLSX, sniff } from './sniff.js';

/** 0006: allowed types per kind, detected from the bytes, never from the declared type. Everything else is JPEG, PNG or PDF. */
const ALLOWED: Partial<Record<FileKind, string[]>> = {
  DELIVERY_DOCUMENT: DOCUMENTS, IBAS_EXPORT: CSV_OR_XLSX, REPORT_EXPORT: [XLSX], TENANT_LOGO: LOGO_IMAGES,
  SAR_ENGINEER_SIGNATURE: ['image/png'], SAR_CUSTOMER_SIGNATURE: ['image/png'], SAR_PDF: ['application/pdf'],
  // VeriFi evidence (0013 § 9): the camera's photo and the API's own WebP thumbnail.
  VERIFI_PHOTO: ['image/jpeg', 'image/png', 'image/webp'], VERIFI_PHOTO_THUMBNAIL: ['image/webp'],
};
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_IBAS_UPLOAD_BYTES = 20 * 1024 * 1024;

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
    return this.write(this.prisma, user, owner, kind, randomUUIDv7(), upload!.originalname, upload!.buffer, mimeType);
  }

  /** Callers composing a transaction supply IDs so they can discard only their own unreferenced bytes on failure. */
  async storeBytes(
    db: Pick<Prisma.TransactionClient, 'file'>,
    user: AuthUser,
    owner: FileOwner,
    kind: FileKind,
    id: string,
    name: string,
    bytes: Buffer,
    signal?: AbortSignal,
  ) {
    const allowed = ALLOWED[kind] ?? IMAGE_OR_PDF;
    const mimeType = sniff(bytes, name);
    if (!mimeType || !allowed.includes(mimeType)) throw new BadRequestException('File type not accepted');
    return this.write(db, user, owner, kind, id, name, bytes, mimeType, signal);
  }

  private async write(
    db: Pick<Prisma.TransactionClient, 'file'>,
    user: AuthUser,
    owner: FileOwner,
    kind: FileKind,
    id: string,
    name: string,
    bytes: Buffer,
    mimeType: string,
    signal?: AbortSignal,
  ) {
    const storageKey = `${owner.tenantId}/${id}`;
    // Object first, row second: a failed insert leaves an unreferenced object, never a row without bytes.
    await this.disk.put(storageKey, bytes, { contentType: mimeType, signal });
    return db.file.create({
      data: {
        id,
        tenantId: owner.tenantId,
        ownerType: owner.type,
        ownerId: owner.id,
        kind,
        originalName: name.slice(0, 255),
        mimeType,
        sizeBytes: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        storageKey,
        createdById: user.id,
        updatedById: user.id,
      },
      select: PUBLIC_FIELDS,
    });
  }

  async discardUnpublished(tenantId: string, ids: string[], signal?: AbortSignal) {
    if (!ids.length) return;
    const saved = await this.prisma.file.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true } });
    const keys = ids.filter((id) => !saved.some((row) => row.id === id)).map((id) => `${tenantId}/${id}`);
    if (keys.length) await this.disk.delete(keys, { signal });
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
  async remove(user: AuthUser, ownerType: FileOwnerType, ownerId: string, id: string, db: Pick<Prisma.TransactionClient, 'file'> = this.prisma) {
    await this.find(ownerType, ownerId, id, db);
    await db.file.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id } });
  }

  /** KYC kinds of `kinds` the customer has no live file for. */
  async missingKyc(customerId: string, kinds: readonly FileKind[], db: Prisma.TransactionClient = this.prisma): Promise<FileKind[]> {
    if (!kinds.length) return [];
    const present = await db.file.findMany({
      where: { ownerType: 'CUSTOMER_KYC', ownerId: customerId, kind: { in: [...kinds] }, deletedAt: null },
      select: { kind: true },
      distinct: ['kind'],
    });
    return kinds.filter((k) => !present.some((p) => p.kind === k));
  }

  private async find(ownerType: FileOwnerType, ownerId: string, id: string, db: Pick<Prisma.TransactionClient, 'file'> = this.prisma) {
    const file = await db.file.findFirst({ where: { id, ownerType, ownerId, deletedAt: null } });
    if (!file) throw new NotFoundException();
    return file;
  }
}
