const prisma = require('../db');
const { encrypt, decrypt } = require('./crypto');

// Every setting the app knows about. Secret ones are encrypted in the database.
// They are never sent back to the screen, unless marked show (the email server, port and address, not the password).
const SETTINGS = {
  'smtp.host': { label: 'SMTP host', group: 'Email', secret: true, show: true },
  'smtp.port': { label: 'SMTP port', group: 'Email', secret: true, show: true },
  'smtp.user': { label: 'SMTP email', group: 'Email', secret: true, show: true },
  'smtp.password': { label: 'SMTP password', group: 'Email', secret: true },
  'smtp.from': { label: 'Send emails from', group: 'Email' },
  'reminder.recipients': { label: 'Reminder recipients', group: 'Reminders' },
  'reminder.channels': { label: 'Send reminders by', group: 'Reminders', default: 'email' },
  'reminder.phones': { label: 'Reminder phone numbers (used for WhatsApp and SMS)', group: 'Reminders' },
  'reminder.time': { label: 'Daily send time', group: 'Reminders', default: '10:00' },
  'whatsapp.provider': { label: 'WhatsApp provider', group: 'WhatsApp' },
  'whatsapp.apiKey': { label: 'WhatsApp API key', group: 'WhatsApp', secret: true },
  'sms.provider': { label: 'SMS provider', group: 'SMS', default: 'sparrow' },
  'sms.token': { label: 'Sparrow SMS token', group: 'SMS', secret: true },
  'sms.from': { label: 'Sparrow SMS sender identity', group: 'SMS' },
  'backup.dir': { label: 'Backup folder (a full path, on a different disk from the server)', group: 'Backups' },
  'backup.time': { label: 'Nightly backup time', group: 'Backups', default: '02:00' },
  'backup.keepDays': { label: 'Days of database backups to keep', group: 'Backups', default: '14' },
  'upload.maxMb': { label: 'Largest upload (MB)', group: 'Files', default: '10' },
  'upload.allowedTypes': { label: 'Allowed file types', group: 'Files', default: 'pdf,jpg,png' },
  // Shown on the freight invoice header. Not secret.
  'company.name': { label: 'Company name', group: 'Company', default: 'Mass Nepal Logistics Pvt Ltd' },
  'company.address': { label: 'Company address', group: 'Company', default: 'Dhumbarahi, Kathmandu, Nepal' },
  'company.phone': { label: 'Company phone', group: 'Company', default: '01-4376876, 01-4379525' },
  'company.email': { label: 'Company email', group: 'Company', default: 'account@massnepal.com.np' },
  'company.pan': { label: 'Company PAN number', group: 'Company', default: '302058914' },
  // The next freight invoice number. It goes up by one each time a shipment is billed.
  'invoice.nextNumber': { label: 'Next invoice number', group: 'Invoice', default: '1' },
};

async function getSetting(key) {
  const meta = SETTINGS[key];
  const row = await prisma.setting.findUnique({ where: { key } });
  if (!row) return meta ? meta.default ?? null : null;
  return row.encrypted ? decrypt(row.value) : row.value;
}

async function setSetting(key, value) {
  const meta = SETTINGS[key];
  if (!meta) throw Object.assign(new Error(`Unknown setting ${key}`), { status: 400 });
  const stored = meta.secret ? encrypt(value) : String(value);
  await prisma.setting.upsert({
    where: { key },
    update: { value: stored, encrypted: !!meta.secret },
    create: { key, value: stored, encrypted: !!meta.secret },
  });
}

// Safe for the screen: secrets only say whether they are set.
// A setting marked show is still encrypted in the database, but it is sent to the screen so the owner can see and check it.
// Passwords and keys are never marked show.
async function listForScreen() {
  const rows = await prisma.setting.findMany();
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return Object.entries(SETTINGS).map(([key, meta]) => {
    const row = byKey.get(key);
    const hidden = !!meta.secret && !meta.show;
    const item = { key, label: meta.label, group: meta.group, secret: hidden };
    if (hidden) item.isSet = !!row;
    else item.value = row ? (row.encrypted ? decrypt(row.value) : row.value) : meta.default ?? '';
    return item;
  });
}

module.exports = { SETTINGS, getSetting, setSetting, listForScreen };
