// Module 3 check: liners, ports and parties. Run with: npm test
require('dotenv').config();
const bcrypt = require('bcryptjs');
const app = require('../src/app');
const prisma = require('../src/db');
const { createUser, giveAccess, makeRole } = require('./helpers/users');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.job.deleteMany({ where: { billNumber: { startsWith: 'M3TEST' } } });
  await prisma.liner.deleteMany({ where: { name: { startsWith: 'M3 ' } } });
  await prisma.port.deleteMany({ where: { name: { startsWith: 'M3 ' } } });
  await prisma.party.deleteMany({ where: { name: { startsWith: 'M3 ' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm3test' } } });
}

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, path, body, token) => {
    const res = await fetch(base + path, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  };
  const login = async (email, password) => (await call('POST', '/auth/login', { email, password })).data.accessToken;
  const A = await login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);

  // A reception user can read but not change master data.
  const reception = await prisma.role.findUnique({ where: { name: 'Reception' } });
  await createUser({ name: 'M3 Reception', email: 'm3test.rec@massgroup.local', password: 'Passw0rd!x', roleId: reception.id });
  const R = await login('m3test.rec@massgroup.local', 'Passw0rd!x');

  // Liners
  let r = await call('POST', '/liners', { name: 'M3 Maersk', contact: '98000' }, A);
  check('liner created', r.status === 201 && r.data.active === true);
  const linerId = r.data.id;
  r = await call('POST', '/liners', { name: 'm3 maersk' }, A);
  check('same name in other letters is refused', r.status === 409);
  r = await call('GET', '/liners?search=m3 mae', null, A);
  check('search finds it, ignoring letter case', r.status === 200 && r.data.length === 1);
  r = await call('PUT', `/liners/${linerId}`, { name: 'M3 Maersk', contact: '98111', active: false }, A);
  check('liner can be switched off', r.status === 200 && r.data.active === false);
  r = await call('GET', '/liners?search=m3 mae', null, A);
  check('switched off liner is hidden from the type-ahead', r.data.length === 0);
  r = await call('GET', '/liners', null, A);
  check('full list still shows switched off liners', r.data.some((l) => l.id === linerId));

  // Ports
  r = await call('POST', '/ports', { name: 'M3 Dalian', type: 'CHINA_DEPARTURE' }, A);
  check('port added with only a name and type', r.status === 201 && r.data.country === 'China');
  const portId = r.data.id;
  r = await call('POST', '/ports', { name: 'M3 Dalian', type: 'INDIA_ARRIVAL' }, A);
  check('same name is allowed for a different port type', r.status === 201 && r.data.country === 'India');
  r = await call('POST', '/ports', { name: 'M3 Dalian', type: 'CHINA_DEPARTURE' }, A);
  check('same name and type is refused', r.status === 409);
  r = await call('POST', '/ports', { name: 'M3 Odd', type: 'MOON' }, A);
  check('bad port type refused', r.status === 400);
  r = await call('GET', '/ports?type=INDIA_ARRIVAL', null, A);
  check('ports can be filtered by type', r.data.length >= 3 && r.data.every((p) => p.type === 'INDIA_ARRIVAL'));

  // Parties
  r = await call('POST', '/parties', { name: 'M3 Himal Steel', contactPerson: 'Ram', phone: '9801', email: '', factoryAddress: 'Birgunj' }, A);
  check('party created, empty email allowed', r.status === 201 && r.data.email === null);
  const partyId = r.data.id;
  r = await call('POST', '/parties', { name: 'M3 Bad Mail', email: 'nope' }, A);
  check('bad party email refused', r.status === 400);

  // Many at once
  r = await call('POST', '/parties/bulk', { names: ['M3 Bulk One', 'M3 Bulk Two', 'm3 bulk one', 'M3 Himal Steel', '  '] }, A);
  check('bulk add skips repeats and names that exist', r.status === 200 && r.data.added.length === 2 && r.data.skipped.includes('M3 Himal Steel'));
  r = await call('POST', '/ports/bulk', { names: ['M3 Tianjin'], type: 'CHINA_DEPARTURE' }, A);
  check('bulk ports use the chosen type', r.status === 200 && r.data.added.length === 1);

  // Permissions
  r = await call('GET', '/parties?search=himal', null, R);
  check('reception can see party names', r.status === 200 && r.data.length >= 1);
  r = await call('POST', '/liners', { name: 'M3 Nope' }, R);
  check('reception cannot add a liner', r.status === 403);
  r = await call('PUT', `/parties/${partyId}`, { name: 'M3 Changed' }, R);
  check('reception cannot edit a party', r.status === 403);
  r = await call('GET', '/liners', null);
  check('master data needs a login', r.status === 401);

  // In use
  const shipmentType = await prisma.shipmentType.findFirst();
  const india = await prisma.port.findFirst({ where: { type: 'INDIA_ARRIVAL', name: 'Kolkata' } });
  await prisma.job.create({
    data: { billNumber: 'M3TEST-1', partyId, linerId, shipmentTypeId: shipmentType.id, containerSize: '40ft', quantity: 1, departurePortId: portId, indiaPortId: india.id, borderEntry: 'BIRGUNJ', transportMode: 'RAIL' },
  });
  for (const [path, id, what] of [['liners', linerId, 'liner'], ['ports', portId, 'port'], ['parties', partyId, 'party']]) {
    r = await call('DELETE', `/${path}/${id}`, null, A);
    check(`${what} used by a shipment cannot be deleted`, r.status === 400);
  }
  await prisma.job.deleteMany({ where: { billNumber: 'M3TEST-1' } });
  r = await call('DELETE', `/parties/${partyId}`, null, A);
  check('unused party can be deleted', r.status === 200);

  const logs = await prisma.auditLog.findMany({ where: { entity: 'Liner', entityId: String(linerId) } });
  check('master data changes are audited', logs.some((l) => l.action === 'create') && logs.some((l) => l.action === 'update'));

  await cleanup();
  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
