const PDFDocument = require('pdfkit');

// The reimbursable expenses bill as a PDF, laid out like the printed pad: title and date, B/L and job number,
// the boxed table of particulars and amounts, steamer agent bills, work details, the total with the amount in words,
// the two attachment lines, the note and the signature line. Returns a Buffer.
const money = (n) => (n == null || n === '' ? '' : Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

function buildReimbursablePdf(model) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margins: { top: 36, left: 36, right: 36, bottom: 8 }, info: { Title: `Reimbursable expenses ${model.blNo}`, Author: model.company.name } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const left = 36;
    const right = doc.page.width - 36;
    const width = right - left;
    const snW = 34;
    const amtW = 110;
    const partX = left + snW;
    const amtX = right - amtW;

    doc.font('Helvetica-Bold').fontSize(14).text('REIMBURSABLE EXPENSES', left, 40, { width, align: 'center' });
    doc.font('Helvetica').fontSize(10).text(`Date: ${model.billDate}`, right - 140, 44, { width: 140, align: 'right' });
    doc.font('Helvetica-Bold').fontSize(10).text('B/L No.:', left, 70, { continued: true }).font('Helvetica').text(`  ${model.blNo}`);
    doc.font('Helvetica-Bold').text('Job.No.:', left, 86, { continued: true }).font('Helvetica').text(`  ${model.jobNo}`);

    // ---- Table head ----
    let y = 108;
    doc.lineWidth(1.2).rect(left, y, width, 22).stroke();
    doc.font('Helvetica-Bold').fontSize(10);
    doc.text('S.N.', left, y + 6, { width: snW, align: 'center' });
    doc.text('Particulars', partX, y + 6, { width: amtX - partX, align: 'center' });
    doc.text('Amount', amtX, y + 6, { width: amtW, align: 'center' });
    y += 22;

    // ---- The twelve rows ----
    const rowH = 19;
    const tableTop = y - 22;
    model.items.forEach((item, i) => {
      doc.lineWidth(0.8).moveTo(left, y + rowH).lineTo(right, y + rowH).stroke();
      doc.font('Helvetica').fontSize(10);
      doc.text(String(i + 1).padStart(2, '0'), left, y + 6, { width: snW, align: 'center' });
      doc.text(item.label || '', partX + 8, y + 6, { width: amtX - partX - 16, lineBreak: false });
      doc.text(money(item.amount), amtX, y + 6, { width: amtW - 8, align: 'right' });
      y += rowH;
    });

    // ---- Steamer bills and work details, one tall row (13 and 14) ----
    const detailTop = y;
    const dotted = (label, value, x, lineY, w) => {
      doc.font('Helvetica').fontSize(10).text(label, x, lineY, { width: 150, lineBreak: false });
      const vx = x + 112;
      doc.text(value || '', vx, lineY, { width: w - 112, lineBreak: false });
      doc.lineWidth(0.5).dash(1, { space: 2 }).moveTo(vx, lineY + 12).lineTo(x + w, lineY + 12).stroke().undash();
    };
    doc.font('Helvetica').fontSize(10).text('13.', left, y + 8, { width: snW, align: 'center' });
    doc.font('Helvetica').fontSize(10).text("Steamer Agent's Final Bill/Detention Bill No.", partX + 8, y + 8);
    ['a)', 'b)', 'c)'].forEach((tag, i) => {
      const ly = y + 28 + i * 18;
      doc.text(tag, partX + 12, ly, { width: 20 });
      const vx = partX + 36;
      doc.text(model.steamerBills[i] || '', vx, ly, { width: 260, lineBreak: false });
      doc.lineWidth(0.5).dash(1, { space: 2 }).moveTo(vx, ly + 12).lineTo(vx + 280, ly + 12).stroke().undash();
    });
    y += 96;
    doc.font('Helvetica-BoldOblique').fontSize(13).text('Work/Job Details', partX + 28, y);
    doc.lineWidth(1).moveTo(partX + 28, y + 17).lineTo(partX + 150, y + 17).stroke();
    y += 28;
    doc.font('Helvetica').fontSize(10).text('14.', left, y + 4, { width: snW, align: 'center' });
    Object.entries(model.workLabels).forEach(([key, label], i) => {
      const ly = y + i * 19;
      doc.font('Helvetica').fontSize(10).text(`${'abcdefg'[i]})`, partX + 12, ly, { width: 20 });
      doc.text(label, partX + 36, ly, { width: 130, lineBreak: false });
      const vx = partX + 170;
      doc.text(model.workDetails[key] || '', vx, ly, { width: 250, lineBreak: false });
      doc.lineWidth(0.5).dash(1, { space: 2 }).moveTo(vx, ly + 12).lineTo(vx + 250, ly + 12).stroke().undash();
    });
    y += 7 * 19 + 10;
    const detailBottom = y;

    // ---- Total row ----
    doc.lineWidth(1.2);
    doc.moveTo(left, detailBottom).lineTo(right, detailBottom).stroke();
    const totalBottom = detailBottom + 26;
    doc.font('Helvetica-Bold').fontSize(10.5).text('TOTAL', partX, detailBottom + 8, { width: amtX - partX - 30, align: 'right' });
    doc.text(money(model.total), amtX, detailBottom + 8, { width: amtW - 8, align: 'right' });
    doc.moveTo(left, totalBottom).lineTo(right, totalBottom).stroke();

    // ---- The frame and the column lines ----
    doc.rect(left, tableTop, width, totalBottom - tableTop).stroke();
    doc.moveTo(partX, tableTop).lineTo(partX, totalBottom).stroke();
    doc.moveTo(amtX, tableTop).lineTo(amtX, totalBottom).stroke();
    doc.moveTo(left, detailTop).lineTo(right, detailTop).stroke();

    // ---- In words, attachments, note, signature ----
    let fy = totalBottom + 16;
    doc.font('Helvetica').fontSize(10.5).text('In Words:', left, fy, { continued: true }).font('Helvetica-Bold').text(`  ${model.totalWords}`, { width });
    fy = Math.max(doc.y + 4, fy + 20);
    doc.lineWidth(0.5).dash(1, { space: 2 }).moveTo(left, fy + 14).lineTo(right, fy + 14).stroke().undash();
    fy += 28;
    const tick = (on, text) => {
      doc.lineWidth(0.8).rect(left, fy, 10, 10).stroke();
      if (on) doc.font('Helvetica-Bold').fontSize(10).text('X', left + 1.5, fy + 0.5, { width: 10, lineBreak: false });
      doc.font('Helvetica').fontSize(10.5).text(text, left + 18, fy, { lineBreak: false });
      fy += 18;
    };
    tick(model.billAttached, 'Original Bi.Bi.Ni. Attached');
    tick(model.pragyapanAttached, 'Original Pragyapan Patra Attached');
    doc.font('Helvetica').fontSize(8.5).text('Note: Container detention/trailer detention/any delay charge', left, fy + 2, { width: 330 });
    doc.text('& reimbursable expenses (if any) should be charged you later.', left, doc.y, { width: 330 });
    doc.lineWidth(0.8).moveTo(right - 190, fy + 22).lineTo(right, fy + 22).stroke();
    doc.font('Helvetica-Bold').fontSize(9).text(`For: ${String(model.company.name).toUpperCase()}`, right - 190, fy + 28, { width: 190, align: 'center' });

    doc.end();
  });
}

module.exports = { buildReimbursablePdf };
