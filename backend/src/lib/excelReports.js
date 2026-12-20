const ExcelJS = require('exceljs');

// Two Excel downloads: the shipment tracking register, and one freight invoice.
// Both return a Node Buffer the route can send.

const MONEY_FORMAT = '#,##,##0.00'; // Nepali grouping, like 4,92,510.00
const BRAND = 'FFB5252F';
const SURFACE = 'FFF4F6F8';
const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
const allBorders = { top: thin, left: thin, bottom: thin, right: thin };

// ---------- Tracking register ----------

// Laid out like the company's own draft register: a grey header row, the container counts split into 20 and 40 on a
// second row, then numbered rows. The numbering runs to at least 37 so the sheet can be printed and filled by hand.
// headers: column titles, with the two container count columns given as 'NO OF CONT (20)' and 'NO OF CONT (40)'.
// rows: arrays aligned to headers.
const MIN_REGISTER_ROWS = 37;
const HEADER_GREY = 'FF7F7F7F';
const SUBHEAD_BLUE = 'FFADB9CA';

async function buildTrackingWorkbook({ headers, rows, generatedAt = new Date() }) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mass Group CRM';
  wb.created = generatedAt;
  const ws = wb.addWorksheet('Tracking', { views: [{ state: 'frozen', ySplit: 2 }] });

  const countAt = headers.findIndex((h) => /NO OF CONT/i.test(String(h)));
  const shown = headers.map((h, i) => (i === countAt ? 'NO OF CONTAINER' : /NO OF CONT/i.test(String(h)) ? '' : h));

  const head = ws.getRow(1);
  head.values = shown;
  head.height = 32;
  head.eachCell({ includeEmpty: true }, (cell) => {
    cell.font = { bold: true, size: 11, color: { argb: 'FFFFFFFF' }, name: 'Calibri' };
    cell.alignment = { wrapText: true, vertical: 'middle', horizontal: 'center' };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEADER_GREY } };
    cell.border = allBorders;
  });
  if (countAt >= 0) {
    ws.mergeCells(1, countAt + 1, 1, countAt + 2);
    const sub = ws.getRow(2);
    sub.getCell(countAt + 1).value = 20;
    sub.getCell(countAt + 2).value = 40;
    sub.eachCell({ includeEmpty: true }, (cell) => { cell.border = allBorders; });
    [countAt + 1, countAt + 2].forEach((c) => {
      const cell = sub.getCell(c);
      cell.font = { bold: true };
      cell.alignment = { horizontal: 'center' };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: SUBHEAD_BLUE } };
    });
  }

  const total = Math.max(rows.length, MIN_REGISTER_ROWS);
  for (let i = 0; i < total; i += 1) {
    const values = rows[i] || [i + 1, ...new Array(headers.length - 1).fill('')];
    const row = ws.addRow(values);
    row.eachCell({ includeEmpty: true }, (cell) => {
      cell.alignment = { vertical: 'top', wrapText: true };
      cell.border = allBorders;
      cell.font = { size: 11, name: 'Calibri' };
    });
  }

  const widths = { SN: 5, 'JOB NO': 11, CARRIER: 12, IGM: 11, 'CI SUBMISSION': 14, SHIPPER: 22, CONSIGNEE: 36, 'BOOKING BY': 11, COMMODITY: 26, 'NO OF CONT (20)': 8, 'NO OF CONT (40)': 8, LCL: 7, 'CONTAINER FILL': 14, 'LC/TT/BANK DOC NO': 20, 'LC DATE': 13, 'MBL NO': 20, 'HBL NO': 22, ETD: 13, ETA: 13, POL: 22, POD: 22, MODE: 8, 'LATEST STATUS': 60, 'KOLKATA DOC RECEIVED': 16, 'BHAIRAHAWA DOC RECEIVED': 18, 'CONTAINER NO': 18, 'FREE TIME': 14, 'CUSTOM CLEARED': 38, 'TRUCK REACHED WAREHOUSE': 30, 'DISCHARGE OF EMPTY TRUCK': 36, 'EMPTY CONTAINER DEPOSIT DATE': 18, REMARKS: 30 };
  headers.forEach((h, i) => { ws.getColumn(i + 1).width = widths[String(h)] || 14; });

  ws.pageSetup = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ---------- Freight invoice ----------


const medium = { style: 'medium' };
const ASSETS = require('path').join(__dirname, '..', '..', 'assets');

// Laid out cell for cell like the company's own freight bill: columns A to E, the details in two columns at B and D,
// a table with a tall body (rows 17 to 42 at least), the total with the amount in words on its own row, remarks,
// then the signature line. The Mass Group logo sits top right and the company seal bottom left.
async function buildInvoiceWorkbook(model) {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Mass Group CRM';
  wb.created = model.printedAt || new Date();
  const ws = wb.addWorksheet('Invoice');
  const font = (o = {}) => ({ name: 'Calibri', size: 12, ...o });

  ws.getColumn(1).width = 5;
  ws.getColumn(2).width = 8.3;
  ws.getColumn(3).width = 34.2;
  ws.getColumn(4).width = 57.8;
  ws.getColumn(5).width = 16.5;

  const name = String(model.company.name).toUpperCase();
  const centered = (row, text, opts) => {
    ws.mergeCells(row, 2, row, 5);
    const c = ws.getCell(row, 2);
    c.value = text;
    c.alignment = { horizontal: 'center', vertical: 'middle' };
    c.font = font(opts);
  };
  centered(2, 'FREIGHT INVOICE', { bold: true, size: 16 });
  centered(3, name, { bold: true, size: 16 });
  centered(4, [model.company.address, model.company.phone && `Phone No: ${model.company.phone}`].filter(Boolean).join(', '), { size: 9 });
  centered(5, model.company.email ? `E-Mail: ${model.company.email}` : '', { size: 9 });
  ws.getCell(6, 2).value = model.company.pan ? `PAN No.: ${model.company.pan}` : '';
  ws.getCell(6, 2).font = font({ bold: true });
  ws.getRow(3).height = 21;

  const details = [
    [8, 'Invoice No', model.invoiceNo == null ? '' : model.invoiceNo, 'Customer Name', model.customer.name],
    [9, 'Invoice Date', model.invoiceDate, 'VAT/PAN No', model.customer.pan],
    [10, 'Invoice Miti', model.invoiceMiti, 'Phone No', model.customer.phone],
    [11, 'Transaction Date', model.transactionDate, 'Address', model.customer.address],
    [12, 'Job No', model.jobNo, 'MOP', model.mop],
    [13, 'B/L AWB No', model.blAwbNo, 'QTY/Commodity', model.commodity],
    [14, 'L/C/TT No', model.lcTtNo, 'Shipment Mode', model.shipmentMode],
    [15, '', '', 'Print Date & Time', model.printedText || ''],
  ];
  details.forEach(([r, l1, v1, l2, v2]) => {
    ws.mergeCells(r, 2, r, 3);
    if (l1) ws.getCell(r, 2).value = { richText: [{ font: font({ bold: true }), text: `${l1}: ` }, { font: font(), text: String(v1 ?? '') }] };
    ws.mergeCells(r, 4, r, 5);
    ws.getCell(r, 4).value = { richText: [{ font: font({ bold: true }), text: `${l2}: ` }, { font: font(), text: String(v2 ?? '') }] };
    ws.getCell(r, 4).alignment = { vertical: 'top', wrapText: true };
    ws.getCell(r, 2).alignment = { vertical: 'top' };
    if (String(v2 ?? '').length > 62) ws.getRow(r).height = 32;
  });

  // Table header.
  const headRow = 16;
  ws.getCell(headRow, 2).value = 'S.No';
  ws.mergeCells(headRow, 3, headRow, 4);
  ws.getCell(headRow, 3).value = 'Particulars';
  ws.getCell(headRow, 5).value = 'Amount';
  [2, 3, 5].forEach((c) => {
    const cell = ws.getCell(headRow, c);
    cell.font = font({ bold: true });
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
  });

  // Body: one row per charge, and at least 26 rows like the original sheet.
  const bodyStart = headRow + 1;
  const bodyRows = Math.max(26, model.lines.length);
  const bodyEnd = bodyStart + bodyRows - 1;
  model.lines.forEach((line, i) => {
    const r = bodyStart + i;
    ws.getCell(r, 2).value = i + 1;
    ws.getCell(r, 2).alignment = { horizontal: 'center', vertical: 'top' };
    ws.mergeCells(r, 3, r, 4);
    ws.getCell(r, 3).value = line.label;
    ws.getCell(r, 3).alignment = { wrapText: true, vertical: 'top', horizontal: 'left' };
    ws.getCell(r, 3).font = font({ size: 11 });
    const amount = ws.getCell(r, 5);
    amount.value = line.amount;
    amount.numFmt = MONEY_FORMAT;
    amount.font = font({ size: 11 });
    amount.alignment = { horizontal: 'right', vertical: 'top' };
    const lines = Math.max(1, Math.ceil(String(line.label).length / 95));
    if (lines > 1) ws.getRow(r).height = 15 * lines;
  });

  // Total row: the amount in words on the left, TOTAL and the amount on the right.
  const totalRow = bodyEnd + 1;
  ws.mergeCells(totalRow, 2, totalRow, 3);
  ws.getCell(totalRow, 2).value = `In Words:   ${model.totalWords}`;
  ws.getCell(totalRow, 2).font = font({ bold: true });
  ws.getCell(totalRow, 2).alignment = { wrapText: true, vertical: 'middle' };
  ws.getCell(totalRow, 4).value = 'TOTAL';
  ws.getCell(totalRow, 4).font = font({ bold: true });
  ws.getCell(totalRow, 4).alignment = { horizontal: 'right', vertical: 'middle' };
  const totalCell = ws.getCell(totalRow, 5);
  totalCell.value = model.total;
  totalCell.numFmt = MONEY_FORMAT;
  totalCell.font = font({ bold: true });
  totalCell.alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getRow(totalRow).height = String(model.totalWords).length > 60 ? 34 : 22;

  const remarksRow = totalRow + 3;
  ws.mergeCells(remarksRow, 2, remarksRow, 5);
  ws.getCell(remarksRow, 2).value = { richText: [{ font: font({ bold: true }), text: '     Remarks: ' }, { font: font(), text: model.remarks || '' }] };

  const footRow = remarksRow + 12;
  ws.getCell(footRow, 2).value = 'Recipient Name, Signature & Stamp';
  ws.getCell(footRow, 2).font = font({ size: 13 });
  ws.getCell(footRow, 4).value = `Prepared By                             For: ${name}`;
  ws.getCell(footRow, 4).font = font({ size: 13 });
  ws.getCell(footRow, 4).alignment = { horizontal: 'right' };

  // Outer frame, and lines around the table.
  const lastRow = footRow + 1;
  const edge = (r, c, side) => { const cell = ws.getCell(r, c); cell.border = { ...(cell.border || {}), [side]: medium }; };
  for (let r = 2; r <= lastRow; r += 1) { edge(r, 2, 'left'); edge(r, 5, 'right'); }
  for (let c = 2; c <= 5; c += 1) { edge(2, c, 'top'); edge(lastRow, c, 'bottom'); }
  [7, headRow - 1, headRow, bodyEnd, totalRow].forEach((r) => { for (let c = 2; c <= 5; c += 1) edge(r, c, 'bottom'); });
  [4, 5].forEach((c) => { for (let r = headRow; r <= totalRow; r += 1) edge(r, c, 'left'); });
  for (let r = headRow; r <= totalRow; r += 1) edge(r, 3, 'left');
  for (let r = headRow; r <= totalRow; r += 1) { ws.getCell(r, 3).border = { ...(ws.getCell(r, 3).border || {}), left: medium }; }

  // Pictures: the company logo, and the seal at the bottom.
  const addPicture = (file, ext, tl, size) => {
    try { ws.addImage(wb.addImage({ filename: require('path').join(ASSETS, file), extension: ext }), { tl, ext: size }); } catch { /* optional */ }
  };
  addPicture('mass-group-logo.jpg', 'jpeg', { col: 4.35, row: 1.1 }, { width: 150, height: 85 });
  addPicture('mass-nepal-logistics-globe.jpg', 'jpeg', { col: 1.1, row: footRow - 5 }, { width: 100, height: 92 });

  ws.pageSetup = { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 1, margins: { left: 0.2, right: 0.25, top: 0.25, bottom: 0.25, header: 0.3, footer: 0.3 } };
  ws.pageSetup.printArea = `A1:F${lastRow + 1}`;

  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { buildTrackingWorkbook, buildInvoiceWorkbook };
