const test = require('node:test');
const assert = require('node:assert/strict');
const { computeNetBalances, simplifyDebts } = require('../utils/ledger');
const { computeSplit } = require('../utils/splits');
const { parseReceiptText } = require('../services/ocrService');

/** Build ledger inputs from a compact description */
function build(expenses) {
  const E = [];
  const S = [];
  expenses.forEach((e, i) => {
    const id = `e${i}`;
    E.push({ id, paidBy: e.paidBy, amountPaise: e.amount });
    computeSplit(e.amount, 'equal', e.members.map((m) => ({ userId: m }))).forEach((s) => S.push({ expenseId: id, userId: s.userId, amountPaise: s.amountPaise }));
  });
  return { E, S };
}

test('the seeded Coastal Trip works out to Tasha owing Ram ₹1,600', () => {
  const C5 = ['ram', 'arjun', 'jaya', 'tasha', 'vikram'];
  const { E, S } = build([
    { paidBy: 'ram', amount: 640000, members: C5 },
    { paidBy: 'arjun', amount: 320000, members: C5 },
    { paidBy: 'vikram', amount: 340000, members: C5 },
    { paidBy: 'tasha', amount: 120000, members: C5 },
  ]);
  const P = [
    { from: 'jaya', to: 'ram', amountPaise: 196000, status: 'confirmed' },
    { from: 'jaya', to: 'arjun', amountPaise: 36000, status: 'confirmed' },
    { from: 'jaya', to: 'vikram', amountPaise: 52000, status: 'confirmed' },
    { from: 'tasha', to: 'vikram', amountPaise: 4000, status: 'confirmed' },
    { from: 'tasha', to: 'ram', amountPaise: 40000, status: 'disputed' }, // must NOT count
    { from: 'tasha', to: 'ram', amountPaise: 40000, status: 'awaiting_confirmation' }, // must NOT count
  ];
  const net = computeNetBalances(E, S, P);
  assert.equal(net.get('ram'), 160000);
  assert.equal(net.get('tasha'), -160000);
  assert.deepEqual(simplifyDebts(net), [{ from: 'tasha', to: 'ram', amountPaise: 160000 }]);
});

test('resolved payments count with the agreed amount', () => {
  const { E, S } = build([{ paidBy: 'ram', amount: 340000, members: ['ram', 'jaya', 'tasha', 'kavya'] }]);
  const P = [
    { from: 'tasha', to: 'ram', amountPaise: 85000, status: 'confirmed' },
    { from: 'kavya', to: 'ram', amountPaise: 50000, status: 'confirmed' },
    { from: 'kavya', to: 'ram', amountPaise: 40000, status: 'resolved', resolvedAmountPaise: 35000 },
    { from: 'jaya', to: 'ram', amountPaise: 85000, status: 'awaiting_confirmation' },
  ];
  const net = computeNetBalances(E, S, P);
  assert.equal(net.get('ram'), 85000);
  assert.equal(net.get('kavya'), 0);
  assert.equal(net.get('jaya'), -85000);
});

test('net balances always sum to zero and the plan settles everyone', () => {
  const people = ['a', 'b', 'c', 'd', 'e', 'f'];
  for (let k = 0; k < 200; k += 1) {
    const exps = Array.from({ length: 1 + Math.floor(Math.random() * 8) }, () => {
      const members = people.filter(() => Math.random() > 0.4);
      if (!members.length) members.push('a');
      return { paidBy: people[Math.floor(Math.random() * people.length)], amount: 1 + Math.floor(Math.random() * 1_000_000), members };
    });
    const { E, S } = build(exps);
    const net = computeNetBalances(E, S, []);
    assert.equal([...net.values()].reduce((x, y) => x + y, 0), 0);
    const plan = simplifyDebts(net);
    assert.ok(plan.length <= people.length - 1);
    const after = new Map(net);
    plan.forEach((t) => {
      after.set(t.from, after.get(t.from) + t.amountPaise);
      after.set(t.to, after.get(t.to) - t.amountPaise);
    });
    after.forEach((v) => assert.equal(v, 0));
  }
});

test('receipt parser picks merchant, grand total and date', () => {
  const r = parseReceiptText(`COASTAL RESORT & GRILL\nGSTIN 33ABCDE1234F1Z5\nDate: 07/12/2026\nPaneer Tikka 1 320.00\nSub Total 2,180.00\nCGST 2.5% 54.50\nGrand Total 2,400.00\nThank you`);
  assert.equal(r.merchant, 'COASTAL RESORT & GRILL');
  assert.equal(r.amount, '2400.00');
  assert.equal(r.date, '2026-12-07');
});
