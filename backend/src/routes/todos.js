const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const { DATE_TEXT, startOfDay, toDateText } = require('../lib/dates');

// To do lists. Everyone has their own list and can add to it. Someone with todos.assign
// can also give items to other people and see anyone's list.
const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });

const fields = {
  title: z.string().trim().min(1, 'Write what needs to be done').max(200, 'Keep the title under 200 letters'),
  notes: z.string().trim().max(2000, 'Keep the notes under 2000 letters').optional().nullable(),
  dueDate: z.string().regex(DATE_TEXT, 'Pick a valid date').optional().nullable().or(z.literal('')),
  assignedToId: z.number().int().optional(),
};
const createBody = z.object(fields);
const updateBody = z.object({ ...fields, title: fields.title.optional(), done: z.boolean().optional() });

const shape = (t, users) => ({
  id: t.id,
  title: t.title,
  notes: t.notes,
  dueDate: t.dueDate ? toDateText(t.dueDate) : null,
  done: t.done,
  doneAt: t.doneAt,
  createdAt: t.createdAt,
  assignedToId: t.assignedToId,
  assignedTo: users.get(t.assignedToId) || null,
  createdById: t.createdById,
  createdBy: users.get(t.createdById) || null,
});

const nameMap = async (ids) => {
  const rows = await prisma.user.findMany({ where: { id: { in: [...new Set(ids.filter(Boolean))] } }, select: { id: true, name: true } });
  return new Map(rows.map((u) => [u.id, u.name]));
};

const dateOrNull = (v) => (v ? startOfDay(v) : null);

// People an item can be given to. Only for those who may assign.
router.get('/people', async (req, res, next) => {
  try {
    if (!req.access.has('todos.assign')) throw fail(403, 'You do not have permission to do this.');
    res.json(await prisma.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }));
  } catch (err) { next(err); }
});

// My list by default. ?userId=5 or ?userId=all needs todos.assign. Open items first, then done ones.
router.get('/', async (req, res, next) => {
  try {
    const which = req.query.userId;
    let where = { assignedToId: req.user.id };
    if (which && String(which) !== String(req.user.id)) {
      if (!req.access.has('todos.assign')) throw fail(403, 'You can only see your own to do list.');
      where = which === 'all' ? {} : { assignedToId: Number(which) };
    }
    const rows = await prisma.todo.findMany({ where, orderBy: [{ done: 'asc' }, { dueDate: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }], take: 500 });
    const users = await nameMap(rows.flatMap((t) => [t.assignedToId, t.createdById]));
    res.json(rows.map((t) => shape(t, users)));
  } catch (err) { next(err); }
});

router.post('/', async (req, res, next) => {
  try {
    const body = createBody.parse(req.body);
    const assignedToId = body.assignedToId ?? req.user.id;
    if (assignedToId !== req.user.id) {
      if (!req.access.has('todos.assign')) throw fail(403, 'You can only add items to your own list.');
      const person = await prisma.user.findUnique({ where: { id: assignedToId } });
      if (!person || !person.active) throw fail(400, 'Choose an active person.');
    }
    const todo = await prisma.todo.create({
      data: { title: body.title, notes: body.notes || null, dueDate: dateOrNull(body.dueDate), assignedToId, createdById: req.user.id },
    });
    res.status(201).json(shape(todo, await nameMap([todo.assignedToId, todo.createdById])));
  } catch (err) { next(err); }
});

// Anyone can tick off or reopen their own items. Changing the words, the date or the person is for whoever
// may assign, or for the person who made an item for themselves.
router.put('/:id', async (req, res, next) => {
  try {
    const todo = await prisma.todo.findUnique({ where: { id: Number(req.params.id) } });
    const assigner = req.access.has('todos.assign');
    if (!todo || (todo.assignedToId !== req.user.id && !assigner)) throw fail(404, 'To do item not found.');
    const body = updateBody.parse(req.body);
    const canEdit = assigner || (todo.createdById === req.user.id && todo.assignedToId === req.user.id);
    const touchesDetails = ['title', 'notes', 'dueDate', 'assignedToId'].some((k) => body[k] !== undefined);
    if (touchesDetails && !canEdit) throw fail(403, 'Only the person who gave you this item can change it. You can still tick it off.');

    const data = {};
    if (body.title !== undefined) data.title = body.title;
    if (body.notes !== undefined) data.notes = body.notes || null;
    if (body.dueDate !== undefined) data.dueDate = dateOrNull(body.dueDate);
    if (body.assignedToId !== undefined && body.assignedToId !== todo.assignedToId) {
      if (!assigner) throw fail(403, 'You can only keep items on your own list.');
      const person = await prisma.user.findUnique({ where: { id: body.assignedToId } });
      if (!person || !person.active) throw fail(400, 'Choose an active person.');
      data.assignedToId = body.assignedToId;
    }
    if (body.done !== undefined && body.done !== todo.done) {
      data.done = body.done;
      data.doneAt = body.done ? new Date() : null;
    }
    const saved = await prisma.todo.update({ where: { id: todo.id }, data });
    res.json(shape(saved, await nameMap([saved.assignedToId, saved.createdById])));
  } catch (err) { next(err); }
});

router.delete('/:id', async (req, res, next) => {
  try {
    const todo = await prisma.todo.findUnique({ where: { id: Number(req.params.id) } });
    const assigner = req.access.has('todos.assign');
    if (!todo || (todo.assignedToId !== req.user.id && !assigner)) throw fail(404, 'To do item not found.');
    if (!assigner && !(todo.createdById === req.user.id && todo.assignedToId === req.user.id)) {
      throw fail(403, 'Only the person who gave you this item can remove it.');
    }
    await prisma.todo.delete({ where: { id: todo.id } });
    res.json({ message: 'Removed.' });
  } catch (err) { next(err); }
});

module.exports = router;
