/// <reference types="multer" />
import { BadRequestException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { detectContentType, StorageDisk } from '@nestjs/storage';
import type { KycKind } from '@nexus/shared';
import { createHash, randomUUIDv7 } from 'node:crypto';
import type { AuthUser } from '../auth/auth-user.js';
import { CustomersService } from '../customers/customers.service.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** 0006: KYC files are JPEG, PNG or PDF, detected from the bytes, never from the name or the declared type. */
const KYC_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

const PUBLIC_FIELDS = { id: true, kind: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true, createdById: true } as const;

@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly disk: StorageDisk,
    private readonly customers: CustomersService,
  ) {}

  async uploadKyc(user: AuthUser, customerId: string, kind: KycKind, upload: Express.Multer.File | undefined) {
    if (!upload?.size) throw new BadRequestException('A non-empty file is required');
    // Throws 404 unless the caller may see this customer (tenant + own scope).
    const customer = await this.customers.get(user, customerId);
    const mimeType = detectContentType(upload.buffer);
    if (!mimeType || !KYC_TYPES.includes(mimeType)) throw new BadRequestException('Only JPEG, PNG or PDF files are accepted');

    const id = randomUUIDv7();
    const storageKey = `${customer.tenantId}/${id}`;
    // Object first, row second: a failed insert leaves an unreferenced object, never a row without bytes.
    await this.disk.put(storageKey, upload.buffer, { contentType: mimeType });
    return this.prisma.file.create({
      data: {
        id,
        tenantId: customer.tenantId,
        ownerType: 'CUSTOMER_KYC',
        ownerId: customer.id,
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

  async listKyc(user: AuthUser, customerId: string) {
    await this.customers.get(user, customerId);
    return this.prisma.file.findMany({
      where: { ownerType: 'CUSTOMER_KYC', ownerId: customerId, deletedAt: null },
      orderBy: { id: 'asc' },
      select: PUBLIC_FIELDS,
    });
  }

  async download(user: AuthUser, id: string) {
    const file = await this.find(user, id);
    const { body } = await this.disk.get(file.storageKey);
    const inline = file.mimeType.startsWith('image/') || file.mimeType === 'application/pdf';
    return new StreamableFile(body, {
      type: file.mimeType,
      length: file.sizeBytes,
      disposition: `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
    });
  }

  /** Soft delete only. The object stays until a retention purge (Q0006-1: purge nothing yet). */
  async remove(user: AuthUser, id: string) {
    await this.find(user, id);
    await this.prisma.file.update({ where: { id }, data: { deletedAt: new Date(), updatedById: user.id } });
  }

  /** KYC kinds of `kinds` the customer has no live file for. */
  async missingKyc(customerId: string, kinds: readonly KycKind[]): Promise<KycKind[]> {
    if (!kinds.length) return [];
    const present = await this.prisma.file.findMany({
      where: { ownerType: 'CUSTOMER_KYC', ownerId: customerId, kind: { in: [...kinds] }, deletedAt: null },
      select: { kind: true },
      distinct: ['kind'],
    });
    return kinds.filter((k) => !present.some((p) => p.kind === k));
  }

  /** The file, if the caller may see its owner record. Every owner type is CUSTOMER_KYC for now. */
  private async find(user: AuthUser, id: string) {
    const file = await this.prisma.file.findFirst({ where: { id, deletedAt: null } });
    if (!file) throw new NotFoundException();
    await this.customers.get(user, file.ownerId);
    return file;
  }
}
