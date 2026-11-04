const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission } = require('../lib/permissions');
const { checkCanGrant } = require('./roles');
const { removeFolder } = require('../lib/uploads');
const { DATE_TEXT, PERMANENT_START, PERMANENT_END, startOfDay, endOfDay, toDateText } = require('../lib/dates');

const router = express.Router();
router.use(requirePermission('users.manage'));

const fail = (status, message) => Object.assign(new Error(message), { status });

// ---------- What comes in ----------

const password = z.string().min(8, 'The password needs at least 8 characters');
const dateText = z.string().regex(DATE_TEXT, 'Pick a valid date');

// One role given to one person for a period. Leave the dates out and it is permanent.
const accessFields = {
  roleId: z.number({ message: 'Choose a role' }).int('Choose a role'),
  startDate: dateText.optional(),
  endDate: dateText.optional(),
  note: z.string().trim().optional().nullable(),
};

const person = {
  name: z.string().trim().min(1, 'Enter a name'),
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
};
const createBody = z.object({ ...person, password, ...accessFields });
const updateBody = z.object({ ...person, password: password.optional().or(z.literal('')), active: z.boolean().optional() });
const accessBody = z.object(accessFields);

function period(b) {
  const start = b.startDate || PERMANENT_START;
  const end = b.endDate || PERMANENT_END;
  if (end < start) throw fail(400, 'The end date cannot be before the start date.');
  return { start, end };
}

// ---------- What goes out ----------

const select = {
  id: true, name: true, email: true, active: true, lastLoginAt: true, lockedUntil: true, createdAt: true,
  accesses: {
    orderBy: [{ startDate: 'asc' }, { id: 'asc' }],
    select: { id: true, startDate: true, endDate: true, note: true, role: { select: { id: true, name: true, isSuperAdmin: true } } },
  },
};

function accessOut(a, now) {
  return {
    id: a.id,
    role: a.role,
    startDate: toDateText(a.startDate),
    endDate: toDateText(a.endDate),
    note: a.note,
    status: now < a.startDate ? 'upcoming' : now > a.endDate ? 'ended' : 'active',
  };
}

function userOut(u) {
  const now = new Date();
  const accesses = u.accesses.map((a) => accessOut(a, now));
  return { ...u, accesses, currentRoles: [...new Set(accesses.filter((a) => a.status === 'active').map((a) => a.role.name))] };
}

const fetchUser = async (id) => userOut(await prisma.user.findUnique({ where: { id }, select }));

// ---------- Rules ----------

async function loadTarget(id) {
  const user = await prisma.user.findUnique({ where: { id }, include: { accesses: { include: { role: true } } } });
  if (!user) throw fail(404, 'User not found.');
  return user;
}

const hasSuperAccess = (user) => user.accesses.some((a) => a.role.isSuperAdmin);
const isSuperToday = (user, accesses = user.accesses) => {
  const now = new Date();
  return user.active && accesses.some((a) => a.role.isSuperAdmin && a.startDate <= now && a.endDate >= now);
};

// Only a super admin can change anything about a super admin.
function guardSuperAdmin(req, target) {
  if (hasSuperAccess(target) && !req.access.isSuperAdmin) throw fail(403, 'Only the super admin can change a super admin.');
}

// Nobody changes their own access, so nobody can lock themselves out or give themselves more.
function notYourself(req, target) {
  if (target.id === req.user.id) throw fail(400, 'You cannot change your own access.');
}

// The system must always have at least one other active super admin when one is removed.
async function keepOneSuperAdmin(target, accessesAfter) {
  if (!isSuperToday(target) || isSuperToday(target, accessesAfter)) return;
  const now = new Date();
  const others = await prisma.user.count({
    where: { id: { not: target.id }, active: true, accesses: { some: { startDate: { lte: now }, endDate: { gte: now }, role: { isSuperAdmin: true } } } },
  });
  if (!others) throw fail(400, 'There must always be one active super admin.');
}

// Checks the role and the dates for a new or changed access. Returns the dates as day texts.
async function checkAccess(req, b) {
  const { start, end } = period(b);
  const role = await prisma.role.findUnique({ where: { id: b.roleId }, include: { permissions: { include: { permission: true } } } });
  if (!role) throw fail(400, 'That role does not exist.');
  if (role.isSuperAdmin) {
    if (!req.access.isSuperAdmin) throw fail(403, 'Only the super admin can give the super admin role.');
    if (end !== PERMANENT_END) throw fail(400, 'Super admin access cannot have an end date.');
  } else {
    // People can only give a role whose permissions they hold themselves.
    checkCanGrant(req.access, role.permissions.map((p) => p.permission.key));
  }
  return { start, end };
}

const accessData = (b, start, end) => ({ roleId: b.roleId, startDate: startOfDay(start), endDate: endOfDay(end), note: b.note || null });

// ---------- People ----------

router.get('/', async (req, res, next) => {
  try {
    res.json((await prisma.user.findMany({ select, orderBy: { name: 'asc' } })).map(userOut));
  } catch (err) { next(err); }
});

// A new person is created together with their first access. With no dates it is permanent.
router.post('/', async (req, res, next) => {
  try {
    const { password: plain, name, email, ...access } = createBody.parse(req.body);
    const { start, end } = await checkAccess(req, access);
    const id = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name, email, passwordHash: await bcrypt.hash(plain, 10) } });
      await tx.userAccess.create({ data: { userId: user.id, createdById: req.user.id, ...accessData(access, start, end) } });
      return user.id;
    });
    res.status(201).json(await fetchUser(id));
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { password: plain, ...data } = updateBody.parse(req.body);
    const target = await loadTarget(id);
    guardSuperAdmin(req, target);

    const deactivating = data.active === false && target.active;
    if (deactivating && id === req.user.id) throw fail(400, 'You cannot switch off your own account.');
    if (deactivating) await keepOneSuperAdmin(target, []);

    const update = { ...data };
    if (plain) {
      update.passwordHash = await bcrypt.hash(plain, 10);
      update.failedLogins = 0;
      update.lockedUntil = null;
    }
    await prisma.user.update({ where: { id }, data: update });
    // A switched off account or a new password ends every open session.
    if (deactivating || plain) {
      await prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    res.json(await fetchUser(id));
  } catch (err) { next(err); }
});

// Removes the person and their access. What they did stays in the history, without their name.
router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const target = await loadTarget(id);
    if (id === req.user.id) throw fail(400, 'You cannot delete your own account.');
    guardSuperAdmin(req, target);
    await keepOneSuperAdmin(target, []);
    await prisma.user.delete({ where: { id } });
    await removeFolder(`avatars/${id}`);
    res.json({ message: 'User deleted.' });
  } catch (err) { next(err); }
});

// ---------- Access: a role for a person for a period ----------

router.post('/:id/access', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const target = await loadTarget(id);
    notYourself(req, target);
    guardSuperAdmin(req, target);
    const b = accessBody.parse(req.body);
    const { start, end } = await checkAccess(req, b);
    await prisma.userAccess.create({ data: { userId: id, createdById: req.user.id, ...accessData(b, start, end) } });
    res.status(201).json(await fetchUser(id));
  } catch (err) { next(err); }
});

async function loadExisting(req) {
  const id = Number(req.params.id);
  const target = await loadTarget(id);
  const existing = target.accesses.find((a) => a.id === Number(req.params.accessId));
  if (!existing) throw fail(404, 'Access not found.');
  notYourself(req, target);
  guardSuperAdmin(req, target);
  return { id, target, existing };
}

router.put('/:id/access/:accessId', async (req, res, next) => {
  try {
    const { id, target, existing } = await loadExisting(req);
    const b = accessBody.parse(req.body);
    const { start, end } = await checkAccess(req, b);
    // What the list would look like after the change, to make sure a super admin is not lost.
    const newRole = await prisma.role.findUnique({ where: { id: b.roleId } });
    const after = target.accesses.map((a) => (a.id === existing.id
      ? { ...a, roleId: b.roleId, role: newRole, startDate: startOfDay(start), endDate: endOfDay(end) }
      : a));
    await keepOneSuperAdmin(target, after);
    await prisma.userAccess.update({ where: { id: existing.id }, data: accessData(b, start, end) });
    res.json(await fetchUser(id));
  } catch (err) { next(err); }
});

// Ends the access right now. It stays in the list as ended, so there is a record of it.
router.post('/:id/access/:accessId/stop', async (req, res, next) => {
  try {
    const { id, target, existing } = await loadExisting(req);
    const stopped = new Date(Date.now() - 1000);
    await keepOneSuperAdmin(target, target.accesses.map((a) => (a.id === existing.id ? { ...a, endDate: stopped } : a)));
    await prisma.userAccess.update({
      where: { id: existing.id },
      data: { endDate: stopped, startDate: existing.startDate > stopped ? stopped : existing.startDate },
    });
    res.json(await fetchUser(id));
  } catch (err) { next(err); }
});

router.delete('/:id/access/:accessId', async (req, res, next) => {
  try {
    const { id, target, existing } = await loadExisting(req);
    await keepOneSuperAdmin(target, target.accesses.filter((a) => a.id !== existing.id));
    await prisma.userAccess.delete({ where: { id: existing.id } });
    res.json(await fetchUser(id));
  } catch (err) { next(err); }
});

module.exports = router;
