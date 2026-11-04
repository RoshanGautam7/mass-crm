const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission, DEFAULT_PERMISSIONS } = require('../lib/permissions');

const router = express.Router();
router.use(requirePermission('users.manage'));

const roleBody = z.object({
  name: z.string().trim().min(1, 'Enter a role name'),
  description: z.string().trim().optional().nullable(),
  permissionKeys: z.array(z.string()).default([]),
});

const shape = (r) => ({
  id: r.id,
  name: r.name,
  description: r.description,
  isSuperAdmin: r.isSuperAdmin,
  // How many different people have been given this role, now or in the past or future.
  userCount: new Set(r.accesses.map((a) => a.userId)).size,
  permissionKeys: r.permissions.map((p) => p.permission.key).sort(),
});
const include = { permissions: { include: { permission: true } }, accesses: { select: { userId: true } } };

// People can only give out permissions they hold themselves.
function checkCanGrant(access, keys) {
  const missing = keys.filter((k) => !access.has(k));
  if (missing.length) throw Object.assign(new Error('You can only give permissions that you have yourself.'), { status: 403 });
}

async function idsFor(keys) {
  const rows = await prisma.permission.findMany({ where: { key: { in: keys } } });
  if (rows.length !== new Set(keys).size) throw Object.assign(new Error('One of those permissions does not exist.'), { status: 400 });
  return rows.map((r) => r.id);
}

// The permissions the app's own screens and checks use. These cannot be removed.
const BUILT_IN = new Set(DEFAULT_PERMISSIONS.map(([key]) => key));

const permissionInclude = { roles: { include: { role: { select: { name: true } } } } };

const permissionShape = (p) => ({
  id: p.id,
  key: p.key,
  label: p.label,
  groupName: p.groupName,
  builtIn: BUILT_IN.has(p.key),
  roles: p.roles.map((r) => r.role.name).sort(),
});

// Permissions are not created in the app. Each one only works because the app's code checks for it,
// so a new one is added in the code and the seed. The screen lists them and shows which roles have each.
router.get('/permissions', async (req, res, next) => {
  try {
    const rows = await prisma.permission.findMany({ orderBy: [{ groupName: 'asc' }, { key: 'asc' }], include: permissionInclude });
    res.json(rows.map(permissionShape));
  } catch (err) { next(err); }
});

// Only for tidying up a permission that was added earlier and does nothing. Removing one takes it away from every role that had it.
router.delete('/permissions/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const found = await prisma.permission.findUnique({ where: { id }, include: permissionInclude });
    if (!found) return res.status(404).json({ message: 'Permission not found.' });
    const shaped = permissionShape(found);
    if (shaped.builtIn) return res.status(400).json({ message: 'The app itself uses this permission, so it cannot be removed.' });
    await prisma.permission.delete({ where: { id } });
    await prisma.logAction('permission_removed', 'Permission', id, { key: found.key, removedFromRoles: shaped.roles });
    res.json({ message: 'Permission removed.' });
  } catch (err) { next(err); }
});

router.get('/', async (req, res, next) => {
  try {
    res.json((await prisma.role.findMany({ orderBy: { id: 'asc' }, include })).map(shape));
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const { permissionKeys, ...data } = roleBody.parse(req.body);
    checkCanGrant(req.access, permissionKeys);
    const ids = await idsFor(permissionKeys);
    const role = await prisma.role.create({ data: { ...data, permissions: { create: ids.map((permissionId) => ({ permissionId })) } }, include });
    await prisma.logAction('update', 'RolePermission', role.id, { permissionKeys });
    res.status(201).json(shape(role));
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { permissionKeys, ...data } = roleBody.parse(req.body);
    const current = await prisma.role.findUnique({ where: { id }, include });
    if (!current) return res.status(404).json({ message: 'Role not found.' });
    if (current.isSuperAdmin) return res.status(400).json({ message: 'The super admin role cannot be changed.' });

    const before = shape(current).permissionKeys;
    checkCanGrant(req.access, permissionKeys.filter((k) => !before.includes(k)));
    const ids = await idsFor(permissionKeys);

    await prisma.rolePermission.deleteMany({ where: { roleId: id } });
    await prisma.rolePermission.createMany({ data: ids.map((permissionId) => ({ roleId: id, permissionId })) });
    await prisma.role.update({ where: { id }, data });
    await prisma.logAction('update', 'RolePermission', id, { permissionKeys }, { permissionKeys: before });
    res.json(shape(await prisma.role.findUnique({ where: { id }, include })));
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const role = await prisma.role.findUnique({ where: { id }, include });
    if (!role) return res.status(404).json({ message: 'Role not found.' });
    if (role.isSuperAdmin) return res.status(400).json({ message: 'The super admin role cannot be removed.' });
    if (role.accesses.length) return res.status(400).json({ message: 'People have been given this role, now or in the past. Remove it from their access first.' });
    await prisma.role.delete({ where: { id } });
    res.json({ message: 'Role removed.' });
  } catch (err) { next(err); }
});

module.exports = router;
module.exports.checkCanGrant = checkCanGrant;
module.exports.idsFor = idsFor;
