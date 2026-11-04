const express = require('express');
const { z } = require('zod');
const prisma = require('../db');
const masterRouter = require('./masterRouter');
const { requirePermission } = require('../lib/permissions');

// Shipment types and document types are lists the owner edits in the app.
// Anyone who works with shipments or documents can read them. Only settings.manage changes them.
const readPerms = ['jobs.view', 'jobs.create', 'master.manage', 'documents.view', 'settings.manage'];
const writePerms = ['settings.manage'];
const name = z.string().trim().min(1, 'Enter a name');
const body = z.object({ name, active: z.boolean().optional() });
const sameName = (d) => ({ name: { equals: d.name, mode: 'insensitive' } });

const router = express.Router();

router.use('/document-types', masterRouter({
  model: 'documentType',
  label: 'Document type',
  body,
  duplicate: sameName,
  inUse: (id) => ({ documents: { some: { documentTypeId: id } } }),
  readPerms, writePerms, managePerms: writePerms,
}));

// Required documents per shipment type: PUT /shipment-types/:id/documents
router.put('/shipment-types/:id/documents', requirePermission('settings.manage'), async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    const { documents } = z.object({
      documents: z.array(z.object({ documentTypeId: z.number().int(), required: z.boolean() })),
    }).parse(req.body);
    const type = await prisma.shipmentType.findUnique({ where: { id }, include: { documents: true } });
    if (!type) return res.status(404).json({ message: 'Shipment type not found.' });

    const ids = documents.map((d) => d.documentTypeId);
    if ((await prisma.documentType.count({ where: { id: { in: ids } } })) !== new Set(ids).size) {
      return res.status(400).json({ message: 'One of those document types does not exist.' });
    }

    await prisma.shipmentTypeDocument.deleteMany({ where: { shipmentTypeId: id } });
    await prisma.shipmentTypeDocument.createMany({ data: documents.map((d) => ({ shipmentTypeId: id, ...d })) });
    await prisma.logAction('update', 'ShipmentTypeDocument', id, { documents }, { documents: type.documents.map(({ documentTypeId, required }) => ({ documentTypeId, required })) });
    res.json(await prisma.shipmentType.findUnique({ where: { id }, include: { documents: true } }));
  } catch (err) { next(err); }
});

router.use('/shipment-types', masterRouter({
  model: 'shipmentType',
  label: 'Shipment type',
  body,
  duplicate: sameName,
  inUse: (id) => ({ shipmentTypeId: id }),
  include: { documents: true },
  readPerms, writePerms, managePerms: writePerms,
}));

module.exports = router;
