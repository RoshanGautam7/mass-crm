const nodemailer = require('nodemailer');
const { getSetting } = require('./settings');

// Turns the email library's technical errors into words a person can act on.
// The library often reports a failed connection as an error with no text at all, so this must never return an empty message.
function explainEmailError(err, host, port) {
  const codes = [err.code, err.responseCode, ...(err.errors || []).map((e) => e.code)].filter(Boolean).map(String);
  // The library sometimes puts the real reason only in the message text, for example "connect ECONNREFUSED".
  const has = (...wanted) => wanted.some((w) => codes.includes(w) || String(err.message || '').includes(w));
  const where = `${host} on port ${port}`;
  const google = /(^|\.)(google|gmail)\.com$/i.test(host || '');

  if (has('EAUTH', '535', '534', '530')) {
    return `The email server (${host}) did not accept the email address or password. ${google ? 'Gmail needs an app password, not your normal password. ' : ''}Check them in the Email settings.`;
  }
  if (has('ENOTFOUND', 'EDNS')) return `The email server name "${host}" was not found. Check it for typing mistakes.`;
  if (has('ECONNREFUSED')) return `The email server at ${where} refused the connection. Check the server name and the port number.`;
  if (has('ETIMEDOUT', 'ESOCKET', 'ECONNECTION', 'EHOSTUNREACH', 'ENETUNREACH')) {
    const tip = google && String(host).toLowerCase() !== 'smtp.gmail.com' ? ' The Gmail server name is smtp.gmail.com.' : '';
    return `Could not reach the email server at ${where}. The connection timed out. Check the server name and the port, and that this computer can reach the internet.${tip}`;
  }
  if (has('EENVELOPE')) return 'The email server did not accept one of the addresses. Check the "send emails from" address and the address you are sending to.';
  if (/certificate|CERT_/i.test(`${err.message} ${codes.join(' ')}`)) return `The security certificate of the email server (${host}) was not accepted. Check the server name and the port.`;
  return err.message ? `The email could not be sent: ${err.message}` : 'The email could not be sent. Check the Email settings.';
}

// One send function. Each channel has swappable providers, picked in settings.
// Adding a provider means adding one entry here, not changing the callers.
const providers = {
  email: {
    smtp: async ({ to, subject, message }) => {
      const host = await getSetting('smtp.host');
      const user = await getSetting('smtp.user');
      const pass = await getSetting('smtp.password');
      if (!host || !user || !pass) throw new Error('Email is not set up yet. Fill in the email settings first.');
      const port = Number((await getSetting('smtp.port')) || 587);
      // Short waits, so a wrong server name fails in seconds instead of minutes.
      const transport = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
      const from = (await getSetting('smtp.from')) || user;
      try {
        await transport.sendMail({ from, to, subject, text: message });
      } catch (err) {
        console.error(`Email to ${to} failed (${host}:${port}):`, err.code || '', err.message || (err.errors || []).map((e) => e.code).join(','));
        throw new Error(explainEmailError(err, host, port));
      }
    },
  },
  whatsapp: {
    // Ready for keys. The real provider call goes here once the client picks one.
    default: async () => {
      const key = await getSetting('whatsapp.apiKey');
      if (!key) throw new Error('WhatsApp is not set up yet. Add the provider key in settings.');
      throw new Error('WhatsApp provider is not connected yet.');
    },
  },
  sms: {
    sparrow: async ({ to, message }) => {
      const token = await getSetting('sms.token');
      const from = await getSetting('sms.from');
      if (!token || !from) throw new Error('SMS is not set up yet. Add the Sparrow token and sender in settings.');
      let res;
      try {
        res = await fetch('https://api.sparrowsms.com/v2/sms/', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token, from, to, text: message }),
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw new Error('Could not reach Sparrow SMS. Check that this computer can reach the internet.');
      }
      if (!res.ok) throw new Error('Sparrow SMS did not accept the message. Check the token and the sender name.');
    },
  },
};

const providerSetting = { email: null, whatsapp: 'whatsapp.provider', sms: 'sms.provider' };

// send({ channel: 'email' | 'whatsapp' | 'sms', to, subject, message })
// A failure always carries a readable message.
async function send({ channel, to, subject = '', message }) {
  const channelProviders = providers[channel];
  if (!channelProviders) throw new Error(`Unknown channel ${channel}`);
  const chosen = providerSetting[channel] ? await getSetting(providerSetting[channel]) : null;
  const names = Object.keys(channelProviders);
  const name = chosen && channelProviders[chosen] ? chosen : names[0];
  try {
    await channelProviders[name]({ to, subject, message });
  } catch (err) {
    throw err.message ? err : new Error(`The ${channel} message could not be sent.`);
  }
}

module.exports = { send, explainEmailError };
