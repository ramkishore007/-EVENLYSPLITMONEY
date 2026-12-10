import test from 'node:test';
import assert from 'node:assert/strict';
import { previewSplit, defaultValues } from './splits.js';
import { inr, toPaise } from './money.js';

test('equal preview reconciles', () => {
  const r = previewSplit(150000, 'equal', ['', '', '', '']);
  assert.equal(r.amounts.reduce((a, b) => a + b, 0), 150000);
  assert.ok(r.valid);
});

test('exact preview reports left / over', () => {
  assert.equal(previewSplit(150000, 'exact', ['1000', '400']).message, '₹100.00 left to assign');
  assert.equal(previewSplit(150000, 'exact', ['1000', '600']).message, '₹100.00 over');
  assert.ok(previewSplit(150000, 'exact', ['1000', '500']).valid);
});

test('percent defaults always sum to 100', () => {
  const v = defaultValues('percent', 100000, 3);
  const r = previewSplit(100000, 'percent', v);
  assert.ok(r.valid);
  assert.equal(r.amounts.reduce((a, b) => a + b, 0), 100000);
});

test('money formatting', () => {
  assert.equal(inr(160000), '₹1,600');
  assert.equal(inr(85050, { decimals: true }), '₹850.50');
  assert.equal(inr(-85000), '-₹850');
  assert.equal(inr(160000, { sign: true }), '+₹1,600');
  assert.equal(toPaise('0.1'), 10);
});
