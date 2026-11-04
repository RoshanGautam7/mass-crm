const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission } = require('../lib/permissions');

// One router for liners, ports and parties. Each one passes in its own small settings.
//   model: prisma model name, e.g. 'liner'
//   body: zod schema for one record
//   duplicate(data): where clause that finds a record with the same name
//   inUse(id): where clause on jobs that use this record
//   bulkDefaults(): extra fields used when adding many names at once
//   include: extra data to load with each row. readPerms, writePerms, managePerms: who can read, add and change
//   unique: other fields that must not repeat, as [['panNumber', 'PAN number']]
//   shape(row, access): what a given person is allowed to see of a row, for example hiding private fields
//   cleanup(id): runs after a record is deleted, for example to remove its files
function masterRouter({ model, label, body, duplicate, inUse, hasActive = true, bulkDefaults = () => ({}), listWhere = () => ({}), include, unique = [], shape = (row) => row, cleanup, readPerms = ['jobs.view', 'jobs.create', 'master.manage'], writePerms = ['jobs.create', 'master.manage'], managePerms = ['master.manage'] }) {
  const router = express.Router();
  const db = () => prisma[model];
  const canRead = requirePermission(...readPerms);
  const canAdd = requirePermission(...writePerms);
  const canManage = requirePermission(...managePerms);
  const same = `${label} with that name already exists.`;
  const withInclude = include ? { include } : {};

  async function ensureNew(data, exceptId) {
    const other = exceptId ? { id: { not: exceptId } } : {};
    const found = await db().findFirst({ where: { ...duplicate(data), ...other } });
    if (found) throw Object.assign(new Error(`A ${same}`), { status: 409 });
    for (const [field, what] of unique) {
      if (data[field] && (await db().findFirst({ where: { [field]: data[field], ...other } }))) {
        throw Object.assign(new Error(`Another ${label.toLowerCase()} already has this ${what}.`), { status: 409 });
      }
    }
  }

  // Search for the type-ahead (?search=abc) or the full list for the master data screen.
  router.get('/', canRead, async (req, res, next) => {
    try {
      const search = String(req.query.search || '').trim();
      const rows = await db().findMany({
        where: {
          ...listWhere(req.query),
          ...(search ? { name: { contains: search, mode: 'insensitive' }, ...(hasActive ? { active: true } : {}) } : {}),
        },
        orderBy: { name: 'asc' },
        ...withInclude,
        ...(search ? { take: 8 } : {}),
      });
      res.json(rows.map((r) => shape(r, req.access)));
    } catch (err) { next(err); }
  });

  // The type-ahead "Add new" and the master data screen both use this.
  router.post('/', canAdd, async (req, res, next) => {
    try {
      const data = body.parse(req.body);
      await ensureNew(data);
      res.status(201).json(shape(await db().create({ data, ...withInclude }), req.access));
    } catch (err) { next(err); }
  });

  // Paste many names, one per line. Names that already exist are skipped.
  router.post('/bulk', canManage, async (req, res, next) => {
    try {
      const { names, ...extra } = z.object({ names: z.array(z.string()).min(1, 'Paste at least one name') }).passthrough().parse(req.body);
      const clean = [...new Set(names.map((n) => n.trim()).filter(Boolean))];
      const added = [];
      const skipped = [];
      for (const name of clean) {
        const data = body.parse({ ...bulkDefaults(extra), name });
        if (await db().findFirst({ where: duplicate(data) })) skipped.push(name);
        else { await db().create({ data }); added.push(name); }
      }
      res.json({ added, skipped });
    } catch (err) { next(err); }
  });

  router.put('/:id', canManage, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      const data = body.parse(req.body);
      await ensureNew(data, id);
      res.json(shape(await db().update({ where: { id }, data, ...withInclude }), req.access));
    } catch (err) { next(err); }
  });

  router.delete('/:id', canManage, async (req, res, next) => {
    try {
      const id = Number(req.params.id);
      if (await prisma.job.count({ where: inUse(id) })) {
        const advice = hasActive ? ' Switch it off instead.' : '';
        return res.status(400).json({ message: `Shipments already use this ${label.toLowerCase()}.${advice}` });
      }
      await db().delete({ where: { id } });
      if (cleanup) await cleanup(id);
      res.json({ message: `${label} removed.` });
    } catch (err) { next(err); }
  });

  return router;
}

module.exports = masterRouter;
