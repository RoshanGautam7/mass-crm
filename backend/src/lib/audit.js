const { AsyncLocalStorage } = require('async_hooks');

// Holds who is making the current request, so the audit layer knows the user.
const requestContext = new AsyncLocalStorage();

// Models that are logged automatically. Everything is logged from db.js.
const AUDITED_MODELS = [
  'Role', 'Permission', 'User', 'UserAccess', 'Liner', 'Port', 'Party',
  'ShipmentType', 'DocumentType', 'Job', 'JobMoney', 'JobExtraCharge',
  'JobDocument', 'PartyDocument', 'Reminder', 'Todo', 'Feedback', 'ReimbursableBill',
];

// Never copied into the audit log: password hashes, and where an uploaded file sits on the server.
const HIDDEN_FIELDS = ['passwordHash', 'filePath', 'photoPath'];

function clean(record) {
  if (!record) return null;
  const copy = JSON.parse(JSON.stringify(record));
  HIDDEN_FIELDS.forEach((f) => delete copy[f]);
  return copy;
}

module.exports = { requestContext, AUDITED_MODELS, clean };
