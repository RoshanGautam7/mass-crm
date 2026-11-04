// The eight statuses, in order. Used by jobs and reminders.
const STATUS_ORDER = ['CONFIRMED', 'DEPARTED', 'AT_INDIA_PORT', 'AT_BIRGUNJ', 'BILLED', 'AT_FACTORY', 'UNLOADED', 'COMPLETE'];

const statusIndex = (status) => STATUS_ORDER.indexOf(status);

module.exports = { STATUS_ORDER, statusIndex };
