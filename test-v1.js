'use strict';
const assert = require('node:assert/strict');
const {
  checkGoodsCompatibility,
  calculateV1Quote,
  checkSpaceFit,
  deriveOrderStatus,
} = require('./src/v1Logic');

let n = 0;
function ok(label) { console.log(`  ok ${++n} ${label}`); }

// 1. Goods compatibility matrix
assert.equal(checkGoodsCompatibility('fresh_produce', 'fresh_produce').level, 'BEST_MATCH');
assert.equal(checkGoodsCompatibility('fresh_produce', 'chemicals').level, 'NEVER_WITH');
assert.equal(checkGoodsCompatibility('machinery', 'textiles').level, 'ALLOWED_WITH_CONDITIONS');
ok('goods compatibility 3-level matrix');

// 2. v1 pricing formula
const q = calculateV1Quote({ weightKg: 500, truckCapacityKg: 5000, cFm: 300, cTruck: 10000, cLm: 300, handlingPerTonne: 150, handovers: 2, marginPct: 15, benchmarkPrice: 3000 });
// 300 + (0.1 * 10000) + 300 + (150 * 0.5 * 2) = 1750; +15% = 2012.5 -> 2013
assert.equal(q.price, 2013);
assert.equal(q.aboveBenchmark, false);
ok(`v1 pricing formula: Rs ${q.price}`);

// 3. Photo-based space fit check
const fit = checkSpaceFit({ bodyVolumeCft: 800, payloadKg: 5000, fillFraction: 0.25, loadedLevel: 'LIGHT', goodsWeightKg: 500, goodsVolumeCft: 100 });
assert.equal(fit.fits, true);
const noFit = checkSpaceFit({ bodyVolumeCft: 800, payloadKg: 5000, fillFraction: 0.9, loadedLevel: 'HEAVY', goodsWeightKg: 500, goodsVolumeCft: 100 });
assert.equal(noFit.fits, false);
ok('photo-based space estimation fit check');

// 4. Derived order status from 3 legs
assert.equal(deriveOrderStatus([{ type: 'first_mile', status: 'UNASSIGNED' }]), 'BOOKED');
assert.equal(deriveOrderStatus([{ type: 'first_mile', status: 'HANDED_OVER' }, { type: 'line_haul', status: 'IN_TRANSIT' }]), 'IN_TRANSIT');
assert.equal(deriveOrderStatus([{ type: 'first_mile', status: 'HANDED_OVER' }, { type: 'line_haul', status: 'HANDED_OVER' }, { type: 'last_mile', status: 'DELIVERED' }]), 'DELIVERED');
assert.equal(deriveOrderStatus([{ type: 'first_mile', status: 'EXCEPTION' }]), 'EXCEPTION');
ok('derived order status from 3 legs');

console.log(`\nAll ${n} v1 logic checks passed.`);
