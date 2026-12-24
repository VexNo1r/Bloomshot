'use strict';
// Colour links: when a plain bud blooms, the touching buds of its own colour bloom a step later as a chain credited to
// the seed that started it, outward up to LINK_DEPTH steps. Same colour only, a depth cap, half refunds, and the
// pieces that keep their own rules (guardians and their parts, kit summons, foes, puffcaps, geodes, gems, gifts;
// rings crack, cups bloom, shells only through the opening). Run: node qa/test-links.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Rush = require('../rush.js');
const { RushGame, LINK_DEPTH, LINK_GAP, LINK_REFUND, CHAIN_REFUND, REFUND } = Rush;
const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
const advance = (game, seconds, fps = 120) => { for (let i = 0; i < Math.round(seconds * fps); i++) game.step(1 / fps); };
let serial = 0;
const bud = (x, y, type, more = {}) => ({ id: 'b' + (++serial), group: more.group || 'g', x, y, baseX: x, startY: y, r: 13.5, type, relay: false, hp: 1, maxHp: 1,
  shield: false, fall: 0, sway: 0, swayW: 0, swayPhase: 0, hitAt: -100, bloomed: false, bloomAt: -100, ...more });
// A still board (nothing falls) holding exactly these buds, under way.
function board(buds) {
  const game = new RushGame({});
  game.buds = buds; game.drops = []; game.descentSpeed = 0; game.started = true; game.status = 'flying'; game.nextWaveAt = null; game.briarTimers = new Map(); game.regrowAfter = 4;
  return game;
}
// A real seed fired straight up into `target` from just below it, so every bloom is credited to it.
function shoot(game, target) {
  game.spawnBall({ x: target.x, y: target.y + 40, angle: -Math.PI / 2 });
  advance(game, 1.2);
}
const row = (n, type, x0 = 60, y = 120, gap = 30) => Array.from({ length: n }, (_, i) => bud(x0 + i * gap, y, type));

test('A bloom sets off touching buds of its own colour only, a step at a time', () => {
  const a = bud(100, 120, 'gold'), b = bud(130, 120, 'gold'), c = bud(160, 120, 'coral'), d = bud(190, 120, 'gold'), far = bud(260, 60, 'gold');
  const game = board([a, b, c, d, far]);
  shoot(game, a);
  assert(a.bloomed && b.bloomed, 'the touching gold bud blooms');
  assert(!c.bloomed, 'a coral neighbour does not');
  assert(!d.bloomed, 'a gold bud past the coral one is not touching the patch');
  assert(!far.bloomed, 'a gold bud that does not touch is left alone');
  const blooms = game.drainEvents().filter(e => e.type === 'bloom');
  const link = blooms.find(e => e.bud.id === b.id);
  assert.equal(link.chain, true); assert.equal(link.via, 'color'); assert.equal(link.linkStep, 1);
  assert(link.seed != null, 'the link is credited to the seed');
  assert(Math.abs(b.bloomAt - a.bloomAt - LINK_GAP) < .01, 'one link gap after the bloom that sent it');
});
test('A cascade stops after LINK_DEPTH steps', () => {
  const line = row(LINK_DEPTH + 4, 'lilac');
  const game = board(line);
  shoot(game, line[0]);
  assert.equal(line.filter(b => b.bloomed).length, LINK_DEPTH + 1, `the hit bud and ${LINK_DEPTH} links`);
  const steps = game.drainEvents().filter(e => e.type === 'bloom' && e.via === 'color').map(e => e.linkStep);
  assert.deepEqual(steps, Array.from({ length: LINK_DEPTH }, (_, i) => i + 1));
  assert(!line[LINK_DEPTH + 1].bloomed);
});
test('A crown a link reaches opens its bunch, but its mates carry on the count, so crowns never restart the depth cap', () => {
  // Bunches of sky buds, each crown touching the last bud of the bunch before: without the carry, every crown would
  // start a fresh LINK_DEPTH and one seed would sweep the whole line.
  const buds = [];
  for (let g = 0; g < 10; g++) for (let i = 0; i < 3; i++) buds.push(bud(20 + (g * 3 + i) * 13, 120, 'sky', { group: 'c' + g, relay: i === 0, r: 5 }));
  const game = board(buds);
  shoot(game, buds[0]); advance(game, 2);
  const steps = game.drainEvents().filter(e => e.type === 'bloom' && e.via === 'color').map(e => e.linkStep);
  assert(steps.length && Math.max(...steps) <= LINK_DEPTH, 'no link went past the cap');
  assert(buds.some(b => !b.bloomed), 'the far bunches are left for another shot');
});
test('Links refund nothing: only the touched flower wins its seed back, so a mashed cascade never refills the pod', () => {
  assert.equal(LINK_REFUND, 0); assert.equal(CHAIN_REFUND, REFUND / 2, 'a crown\'s or puffcap\'s chain refunds half');
  const line = row(4, 'sky');
  const game = board(line);
  game.pod = 0; game.podGrow = 0; game.shotGap = 0;
  shoot(game, line[0]);
  const events = game.drainEvents(), refunds = events.filter(e => e.type === 'podRefund').map(e => e.amount);
  assert.equal(events.filter(e => e.type === 'bloom').length, 4, 'all four bloomed');
  assert.deepEqual(refunds, [REFUND]);
  assert.equal(game.refunds, 1);
});
test('Links feed the chain, the score and the sun like any credited chain bloom', () => {
  const line = row(3, 'poppy');
  const game = board(line);
  shoot(game, line[0]);
  assert.equal(game.combo, 3); assert.equal(game.totalBlooms, 3);
  assert(game.sunCharge > 1, 'the sun took the direct bloom and two chained ones');
});
test('Guardians, their parts, kit summons, foes, puffcaps, geodes, gems and gifts neither take nor send links', () => {
  const start = bud(60, 120, 'gold');
  const kinds = [{ boss: true, bossKind: 'sunny', hp: 6, maxHp: 6 }, { bossPart: 'bubble' }, { bossSummon: true }, { foe: 'fibcap', decoy: true },
    { puff: true }, { geode: true, hp: 2, maxHp: 2 }, { gem: true }, { gift: 'sunburst' }];
  const others = kinds.map((more, k) => bud(60 + 30 * Math.cos(k * Math.PI / 4), 120 + 30 * Math.sin(k * Math.PI / 4), 'gold', more));
  for (const other of others) assert(Math.hypot(other.x - start.x, other.y - start.y) <= start.r + other.r + Rush.LINK_TOUCH, 'touching');
  assert(others.every(o => !Rush.linkable(o)), 'none of them is linkable');
  const game = board([start, ...others.map(o => ({ ...o }))]);
  game.strike(game.buds[0]); advance(game, .6);
  assert(game.drainEvents().every(e => e.type !== 'bloom' || e.via !== 'color'), 'no colour link went anywhere');
  // A gold bud only reached through a summon, a gem or a foe is not linked either.
  const a = bud(60, 300, 'coral'), gem = bud(90, 300, 'coral', { gem: true }), b = bud(120, 300, 'coral');
  const g2 = board([a, gem, b]); g2.strike(a); advance(g2, .6);
  assert(!gem.bloomed && !b.bloomed);
});
test('A guardian blooming does not send colour links (its own gold sweep blooms the wave)', () => {
  const boss = bud(210, 120, 'gold', { boss: true, hp: 1, maxHp: 1, r: 24 }), next = bud(248, 120, 'gold');
  const game = board([boss, next]);
  game.bloom(boss);
  assert(game.pending.every(item => item.via !== 'color'));
  assert(game.pending.some(item => item.via === 'boss' && item.id === next.id));
});
test('A ringed bud only cracks from a link and holds the cascade; a cupped bud blooms', () => {
  const a = bud(60, 120, 'coral'), ringed = bud(90, 120, 'coral', { hp: 2, maxHp: 2 }), past = bud(120, 120, 'coral');
  const game = board([a, ringed, past]);
  game.strike(a); advance(game, .6);
  assert(!ringed.bloomed && ringed.hp === 1, 'the ring cracked'); assert(!past.bloomed, 'the cascade stopped there');
  const b = bud(60, 200, 'lilac'), cupped = bud(90, 200, 'lilac', { shield: true });
  const g2 = board([b, cupped]); g2.strike(b); advance(g2, .6);
  assert(cupped.bloomed, 'cups only turn shots from below');
});
test('A shelled bud takes a link only through its opening', () => {
  const a = bud(60, 120, 'gold'), shut = bud(90, 120, 'gold', { shell: true, shellAngle: 0, shellSpin: 0, shellGap: 1 });
  const game = board([a, shut]);
  game.strike(a); advance(game, .6);
  assert(!shut.bloomed, 'its opening faces away from the link');
  assert(game.drainEvents().some(e => e.type === 'linkBlocked'));
  const b = bud(60, 200, 'gold'), open = bud(90, 200, 'gold', { shell: true, shellAngle: Math.PI, shellSpin: 0, shellGap: 1 });
  const g2 = board([b, open]); g2.strike(b); advance(g2, .6);
  assert(open.bloomed, 'facing the link, it blooms');
});
test('A briar link counts toward its patch, and a whole patch linked in time stays bloomed', () => {
  const patch = row(3, 'sky', 60, 120).map(b => ({ ...b, group: 'briar', briar: true }));
  const game = board(patch);
  game.strike(patch[0]); advance(game, 5.5);
  assert(patch.every(b => b.bloomed && !b.regrowAt));
});
test('An uncredited strike (a script or a test) still links but earns nothing', () => {
  const line = row(3, 'gold');
  const game = board(line);
  game.strike(line[0]); advance(game, .5);
  assert(line.every(b => b.bloomed));
  assert.equal(game.refunds || 0, 0); assert.equal(game.sunCharge, 0);
});

const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length, results };
fs.writeFileSync(path.join(__dirname, 'links-test-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
