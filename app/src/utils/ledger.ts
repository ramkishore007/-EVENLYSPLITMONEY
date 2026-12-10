/** Net balances + simplified debts (same algorithm as backend/utils/ledger.js). Used by demo mode. */
export interface LedgerExpense { id: string; paidBy: string; amountPaise: number }
export interface LedgerShare { expenseId: string; userId: string; amountPaise: number }
export interface LedgerPayment { from: string; to: string; amountPaise: number; status: string; resolvedAmountPaise?: number | null }
export interface Transfer { from: string; to: string; amountPaise: number }

export function countedPaymentAmount(p: LedgerPayment): number {
  if (p.status === 'confirmed') return p.amountPaise;
  if (p.status === 'resolved') return p.resolvedAmountPaise ?? p.amountPaise;
  return 0;
}

export function computeNetBalances(expenses: LedgerExpense[], shares: LedgerShare[], payments: LedgerPayment[]): Map<string, number> {
  const net = new Map<string, number>();
  const add = (u: string, v: number) => net.set(u, (net.get(u) || 0) + v);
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

export function computePairwiseCount(expenses: LedgerExpense[], shares: LedgerShare[], payments: LedgerPayment[]): number {
  const payer = new Map(expenses.map((e) => [e.id, e.paidBy]));
  const m = new Map<string, number>();
  const bump = (debtor: string, creditor: string, v: number) => {
    if (debtor === creditor || !v) return;
    const [a, b] = debtor < creditor ? [debtor, creditor] : [creditor, debtor];
    const k = `${a}|${b}`;
    m.set(k, (m.get(k) || 0) + (debtor < creditor ? v : -v));
  };
  shares.forEach((s) => { const p = payer.get(s.expenseId); if (p) bump(s.userId, p, s.amountPaise); });
  payments.forEach((p) => bump(p.to, p.from, countedPaymentAmount(p)));
  return [...m.values()].filter((v) => v !== 0).length;
}

export function simplifyDebts(net: Map<string, number>): Transfer[] {
  const creditors: { u: string; v: number }[] = [];
  const debtors: { u: string; v: number }[] = [];
  net.forEach((v, u) => {
    if (v > 0) creditors.push({ u, v });
    else if (v < 0) debtors.push({ u, v: -v });
  });
  const order = (a: { u: string; v: number }, b: { u: string; v: number }) => b.v - a.v || (a.u < b.u ? -1 : 1);
  creditors.sort(order);
  debtors.sort(order);
  const plan: Transfer[] = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i].v, creditors[j].v);
    plan.push({ from: debtors[i].u, to: creditors[j].u, amountPaise: amt });
    debtors[i].v -= amt;
    creditors[j].v -= amt;
    if (debtors[i].v === 0) i += 1;
    if (creditors[j].v === 0) j += 1;
  }
  return plan;
}
