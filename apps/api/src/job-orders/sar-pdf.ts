import {
  SAR_ACKNOWLEDGMENT,
  SAR_SECTIONS,
  sarLabel,
  type SarField,
  type SarFields,
  type SarMaterialSnapshot,
} from '@nexus/shared';
import PDFDocument from 'pdfkit';

interface SarPdfInput {
  number: string;
  jobOrderNumber: string;
  tenantName: string;
  fields: SarFields;
  materials: SarMaterialSnapshot[];
  engineerSignature: Buffer;
  customerSignature: Buffer;
}

const MARGIN = 36;
const PAGE_END = 900;
const WIDTH = 540;
const HEADER = '#164e47';
const INK = '#182624';

export function renderSarPdf(input: SarPdfInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: [612, 936],
      margin: MARGIN,
      info: { Title: input.number },
    });
    const chunks: Buffer[] = [];
    pdf.on('data', (chunk: Buffer) => chunks.push(chunk));
    pdf.on('error', reject);
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    writeReport(pdf, input);
    pdf.end();
  });
}

function writeReport(pdf: PDFKit.PDFDocument, input: SarPdfInput) {
  pdf
    .font('Helvetica-Bold')
    .fontSize(11)
    .fillColor(HEADER)
    .text(input.tenantName);
  pdf.fontSize(20).text('Service Acceptance Report');
  pdf
    .font('Helvetica')
    .fontSize(10)
    .fillColor(INK)
    .text(`${input.number}  |  Job order ${input.jobOrderNumber}`);
  pdf.moveDown();

  function fit(height: number) {
    if (pdf.y + height > PAGE_END) pdf.addPage();
  }

  function heading(label: string) {
    fit(55);
    const y = pdf.y;
    pdf.rect(MARGIN, y, WIDTH, 19).fill(HEADER);
    pdf
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('white')
      .text(label, MARGIN + 6, y + 4, { width: WIDTH - 12 });
    pdf.x = MARGIN;
    pdf.y = y + 25;
  }

  function field(key: SarField) {
    const value = input.fields[key];
    if (!value) return;
    fit(33);
    pdf
      .font('Helvetica-Bold')
      .fontSize(8)
      .fillColor(HEADER)
      .text(sarLabel(key));
    pdf.font('Helvetica').fontSize(10).fillColor(INK).text(value);
    pdf.moveDown(0.25);
  }

  const { Signatories: signatories, ...sections } = SAR_SECTIONS;
  for (const [section, keys] of Object.entries(sections)) {
    if (
      section !== 'Materials and equipment' &&
      !keys.some((key) => input.fields[key])
    )
      continue;
    heading(section);
    for (const key of keys) field(key);
    pdf.moveDown(0.3);
  }

  if (input.materials.length) {
    const columnWidths = [54, 51, 205, 115, 115];
    function measure(values: string[], header = false) {
      pdf
        .font(header ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(8)
        .fillColor(INK);
      return (
        Math.max(
          ...values.map((value, index) =>
            pdf.heightOfString(value, { width: columnWidths[index] - 10 }),
          ),
        ) + 10
      );
    }
    function cells(values: string[], height: number) {
      const y = pdf.y;
      let x = MARGIN;
      for (const [index, value] of values.entries()) {
        const width = columnWidths[index];
        pdf.strokeColor('#a6b6b3').rect(x, y, width, height).stroke();
        pdf.text(value, x + 5, y + 5, { width: width - 10 });
        x += width;
      }
      pdf.x = MARGIN;
      pdf.y = y + height;
    }
    const labels = [
      'Unit',
      'Qty',
      'Material / equipment',
      'Old serial',
      'New serial / reel',
    ];
    fit(100);
    cells(labels, measure(labels, true));
    for (const row of input.materials) {
      const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();
      const description = oneLine(`${row.material.code} ${row.material.name}`);
      const reel = row.reelNumber
        ? `${oneLine(row.reelNumber)}\n${row.startMeter} m to ${row.endMeter} m`
        : '';
      const oldSerial = [row.oldSerial, row.oldMaterial?.code]
        .map((value) => oneLine(value ?? ''))
        .filter(Boolean)
        .join('\n');
      const values = [
        oneLine(row.material.unit),
        String(row.quantity),
        description,
        oldSerial,
        row.newSerial ? oneLine(row.newSerial) : reel,
      ];
      let height = measure(values);
      if (pdf.y + height > PAGE_END) {
        pdf.addPage();
        heading('Materials and equipment (continued)');
        cells(labels, measure(labels, true));
        height = measure(values);
      }
      cells(values, height);
    }
    pdf.moveDown();
  }

  fit(175);
  heading('Signatures');
  pdf.font('Helvetica').fontSize(9).fillColor(INK).text(SAR_ACKNOWLEDGMENT);
  pdf.moveDown();
  const y = pdf.y;
  for (const [index, signature] of [
    input.engineerSignature,
    input.customerSignature,
  ].entries()) {
    const x = MARGIN + index * (WIDTH / 2);
    pdf.image(signature, x, y, { fit: [245, 65], valign: 'center' });
    pdf
      .moveTo(x, y + 66)
      .lineTo(x + 245, y + 66)
      .strokeColor(INK)
      .stroke();
    pdf
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(INK)
      .text(input.fields[signatories[index]], x, y + 71, { width: 245 });
    pdf
      .font('Helvetica')
      .text(
        index === 0
          ? 'Assigned engineer'
          : `Customer · Signed ${input.fields.client_date_signed}`,
        { width: 245 },
      );
  }
}
