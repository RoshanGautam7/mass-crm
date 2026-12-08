const prisma = require('../db');
const { PERMANENT_START, startOfDay } = require('./dates');

// The permissions the app checks. They are seeded into the database and shown as tick boxes on roles.
// A new one is added here when a new feature needs it.
const DEFAULT_PERMISSIONS = [
  ['money.view', 'See cost price, selling price, extra charges and profit', 'Money'],
  ['money.selling', 'See selling price only', 'Money'],
  ['jobs.view', 'See shipments', 'Jobs'],
  ['jobs.create', 'Create and edit shipments', 'Jobs'],
  ['jobs.status', 'Change shipment status', 'Jobs'],
  ['jobs.delete', 'Delete a shipment that was created by mistake (a reason is required and recorded)', 'Jobs'],
  ['master.manage', 'Manage liners, ports and parties', 'Master data'],
  ['documents.view', 'See and download documents', 'Documents'],
  ['documents.upload', 'Upload documents', 'Documents'],
  ['reminders.view', 'See reminders', 'Reminders'],
  ['reminders.followup', 'Mark reminders as followed up', 'Reminders'],
  ['reports.view', 'See reports', 'Reports'],
  ['audit.view', 'See the audit log', 'Admin'],
  ['users.manage', 'Manage users, roles and who has access', 'Admin'],
  ['settings.manage', 'Change settings', 'Admin'],
  ['feedback.manage', 'See and manage feature ideas and bugs found', 'Admin'],
  ['todos.assign', 'Give to do items to other people and see everyone\'s to do list', 'To do'],
];

const PERMANENT_FROM = startOfDay(PERMANENT_START);

// Works out what a user can do right now. A person has a list of dated access, each one a role
// for a period. Only the entries whose period includes today count, and the dates are checked on every
// request, so access that has ended stops working straight away.
async function loadAccess(userId) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { accesses: { include: { role: { include: { permissions: { include: { permission: true } } } } } } },
  });
  if (!user || !user.active) return null;

  const now = new Date();
  const active = user.accesses.filter((a) => a.startDate <= now && a.endDate >= now);
  const isSuperAdmin = active.some((a) => a.role.isSuperAdmin);

  // For each permission, the earliest start date of the active entries that give it.
  const startOf = new Map();
  for (const a of active) {
    for (const rp of a.role.permissions) {
      const key = rp.permission.key;
      const seen = startOf.get(key);
      if (!seen || a.startDate < seen) startOf.set(key, a.startDate);
    }
  }

  const has = (key) => isSuperAdmin || startOf.has(key);
  // Records created before this date are hidden from the person. Permanent access starts in 2001, which hides nothing.
  const cutoffFor = (key) => {
    if (isSuperAdmin) return null;
    const start = startOf.get(key);
    return !start || start <= PERMANENT_FROM ? null : start;
  };

  return {
    user,
    isSuperAdmin,
    roles: [...new Set(active.map((a) => a.role.name))],
    has,
    cutoffFor,
    canSeeCost: has('money.view'),
    canSeeSelling: has('money.view') || has('money.selling'),
    list: () => [...startOf.keys()],
  };
}

// Route guard: requirePermission('jobs.create')
function requirePermission(...keys) {
  return (req, res, next) => {
    if (keys.some((k) => req.access.has(k))) return next();
    res.status(403).json({ message: 'You do not have permission to do this.' });
  };
}

// Use in a query: where: { createdAt: visibleFrom(req.access, 'jobs.view') }
function visibleFrom(access, key) {
  const cutoff = access.cutoffFor(key);
  return cutoff ? { gte: cutoff } : undefined;
}

module.exports = { DEFAULT_PERMISSIONS, loadAccess, requirePermission, visibleFrom };
