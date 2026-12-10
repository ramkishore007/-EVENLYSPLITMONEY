import test from 'node:test';
import assert from 'node:assert/strict';
import { previewSplit, defaultValues, computeSplit } from './splits.ts';
import { computeNetBalances, simplifyDebts } from './ledger.ts';
import { inr, toPaise } from './money.ts';

test('equal split reconciles exactly (₹100 / 3)', () => {
  const r = previewSplit(10000, 'equal', ['', '', '']);
  assert.deepEqual(r.amounts, [3334, 3333, 3333]);
});

test('exact split reports left / over and blocks saving', () => {
  assert.equal(previewSplit(150000, 'exact', ['1000', '400']).message, '₹100.00 left to assign');
  assert.equal(previewSplit(150000, 'exact', ['1000', '600']).message, '₹100.00 over');
  assert.ok(previewSplit(150000, 'exact', ['1000', '500']).valid);
  assert.throws(() => computeSplit(150000, 'exact', [{ userId: 'a', value: '1000' }, { userId: 'b', value: '400' }]));
});

test('percent defaults sum to 100 and shares weight correctly', () => {
  const v = defaultValues('percent', 100000, 3);
  assert.ok(previewSplit(100000, 'percent', v).valid);
  assert.deepEqual(previewSplit(100000, 'shares', ['2', '1', '1']).amounts, [50000, 25000, 25000]);
});

test('ledger: only confirmed/resolved payments count; plan settles everyone', () => {
  const E = [{ id: 'e', paidBy: 'ram', amountPaise: 340000 }];
  const S = ['ram', 'jaya', 'tasha', 'kavya'].map((u) => ({ expenseId: 'e', userId: u, amountPaise: 85000 }));
  const net = computeNetBalances(E, S, [
    { from: 'tasha', to: 'ram', amountPaise: 85000, status: 'confirmed' },
    { from: 'kavya', to: 'ram', amountPaise: 40000, status: 'resolved', resolvedAmountPaise: 35000 },
    { from: 'kavya', to: 'ram', amountPaise: 50000, status: 'confirmed' },
    { from: 'jaya', to: 'ram', amountPaise: 85000, status: 'awaiting_confirmation' },
  ]);
  assert.equal(net.get('ram'), 85000);
  assert.deepEqual(simplifyDebts(net), [{ from: 'jaya', to: 'ram', amountPaise: 85000 }]);
});

test('money formatting', () => {
  assert.equal(inr(160000), '₹1,600');
  assert.equal(inr(-85000), '-₹850');
  assert.equal(toPaise('0.1'), 10);
});
