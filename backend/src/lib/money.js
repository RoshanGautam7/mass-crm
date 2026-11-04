// Money is removed on the server, from every JSON response, for people without permission.
const COST_FIELDS = ['costPrice', 'roadCost', 'customsCost', 'cost', 'totalCost', 'profit', 'margin', 'marginPercent'];
// Extra charges, the whole money record and the bill lines go too when there is no price permission at all.
const SELLING_FIELDS = ['sellingPrice', 'roadSelling', 'customsMgmtFee', 'finalBill', 'extraCharges', 'money', 'lines'];

function strip(value, hide) {
  if (Array.isArray(value)) return value.map((v) => strip(v, hide));
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (!hide.has(k)) out[k] = strip(v, hide);
    }
    return out;
  }
  return value;
}

function stripMoney(body, access) {
  const hide = new Set();
  if (!access.canSeeCost) COST_FIELDS.forEach((f) => hide.add(f));
  if (!access.canSeeSelling) SELLING_FIELDS.forEach((f) => hide.add(f));
  if (hide.size === 0) return body;
  // Prisma values such as Decimal and Date have their own toJSON, so convert first.
  return strip(JSON.parse(JSON.stringify(body)), hide);
}

module.exports = { stripMoney };
