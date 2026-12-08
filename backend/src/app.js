const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const config = require('./config');
const { authenticate, errorHandler } = require('./middleware/auth');

const app = express();
if (config.trustProxy) app.set('trust proxy', config.trustProxy);
// Plain http is only for development. On a real server the proxy provides https.
app.use(helmet(config.isProduction ? {} : { contentSecurityPolicy: { directives: { ...helmet.contentSecurityPolicy.getDefaultDirectives(), 'upgrade-insecure-requests': null } }, strictTransportSecurity: false }));
app.use(cors({ origin: config.clientOrigin }));
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.use('/api/auth', require('./routes/auth'));

// Everything below needs a login.
app.use('/api', authenticate);
app.use('/api/settings', require('./routes/settings'));
app.use('/api/audit', require('./routes/audit'));
app.use('/api/parties', require('./routes/partyDocuments'));
app.use('/api/upload-limits', require('./routes/uploadLimits'));
app.use('/api', require('./routes/masterData'));
app.use('/api/jobs', require('./routes/jobs'));
app.use('/api/jobs', require('./routes/reimbursable'));
app.use('/api', require('./routes/documentSetup'));
app.use('/api/jobs', require('./routes/jobDocuments'));
app.use('/api/reminders', require('./routes/reminders'));
app.use('/api/backup', require('./routes/backup'));
app.use('/api/reports', require('./routes/reports'));
app.use('/api/currency', require('./routes/currency'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/users', require('./routes/users'));
app.use('/api/roles', require('./routes/roles'));
app.use('/api/todos', require('./routes/todos'));
app.use('/api/feedback', require('./routes/feedback'));

// The built screens, when this process serves them. Anything that is not an api address opens the app.
if (config.serveFrontend) {
  const path = require('path');
  app.use(express.static(config.frontendDist, { index: false, maxAge: '1h' }));
  app.get(/^\/(?!api(\/|$)).*/, (req, res) => res.sendFile(path.join(config.frontendDist, 'index.html')));
}

app.use((req, res) => res.status(404).json({ message: 'Not found.' }));
app.use(errorHandler);

module.exports = app;
