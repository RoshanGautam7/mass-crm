const express = require('express');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');
const { limits, receiveFile, storeFile, removeStored, existingFile, sendFile } = require('../lib/uploads');
const { findVisible } = require('./jobs');
const { STATUS_ORDER } = require('../lib/jobStatus');
const { missingRequired } = require('../lib/requiredDocuments');

const router = express.Router();
const fail = (status, message) => Object.assign(new Error(message), { status });
const LOCKED = 'This shipment is complete, so documents can no longer be added or removed.';

// Only what the screen needs. The path on the server is never sent out.
const docOut = (d) => ({
  id: d.id,
  jobId: d.jobId,
  documentTypeId: d.documentTypeId,
  documentType: d.documentType.name,
  originalName: d.originalName,
  sizeBytes: d.sizeBytes,
  uploadedAt: d.uploadedAt,
  uploadedBy: d.uploadedBy || null,
});

async function listDocuments(req, job) {
  const docs = await prisma.jobDocument.findMany({
    where: { jobId: job.id, uploadedAt: visibleFrom(req.access, 'documents.view') },
    include: { documentType: true },
    orderBy: { uploadedAt: 'desc' },
  });
  const users = await prisma.user.findMany({ where: { id: { in: docs.map((d) => d.uploadedById).filter(Boolean) } }, select: { id: true, name: true } });
  const nameOf = Object.fromEntries(users.map((u) => [u.id, u.name]));
  return docs.map((d) => docOut({ ...d, uploadedBy: nameOf[d.uploadedById] }));
}

// The checklist: every document this shipment type needs, with whether it has been uploaded.
async function checklistFor(job, docs) {
  const required = await prisma.shipmentTypeDocument.findMany({
    where: { shipmentTypeId: job.shipmentTypeId, documentType: { active: true } },
    include: { documentType: true },
    orderBy: { documentType: { name: 'asc' } },
  });
  return required.map((r) => {
    const count = docs.filter((d) => d.documentTypeId === r.documentTypeId).length;
    return { documentTypeId: r.documentTypeId, name: r.documentType.name, required: r.required, uploaded: count > 0, count };
  });
}

router.get('/:id/documents', requirePermission('documents.view'), async (req, res, next) => {
  try {
    const job = await findVisible(req, Number(req.params.id));
    const documents = await listDocuments(req, job);
    const checklist = await checklistFor(job, documents);
    res.json({
      documents,
      checklist,
      missingRequired: checklist.filter((c) => c.required && !c.uploaded).length,
      limits: await limits(),
    });
  } catch (err) { next(err); }
});

router.post('/:id/documents', requirePermission('documents.upload'), async (req, res, next) => {
  try {
    const job = await findVisible(req, Number(req.params.id));
    if (job.status === 'COMPLETE') throw fail(400, LOCKED);
    // Size, type and content are checked here. Nothing is saved until the document type is checked too.
    const upload = await receiveFile(req, res);
    const documentTypeId = Number(req.body.documentTypeId);
    const type = Number.isInteger(documentTypeId) ? await prisma.documentType.findUnique({ where: { id: documentTypeId } }) : null;
    if (!type || !type.active) throw fail(400, 'Choose which document this is.');

    // Random name on disk. The original name is only kept for showing and for the download.
    const stored = await storeFile(String(job.id), upload);

    const doc = await prisma.jobDocument.create({
      data: { jobId: job.id, documentTypeId, originalName: upload.originalName, filePath: stored, sizeBytes: upload.size, uploadedById: req.user.id },
      include: { documentType: true },
    });
    res.status(201).json(docOut({ ...doc, uploadedBy: req.user.name }));
  } catch (err) { next(err); }
});

async function findDocument(req) {
  const job = await findVisible(req, Number(req.params.id));
  const doc = await prisma.jobDocument.findFirst({
    where: { id: Number(req.params.docId), jobId: job.id, uploadedAt: visibleFrom(req.access, 'documents.view') },
  });
  if (!doc) throw fail(404, 'Document not found.');
  return doc;
}

// Files are only ever sent from here, after the permission check.
router.get('/:id/documents/:docId/download', requirePermission('documents.view'), async (req, res, next) => {
  try {
    const doc = await findDocument(req);
    const file = await existingFile(doc.filePath);
    await prisma.logAction('download', 'JobDocument', doc.id, { originalName: doc.originalName });
    sendFile(res, file, doc.originalName);
  } catch (err) { next(err); }
});

router.delete('/:id/documents/:docId', requirePermission('documents.upload'), async (req, res, next) => {
  try {
    const doc = await findDocument(req);
    const owner = await prisma.job.findUnique({ where: { id: doc.jobId }, select: { status: true } });
    if (owner.status === 'COMPLETE') throw fail(400, LOCKED);
    await prisma.jobDocument.delete({ where: { id: doc.id } });
    await removeStored(doc.filePath);

    // The documentation can only be complete while every required document is uploaded. If this removal breaks that
    // before the shipment has reached the India port, the sign-off is reopened, and the page says so.
    const job = await prisma.job.findUnique({ where: { id: doc.jobId } });
    let reopened = false;
    if (job.documentsDoneAt && STATUS_ORDER.indexOf(job.status) < STATUS_ORDER.indexOf('AT_INDIA_PORT') && (await missingRequired(job)).length) {
      await prisma.job.update({ where: { id: job.id }, data: { documentsDoneAt: null, documentsDoneById: null } });
      await prisma.logAction('documentation_reopened', 'Job', job.id, { by: req.user.name, because: 'a required document was removed' });
      reopened = true;
    }
    res.json({
      message: reopened ? 'Document removed. The documentation was reopened, because a required document is now missing.' : 'Document removed.',
      reopened,
    });
  } catch (err) { next(err); }
});

module.exports = router;
