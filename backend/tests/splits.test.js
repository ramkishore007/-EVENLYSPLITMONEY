const test = require('node:test');
const assert = require('node:assert/strict');
const { computeSplit, allocateByWeights } = require('../utils/splits');
const { toPaise, formatINR, paiseToRupeeString } = require('../utils/money');

const sum = (r) => r.reduce((a, x) => a + x.amountPaise, 0);
const ids = (n) => Array.from({ length: n }, (_, i) => ({ userId: `u${i}` }));

test('toPaise parses rupee strings without float drift', () => {
  assert.equal(toPaise('0.1'), 10);
  assert.equal(toPaise('1500.00'), 150000);
  assert.equal(toPaise('1,600.5'), 160050);
  assert.equal(toPaise(0.1 + 0.2), 30);
  assert.throws(() => toPaise('12.345'));
  assert.throws(() => toPaise('-5'));
  assert.throws(() => toPaise('abc'));
});

test('formatting', () => {
  assert.equal(formatINR(160000), '₹1,600.00');
  assert.equal(formatINR(12345678), '₹1,23,456.78');
  assert.equal(paiseToRupeeString(-85000), '-850.00');
});

test('equal split reconciles exactly (₹100 / 3)', () => {
  const r = computeSplit(10000, 'equal', ids(3));
  assert.deepEqual(r.map((x) => x.amountPaise), [3334, 3333, 3333]);
  assert.equal(sum(r), 10000);
});

test('equal split of odd paise across 7', () => {
  const r = computeSplit(100001, 'equal', ids(7));
  assert.equal(sum(r), 100001);
  assert.ok(Math.max(...r.map((x) => x.amountPaise)) - Math.min(...r.map((x) => x.amountPaise)) <= 1);
});

test('exact split must match the total', () => {
  const ok = computeSplit(150000, 'exact', [{ userId: 'a', value: '1000' }, { userId: 'b', value: '500.00' }]);
  assert.equal(sum(ok), 150000);
  assert.throws(() => computeSplit(150000, 'exact', [{ userId: 'a', value: '1000' }, { userId: 'b', value: '499.99' }]), /match the total/);
});

test('percent split must total 100 and reconciles', () => {
  const r = computeSplit(10000, 'percent', [{ userId: 'a', value: '33.33' }, { userId: 'b', value: '33.33' }, { userId: 'c', value: '33.34' }]);
  assert.equal(sum(r), 10000);
  assert.throws(() => computeSplit(10000, 'percent', [{ userId: 'a', value: 50 }, { userId: 'b', value: 49.9 }]), /100%/);
});

test('shares split reconciles and respects weights', () => {
  const r = computeSplit(100000, 'shares', [{ userId: 'a', value: 2 }, { userId: 'b', value: 1 }, { userId: 'c', value: 1 }]);
  assert.deepEqual(r.map((x) => x.amountPaise), [50000, 25000, 25000]);
  const odd = computeSplit(1000, 'shares', [{ userId: 'a', value: 1 }, { userId: 'b', value: 1 }, { userId: 'c', value: 1 }]);
  assert.equal(sum(odd), 1000);
  assert.throws(() => computeSplit(1000, 'shares', [{ userId: 'a', value: 0 }]));
});

test('rejects duplicates, empty, zero total', () => {
  assert.throws(() => computeSplit(1000, 'equal', []));
  assert.throws(() => computeSplit(0, 'equal', ids(2)));
  assert.throws(() => computeSplit(1000, 'equal', [{ userId: 'a' }, { userId: 'a' }]));
});

test('allocateByWeights handles very large numbers', () => {
  const r = allocateByWeights(9_000_000_000_00, [1_000_000, 3, 7]);
  assert.equal(r.reduce((a, b) => a + b, 0), 9_000_000_000_00);
});

test('random fuzz: every split reconciles', () => {
  for (let i = 0; i < 500; i += 1) {
    const n = 1 + Math.floor(Math.random() * 9);
    const total = 1 + Math.floor(Math.random() * 10_000_000);
    const eq = computeSplit(total, 'equal', ids(n));
    assert.equal(sum(eq), total);
    const sh = computeSplit(total, 'shares', ids(n).map((x) => ({ ...x, value: String(1 + Math.floor(Math.random() * 5)) })));
    assert.equal(sum(sh), total);
  }
});
