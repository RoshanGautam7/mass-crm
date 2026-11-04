// Module 2 check: roles, users, permissions and dated access. Run with: npm test
require('dotenv').config();
const app = require('../src/app');
const prisma = require('../src/db');
const { loadAccess } = require('../src/lib/permissions');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.user.deleteMany({ where: { email: { startsWith: 'm2test' } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: 'M2 ' } } });
  await prisma.permission.deleteMany({ where: { key: { startsWith: 'm2test.' } } });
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
  const login = async (email, password) => (await call('POST', '/auth/login', { email, password })).data;

  const admin = await login(process.env.SEED_ADMIN_EMAIL, process.env.SEED_ADMIN_PASSWORD);
  const A = admin.accessToken;

  // Departments are gone: a role is the one thing that decides access
  let r = await call('GET', '/departments', null, A);
  check('there are no departments any more', r.status === 404);
  r = await call('GET', '/temp-assignments', null, A);
  check('and no separate temporary access, it is all dated access', r.status === 404);

  // Permissions are not created in the app. A leftover custom one is made straight in the database for these checks.
  r = await call('POST', '/roles/permissions', { key: 'm2test.thing', label: 'Test thing', groupName: 'Test' }, A);
  check('permissions can no longer be created in the app', r.status === 404);
  r = await call('PUT', '/roles/permissions/1', { label: 'x', groupName: 'x' }, A);
  check('or reworded in the app', r.status === 404);
  await prisma.permission.create({ data: { key: 'm2test.thing', label: 'Test thing', groupName: 'Test' } });

  // Roles
  r = await call('POST', '/roles', { name: 'M2 Manager', permissionKeys: ['users.manage', 'jobs.view', 'm2test.thing'] }, A);
  check('role created with permissions', r.status === 201 && r.data.permissionKeys.length === 3);
  const roleId = r.data.id;
  r = await call('PUT', `/roles/${roleId}`, { name: 'M2 Manager', description: 'Edited', permissionKeys: ['users.manage', 'jobs.view'] }, A);
  check('role permissions can be changed', r.status === 200 && r.data.permissionKeys.length === 2);
  const superRole = await prisma.role.findFirst({ where: { isSuperAdmin: true } });
  r = await call('PUT', `/roles/${superRole.id}`, { name: 'Super admin', permissionKeys: [] }, A);
  check('super admin role cannot be changed', r.status === 400);
  const docsRole = (await call('POST', '/roles', { name: 'M2 Docs', permissionKeys: ['documents.upload'] }, A)).data;
  const viewerRole = (await call('POST', '/roles', { name: 'M2 Viewer', permissionKeys: ['jobs.view'] }, A)).data;
  const richRole = (await call('POST', '/roles', { name: 'M2 Rich', permissionKeys: ['money.view'] }, A)).data;

  // Users: a person is made together with a role, permanent unless dates are given
  const mk = (n, extra = {}) => ({ name: `M2 ${n}`, email: `m2test.${n}@massgroup.local`, password: 'Passw0rd!x', roleId, ...extra });
  r = await call('POST', '/users', mk('manager'), A);
  check('user created, without any password in the answer', r.status === 201 && !JSON.stringify(r.data).includes('passwordHash'));
  check('the role is given as permanent access, 2001 to 2099', r.data.accesses.length === 1 && r.data.accesses[0].startDate === '2001-01-01' && r.data.accesses[0].endDate === '2099-12-31' && r.data.accesses[0].status === 'active');
  check('the list says which roles count today', r.data.currentRoles.length === 1 && r.data.currentRoles[0] === 'M2 Manager');
  const managerId = r.data.id;
  r = await call('POST', '/users', mk('manager'), A);
  check('duplicate email refused', r.status === 409);
  r = await call('POST', '/users', mk('short', { password: 'abc' }), A);
  check('short password refused', r.status === 400);
  r = await call('POST', '/users', { name: 'M2 norole', email: 'm2test.norole@massgroup.local', password: 'Passw0rd!x' }, A);
  check('a role is needed to make a person', r.status === 400);
  r = await call('POST', '/users', mk('staff'), A);
  const staffId = r.data.id;

  const M = (await login('m2test.manager@massgroup.local', 'Passw0rd!x')).accessToken;
  check('new user can log in', !!M);

  // A manager who holds only users.manage and jobs.view
  r = await call('POST', '/users', mk('rich', { roleId: richRole.id }), M);
  check('manager cannot give a role with permissions they lack', r.status === 403);
  r = await call('POST', '/users', mk('boss', { roleId: superRole.id }), M);
  check('manager cannot make a super admin', r.status === 403);
  r = await call('PUT', `/users/${admin.user.id}`, { name: 'x', email: 'admin@massgroup.local', active: true }, M);
  check('manager cannot edit the super admin', r.status === 403);
  r = await call('POST', `/users/${admin.user.id}/access`, { roleId: viewerRole.id }, M);
  check('manager cannot change the super admin\'s access', r.status === 403);
  r = await call('DELETE', `/users/${admin.user.id}`, null, M);
  check('manager cannot delete the super admin', r.status === 403);
  r = await call('GET', '/settings', null, M);
  check('manager has no settings access', r.status === 403);
  r = await call('POST', `/users/${staffId}/access`, { roleId: viewerRole.id }, M);
  check('manager can give a role made of permissions they have', r.status === 201);

  // Rules for yourself and for the super admin
  r = await call('PUT', `/users/${admin.user.id}`, { name: 'Roshan', email: 'admin@massgroup.local', active: false }, A);
  check('cannot switch off your own account', r.status === 400);
  r = await call('DELETE', `/users/${admin.user.id}`, null, A);
  check('cannot delete your own account', r.status === 400);
  r = await call('POST', `/users/${admin.user.id}/access`, { roleId: viewerRole.id }, A);
  check('cannot change your own access', r.status === 400 && r.data.message.includes('own access'));
  r = await call('POST', `/users/${managerId}/access`, { roleId: viewerRole.id }, M);
  check('nobody else can either, not even a manager for themselves', r.status === 400);
  r = await call('POST', `/users/${staffId}/access`, { roleId: superRole.id, endDate: '2030-01-01' }, A);
  check('super admin access cannot have an end date', r.status === 400 && r.data.message.includes('end date'));
  r = await call('POST', '/users', mk('boss', { roleId: superRole.id }), A);
  check('the super admin can make another super admin, permanent', r.status === 201 && r.data.accesses[0].endDate === '2099-12-31');
  const bossId = r.data.id;
  const B = (await login('m2test.boss@massgroup.local', 'Passw0rd!x')).accessToken;
  r = await call('GET', '/users', null, B);
  check('the new super admin sees everyone', r.status === 200 && r.data.length >= 3);

  // Delete guards for roles
  r = await call('DELETE', `/roles/${roleId}`, null, A);
  check('a role people have been given cannot be deleted', r.status === 400);

  // Dated access
  let acc = await loadAccess(staffId);
  check('staff starts with the manager role, so no document upload', acc.has('users.manage') && !acc.has('documents.upload'));
  const forStaff = { roleId: docsRole.id, startDate: '2026-01-01', endDate: '2099-12-31', note: 'Test' };
  r = await call('POST', `/users/${staffId}/access`, { ...forStaff, startDate: '2026-05-02', endDate: '2026-05-01' }, A);
  check('end before start refused', r.status === 400);
  r = await call('POST', `/users/${staffId}/access`, forStaff, M);
  check('manager cannot give a role whose permissions they lack', r.status === 403);
  r = await call('POST', `/users/${staffId}/access`, forStaff, A);
  check('a second role can be given for a period', r.status === 201 && r.data.accesses.length === 3);
  const docsAccess = r.data.accesses.find((a) => a.role.name === 'M2 Docs');
  check('dates come back as entered, and it is active', docsAccess.startDate === '2026-01-01' && docsAccess.endDate === '2099-12-31' && docsAccess.status === 'active');
  acc = await loadAccess(staffId);
  check('the person has both roles at once', acc.has('documents.upload') && acc.has('users.manage') && acc.roles.includes('M2 Docs') && acc.roles.includes('M2 Manager'));
  check('the start date hides older records, midnight Nepal time', acc.cutoffFor('documents.upload').toISOString() === '2025-12-31T18:15:00.000Z');
  check('permanent access hides nothing', acc.cutoffFor('users.manage') === null);
  r = await call('PUT', `/users/${staffId}/access/${docsAccess.id}`, { ...forStaff, endDate: '2026-01-02' }, A);
  check('an access can be edited, and an old end date means ended', r.status === 200 && r.data.accesses.find((a) => a.id === docsAccess.id).status === 'ended');
  check('ended access stops working', !(await loadAccess(staffId)).has('documents.upload'));
  r = await call('PUT', `/users/${staffId}/access/${docsAccess.id}`, { ...forStaff, startDate: '2098-01-01' }, A);
  check('a future start date shows as starts later', r.data.accesses.find((a) => a.id === docsAccess.id).status === 'upcoming');
  check('and does nothing yet', !(await loadAccess(staffId)).has('documents.upload'));
  r = await call('PUT', `/users/${staffId}/access/${docsAccess.id}`, { ...forStaff, startDate: '2026-01-01' }, A);
  check('it can be switched back on by changing the dates', (await loadAccess(staffId)).has('documents.upload'));
  r = await call('POST', `/users/${staffId}/access/${docsAccess.id}/stop`, null, A);
  const stopped = r.data.accesses.find((a) => a.id === docsAccess.id);
  check('stop now ends it at once and keeps the record', r.status === 200 && stopped.status === 'ended');
  check('and the permission is gone straight away', !(await loadAccess(staffId)).has('documents.upload'));
  r = await call('DELETE', `/users/${staffId}/access/${docsAccess.id}`, null, A);
  check('an access can be removed', r.status === 200 && !r.data.accesses.some((a) => a.id === docsAccess.id));
  r = await call('DELETE', `/users/${staffId}/access/999999`, null, A);
  check('removing one that does not exist says so', r.status === 404);
  const bossAccess = (await call('GET', '/users', null, A)).data.find((u) => u.id === bossId).accesses[0];
  r = await call('POST', `/users/${bossId}/access/${bossAccess.id}/stop`, null, A);
  check('a super admin can stop another super admin\'s access', r.status === 200 && r.data.currentRoles.length === 0);
  r = await call('GET', '/auth/me', null, B);
  check('and that person then has no access', r.status === 200 && r.data.permissions.length === 0);
  check('a role nobody has been given can be deleted', (await call('DELETE', `/roles/${docsRole.id}`, null, A)).status === 200);

  // A person whose access has ended can still log in, but can do nothing
  r = await call('POST', '/users', mk('ended', { startDate: '2020-01-01', endDate: '2020-01-02' }), A);
  check('access in the past is created as ended', r.status === 201 && r.data.accesses[0].status === 'ended' && r.data.currentRoles.length === 0);
  const E = await login('m2test.ended@massgroup.local', 'Passw0rd!x');
  check('they can still log in', !!E.accessToken);
  check('the profile says they have no access right now', E.user.role === 'No access right now' && E.user.roles.length === 0 && E.user.permissions.length === 0);
  r = await call('GET', '/jobs', null, E.accessToken);
  check('and every screen is closed to them', r.status === 403);

  // The permissions list: see, and remove a leftover one
  r = await call('GET', '/roles/permissions', null, A);
  const jobsViewPerm = r.data.find((p) => p.key === 'jobs.view');
  check('the list shows each permission with the roles that have it', jobsViewPerm.builtIn === true && jobsViewPerm.roles.includes('Owner'));
  check('permissions that were added earlier are marked as not built in', r.data.find((p) => p.key === 'm2test.thing').builtIn === false);
  const other = await prisma.permission.create({ data: { key: 'm2test.other', label: 'Other thing', groupName: 'Test' } });
  await call('PUT', `/roles/${roleId}`, { name: 'M2 Manager', description: 'Edited', permissionKeys: ['users.manage', 'jobs.view', 'm2test.other'] }, A);
  r = await call('GET', '/roles/permissions', null, A);
  check('the list says which roles use it', r.data.find((p) => p.id === other.id).roles.includes('M2 Manager'));
  r = await call('DELETE', `/roles/permissions/${jobsViewPerm.id}`, null, A);
  check('a built in permission cannot be removed', r.status === 400 && r.data.message.includes('cannot be removed'));
  r = await call('DELETE', `/roles/permissions/${other.id}`);
  check('removing needs a login', r.status === 401);
  r = await call('DELETE', `/roles/permissions/${other.id}`, null, A);
  check('a permission you added can be removed', r.status === 200);
  const roleAfter = (await call('GET', '/roles', null, A)).data.find((x) => x.id === roleId);
  check('and it is taken away from the roles that had it', !roleAfter.permissionKeys.includes('m2test.other') && roleAfter.permissionKeys.includes('jobs.view'));
  check('the removal is written to the audit log', (await prisma.auditLog.count({ where: { entity: 'Permission', entityId: String(other.id), action: 'delete' } })) === 1 && (await prisma.auditLog.count({ where: { entity: 'Permission', entityId: String(other.id), action: 'permission_removed' } })) === 1);
  r = await call('DELETE', `/roles/permissions/${other.id}`, null, A);
  check('removing it again says it was not found', r.status === 404);

  // Switching off an account and resetting a password
  const S = (await login('m2test.staff@massgroup.local', 'Passw0rd!x'));
  r = await call('PUT', `/users/${staffId}`, { name: 'M2 staff', email: 'm2test.staff@massgroup.local', password: 'NewPassw0rd!y' }, A);
  check('password can be reset', r.status === 200);
  r = await call('POST', '/auth/refresh', { refreshToken: S.refreshToken });
  check('password reset ends old sessions', r.status === 401);
  const S2 = await login('m2test.staff@massgroup.local', 'NewPassw0rd!y');
  check('new password works', !!S2.accessToken);
  r = await call('PUT', `/users/${staffId}`, { name: 'M2 staff', email: 'm2test.staff@massgroup.local', active: false }, A);
  check('user switched off', r.status === 200 && r.data.active === false);
  r = await call('GET', '/auth/me', null, S2.accessToken);
  check('switched off user is blocked straight away', r.status === 401);

  // Deleting a person
  r = await call('POST', '/users', mk('gone'), A);
  const goneId = r.data.id;
  const G = await login('m2test.gone@massgroup.local', 'Passw0rd!x');
  r = await call('DELETE', `/users/${goneId}`, null, A);
  check('a person can be deleted', r.status === 200);
  check('their access goes with them', (await prisma.userAccess.count({ where: { userId: goneId } })) === 0);
  r = await call('GET', '/auth/me', null, G.accessToken);
  check('and they are logged out straight away', r.status === 401);
  check('the deletion is in the audit log, without a password', (await prisma.auditLog.count({ where: { entity: 'User', entityId: String(goneId), action: 'delete' } })) === 1 && !JSON.stringify(await prisma.auditLog.findMany({ where: { entity: 'User', entityId: String(goneId) } })).includes('passwordHash'));
  r = await call('DELETE', `/users/${goneId}`, null, A);
  check('deleting again says not found', r.status === 404);

  // Audit
  const logs = await prisma.auditLog.findMany({ where: { entity: 'RolePermission', entityId: String(roleId) } });
  check('role permission changes are logged with before and after', logs.some((l) => l.before && l.after));
  const accessLogs = await prisma.auditLog.findMany({ where: { entity: 'UserAccess', entityId: String(docsAccess.id) } });
  check('every access change is logged: given, edited and removed', ['create', 'update', 'delete'].every((a) => accessLogs.some((l) => l.action === a)));

  await cleanup();
  server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await cleanup().catch(() => {}); process.exit(1); });
