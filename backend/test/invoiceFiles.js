// The freight invoice PDF and Excel files, and the tracking register Excel, built from plain data (no database needed).
const ExcelJS = require('exceljs');
const { buildInvoicePdf } = require('../src/lib/invoicePdf');
const { buildInvoiceWorkbook, buildTrackingWorkbook } = require('../src/lib/excelReports');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

const model = {
  company: { name: 'Mass Nepal Logistics Pvt Ltd', address: 'Dhumbarahi, Kathmandu, Nepal', phone: '01-4376876', email: 'account@massnepal.com.np', pan: '302058914' },
  invoiceNo: 129, invoiceDate: '2026-06-14', invoiceMiti: '2083/02/31', transactionDate: '', printedAt: new Date(), printedText: '2026-06-14 10:30',
  jobNo: '971', blAwbNo: 'HM26031690', lcTtNo: '', shipmentMode: 'BY RAIL',
  customer: { name: 'ASIAN PAINTS (NEPAL) P. LTD.', pan: '300006065', phone: '', address: 'HETAUDA, MAKWANPUR' },
  mop: '', commodity: '1*40 / CELLULOSE',
  lines: [{ label: 'OCEAN FREIGHT UP TO ICD BIRGUNJ ( 3230*152.48)', amount: 492510 }],
  total: 492510, totalWords: 'FOUR LAKH NINETY TWO THOUSAND FIVE HUNDRED TEN ONLY', remarks: 'CONTAINER NO: TCLU92744551',
};

async function main() {
  const pdf = await buildInvoicePdf(model);
  check('the invoice PDF is a real PDF', pdf.subarray(0, 5).toString() === '%PDF-');
  check('and is one A4 page for a normal invoice', (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length === 1);
  const longLines = Array.from({ length: 40 }, (_, i) => ({ label: `Charge number ${i + 1}`, amount: 100 }));
  const longPdf = await buildInvoicePdf({ ...model, lines: longLines });
  check('a PDF with many charges still builds', longPdf.subarray(0, 5).toString() === '%PDF-');

  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await buildInvoiceWorkbook(model));
  const ws = wb.getWorksheet('Invoice');
  check('invoice Excel: title, company and customer sit where the company sheet has them',
    ws.getCell('B2').value === 'FREIGHT INVOICE' && ws.getCell('B3').value === 'MASS NEPAL LOGISTICS PVT LTD' && String(ws.getCell('D8').value.richText.map((t) => t.text).join('')).includes('ASIAN PAINTS'));
  check('invoice Excel: the charge, the total and the words are in the company positions',
    ws.getCell('B17').value === 1 && ws.getCell('E17').value === 492510 && ws.getCell('E43').value === 492510 && String(ws.getCell('B43').value).startsWith('In Words:'));
  check('invoice Excel: the logo and seal are included', ws.getImages().length === 2);

  const headers = ['SN', 'JOB NO', 'CONSIGNEE', 'NO OF CONT (20)', 'NO OF CONT (40)', 'MBL NO'];
  const tw = new ExcelJS.Workbook();
  await tw.xlsx.load(await buildTrackingWorkbook({ headers, rows: [[1, '971', 'ASIAN PAINTS', '', 1, 'M1']] }));
  const t = tw.getWorksheet('Tracking');
  check('tracking register: header row first, no title row', t.getCell('A1').value === 'SN' && t.getCell('C1').value === 'CONSIGNEE');
  check('the container count is split into 20 and 40 on the second row', t.getCell('D1').value === 'NO OF CONTAINER' && t.getCell('D2').value === 20 && t.getCell('E2').value === 40);
  check('shipments start on row 3', t.getCell('A3').value === 1 && t.getCell('C3').value === 'ASIAN PAINTS');
  check('the numbering runs on to 37 so it can be printed', t.getCell('A39').value === 37);

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
