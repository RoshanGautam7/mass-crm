const express = require('express');
const prisma = require('../db');
const { requirePermission, visibleFrom } = require('../lib/permissions');

const router = express.Router();

// Newest first. People with temporary access only see entries from their start date on.
router.get('/', requirePermission('audit.view'), async (req, res, next) => {
  try {
    const { entity, entityId } = req.query;
    const take = Math.min(Number(req.query.limit) || 50, 200);
    const rows = await prisma.auditLog.findMany({
      where: {
        ...(entity ? { entity: String(entity) } : {}),
        ...(entityId ? { entityId: String(entityId) } : {}),
        createdAt: visibleFrom(req.access, 'audit.view'),
      },
      orderBy: { createdAt: 'desc' },
      take,
    });
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

module.exports = router;
