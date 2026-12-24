'use strict';
// Seeds that last about a month: the Hedge Garden gives a finished meadow eight topiaries to trim (Garden.trim); deeper
// levels paying more per run is in qa/test-garden.cjs. Rules only; the app's Hedge Garden panel is walked in
// qa/test-save-integration.cjs and in check-user-flows / check-responsive.
// Run: node qa/test-hedge.cjs
const assert = require('node:assert/strict');
const Garden = require('../garden.js');
require('../meadow.js');
const Meadow = globalThis.BloomMeadow;
const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
const full = Object.fromEntries(Garden.plots.map(p => [p.id, 3]));
const done = (extra = {}) => Garden.normalize({ seeds: 5000, levels: full, decor: Garden.decor.map(d => d.id), ...extra });

test('Eight topiaries at rising prices, 3,120 seeds in all, frozen and never sold', () => {
  assert.deepEqual(Garden.hedges.map(h => [h.id, h.cost]), [['bunny', 180], ['swan', 240], ['teapot', 300], ['spiral', 360], ['star', 420], ['snail', 480], ['arch', 540], ['castle', 600]]);
  assert.equal(Garden.hedges.reduce((n, h) => n + h.cost, 0), 3120);
  assert(Object.isFrozen(Garden.hedges)); Garden.hedges.forEach(h => assert(Object.isFrozen(h)));
  for (let i = 1; i < Garden.hedges.length; i++) assert(Garden.hedges[i].cost > Garden.hedges[i - 1].cost, 'prices rise');
  // Every topiary has a place on the lawn, in catalog order.
  assert.deepEqual(Meadow.hedgeSpots.map(s => s.id), Garden.hedges.map(h => h.id));
});
test('The Hedge Garden stays locked until every bed is in full bloom and every decoration is built', () => {
  const almost = Garden.normalize({ seeds: 5000, levels: { ...full, dawn: 2 }, decor: Garden.decor.map(d => d.id) });
  let tried = Garden.trim(almost, 'bunny');
  assert.equal(tried.success, false); assert.equal(tried.reason, 'locked'); assert.equal(tried.state.seeds, 5000); assert.deepEqual(tried.state.hedges, []);
  tried = Garden.trim(Garden.normalize({ seeds: 5000, levels: full, decor: ['bench'] }), 'bunny'); assert.equal(tried.reason, 'locked');
  assert.equal(Garden.summary(almost).hedgeOpen, false); assert(Garden.summary(almost).hedges.every(h => !h.canTrim), 'nothing can be trimmed while locked');
  assert.equal(Garden.summary(done()).hedgeOpen, true);
});
test('A topiary is trimmed once, with earned seeds; too few seeds is refused and spends nothing', () => {
  const start = done({ seeds: 239 }), before = JSON.stringify(start);
  const short = Garden.trim(start, 'swan');
  assert.equal(short.success, false); assert.equal(short.reason, 'insufficient-seeds'); assert.equal(short.cost, 240);
  assert.equal(short.state.seeds, 239); assert.deepEqual(short.state.hedges, []); assert.equal(short.state.totalSeedsSpent, 0);
  const bunny = Garden.trim(start, 'bunny');
  assert.equal(bunny.success, true); assert.equal(bunny.reason, 'trimmed'); assert.equal(bunny.cost, 180);
  assert.equal(bunny.state.seeds, 59); assert.equal(bunny.state.totalSeedsSpent, 180); assert.deepEqual(bunny.state.hedges, ['bunny']);
  const again = Garden.trim({ ...bunny.state, seeds: 999 }, 'bunny');
  assert.equal(again.success, false); assert.equal(again.reason, 'trimmed'); assert.equal(again.state.seeds, 999, 'a second trim costs nothing');
  assert.equal(Garden.trim(start, 'hedgehog').reason, 'unknown-hedge'); assert.equal(Garden.trim(start, null).reason, 'unknown-hedge');
  assert.equal(JSON.stringify(start), before, "the caller's garden is never changed");
});
test('Topiaries trim in any order and are kept in catalog order; the summary counts them', () => {
  let state = done();
  for (const id of ['castle', 'bunny', 'star']) state = Garden.trim(state, id).state;
  assert.deepEqual(state.hedges, ['bunny', 'star', 'castle']);
  const summary = Garden.summary(state);
  assert.equal(summary.trimmedHedges, 3); assert.equal(summary.totalHedges, 8);
  assert.deepEqual(summary.hedges.filter(h => h.trimmed).map(h => h.id), ['bunny', 'star', 'castle']);
  assert(summary.hedges.filter(h => !h.trimmed).every(h => h.canTrim), 'with seeds to spare the rest can be trimmed');
  assert.equal(summary.totalSeedsSpent, 180 + 420 + 600);
});
test('An old save loads unchanged with no topiaries; damaged hedge lists are cleaned', () => {
  const old = { seeds: 37, levels: { sunbell: 2 }, decor: ['bench'], grown: ['dewdrop'], totalSeedsEarned: 300, totalSeedsSpent: 263 };
  const loaded = Garden.normalize(old);
  assert.deepEqual(loaded.hedges, []); assert.equal(loaded.seeds, 37); assert.deepEqual(loaded.decor, ['bench']); assert.deepEqual(loaded.grown, ['dewdrop']);
  assert.deepEqual(Garden.normalize({ hedges: ['castle', 'castle', 'x', 3, 'bunny'] }).hedges, ['bunny', 'castle']);
  assert.deepEqual(Garden.normalize({ hedges: 'bunny' }).hedges, []);
  assert.equal(Garden.summary(old).hedgeOpen, false);
});
test('The lawn and the card art draw without throwing, trimmed, untrimmed, mid-trim and with Animations off', () => {
  const calls = { n: 0 }, noop = () => { calls.n++; };
  const ctx = new Proxy({ globalAlpha: 1, createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) },
    { get: (target, name) => name in target ? target[name] : noop, set: (target, name, value) => { target[name] = value; return true; } });
  Meadow.drawHedges(ctx, { width: 420, height: 260, hedges: [], motion: false });
  Meadow.drawHedges(ctx, { width: 840, height: 520, hedges: Garden.hedges.map(h => h.id), motion: true, time: 3 });
  for (const h of Garden.hedges) {
    for (const p of [0, .2, .5, .99]) Meadow.drawHedges(ctx, { width: 420, height: 260, hedges: [], motion: true, time: 1, growth: { id: h.id, progress: p } });
    Meadow.drawHedgeIcon(ctx, h.id, 160, true); Meadow.drawHedgeIcon(ctx, h.id, 160, false);
  }
  Meadow.drawHedgeIcon(ctx, 'nope', 160, true); Meadow.drawHedges(null, {});
  assert(calls.n > 1000, 'it painted');
});
test('About a month of things to buy: the meadow, the seed styles and the Hedge Garden at the measured earning rate', () => {
  const meadow = Garden.plots.length * [4, 8, 14].reduce((a, b) => a + b, 0) + Garden.decor.reduce((n, d) => n + d.cost, 0);
  const styles = Garden.seedStyles.reduce((n, s) => n + s.cost, 0), hedges = Garden.hedges.reduce((n, h) => n + h.cost, 0);
  assert.equal(meadow, 476); assert.equal(styles, 800); assert.equal(hedges, 3120);
  const total = meadow + styles + hedges;
  // ~125 seeds a day on levels 1 to 4; ~160 once a player is past level 4 and depth pay applies.
  const days = 1250 / 125 + (total - 1250) / 160;
  assert(days >= 27 && days <= 35, `about a month (${days.toFixed(1)} days)`);
  results.observations = { meadow, styles, hedges, total, daysAt125: +(total / 125).toFixed(1), daysAt160: +(total / 160).toFixed(1), mixedDays: +days.toFixed(1) };
});
const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length, observations: results.observations, results };
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
