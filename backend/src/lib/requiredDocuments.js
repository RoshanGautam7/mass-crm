const prisma = require('../db');

// The names of the required documents a shipment still has no upload for. Empty means the documentation can be complete.
// Optional documents never count. Only the shipment type's required documents do.
async function missingRequired(job) {
  const required = await prisma.shipmentTypeDocument.findMany({
    where: { shipmentTypeId: job.shipmentTypeId, required: true, documentType: { active: true } },
    include: { documentType: true },
    orderBy: { documentType: { name: 'asc' } },
  });
  if (!required.length) return [];

  // Every upload counts, whoever may see it on screen.
  const uploaded = await prisma.jobDocument.findMany({
    where: { jobId: job.id, documentTypeId: { in: required.map((r) => r.documentTypeId) } },
    select: { documentTypeId: true },
  });
  const have = new Set(uploaded.map((u) => u.documentTypeId));
  return required.filter((r) => !have.has(r.documentTypeId)).map((r) => r.documentType.name);
}

module.exports = { missingRequired };
