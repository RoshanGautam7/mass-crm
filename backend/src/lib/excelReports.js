const ExcelJS = require('exceljs');

// Two Excel downloads: the shipment tracking register, and one freight invoice.
// Both return a Node Buffer the route can send.

const MONEY_FORMAT = '#,##,##0.00'; // Nepali grouping, like 4,92,510.00
const BRAND = 'FFB5252F';
const SURFACE = 'FFF4F6F8';
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const allBorders = { top: thin, left: thin, bottom: thin, right: thin };

// ---------- Tracking register ----------

// headers: array of column titles. rows: array of arrays aligned to headers.
async function buildTrackingWorkbook({ title, headers, rows, generatedAt = new Date() }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mass Group CRM';
  wb.created = generatedAt;
  const ws = wb.addWorksheet('Tracking', { views: [{ state: 'frozen', ySplit: 3 }] });

  ws.mergeCells(1, 1, 1, headers.length);
  const titleCell = ws.getCell(1, 1);
  titleCell.value = title;
  titleCell.font = { bold: true, size: 14, color: { argb: BRAND } };
  titleCell.alignment = { horizontal: 'center' };

  const header = ws.getRow(3);
  header.values = headers;
  header.height = 30;
  header.eachCell((cell) => {
    cell.font = { bold: true, size: 10 };
    cell.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SURFACE } };
    cell.border = allBorders;
  });

  rows.forEach((r) => {
    const row = ws.addRow(r);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: 'top', wrapText: true };
      cell.border = allBorders;
      cell.font = { size: 10 };
    });
  });

  headers.forEach((h, i) => {
    const title2 = String(h);
    const wide = /status|custom|deliver|particular/i.test(title2);
    ws.getColumn(i + 1).width = wide ? 34 : Math.min(Math.max(title2.length + 2, 10), 22);
  });

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------- Freight invoice ----------

function labelValue(ws, row, col, label, value) {
  const cell = ws.getCell(row, col);
  cell.value = { richText: [{ font: { bold: true }, text: `${label}: ` }, { text: value == null ? '' : String(value) }] };
  cell.alignment = { vertical: 'middle' };
}

async function buildInvoiceWorkbook(model) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mass Group CRM';
  wb.created = model.printedAt || new Date();
  const ws = wb.addWorksheet('Invoice');

  ws.getColumn(1).width = 6;   // A: S.No
  ws.getColumn(2).width = 26;  // B
  ws.getColumn(3).width = 30;  // C: particulars
  ws.getColumn(4).width = 26;  // D
  ws.getColumn(5).width = 18;  // E: amount

  const center = (row, text, opts = {}) => {
    ws.mergeCells(row, 1, row, 5);
    const c = ws.getCell(row, 1);
    c.value = text;
    c.alignment = { horizontal: 'center' };
    c.font = opts.font || {};
  };

  center(2, model.company.name, { font: { bold: true, size: 16, color: { argb: BRAND } } });
  center(3, model.company.address, { font: { size: 10 } });
  const contact = [model.company.phone && `Phone: ${model.company.phone}`, model.company.email && `Email: ${model.company.email}`].filter(Boolean).join('   ');
  center(4, contact, { font: { size: 10 } });
  center(5, model.company.pan ? `PAN No.: ${model.company.pan}` : '', { font: { size: 10 } });
  center(6, 'FREIGHT INVOICE', { font: { bold: true, size: 13 } });

  // Two columns of details.
  labelValue(ws, 8, 1, 'Invoice No', model.invoiceNo == null ? '' : model.invoiceNo);
  labelValue(ws, 8, 3, 'Customer Name', model.customer.name);
  labelValue(ws, 9, 1, 'Invoice Date', model.invoiceDate);
  labelValue(ws, 9, 3, 'VAT/PAN No', model.customer.pan);
  labelValue(ws, 10, 1, 'Invoice Miti', model.invoiceMiti);
  labelValue(ws, 10, 3, 'Phone No', model.customer.phone);
  labelValue(ws, 11, 1, 'Transaction Date', model.transactionDate);
  labelValue(ws, 11, 3, 'Address', model.customer.address);
  labelValue(ws, 12, 1, 'Job No', model.jobNo);
  labelValue(ws, 12, 3, 'MOP', model.mop);
  labelValue(ws, 13, 1, 'B/L AWB No', model.blAwbNo);
  labelValue(ws, 13, 3, 'QTY/Commodity', model.commodity);
  labelValue(ws, 14, 1, 'L/C/TT No', model.lcTtNo);
  labelValue(ws, 14, 3, 'Shipment Mode', model.shipmentMode);

  // Merge the detail cells across their two columns so long text has room.
  for (let r = 8; r <= 14; r += 1) {
    ws.mergeCells(r, 1, r, 2);
    ws.mergeCells(r, 3, r, 5);
  }

  // Items table.
  const headRow = 16;
  const heads = ['S.No', 'Particulars', '', '', 'Amount'];
  ws.getRow(headRow).values = heads;
  ws.mergeCells(headRow, 2, headRow, 4);
  [1, 2, 5].forEach((c) => {
    const cell = ws.getCell(headRow, c);
    cell.font = { bold: true };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SURFACE } };
    cell.alignment = { horizontal: c === 5 ? 'right' : 'center' };
    cell.border = allBorders;
  });
  ws.getCell(headRow, 2).alignment = { horizontal: 'left' };

  let r = headRow + 1;
  model.lines.forEach((line, i) => {
    ws.getCell(r, 1).value = i + 1;
    ws.getCell(r, 1).alignment = { horizontal: 'center' };
    ws.mergeCells(r, 2, r, 4);
    ws.getCell(r, 2).value = line.label;
    ws.getCell(r, 2).alignment = { wrapText: true };
    const amount = ws.getCell(r, 5);
    amount.value = line.amount;
    amount.numFmt = MONEY_FORMAT;
    amount.alignment = { horizontal: 'right' };
    [1, 2, 5].forEach((c) => { ws.getCell(r, c).border = allBorders; });
    r += 1;
  });

  // Total.
  ws.mergeCells(r, 1, r, 4);
  ws.getCell(r, 1).value = 'Total (NPR)';
  ws.getCell(r, 1).font = { bold: true };
  ws.getCell(r, 1).alignment = { horizontal: 'right' };
  const totalCell = ws.getCell(r, 5);
  totalCell.value = model.total;
  totalCell.numFmt = MONEY_FORMAT;
  totalCell.font = { bold: true };
  totalCell.alignment = { horizontal: 'right' };
  [1, 5].forEach((c) => { ws.getCell(r, c).border = allBorders; });
  r += 2;

  ws.mergeCells(r, 1, r, 5);
  ws.getCell(r, 1).value = { richText: [{ font: { bold: true }, text: 'In Words: ' }, { text: model.totalWords }] };
  r += 2;

  ws.mergeCells(r, 1, r, 5);
  ws.getCell(r, 1).value = { richText: [{ font: { bold: true }, text: 'Remarks: ' }, { text: model.remarks || '' }] };
  r += 3;

  ws.getCell(r, 1).value = 'Recipient Name, Signature & Stamp';
  ws.getCell(r, 1).font = { size: 10 };
  ws.mergeCells(r, 4, r, 5);
  ws.getCell(r, 4).value = `For: ${model.company.name}`;
  ws.getCell(r, 4).font = { size: 10 };
  ws.getCell(r, 4).alignment = { horizontal: 'right' };

  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { buildTrackingWorkbook, buildInvoiceWorkbook };
