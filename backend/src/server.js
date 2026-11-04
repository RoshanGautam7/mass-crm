const config = require('./config');
const app = require('./app');
const scheduler = require('./lib/scheduler');

app.listen(config.port, () => {
  console.log(`Mass Group CRM API running on http://localhost:${config.port}`);
  scheduler.start()
    .then((when) => console.log(`Scheduled, in Nepal time: reminders (${when.reminders}) and nightly backup (${when.backup})`))
    .catch((err) => console.error('Could not schedule the daily jobs:', err.message));
});
