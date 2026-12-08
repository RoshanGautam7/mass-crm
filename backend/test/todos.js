// To do lists and the feature and bug list. Run with: npm test
require('dotenv').config();
const app = require('../src/app');
const prisma = require('../src/db');
const { createUser } = require('./helpers/users');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

async function cleanup() {
  await prisma.todo.deleteMany({ where: { assignedTo: { email: { startsWith: 'todotest' } } } });
  await prisma.feedback.deleteMany({ where: { title: { startsWith: 'TT ' } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: 'todotest' } } });
}

async function main() {
  await cleanup();
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const call = async (method, p, body, token) => {
    const res = await fetch(base + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, data: await res.json().catch(() => null) };
  };
  const login = async (email) => (await call('POST', '/auth/login', { email, password: 'Passw0rd!x' })).data.accessToken;
  const owner = await prisma.role.findUnique({ where: { name: 'Owner' } });
  const reception = await prisma.role.findUnique({ where: { name: 'Reception' } });

  const boss = await createUser({ name: 'TT Boss', email: 'todotest.boss@massgroup.local', roleId: owner.id });
  const rita = await createUser({ name: 'TT Rita', email: 'todotest.rita@massgroup.local', roleId: reception.id });
  const sam = await createUser({ name: 'TT Sam', email: 'todotest.sam@massgroup.local', roleId: reception.id });
  const B = await login('todotest.boss@massgroup.local');
  const R = await login('todotest.rita@massgroup.local');
  const S = await login('todotest.sam@massgroup.local');

  const ownerKeys = (await prisma.rolePermission.findMany({ where: { roleId: owner.id }, include: { permission: true } })).map((x) => x.permission.key);
  check('the owner role has both new permissions', ownerKeys.includes('todos.assign') && ownerKeys.includes('feedback.manage'));
  let r = await call('GET', '/todos');
  check('a to do list needs a login', r.status === 401);

  r = await call('POST', '/todos', { title: 'Call the liner', dueDate: '2026-12-20' }, R);
  const mine = r.data;
  check('a member adds an item to their own list', r.status === 201 && mine.assignedToId === rita.id && mine.dueDate === '2026-12-20');
  r = await call('POST', '/todos', { title: '   ' }, R);
  check('an empty title is refused', r.status === 400);
  r = await call('POST', '/todos', { title: 'Do it for Sam', assignedToId: sam.id }, R);
  check('a member cannot give an item to someone else', r.status === 403);

  r = await call('POST', '/todos', { title: 'Check the Birgunj papers', notes: 'Before noon', assignedToId: rita.id }, B);
  const given = r.data;
  check('the owner gives an item to a member', r.status === 201 && given.assignedToId === rita.id && given.createdBy === 'TT Boss');
  r = await call('POST', '/todos', { title: 'Nobody home', assignedToId: 99999999 }, B);
  check('an unknown person is refused', r.status === 400);

  r = await call('GET', '/todos', null, R);
  check('the member sees both items on their list', r.data.length === 2);
  r = await call('GET', '/todos', null, S);
  check('another member sees none of them', r.data.length === 0);
  r = await call('GET', `/todos?userId=${rita.id}`, null, S);
  check('a member cannot open someone else\'s list', r.status === 403);
  r = await call('GET', `/todos?userId=${rita.id}`, null, B);
  check('the owner can open anyone\'s list', r.status === 200 && r.data.length === 2);
  r = await call('GET', '/todos?userId=all', null, B);
  check('and everyone\'s lists together', r.data.length >= 2);
  r = await call('GET', '/todos/people', null, R);
  check('a member cannot list the people', r.status === 403);
  r = await call('GET', '/todos/people', null, B);
  check('the owner can', r.status === 200 && r.data.some((u) => u.id === rita.id));

  r = await call('PUT', `/todos/${given.id}`, { done: true }, R);
  check('a member ticks off an item given to them', r.status === 200 && r.data.done === true && r.data.doneAt);
  r = await call('PUT', `/todos/${given.id}`, { done: false }, R);
  check('and can reopen it', r.data.done === false && r.data.doneAt === null);
  r = await call('PUT', `/todos/${given.id}`, { title: 'Changed' }, R);
  check('a member cannot reword an item the owner gave them', r.status === 403);
  r = await call('PUT', `/todos/${mine.id}`, { title: 'Call the liner today' }, R);
  check('but can reword their own', r.status === 200 && r.data.title === 'Call the liner today');
  r = await call('PUT', `/todos/${mine.id}`, { assignedToId: sam.id }, R);
  check('a member cannot hand an item to someone else', r.status === 403);
  r = await call('PUT', `/todos/${mine.id}`, { done: true }, S);
  check('another member cannot touch it, it is not found for them', r.status === 404);
  r = await call('PUT', `/todos/${given.id}`, { assignedToId: sam.id, dueDate: '' }, B);
  check('the owner moves an item to someone else and clears its date', r.status === 200 && r.data.assignedToId === sam.id && r.data.dueDate === null);

  r = await call('DELETE', `/todos/${given.id}`, null, R);
  check('a member cannot remove an item that is not theirs now', r.status === 404);
  r = await call('DELETE', `/todos/${mine.id}`, null, R);
  check('a member removes their own item', r.status === 200);
  r = await call('DELETE', `/todos/${given.id}`, null, B);
  check('the owner removes any item', r.status === 200);
  const log = await prisma.auditLog.findMany({ where: { entity: 'Todo' } });
  check('adds, changes and removals are in the audit log', ['create', 'update', 'delete'].every((a) => log.some((l) => l.action === a)));

  // Feature ideas and bugs
  r = await call('GET', '/feedback', null, R);
  check('a member cannot open the feature and bug list', r.status === 403);
  r = await call('GET', '/feedback');
  check('and nobody without a login', r.status === 401);
  r = await call('POST', '/feedback', { kind: 'BUG', title: 'TT Total is wrong', details: 'Road shipments' }, B);
  const bug = r.data;
  check('the owner reports a bug', r.status === 201 && bug.status === 'NEW' && bug.createdBy === 'TT Boss');
  r = await call('POST', '/feedback', { kind: 'FEATURE', title: 'TT Add a map' }, B);
  const idea = r.data;
  check('and a feature idea', r.status === 201 && idea.kind === 'FEATURE');
  r = await call('POST', '/feedback', { kind: 'OTHER', title: 'TT bad' }, B);
  check('another kind is refused', r.status === 400);
  r = await call('PUT', `/feedback/${bug.id}`, { status: 'DONE' }, B);
  check('the status can be changed', r.status === 200 && r.data.status === 'DONE');
  r = await call('PUT', `/feedback/${bug.id}`, { status: 'LATER' }, B);
  check('a made up status is refused', r.status === 400);
  r = await call('GET', '/feedback?kind=BUG', null, B);
  check('the list can be filtered by kind', r.data.every((x) => x.kind === 'BUG') && r.data.some((x) => x.id === bug.id));
  r = await call('GET', '/feedback?status=NEW', null, B);
  check('and by status', r.data.some((x) => x.id === idea.id) && !r.data.some((x) => x.id === bug.id));

  // The super admin has it without any role permission being ticked
  const superRole = await prisma.role.findUnique({ where: { name: 'Super admin' } });
  await createUser({ name: 'TT Super', email: 'todotest.super@massgroup.local', roleId: superRole.id });
  const X = await login('todotest.super@massgroup.local');
  r = await call('GET', '/feedback', null, X);
  check('the super admin can open it', r.status === 200);
  r = await call('DELETE', `/feedback/${idea.id}`, null, X);
  check('and remove an item', r.status === 200);
  r = await call('DELETE', `/feedback/${idea.id}`, null, X);
  check('removing it again says it was not found', r.status === 404);

  await cleanup();
  server.close();
  await prisma.$disconnect();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (err) => { console.error(err); await cleanup().catch(() => {}); process.exit(1); });
