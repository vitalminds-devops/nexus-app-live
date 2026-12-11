import { PNG } from 'pngjs';
import { BadRequestException } from '@nestjs/common';
import { renderSarPdf } from './sar-pdf.js';
import { decodeSarSignature } from './sar-signature.js';
import { validateSarFields } from './sar-validation.js';

const repair = {
  description: 'Repair',
  address_from: 'Calapan',
  service_type: 'Fiber X',
  service_activity_status: 'Completed',
  completion_date: '2026-12-10',
  service_provider_type: 'MSP',
  field_engineers_name: 'Teo Crew',
  service_provider_name: 'Field Services',
  location_area: 'Oriental Mindoro',
  assigned_engineer_name: 'Teo Crew',
  client_name: 'Fe Field',
  client_date_signed: '2026-12-10',
  diagnostic_report: 'Low signal',
  details_of_work_done: 'Replaced connector',
};

function png(ink: boolean, width = 32) {
  const image = new PNG({ width, height: 24 });
  image.data.fill(255);
  if (ink) for (let x = 2; x < 16; x++) image.data.fill(0, x * 4, x * 4 + 3);
  return PNG.sync.write(image);
}

const dataUrl = (image: Buffer) =>
  `data:image/png;base64,${image.toString('base64')}`;

describe('signed SAR document', () => {
  it('accepts a complete repair report', () => {
    expect(validateSarFields(repair)).toMatchObject(repair);
  });

  it.each([
    [{ ...repair, diagnostic_report: '' }, 'diagnostic_report'],
    [{ ...repair, description: 'New Installation' }, 'client_port_number'],
    [{ ...repair, completion_date: '2026-02-30' }, 'completion_date'],
    [{ ...repair, service_type: 'unknown' }, 'service_type'],
  ])('identifies the invalid field %j', (fields, field) => {
    expect.assertions(2);
    try {
      validateSarFields(fields);
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toMatchObject({
        fields: { [field]: expect.any(String) },
      });
    }
  });

  it('rejects blank, truncated and oversized signatures', () => {
    expect(() => decodeSarSignature(dataUrl(png(false)))).toThrow();
    expect(() =>
      decodeSarSignature(dataUrl(png(true).subarray(0, 35))),
    ).toThrow();
    expect(() => decodeSarSignature(dataUrl(png(true, 2049)))).toThrow();
    expect(PNG.sync.read(decodeSarSignature(dataUrl(png(true)))).width).toBe(
      32,
    );
  });

  it('rejects PNG signatures with a repeated image header or bytes after the end', () => {
    const image = png(true);
    expect(() =>
      decodeSarSignature(
        dataUrl(Buffer.concat([image.subarray(0, 33), image.subarray(8)])),
      ),
    ).toThrow();
    expect(() =>
      decodeSarSignature(
        dataUrl(Buffer.concat([image, Buffer.from('trailer')])),
      ),
    ).toThrow();
  });

  it('uses folio pages and keeps both images after long notes', async () => {
    const pdf = await renderSarPdf({
      number: 'SAR-20261210-0001',
      jobOrderNumber: 'REP-20261210-0001',
      tenantName: 'Field Services',
      fields: validateSarFields({
        ...repair,
        remarks: 'Additional work detail. '.repeat(350),
      }),
      materials: [],
      engineerSignature: png(true),
      customerSignature: png(true),
    });
    const bytes = pdf.toString('latin1');
    expect(bytes.startsWith('%PDF-')).toBe(true);
    expect(bytes).toContain('/MediaBox [0 0 612 936]');
    expect(bytes.match(/\/Type \/Page\b/g)?.length).toBeGreaterThan(1);
    expect(
      bytes.match(/\/ColorSpace \/DeviceRGB/g)?.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it('keeps a multiline catalog description in one measured material row', async () => {
    const pdf = await renderSarPdf({
      number: 'SAR-20261210-0001',
      jobOrderNumber: 'REP-20261210-0001',
      tenantName: 'Field Services',
      fields: validateSarFields(repair),
      engineerSignature: png(true),
      customerSignature: png(true),
      materials: [
        {
          materialId: 'cable',
          quantity: 1,
          material: {
            id: 'cable',
            code: 'CABLE',
            name: 'Cable\n'.repeat(45),
            unit: 'm',
            kind: 'BULK',
          },
        },
      ],
    });
    const bytes = pdf.toString('latin1');
    expect(bytes.match(/\/Type \/Page\b/g)).toHaveLength(1);
    expect(
      bytes.match(/\/ColorSpace \/DeviceRGB/g)?.length,
    ).toBeGreaterThanOrEqual(2);
  });
});
