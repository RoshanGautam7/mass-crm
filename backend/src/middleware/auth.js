const jwt = require('jsonwebtoken');
const config = require('../config');
const { loadAccess } = require('../lib/permissions');
const { stripMoney } = require('../lib/money');
const { requestContext } = require('../lib/audit');

// Checks the login token, loads what the user can do, and hides money in every response.
async function authenticate(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ message: 'Please log in.' });

    let payload;
    try {
      payload = jwt.verify(token, config.accessSecret);
    } catch {
      return res.status(401).json({ message: 'Your session has ended. Please log in again.' });
    }

    const access = await loadAccess(payload.sub);
    if (!access) return res.status(401).json({ message: 'This account is not active.' });

    req.access = access;
    req.user = access.user;

    const send = res.json.bind(res);
    res.json = (body) => send(stripMoney(body, access));

    requestContext.run({ userId: access.user.id }, next);
  } catch (err) {
    next(err);
  }
}

function errorHandler(err, req, res, next) {
  if (err.name === 'ZodError') {
    return res.status(400).json({ message: err.issues.map((i) => i.message).join('. ') });
  }
  if (err.code === 'P2002') {
    return res.status(409).json({ message: 'That already exists.' });
  }
  if (!err.status || err.status >= 500) console.error(err);
  res.status(err.status || 500).json({ message: err.status ? err.message : 'Something went wrong on the server.' });
}

module.exports = { authenticate, errorHandler };
