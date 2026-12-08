const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { requirePermission } = require('../lib/permissions');

// Feature ideas and bugs found. Only the owner and super admin can open this.
const router = express.Router();
router.use(requirePermission('feedback.manage'));

const fail = (status, message) => Object.assign(new Error(message), { status });

const KINDS = ['FEATURE', 'BUG'];
const STATUSES = ['NEW', 'PLANNED', 'DONE', 'WONT_DO'];

const body = z.object({
  kind: z.enum(KINDS, { message: 'Choose feature idea or bug' }),
  title: z.string().trim().min(1, 'Write a short title').max(200, 'Keep the title under 200 letters'),
  details: z.string().trim().max(4000, 'Keep the details under 4000 letters').optional().nullable(),
  status: z.enum(STATUSES, { message: 'Choose a status' }).optional(),
});

async function withNames(rows) {
  const ids = [...new Set(rows.map((r) => r.createdById).filter(Boolean))];
  const users = await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({ ...r, createdBy: names.get(r.createdById) || null }));
}

router.get('/', async (req, res, next) => {
  try {
    const { kind, status } = req.query;
    const rows = await prisma.feedback.findMany({
      where: { ...(KINDS.includes(kind) ? { kind } : {}), ...(STATUSES.includes(status) ? { status } : {}) },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
    res.json(await withNames(rows));
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const b = body.parse(req.body);
    const row = await prisma.feedback.create({ data: { kind: b.kind, title: b.title, details: b.details || null, status: b.status || 'NEW', createdById: req.user.id } });
    res.status(201).json((await withNames([row]))[0]);
  } catch (err) { next(err); }
});

router.put('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!(await prisma.feedback.findUnique({ where: { id } }))) throw fail(404, 'Item not found.');
    const b = body.partial().parse(req.body);
    const row = await prisma.feedback.update({ where: { id }, data: { ...b, ...(b.details !== undefined ? { details: b.details || null } : {}) } });
    res.json((await withNames([row]))[0]);
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!(await prisma.feedback.findUnique({ where: { id } }))) throw fail(404, 'Item not found.');
    await prisma.feedback.delete({ where: { id } });
    res.json({ message: 'Removed.' });
  } catch (err) { next(err); }
});

module.exports = router;
