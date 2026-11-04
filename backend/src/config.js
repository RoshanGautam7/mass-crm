require('dotenv').config();

function need(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing ${name} in the .env file`);
  return value;
}

const encryptionKey = need('SETTINGS_ENCRYPTION_KEY');
if (!/^[0-9a-fA-F]{64}$/.test(encryptionKey)) {
  throw new Error('SETTINGS_ENCRYPTION_KEY must be 64 hex characters (32 bytes)');
}

const path = require('path');

const isProduction = process.env.NODE_ENV === 'production';

// On a real server, weak or example secrets are not allowed.
if (isProduction) {
  for (const name of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    const value = process.env[name];
    if (value.length < 32 || value.includes('change-me')) {
      throw new Error(`${name} in the .env file is too weak for a real server. Use at least 32 random characters.`);
    }
  }
}

module.exports = {
  isProduction,
  // Behind a reverse proxy that handles HTTPS, set TRUST_PROXY=1 so the real visitor address is used.
  trustProxy: Number(process.env.TRUST_PROXY || 0),
  // Set SERVE_FRONTEND=true to serve the built screens (frontend/dist) from this same process.
  serveFrontend: process.env.SERVE_FRONTEND === 'true',
  frontendDist: path.resolve(process.env.FRONTEND_DIST || path.join(__dirname, '..', '..', 'frontend', 'dist')),
  // Uploaded files live here, outside any web folder. Set UPLOAD_DIR in .env to move it.
  uploadDir: path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, '..', 'uploads')),
  port: Number(process.env.PORT || 4000),
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  accessSecret: need('JWT_ACCESS_SECRET'),
  refreshSecret: need('JWT_REFRESH_SECRET'),
  encryptionKey: Buffer.from(encryptionKey, 'hex'),
  accessMinutes: 15,
  refreshDays: 7,
  maxFailedLogins: 5,
  lockMinutes: 15,
};
