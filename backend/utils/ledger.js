/**
 * Pure ledger maths: net balances, pairwise debts and a simplified settlement plan.
 * Input records use integer paise and string user ids.
 *
 * Sign convention for net balances:  > 0  → the member should RECEIVE money
 *                                     < 0  → the member OWES money
 */

/** Amount a payment contributes to balances (only confirmed / resolved payments count). */
function countedPaymentAmount(p) {
  if (p.status === 'confirmed') return p.amountPaise;
  if (p.status === 'resolved') return p.resolvedAmountPaise ?? p.amountPaise;
  return 0;
}

/**
 * @param {Array<{id:string, paidBy:string, amountPaise:number}>} expenses   active expenses only
 * @param {Array<{expenseId:string, userId:string, amountPaise:number}>} shares
 * @param {Array<{from:string, to:string, amountPaise:number, status:string, resolvedAmountPaise?:number}>} payments
 */
function computeNetBalances(expenses, shares, payments) {
  const net = new Map();
  const add = (u, v) => net.set(String(u), (net.get(String(u)) || 0) + v);
  expenses.forEach((e) => add(e.paidBy, e.amountPaise));
  shares.forEach((s) => add(s.userId, -s.amountPaise));
  payments.forEach((p) => {
    const amt = countedPaymentAmount(p);
    if (amt > 0) {
      add(p.from, amt);
      add(p.to, -amt);
    }
  });
  return net;
}

/**
 * Pairwise (un-simplified) debts: who owes whom directly from expenses, minus payments.
 * Returns array of { from, to, amountPaise } with amountPaise > 0.
 */
function computePairwise(expenses, shares, payments) {
  const payer = new Map(expenses.map((e) => [String(e.id), String(e.paidBy)]));
  const m = new Map(); // key "a|b" with a<b → amount a owes b (negative → b owes a)
  const bump = (debtor, creditor, v) => {
    if (debtor === creditor || v === 0) return;
    const [a, b] = debtor < creditor ? [debtor, creditor] : [creditor, debtor];
    const sign = debtor < creditor ? 1 : -1;
    const k = `${a}|${b}`;
    m.set(k, (m.get(k) || 0) + sign * v);
  };
  shares.forEach((s) => {
    const p = payer.get(String(s.expenseId));
    if (p) bump(String(s.userId), p, s.amountPaise);
  });
  payments.forEach((p) => bump(String(p.to), String(p.from), countedPaymentAmount(p)));
  const out = [];
  m.forEach((v, k) => {
    const [a, b] = k.split('|');
    if (v > 0) out.push({ from: a, to: b, amountPaise: v });
    else if (v < 0) out.push({ from: b, to: a, amountPaise: -v });
  });
  return out;
}

/**
 * Greedy debt simplification: repeatedly match the largest debtor with the largest creditor.
 * Produces at most (n-1) transfers and settles every balance exactly.
 */
function simplifyDebts(net) {
  const creditors = [];
  const debtors = [];
  net.forEach((v, u) => {
    if (v > 0) creditors.push({ u, v });
    else if (v < 0) debtors.push({ u, v: -v });
  });
  const order = (a, b) => (b.v - a.v) || (a.u < b.u ? -1 : 1);
  const plan = [];
  creditors.sort(order);
  debtors.sort(order);
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const d = debtors[i];
    const c = creditors[j];
    const amt = Math.min(d.v, c.v);
    plan.push({ from: d.u, to: c.u, amountPaise: amt });
    d.v -= amt;
    c.v -= amt;
    if (d.v === 0) i += 1;
    if (c.v === 0) j += 1;
  }
  return plan;
}

module.exports = { countedPaymentAmount, computeNetBalances, computePairwise, simplifyDebts };
