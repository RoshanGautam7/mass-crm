require('dotenv').config();
const bcrypt = require('bcryptjs');
const prisma = require('../src/db');
const { DEFAULT_PERMISSIONS } = require('../src/lib/permissions');
const { syncReminders } = require('../src/lib/reminders');
const { PERMANENT_START, PERMANENT_END, startOfDay, endOfDay } = require('../src/lib/dates');

// Starting roles. The owner can change all of these in the app, except the super admin.
const ROLES = {
  'Owner': ['money.view', 'jobs.view', 'jobs.create', 'jobs.status', 'jobs.delete', 'master.manage', 'documents.view', 'documents.upload', 'reminders.view', 'reminders.followup', 'reports.view', 'audit.view', 'users.manage', 'settings.manage', 'feedback.manage', 'todos.assign'],
  'Billing': ['jobs.view', 'jobs.status', 'documents.view'],
  'Documents': ['jobs.view', 'documents.view', 'documents.upload'],
  'Reception': ['jobs.view', 'reminders.view', 'reminders.followup'],
};

async function main() {
  // A real server must not get the example admin password.
  const password = process.env.SEED_ADMIN_PASSWORD || '';
  if (process.env.NODE_ENV === 'production' && (password.length < 12 || /change-me|Admin@12345/.test(password))) {
    throw new Error('Set a strong SEED_ADMIN_PASSWORD (at least 12 characters) in the .env file before seeding a real server.');
  }

  // Which permissions were already there, so a permission added by a later version can be given out once.
  const known = new Set((await prisma.permission.findMany({ select: { key: true } })).map((p) => p.key));

  for (const [key, label, groupName] of DEFAULT_PERMISSIONS) {
    await prisma.permission.upsert({ where: { key }, update: { label, groupName }, create: { key, label, groupName } });
  }
  const permissions = await prisma.permission.findMany();
  const idOf = Object.fromEntries(permissions.map((p) => [p.key, p.id]));

  // A brand new permission goes once to the roles that should have it, so roles that already exist pick it up.
  // After that the owner decides, and running the seed again never changes a role.
  for (const [key] of DEFAULT_PERMISSIONS.filter(([k]) => !known.has(k))) {
    for (const [roleName, keys] of Object.entries(ROLES)) {
      const role = keys.includes(key) ? await prisma.role.findUnique({ where: { name: roleName } }) : null;
      if (role) await prisma.rolePermission.upsert({ where: { roleId_permissionId: { roleId: role.id, permissionId: idOf[key] } }, update: {}, create: { roleId: role.id, permissionId: idOf[key] } });
    }
  }

  const superRole = await prisma.role.upsert({
    where: { name: 'Super admin' },
    update: {},
    create: { name: 'Super admin', description: 'Full access to everything', isSuperAdmin: true },
  });

  for (const [name, keys] of Object.entries(ROLES)) {
    const role = await prisma.role.upsert({ where: { name }, update: {}, create: { name } });
    const existing = await prisma.rolePermission.count({ where: { roleId: role.id } });
    if (existing === 0) {
      await prisma.rolePermission.createMany({ data: keys.map((k) => ({ roleId: role.id, permissionId: idOf[k] })) });
    }
  }

  const email = process.env.SEED_ADMIN_EMAIL.toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email } });
  if (!exists) {
    await prisma.user.create({
      data: {
        name: 'Roshan',
        email,
        passwordHash: await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD, 10),
        // The first super admin has permanent access.
        accesses: { create: { roleId: superRole.id, startDate: startOfDay(PERMANENT_START), endDate: endOfDay(PERMANENT_END) } },
      },
    });
  }

  for (const name of ['Visakhapatnam', 'Kolkata', 'Haldia']) {
    await prisma.port.upsert({ where: { name_type: { name, type: 'INDIA_ARRIVAL' } }, update: {}, create: { name, country: 'India', type: 'INDIA_ARRIVAL' } });
  }
  for (const name of ['Birgunj', 'Nepalgunj']) {
    await prisma.port.upsert({ where: { name_type: { name, type: 'NEPAL_BORDER' } }, update: {}, create: { name, country: 'Nepal', type: 'NEPAL_BORDER' } });
  }
  for (const name of ['Shanghai', 'Ningbo', 'Qingdao', 'Shenzhen', 'Guangzhou']) {
    await prisma.port.upsert({ where: { name_type: { name, type: 'CHINA_DEPARTURE' } }, update: {}, create: { name, country: 'China', type: 'CHINA_DEPARTURE' } });
  }
  for (const name of ['TT', 'DAP', 'LC']) {
    await prisma.shipmentType.upsert({ where: { name }, update: {}, create: { name } });
  }

  // Starting document types. The owner edits this list in the app.
  for (const name of ['Bill of Lading', 'Commercial Invoice', 'Packing List', 'Certificate of Origin', 'Customs Declaration']) {
    await prisma.documentType.upsert({ where: { name }, update: {}, create: { name } });
  }

  // Shipments made before reminders existed get their reminder rows too.
  for (const job of await prisma.job.findMany({ select: { id: true } })) await syncReminders(job.id);

  console.log('Seed done. Super admin:', email);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
