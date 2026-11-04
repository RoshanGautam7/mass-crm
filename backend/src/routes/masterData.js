const express = require('express');
const { z } = require('zod');
const masterRouter = require('./masterRouter');
const { removeFolder } = require('../lib/uploads');

const text = z.string().trim().optional().nullable().transform((v) => v || null);
const name = z.string().trim().min(1, 'Enter a name');

const COUNTRY = { CHINA_DEPARTURE: 'China', INDIA_ARRIVAL: 'India', NEPAL_BORDER: 'Nepal' };
const portType = z.enum(['CHINA_DEPARTURE', 'INDIA_ARRIVAL', 'NEPAL_BORDER'], { message: 'Choose a port type' });

const router = express.Router();

router.use('/liners', masterRouter({
  model: 'liner',
  label: 'Liner',
  body: z.object({ name, contact: text, active: z.boolean().optional() }),
  duplicate: (d) => ({ name: { equals: d.name, mode: 'insensitive' } }),
  inUse: (id) => ({ linerId: id }),
}));

router.use('/ports', masterRouter({
  model: 'port',
  label: 'Port',
  // Country follows the port type when it is not typed, so "Add new" only needs a name.
  body: z.object({ name, country: text, type: portType, active: z.boolean().optional() })
    .transform((d) => ({ ...d, country: d.country || COUNTRY[d.type] })),
  duplicate: (d) => ({ name: { equals: d.name, mode: 'insensitive' }, type: d.type }),
  inUse: (id) => ({ OR: [{ departurePortId: id }, { indiaPortId: id }] }),
  bulkDefaults: ({ type }) => ({ type }),
  listWhere: (q) => (q.type ? { type: String(q.type) } : {}),
}));

router.use('/parties', masterRouter({
  model: 'party',
  label: 'Party',
  hasActive: false,
  body: z.object({
    name,
    contactPerson: text,
    phone: text,
    email: z.string().trim().email('Enter a valid email').optional().nullable().or(z.literal('')).transform((v) => v || null),
    factoryAddress: text,
    panNumber: z.string().trim().optional().nullable().transform((v) => v || null)
      .refine((v) => v === null || /^\d{9}$/.test(v), 'A PAN number has 9 digits.'),
    eximCode: z.string().trim().max(30, 'The EXIM code is too long.').optional().nullable().transform((v) => v || null),
  }),
  duplicate: (d) => ({ name: { equals: d.name, mode: 'insensitive' } }),
  inUse: (id) => ({ partyId: id }),
  // The PAN and EXIM papers. Only the file name and size go out, never where it is stored.
  include: { documents: { select: { kind: true, originalName: true, sizeBytes: true, uploadedAt: true } } },
  unique: [['panNumber', 'PAN number'], ['eximCode', 'EXIM code']],
  // PAN and EXIM details are for people who manage master data and people who work with documents (customs).
  // Everyone else who can see parties sees the name and contact details only.
  shape: (row, access) => {
    if (access.has('master.manage') || access.has('documents.view')) return row;
    const { panNumber, eximCode, documents, ...rest } = row;
    return rest;
  },
  cleanup: (id) => removeFolder(`parties/${id}`),
}));

module.exports = router;
