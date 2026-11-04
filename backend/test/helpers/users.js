// Making people for tests. A person's access is a role for a period, so these make that in one line.
const bcrypt = require('bcryptjs');
const prisma = require('../../src/db');
const { PERMANENT_START, PERMANENT_END, startOfDay, endOfDay } = require('../../src/lib/dates');

// A person with one role. Permanent unless from and to are given as day texts like '2026-11-04'.
async function createUser({ name, email, password = 'Passw0rd!x', roleId, active = true, from = PERMANENT_START, to = PERMANENT_END }) {
  return prisma.user.create({
    data: {
      name,
      email,
      active,
      passwordHash: await bcrypt.hash(password, 10),
      accesses: { create: { roleId, startDate: startOfDay(from), endDate: endOfDay(to) } },
    },
  });
}

// Gives a person a role for a period. startDate and endDate are real dates, for exact times in a test.
function giveAccess(userId, roleId, startDate, endDate) {
  return prisma.userAccess.create({ data: { userId, roleId, startDate, endDate } });
}

// A small role holding just these permissions, for giving a person one thing for a few days.
async function makeRole(name, keys) {
  const permissions = await prisma.permission.findMany({ where: { key: { in: keys } } });
  return prisma.role.create({ data: { name, permissions: { create: permissions.map((p) => ({ permissionId: p.id })) } } });
}

module.exports = { createUser, giveAccess, makeRole };
