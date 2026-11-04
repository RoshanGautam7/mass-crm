// Check that a failed email always says what went wrong, in plain words. Run with: npm test
require('dotenv').config();
const net = require('net');
const app = require('../src/app');
const prisma = require('../src/db');
const settingsGuard = require('./helpers/settings-guard');
const { send, explainEmailError } = require('../src/lib/notify');
const { setSetting } = require('../src/lib/settings');

let passed = 0;
let failed = 0;
function check(name, ok, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : '  ' + extra}`);
  ok ? passed++ : failed++;
}

// A port that nothing listens on, so connecting is refused straight away.
const closedPort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

async function main() {
  await settingsGuard.save();

  // The message for each kind of failure, including the empty one that used to reach the screen as nothing
  const explain = (code, extra = {}) => explainEmailError({ code, message: '', ...extra }, 'mail.example.com', 587);
  check('a connection that times out says so and what to check', /timed out/.test(explain('ETIMEDOUT')) && explain('ETIMEDOUT').includes('mail.example.com on port 587'));
  check('the library\'s empty "bundle of errors" is explained, not blank', explain('ESOCKET', { errors: [{ code: 'ETIMEDOUT' }, { code: 'ETIMEDOUT' }] }).length > 40);
  check('a refused connection says refused', /refused/.test(explain('ESOCKET', { errors: [{ code: 'ECONNREFUSED' }] })));
  check('a wrong server name says it was not found', /not found/.test(explain('ENOTFOUND')));
  check('a wrong password says the address or password was not accepted', /did not accept the email address or password/.test(explain('EAUTH')));
  check('Gmail gets the app password hint', /app password/.test(explainEmailError({ code: 'EAUTH', message: '' }, 'smtp.gmail.com', 587)));
  check('the wrong Google server name gets the right one suggested', /smtp\.gmail\.com/.test(explainEmailError({ code: 'ETIMEDOUT', message: '' }, 'smtp.google.com', 587)));
  check('a rejected address is explained', /did not accept one of the addresses/.test(explain('EENVELOPE')));
  check('an unknown failure still gives some words', explain('SOMETHING').length > 10 && explainEmailError({ message: 'Odd thing' }, 'h', 25).includes('Odd thing'));
  check('none of the messages use long dashes', !/[–—]/.test(['ETIMEDOUT', 'ECONNREFUSED', 'ENOTFOUND', 'EAUTH', 'EENVELOPE'].map((c) => explain(c)).join(' ')));

  // The real thing, against servers that fail in different ways
  const bad = async (host, port) => {
    await setSetting('smtp.host', host);
    await setSetting('smtp.port', String(port));
    await setSetting('smtp.user', 'someone@example.com');
    await setSetting('smtp.password', 'not-a-real-password');
    try { await send({ channel: 'email', to: 'a@b.com', subject: 's', message: 'm' }); return null; } catch (e) { return e.message; }
  };
  let message = await bad('127.0.0.1', await closedPort());
  check('a real refused connection gives a readable message', /refused the connection/.test(message), message);
  message = await bad('no-such-host-for-this-test.invalid', 587);
  check('a real unknown server gives a readable message', /was not found/.test(message), message);

  // And through the Settings screen's test button
  const server = app.listen(0);
  const base = `http://localhost:${server.address().port}/api`;
  const login = await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: process.env.SEED_ADMIN_EMAIL, password: process.env.SEED_ADMIN_PASSWORD }) })).json();
  await bad('127.0.0.1', await closedPort());
  const res = await fetch(`${base}/settings/test/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.accessToken}` }, body: JSON.stringify({ to: 'me@example.com' }) });
  const body = await res.json();
  check('the test button gets a 400 with a real message, never a blank one', res.status === 400 && body.message.length > 20, JSON.stringify(body));
  await prisma.setting.deleteMany({ where: { key: { startsWith: 'smtp.' } } });
  const unset = await fetch(`${base}/settings/test/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${login.accessToken}` }, body: JSON.stringify({ to: 'me@example.com' }) });
  check('with nothing set up it says to fill in the settings', (await unset.json()).message.includes('not set up yet'));

  server.close();
  await settingsGuard.restore();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => { console.error(e); await settingsGuard.restore().catch(() => {}); process.exit(1); });
