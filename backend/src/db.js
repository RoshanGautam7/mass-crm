const { PrismaClient } = require('@prisma/client');
const { requestContext, AUDITED_MODELS, clean } = require('./lib/audit');

const base = new PrismaClient();

function delegate(model) {
  return base[model.charAt(0).toLowerCase() + model.slice(1)];
}

async function writeLog(action, model, id, before, after) {
  const ctx = requestContext.getStore();
  await base.auditLog.create({
    data: {
      userId: ctx ? ctx.userId : null,
      action,
      entity: model,
      entityId: id == null ? null : String(id),
      before: clean(before) ?? undefined,
      after: clean(after) ?? undefined,
    },
  });
}

function recordId(row) {
  return row.id ?? row.jobId ?? null;
}

// One place that logs every create, update, delete and status change.
const audited = {};
for (const model of AUDITED_MODELS) {
  audited[model.charAt(0).toLowerCase() + model.slice(1)] = {
    async create({ args, query }) {
      const row = await query(args);
      await writeLog('create', model, recordId(row), null, row);
      return row;
    },
    async update({ args, query }) {
      const before = await delegate(model).findUnique({ where: args.where });
      const row = await query(args);
      const statusChanged = before && row.status !== undefined && before.status !== row.status;
      await writeLog(statusChanged ? 'status_change' : 'update', model, recordId(row), before, row);
      return row;
    },
    async delete({ args, query }) {
      const row = await query(args);
      await writeLog('delete', model, recordId(row), row, null);
      return row;
    },
  };
}

const prisma = base.$extends({ query: audited });

// For things the automatic layer cannot see (logins, downloads, settings keys).
prisma.logAction = (action, entity, entityId, after, before) => writeLog(action, entity, entityId, before ?? null, after);

module.exports = prisma;
