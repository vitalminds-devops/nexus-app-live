import { BadRequestException } from '@nestjs/common';
import type {
  SarMaterialInput,
  SarMaterialOption,
  SarMaterialSnapshot,
} from '@nexus/shared';
import type { JobOrderType, Prisma } from '../generated/prisma/client.js';

export const SAR_MATERIAL_SELECT = {
  id: true,
  code: true,
  description: true,
  kind: true,
  unit: { select: { name: true } },
} as const;
type CatalogRow = Prisma.MaterialGetPayload<{
  select: typeof SAR_MATERIAL_SELECT;
}>;

export function sarMaterialOption(
  row: CatalogRow,
  previous?: ReadonlyMap<string, SarMaterialOption>,
): SarMaterialOption {
  return (
    previous?.get(row.id) ?? {
      id: row.id,
      code: row.code,
      name: row.description,
      unit: row.unit.name,
      kind: row.kind,
    }
  );
}

export function previousSarCatalog(rows: SarMaterialSnapshot[]) {
  const options = new Map<string, SarMaterialOption>();
  for (const row of rows) {
    options.set(row.material.id, row.material);
    if (row.oldMaterial) options.set(row.oldMaterial.id, row.oldMaterial);
  }
  return options;
}

export async function resolveSarMaterials(
  tx: Prisma.TransactionClient,
  tenantId: string,
  jobType: JobOrderType,
  input: SarMaterialInput[],
  previous: SarMaterialSnapshot[],
): Promise<SarMaterialSnapshot[]> {
  const ids = input.flatMap(({ materialId, oldMaterialId }) =>
    oldMaterialId ? [materialId, oldMaterialId] : [materialId],
  );
  const priorCatalog = previousSarCatalog(previous);
  const catalog = await tx.material.findMany({
    where: {
      tenantId,
      id: { in: ids },
      OR: [{ isActive: true }, { id: { in: [...priorCatalog.keys()] } }],
    },
    select: SAR_MATERIAL_SELECT,
  });
  const options = new Map(
    catalog.map((row) => [row.id, sarMaterialOption(row, priorCatalog)]),
  );
  const seenMaterials = new Set<string>();
  const seenSerials = new Set<string>();
  let modems = 0;
  const snapshots: SarMaterialSnapshot[] = [];
  for (const [index, row] of input.entries()) {
    const fail = (message: string): never => {
      throw new BadRequestException(`Material ${index + 1}: ${message}`);
    };
    const material =
      options.get(row.materialId) ??
      fail('Choose a material from this tenant.');
    const newSerial = row.newSerial?.trim();
    const oldSerial = row.oldSerial?.trim();
    const oldMaterialId = row.oldMaterialId ?? undefined;
    const reelNumber = row.reelNumber?.trim();
    const startMeter = row.startMeter ?? undefined;
    const endMeter = row.endMeter ?? undefined;
    const hasReel =
      !!reelNumber || startMeter !== undefined || endMeter !== undefined;
    const hasSerial = !!(newSerial || oldSerial || oldMaterialId || row.modem);
    const snapshot: SarMaterialSnapshot = {
      materialId: material.id,
      quantity: row.quantity,
      material,
    };

    if (material.kind === 'SERIALIZED') {
      if (typeof row.modem !== 'boolean')
        fail('Choose Modem or Other serialized equipment.');
      if (hasReel || row.quantity !== 1 || !newSerial)
        fail('A serialized item needs one new serial and a quantity of 1.');
      const serial = await tx.serial.findFirst({
        where: { tenantId, materialId: material.id, serialNo: newSerial, deletedAt: null },
        select: { id: true, serialNo: true },
      });
      if (!serial || seenSerials.has(serial.id))
        throw new BadRequestException(
          `Material ${index + 1}: The new serial is unknown or already listed.`,
        );
      seenSerials.add(serial.id);
      snapshot.newSerial = serial.serialNo;
      if (row.modem) {
        if (++modems > 2) fail('A SAR can record up to two modems.');
        snapshot.modem = true;
        const needsOld = ['REPAIR', 'SITE_TRANSFER', 'RELOCATION'].some(
          (type) => type === jobType,
        );
        const allowsOld =
          needsOld ||
          ['VISIT', 'REWIRING', 'IPTV'].some((type) => type === jobType);
        if (needsOld && (!oldMaterialId || !oldSerial))
          fail('Enter the old modem material and serial.');
        if (
          (oldMaterialId || oldSerial) &&
          (!allowsOld || !oldMaterialId || !oldSerial)
        )
          fail(
            'The old modem material and serial must be provided together for an eligible job type.',
          );
      } else if (oldMaterialId || oldSerial)
        fail('Select Modem to record a replacement serial.');

      if (oldSerial && oldMaterialId) {
        const oldMaterial =
          options.get(oldMaterialId) ??
          fail('Choose an old modem material from this tenant.');
        const old = await tx.serial.findFirst({
          where: {
            tenantId,
            materialId: oldMaterial.id,
            serialNo: oldSerial,
            deletedAt: null,
          },
          select: { id: true, serialNo: true },
        });
        if (!old || old.id === serial.id)
          throw new BadRequestException(
            `Material ${index + 1}: The old serial must match the old material and differ from the new serial.`,
          );
        snapshot.oldMaterialId = oldMaterial.id;
        snapshot.oldMaterial = oldMaterial;
        snapshot.oldSerial = old.serialNo;
      }
    } else {
      if (hasSerial || seenMaterials.has(material.id))
        fail('List each counted material once, without serial details.');
      seenMaterials.add(material.id);
      if (material.kind === 'REEL') {
        if (
          !reelNumber ||
          startMeter === undefined ||
          endMeter === undefined ||
          startMeter <= endMeter ||
          Math.round(startMeter * 100) - Math.round(endMeter * 100) !==
            Math.round(row.quantity * 100)
        ) {
          fail(
            'Enter a reel number and start and end meters whose difference matches the quantity.',
          );
        }
        const reel = await tx.reel.findFirst({
          where: {
            tenantId,
            materialId: material.id,
            reelNo: reelNumber,
            deletedAt: null,
          },
          select: { reelNo: true },
        });
        snapshot.reelNumber = (
          reel ?? fail('The reel does not match the material.')
        ).reelNo;
        snapshot.startMeter = startMeter;
        snapshot.endMeter = endMeter;
      } else if (hasReel) fail('Reel details require a cable material.');
    }
    snapshots.push(snapshot);
  }
  return snapshots;
}
