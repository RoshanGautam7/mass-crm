const express = require('express');
const prisma = require('../db');
const { requirePermission } = require('../lib/permissions');
const { receiveFile, storeFile, removeStored, existingFile, sendFile } = require('../lib/uploads');

const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });

// The two papers a party has: its PAN document and its EXIM code document.
const KINDS = { pan: 'PAN', exim: 'EXIM' };
const NAMES = { PAN: 'PAN document', EXIM: 'EXIM code document' };

function kindOf(req) {
  const kind = KINDS[String(req.params.kind).toLowerCase()];
  if (!kind) throw fail(404, 'That kind of document does not exist. Use pan or exim.');
  return kind;
}

async function partyOf(req) {
  const party = await prisma.party.findUnique({ where: { id: Number(req.params.id) } });
  if (!party) throw fail(404, 'Party not found.');
  return party;
}

const out = (d) => ({ kind: d.kind, originalName: d.originalName, sizeBytes: d.sizeBytes, uploadedAt: d.uploadedAt });

// Putting a paper in is for people who manage master data. A new upload replaces the old one.
router.post('/:id/documents/:kind', requirePermission('master.manage'), async (req, res, next) => {
  try {
    const kind = kindOf(req);
    const party = await partyOf(req);
    const upload = await receiveFile(req, res);
    const stored = await storeFile(`parties/${party.id}`, upload);
    const data = { originalName: upload.originalName, filePath: stored, sizeBytes: upload.size, uploadedById: req.user.id, uploadedAt: new Date() };

    const old = await prisma.partyDocument.findUnique({ where: { partyId_kind: { partyId: party.id, kind } } });
    const doc = old
      ? await prisma.partyDocument.update({ where: { id: old.id }, data })
      : await prisma.partyDocument.create({ data: { partyId: party.id, kind, ...data } });
    if (old) await removeStored(old.filePath);
    res.status(old ? 200 : 201).json(out(doc));
  } catch (err) { next(err); }
});

// Taking one out is the same.
router.delete('/:id/documents/:kind', requirePermission('master.manage'), async (req, res, next) => {
  try {
    const kind = kindOf(req);
    const party = await partyOf(req);
    const doc = await prisma.partyDocument.findUnique({ where: { partyId_kind: { partyId: party.id, kind } } });
    if (!doc) throw fail(404, `This party has no ${NAMES[kind]}.`);
    await prisma.partyDocument.delete({ where: { id: doc.id } });
    await removeStored(doc.filePath);
    res.json({ message: `${NAMES[kind]} removed.` });
  } catch (err) { next(err); }
});

// Files are only ever sent from here, after the permission check. People who work with documents can open them too.
router.get('/:id/documents/:kind/download', requirePermission('master.manage', 'documents.view'), async (req, res, next) => {
  try {
    const kind = kindOf(req);
    const party = await partyOf(req);
    const doc = await prisma.partyDocument.findUnique({ where: { partyId_kind: { partyId: party.id, kind } } });
    if (!doc) throw fail(404, `This party has no ${NAMES[kind]}.`);
    const file = await existingFile(doc.filePath);
    await prisma.logAction('download', 'PartyDocument', doc.id, { party: party.name, kind, originalName: doc.originalName });
    sendFile(res, file, doc.originalName);
  } catch (err) { next(err); }
});

module.exports = router;
