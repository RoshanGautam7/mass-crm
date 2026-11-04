// The one place that works out the final bill, cost and profit. Nothing here is ever stored.
//   Final bill = base + road + (customs + management fee) + extra charges
//   Profit     = final bill - all our costs
// All money is in NPR. Margin % is margin divided by the selling amount.

const num = (v) => Number(v || 0);
const round2 = (n) => Math.round(n * 100) / 100;

function withMargin(line) {
  const margin = round2(line.sellingPrice - line.cost);
  return { ...line, margin, marginPercent: line.sellingPrice ? round2((margin / line.sellingPrice) * 100) : null };
}

// job needs: transportMode, money (or null), extraCharges (or empty)
function computeBill(job) {
  const m = job.money || {};
  const lines = [{ key: 'base', label: 'Shipment', cost: num(m.costPrice), sellingPrice: num(m.sellingPrice) }];

  if (job.transportMode === 'ROAD') {
    lines.push({ key: 'road', label: 'Road transport', cost: num(m.roadCost), sellingPrice: num(m.roadSelling) });
  }
  if (m.customsByUs) {
    lines.push({ key: 'customs', label: 'Customs', cost: num(m.customsCost), sellingPrice: round2(num(m.customsCost) + num(m.customsMgmtFee)) });
  }
  for (const c of job.extraCharges || []) {
    const stage = c.stage === 'INDIA_PORT' ? 'India port' : 'Birgunj';
    lines.push({ key: `extra-${c.id}`, label: `${c.label} (${stage})`, cost: num(c.cost), sellingPrice: num(c.sellingPrice) });
  }

  const full = lines.map(withMargin);
  const finalBill = round2(full.reduce((sum, l) => sum + l.sellingPrice, 0));
  const totalCost = round2(full.reduce((sum, l) => sum + l.cost, 0));
  const profit = round2(finalBill - totalCost);
  return {
    lines: full,
    finalBill,
    totalCost,
    profit,
    marginPercent: finalBill ? round2((profit / finalBill) * 100) : null,
  };
}

module.exports = { computeBill };
