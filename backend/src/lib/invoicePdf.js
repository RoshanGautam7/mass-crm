const path = require('path');
const PDFDocument = require('pdfkit');

// The freight invoice as a PDF, laid out like the company's own Excel invoice:
// logo top right, company block, two columns of details, a boxed table, the total with the amount in words,
// remarks, and the signature line with the company seal at the bottom left. Returns a Buffer.

const ASSETS = path.join(__dirname, '..', '..', 'assets');
const LOGO = path.join(ASSETS, 'mass-group-logo.jpg');
const GLOBE = path.join(ASSETS, 'mass-nepal-logistics-globe.jpg');

const money = (n) => Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function buildInvoicePdf(model) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 28, info: { Title: `Freight invoice ${model.invoiceNo ?? ''}`, Author: model.company.name } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 28;
    const right = doc.page.width - 28;
    const width = right - left;
    const bottomLimit = doc.page.height - 28;

    doc.lineWidth(1.4);
    doc.rect(left, 28, width, bottomLimit - 28).stroke(); // the outer frame

    // ---- Header ----
    try { doc.image(LOGO, right - 118, 36, { fit: [108, 62] }); } catch { /* the logo file is optional */ }
    doc.font('Helvetica-Bold').fontSize(15).text('FREIGHT INVOICE', left, 40, { width, align: 'center' });
    doc.fontSize(15).text(String(model.company.name).toUpperCase(), left, 60, { width, align: 'center' });
    doc.font('Helvetica').fontSize(8.5);
    const contact = [model.company.address, model.company.phone && `Phone No: ${model.company.phone}`].filter(Boolean).join(', ');
    let y = 82;
    if (contact) { doc.text(contact, left + 10, y, { width: width - 20, align: 'center' }); y += 12; }
    if (model.company.email) { doc.text(`E-Mail: ${model.company.email}`, left + 10, y, { width: width - 20, align: 'center' }); y += 12; }

    // PAN number, one box per digit.
    const pan = String(model.company.pan || '').replace(/\s+/g, '');
    y += 4;
    if (pan) {
      doc.font('Helvetica-Bold').fontSize(9).text('PAN No.:', left + 10, y + 5);
      const box = 17;
      doc.lineWidth(0.8);
      [...pan].forEach((digit, i) => {
        const x = left + 62 + i * box;
        doc.rect(x, y, box, box + 2).stroke();
        doc.font('Helvetica-Bold').fontSize(10).text(digit, x, y + 5, { width: box, align: 'center' });
      });
      y += box + 10;
    } else {
      y += 6;
    }

    // ---- Details, two columns ----
    doc.lineWidth(1.2).moveTo(left, y).lineTo(right, y).stroke();
    const rows = [
      ['Invoice No', model.invoiceNo == null ? '' : model.invoiceNo, 'Customer Name', model.customer.name],
      ['Invoice Date', model.invoiceDate, 'VAT/PAN No', model.customer.pan],
      ['Invoice Miti', model.invoiceMiti, 'Phone No', model.customer.phone],
      ['Transaction Date', model.transactionDate, 'Address', model.customer.address],
      ['Job No', model.jobNo, 'MOP', model.mop],
      ['B/L AWB No', model.blAwbNo, 'QTY/Commodity', model.commodity],
      ['L/C/TT No', model.lcTtNo, 'Shipment Mode', model.shipmentMode],
      ['', '', 'Print Date & Time', model.printedText || ''],
    ];
    const midX = left + width * 0.42;
    const labelW = 78;
    y += 6;
    rows.forEach(([l1, v1, l2, v2]) => {
      doc.fontSize(9);
      doc.font('Helvetica-Bold').text(l1 ? `${l1}` : '', left + 8, y, { width: labelW });
      if (l1) doc.font('Helvetica').text(`: ${v1 ?? ''}`, left + 8 + labelW, y, { width: midX - left - labelW - 14 });
      doc.font('Helvetica-Bold').text(l2, midX, y, { width: 88 });
      doc.font('Helvetica');
      const h2 = doc.heightOfString(`: ${v2 ?? ''}`, { width: right - midX - 88 - 8 });
      doc.text(`: ${v2 ?? ''}`, midX + 88, y, { width: right - midX - 88 - 8 });
      y += Math.max(14, h2 + 3);
    });
    y += 4;

    // ---- Items table ----
    const snW = 38;
    const amtW = 96;
    const partX = left + snW;
    const amtX = right - amtW;
    doc.lineWidth(1.2).moveTo(left, y).lineTo(right, y).stroke();
    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('S.No', left, y + 5, { width: snW, align: 'center' });
    doc.text('Particulars', partX, y + 5, { width: amtX - partX, align: 'center' });
    doc.text('Amount', amtX, y + 5, { width: amtW - 8, align: 'right' });
    const headBottom = y + 20;
    doc.moveTo(left, headBottom).lineTo(right, headBottom).stroke();

    // The body keeps a fixed minimum height, like the Excel sheet, and grows for long text.
    const lineHeights = model.lines.map((l) => Math.max(16, doc.font('Helvetica').fontSize(9.5).heightOfString(l.label, { width: amtX - partX - 14 }) + 8));
    const need = lineHeights.reduce((a, b) => a + b, 0);
    const reserveBelow = 190; // total, remarks and signatures
    const bodyHeight = Math.max(250, need);
    let bodyTop = headBottom;
    let bodyBottom = bodyTop + bodyHeight;
    if (bodyBottom + reserveBelow > bottomLimit) bodyBottom = Math.max(bodyTop + need, bottomLimit - reserveBelow);

    let ly = bodyTop + 4;
    model.lines.forEach((line, i) => {
      doc.font('Helvetica').fontSize(9.5);
      doc.text(String(i + 1), left, ly, { width: snW, align: 'center' });
      doc.text(line.label, partX + 6, ly, { width: amtX - partX - 14 });
      doc.text(money(line.amount), amtX, ly, { width: amtW - 8, align: 'right' });
      ly += lineHeights[i];
    });
    doc.lineWidth(1.2);
    doc.moveTo(partX, headBottom - 20).lineTo(partX, bodyBottom).stroke();
    doc.moveTo(amtX, headBottom - 20).lineTo(amtX, bodyBottom).stroke();

    // ---- Total with the amount in words ----
    doc.moveTo(left, bodyBottom).lineTo(right, bodyBottom).stroke();
    const words = `In Words:  ${model.totalWords}`;
    const wordsW = amtX - left - 66;
    const totalH = Math.max(24, doc.font('Helvetica-Bold').fontSize(9.5).heightOfString(words, { width: wordsW }) + 12);
    doc.font('Helvetica-Bold').fontSize(9.5).text(words, left + 8, bodyBottom + 7, { width: wordsW });
    doc.text('TOTAL', amtX - 56, bodyBottom + 7, { width: 50, align: 'right' });
    doc.text(money(model.total), amtX, bodyBottom + 7, { width: amtW - 8, align: 'right' });
    const totalBottom = bodyBottom + totalH;
    doc.moveTo(left, totalBottom).lineTo(right, totalBottom).stroke();
    doc.moveTo(amtX, bodyBottom).lineTo(amtX, totalBottom).stroke();

    // ---- Remarks ----
    doc.font('Helvetica-Bold').fontSize(10).text('Remarks:', left + 8, totalBottom + 10, { continued: true });
    doc.font('Helvetica').text(`  ${model.remarks || ''}`, { width: width - 20 });

    // ---- Signatures, seal at the bottom left ----
    const footY = bottomLimit - 62;
    try { doc.image(GLOBE, left + 10, footY - 62, { fit: [86, 62] }); } catch { /* the seal file is optional */ }
    doc.lineWidth(0.8).moveTo(left + 10, footY + 14).lineTo(left + 170, footY + 14).stroke();
    doc.moveTo(left + 205, footY + 14).lineTo(left + 330, footY + 14).stroke();
    doc.font('Helvetica').fontSize(9);
    doc.text('Recipient Name, Signature & Stamp', left + 10, footY + 18, { width: 170 });
    doc.text('Prepared By', left + 205, footY + 18, { width: 125 });
    doc.font('Helvetica-Bold').text(`For: ${String(model.company.name).toUpperCase()}`, left + 345, footY + 18, { width: right - left - 355, align: 'right' });

    doc.end();
  });
}

module.exports = { buildInvoicePdf };
