'use strict';
// The level campaign: authored waves stay fair and on the board, each level adds its own twist, the new pieces
// (rocks, sway, cups, puffcaps, drops, bosses, currents, tunnels, shells, geodes, briars) behave, progress saves
// safely, and a practice bot shows every level can be cleared and that they get harder. Run: node qa/test-depths.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Depths = require('../depths.js');
const { RushGame } = require('../rush.js');
const { BOUNDS, RADIUS, gatesFor, currentsFor } = require('../engine.js');
const bot = require('./depths-bot.cjs');
const results = [], observations = {}, startedAt = Date.now();
function test(name, fn) {
  try { fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
const advance = (game, seconds, fps = 120) => { for (let i = 0; i < Math.round(seconds * fps); i++) game.step(1 / fps); };
const ids = Depths.levels.map(level => level.id);
function every(fn) { for (const id of ids) for (let n = 1; n <= Depths.waveCount; n++) fn(id, n, Depths.wave(id, n)); }
function groups(w) { return [w.buds, ...w.drops.map(drop => drop.buds)]; }
function segmentDistance(px, py, rock) {
  const ux = Math.cos(rock.angle), uy = Math.sin(rock.angle), half = rock.length / 2;
  const t = Math.max(-half, Math.min(half, (px - rock.x) * ux + (py - rock.y) * uy));
  return Math.hypot(px - rock.x - ux * t, py - rock.y - uy * t);
}
function started(id, wave = 1) {
  const game = new RushGame({ plan: bot.plan(id) });
  game.started = true; game.status = 'flying';
  if (wave > 1) { game.wave = wave - 1; game._loadWave(); }
  return game;
}

test('Browser and CommonJS builds expose the same API', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../foes.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../bosses.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../depths.js'), 'utf8'), context);
  assert.deepEqual(Object.keys(context.BloomDepths).sort(), Object.keys(Depths).sort());
  // The browser build places the same foes as the CommonJS one.
  assert.deepEqual(JSON.parse(JSON.stringify(context.BloomDepths.wave(2, 2).buds)), JSON.parse(JSON.stringify(Depths.wave(2, 2).buds)));
});
test('Ten levels of ten waves, the first four free, the rest one product', () => {
  assert.equal(Depths.total, 10); assert.equal(Depths.free, 4); assert.equal(Depths.waveCount, 10);
  assert.deepEqual(ids, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  assert.equal(new Set(Depths.levels.map(level => level.key)).size, 10, 'every level has its own scene');
  for (const level of Depths.levels) { assert(level.name.length <= 16, level.name); assert.equal(level.waves, 10); }
  assert.deepEqual(Depths.wave(2, 5), Depths.wave(2, 5), 'waves are built the same way every time');
  assert.throws(() => Depths.wave(1, 11), RangeError); assert.throws(() => Depths.wave(11, 1), RangeError);
  assert.equal(Depths.product, 'bloomshot.levels.full'); assert.equal(Depths.entitlement, 'levels_full');
  const config = fs.readFileSync(path.join(__dirname, '../store-config.js'), 'utf8');
  assert(config.includes(`'${Depths.product}'`) && config.includes(`'${Depths.entitlement}'`), 'the store sells the same product');
  every((id, n, w) => assert(w.hint.length <= 52, `L${id} W${n} hint fits the hint line`));
});
test('Every bud starts on the board, never overlaps another, and sways inside the walls', () => {
  every((id, n, w) => {
    for (const list of groups(w)) {
      for (const bud of list) {
        assert(bud.y - bud.r >= BOUNDS.top + 8 && bud.y + bud.r <= 300, `L${id} W${n} ${bud.id} y`);
        assert(bud.baseX - bud.sway - bud.r >= BOUNDS.left + 1 && bud.baseX + bud.sway + bud.r <= BOUNDS.right - 1, `L${id} W${n} ${bud.id} sway`);
      }
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        assert(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r + 1, `L${id} W${n} ${a.id} overlaps ${b.id}`);
      }
    }
    for (const drop of w.drops) assert(Math.max(...drop.buds.map(b => b.y + b.r)) <= 130, `L${id} W${n} drops arrive at the top`);
    assert(new Set(groups(w).flat().map(b => b.id)).size === groups(w).flat().length, 'unique ids');
  });
});
test('Rocks and the leaf sit between the flowers and the launcher, clear of every opening bud', () => {
  every((id, n, w) => {
    for (const rock of w.bumpers) {
      const half = rock.length / 2 + 6, ux = Math.abs(Math.cos(rock.angle)) * half, uy = Math.abs(Math.sin(rock.angle)) * half;
      assert(rock.x - (rock.slide || 0) - ux >= BOUNDS.left && rock.x + (rock.slide || 0) + ux <= BOUNDS.right, `L${id} W${n} ${rock.id} x`);
      assert(rock.y + uy < 440 && Math.hypot(rock.x - 210, rock.y - 498) > 70, `L${id} W${n} ${rock.id} clear of the line and launcher`);
      for (const bud of w.buds) {
        if (rock.slide) continue;
        assert(segmentDistance(bud.x, bud.y, rock) > bud.r + 6 + RADIUS, `L${id} W${n} ${rock.id} touches ${bud.id}`);
      }
    }
    assert.equal(w.bumpers.filter(b => b.id === 'petal').length, 1, 'every wave has the leaf to turn');
    assert(w.descent > 0 && w.fireDelay >= .42 && w.speed >= 470);
  });
});
test('Currents and tunnels are valid, and sit clear of the launcher and the opening buds', () => {
  every((id, n, w) => {
    assert.equal(currentsFor(w.currents).length, w.currents.length, `L${id} W${n} currents`);
    assert.equal(gatesFor(w.gates).length, w.gates.length, `L${id} W${n} tunnels pair up and fit the board`);
    for (const lane of w.currents) {
      const inside = (x, y, pad) => { const dx = x - lane.x, dy = y - lane.y; return Math.abs(dx * Math.cos(lane.angle) + dy * Math.sin(lane.angle)) <= lane.length / 2 + pad && Math.abs(-dx * Math.sin(lane.angle) + dy * Math.cos(lane.angle)) <= lane.width / 2 + pad; };
      assert(!inside(210, 498, 8), `L${id} W${n} ${lane.id} covers the launcher`);
      for (const bud of w.buds) assert(!inside(bud.x, bud.y, bud.r), `L${id} W${n} ${lane.id} starts over ${bud.id}`);
    }
    for (const gate of w.gates) {
      assert(Math.hypot(gate.x - 210, gate.y - 498) > 80, `L${id} W${n} ${gate.id} too close to the launcher`);
      for (const bud of w.buds) assert(Math.hypot(gate.x - bud.x, gate.y - bud.y) >= gate.r + bud.r, `L${id} W${n} ${gate.id} covers ${bud.id}`);
      for (const rock of w.bumpers) if (!rock.slide) assert(segmentDistance(gate.x, gate.y, rock) > gate.r + 6, `L${id} W${n} ${gate.id} touches ${rock.id}`);
    }
    // Moon Jelly vents (r 11): on the board, in the lake bed but above the close band (a jelly born at y >= 412 would
    // be a free Close call), clear of the launcher and the fixed rocks, and outside every current padded by 11.
    const inLane = (lane, x, y, pad) => { const dx = x - lane.x, dy = y - lane.y; return Math.abs(dx * Math.cos(lane.angle) + dy * Math.sin(lane.angle)) <= lane.length / 2 + pad && Math.abs(-dx * Math.sin(lane.angle) + dy * Math.cos(lane.angle)) <= lane.width / 2 + pad; };
    for (const vent of w.vents || []) {
      const at = `L${id} W${n} ${vent.id}`;
      assert(vent.first > 0 && vent.every > 0 && Number.isInteger(vent.count) && vent.count >= 1, `${at} has a schedule`);
      assert(vent.x - 11 >= 34 && vent.x + 11 <= 386, `${at} fits the board`);
      assert(vent.y >= 330 && vent.y <= 411, `${at} sits in the lake bed, above the close band`);
      assert(Math.hypot(vent.x - 210, vent.y - 498) >= 80, `${at} too close to the launcher`);
      for (const rock of w.bumpers) if (!rock.slide) assert(segmentDistance(vent.x, vent.y, rock) > 17, `${at} touches ${rock.id}`);
      for (const lane of w.currents) assert(!inLane(lane, vent.x, vent.y, 11), `${at} sits in ${lane.id}`);
    }
  });
});
test('Each level brings its own twist and ends with its configured named boss', () => {
  const count = (id, test) => Array.from({ length: 10 }, (_, i) => groups(Depths.wave(id, i + 1)).flat().concat(Depths.wave(id, i + 1).bumpers)).flat().filter(test).length;
  assert.equal(count(1, b => b.kind === 'rock' || b.shield || b.puff), 0, 'level 1 keeps to the basics');
  assert(count(2, b => b.kind === 'rock') >= 15, 'level 2 is full of rocks');
  assert(count(3, b => b.shield) >= 40 && count(3, b => b.puff) >= 15, 'level 3 brings cups and puffcaps');
  assert(count(4, b => b.slide) >= 6 && count(4, b => b.hp === 3) >= 30, 'level 4 moves its crystals and armors its buds');
  const waves = id => Array.from({ length: 10 }, (_, i) => Depths.wave(id, i + 1));
  assert(waves(5).filter(w => w.currents.length).length === 10, 'level 5 has water in every wave');
  assert(count(6, b => b.shell) >= 45 && waves(6)[9].buds.find(b => b.boss).shell, 'level 6 is full of shells, its big bloom too');
  assert(waves(7).filter(w => w.gates.length).length === 10, 'level 7 has tunnels in every wave');
  assert(count(8, b => b.geode) >= 15, 'level 8 is full of geodes');
  assert(count(9, b => b.briar) >= 45 && count(9, b => b.briar && b.relay) === 0, 'level 9 is full of briars, and briars have no crown');
  const core = waves(10), all = core.flatMap(w => groups(w).flat());
  assert(core.some(w => w.currents.length) && core.some(w => w.gates.length) && all.some(b => b.shell) && all.some(b => b.geode) && all.some(b => b.briar), 'level 10 uses everything');
  for (let id = 5; id <= 10; id++) assert(count(id, b => b.shell) + count(id, b => b.geode) + count(id, b => b.briar) + waves(id).reduce((n, w) => n + w.currents.length + w.gates.length, 0) > 0);
  for (const id of ids) {
    const boss = Depths.wave(id, 10).buds.find(b => b.boss),profile=Depths.bosses[id-1];
    // Critical windows and armor change the number of shots a ring costs. Raw HP is metadata,
    // not a difficulty ranking; the frozen larger practice corpus measures encounter pressure.
    assert(boss && boss.name===profile.name && boss.bossKind===profile.kind,`level ${id} guardian`);
    assert.equal(boss.hp,profile.hp);assert.equal(boss.maxHp,profile.hp);
    assert(Number.isInteger(boss.hp) && boss.hp>0);assert.equal(Depths.level(id).waves[9].boss.hp,profile.hp);
    for (let n = 1; n < 10; n++) assert(!Depths.wave(id, n).boss);
  }
  observations.bossHp = ids.map(id => Depths.wave(id, 10).buds.find(b => b.boss).hp);
  observations.budsPerLevel = ids.map(id => Array.from({ length: 10 }, (_, i) => groups(Depths.wave(id, i + 1)).flat().length).reduce((a, b) => a + b, 0));
  observations.fallSpeed = ids.map(id => [Depths.wave(id, 1).descent, Depths.wave(id, 9).descent]);
});
test('Cups turn away shots from below, but a shot from above or a crown blooms them', () => {
  const game = started(3, 2), cupped = game.buds.find(b => b.shield && !b.relay);
  game.buds = [cupped]; cupped.hp = 1;
  game.spawnBall({ x: cupped.x, y: cupped.y + 60, angle: -Math.PI / 2 });
  advance(game, .2);
  assert.equal(cupped.bloomed, false); assert(game.balls[0].vy > 0, 'the shot bounced back down');
  game.balls = [];
  game.spawnBall({ x: cupped.x, y: cupped.y - 50, angle: Math.PI / 2 });
  advance(game, .2);
  assert.equal(cupped.bloomed, true, 'a shot from above lands');
  const fresh = started(3, 2), crown = fresh.buds.find(b => b.relay && fresh.buds.some(m => m.group === b.group && m.shield && m !== b && Math.hypot(m.x - b.x, m.y - b.y) <= m.r + b.r + 6));
  const mates = fresh.buds.filter(b => b !== crown && b.group === crown.group && Math.hypot(b.x - crown.x, b.y - crown.y) <= b.r + crown.r + 6);
  mates.forEach(b => { b.hp = 1; b.maxHp = 1; });
  fresh.strike(crown); advance(fresh, .6);
  assert(mates.length >= 2 && mates.every(b => b.bloomed), 'the crown blooms the bunch-mates touching it, cups and all');
});
test('A puffcap blooms everything within reach and nothing past it', () => {
  // Every bud gets its own colour here, so no colour link carries the bloom past the puff's reach.
  let game = null, puff = null;
  for (let n = 1; n <= 10 && !puff; n++) {
    const g = started(3, n);
    puff = g.buds.find(p => p.puff && g.buds.filter(b => b !== p && !b.puff && !b.foe && Math.hypot(b.x - p.x, b.y - p.y) <= Depths.puffReach).length >= 4) || null;
    if (puff) game = g;
  }
  game.buds.forEach((b, i) => { if (!b.puff && !b.foe) b.type = 'only' + i; });
  game.buds = game.buds.filter(b => !b.foe); game.drops = [];
  const near = game.buds.filter(b => b !== puff && Math.hypot(b.x - puff.x, b.y - puff.y) <= Depths.puffReach);
  const far = game.buds.filter(b => b !== puff && !near.includes(b));
  assert(near.length >= 4 && far.length >= 4);
  game.strike(puff); advance(game, .8);
  assert(near.every(b => b.bloomed || b.hp < b.maxHp)); assert(far.every(b => !b.bloomed && b.hp === b.maxHp));
});
test('A boss that reaches the line costs a life and climbs back; blooming it blooms its wave', () => {
  const game = started(1, 10), boss = game.buds.find(b => b.boss);
  game.buds = game.buds.filter(b => b.boss || b.group.endsWith('-0')); game.drops = [];
  // The guardian owns its position through drift; move that actual state close enough to breach next tick.
  game.bossState.drift = game.dangerY - boss.r - game.bossState.baseY - .2; advance(game, .1);
  assert.equal(game.lives, 2); assert.equal(boss.y < 200, true); assert.equal(game.buds.includes(boss), true);
  while (!boss.bloomed) game.strike(boss);
  advance(game, 1.2);
  assert(game.buds.every(b => b.bloomed), 'the rest of the wave bloomed with it');
  advance(game, .2);
  assert.equal(game.status, 'won'); assert.equal(game.lives, 2, 'the breach costs exactly one life');
  assert.equal(game.stars, 2, 'this full-level run retains its two surviving-life stars');
  const retry=new RushGame({plan:bot.plan(1),startWave:10});retry.status='won';
  assert.equal(retry.stars,1,'an actual boss-only constructor is capped at one star');
  assert.equal(game.fire(0, -1), false, 'nothing fires after the level is clear');
});
test('Drops wait for their time and for room at the top, and the wave only clears after the last one', () => {
  const game = started(1, 1);
  assert.equal(game.drops.length, 1);
  advance(game, 1); assert.equal(game.drops.length, 1, 'not before its time');
  for (let i = 0; i < 60; i++) { game.buds.forEach(b => { b.y = 80; }); advance(game, .1); }
  assert.equal(game.drops.length, 1, 'not while buds still sit at the top');
  for (const bud of game.buds) while (!bud.bloomed) game.strike(bud, true);
  advance(game, .2);
  assert.equal(game.drops.length, 0); assert.equal(game.wave, 1, 'the drop arrived before the wave could clear');
  for (const bud of game.buds) while (!bud.bloomed) game.strike(bud, true);
  advance(game, 1); assert.equal(game.wave, 2);
});
test('Crystals slide, the leaf keeps its turn between waves, and turning never moves a rock', () => {
  const game = started(4, 1), rock = game.bumpers.find(b => b.kind === 'rock');
  const x0 = rock.x; advance(game, 1); assert(Math.abs(rock.x - x0) > 20);
  assert.equal(game.rotate(rock.id), false);
  assert.equal(game.rotate('petal'), true);
  const turned = game.bumpers.find(b => b.id === 'petal').angle;
  game.drops = []; for (const bud of game.buds) while (!bud.bloomed) game.strike(bud, true);
  advance(game, 1); assert.equal(game.wave, 2);
  assert.equal(game.bumpers.find(b => b.id === 'petal').angle, turned);
});
test('Swaying buds move side to side and fast ones fall faster', () => {
  const game = started(1, 5), swayer = game.buds.reduce((a, b) => b.sway > a.sway ? b : a);
  const xs = []; for (let i = 0; i < 30; i++) { advance(game, .1); xs.push(swayer.x); }
  assert(Math.max(...xs) - Math.min(...xs) > 10);
  const fastGame = started(1, 6), fast = fastGame.buds.find(b => b.fall > 1), slow = fastGame.buds.find(b => b.fall === 1);
  const [f0, s0] = [fast.y, slow.y]; advance(fastGame, 2);
  assert(fast.y - f0 > (slow.y - s0) * 1.5);
});
test('Progress saves stars, best score and furthest wave; levels open in order', () => {
  assert.deepEqual(Depths.normalize({ 1: { stars: 9, best: -4, wave: 3.5 }, 2: 'x', 11: { stars: 3 }, x: {} }), { 1: { stars: 3, best: 0, wave: 0 } });
  let r = Depths.record({}, 1, { won: false, lives: 0, score: 900, wave: 6 });
  assert.deepEqual(r.progress[1], { stars: 0, best: 900, wave: 6 }); assert.equal(r.firstClear, false);
  assert.equal(Depths.unlocked(r.progress, 2), false);
  r = Depths.record(r.progress, 1, { won: true, lives: 2, score: 500, wave: 10 });
  assert.deepEqual(r.progress[1], { stars: 2, best: 900, wave: 10 }); assert.equal(r.firstClear, true); assert.equal(r.newStars, 2);
  r = Depths.record(r.progress, 1, { won: true, lives: 1, score: 100, wave: 10 });
  assert.equal(r.progress[1].stars, 2); assert.equal(r.firstClear, false); assert.equal(r.newStars, 0);
  assert.equal(Depths.unlocked(r.progress, 1), true); assert.equal(Depths.unlocked(r.progress, 2), true);
  const four = { 1: { stars: 1 }, 2: { stars: 1 }, 3: { stars: 1 }, 4: { stars: 1 } };
  assert.equal(Depths.unlocked(four, 5, false), false, 'level 5 needs the unlock');
  assert.equal(Depths.unlocked(four, 5, true), true, 'with the unlock, clearing level 4 opens level 5');
  assert.equal(Depths.unlocked(four, 6, true), false, 'and the deeper levels still open in order');
  assert.equal(Depths.unlocked({}, 11, true), false);
});
test('Currents bend a shot without changing its speed', () => {
  const game = started(5, 1), lane = game.currents[0];
  game.buds = []; game.drops = [];
  game.spawnBall({ x: 100, y: lane.y + lane.width / 2 + 20, angle: -Math.PI / 2 });
  const speed = Math.hypot(game.balls[0].vx, game.balls[0].vy);
  advance(game, .3);
  const ball = game.balls[0];
  assert(ball.vx > 100, 'the shot now drifts with the flow'); assert(Math.abs(Math.hypot(ball.vx, ball.vy) - speed) < 1e-6);
  assert(game.drainEvents().some(e => e.type === 'current'));
});
test('A tunnel sends a straight shot out of its partner at the exit heading', () => {
  const game = started(7, 1), entry = game.gates.find(g => g.id.endsWith('-in')), exit = game.gates.find(g => g.id === entry.pair);
  game.buds = []; game.drops = [];
  game.fire(entry.x - game.launcher.x, entry.y - game.launcher.y);
  for (let i = 0; i < 120 && !game.drainEvents().some(e => e.type === 'gate'); i++) game.step(1 / 120);
  const ball = game.balls[0];
  assert(Math.hypot(ball.x - exit.x, ball.y - exit.y) < exit.r + 20, 'the shot came out of the exit');
  assert(Math.abs(Math.atan2(ball.vy, ball.vx) - exit.angle) < .02, 'heading the way the exit points');
  assert.equal(game.gatePasses, 1);
});
test('A shell only lets a shot in through its opening, and a crown chain blooms shelled buds anyway', () => {
  const game = started(6, 1), bud = game.buds.find(b => b.shell && !b.relay);
  game.buds = [bud]; game.drops = []; bud.shellSpin = 0; bud.hp = 1;
  bud.shellAngle = -Math.PI / 2; game.spawnBall({ x: bud.x, y: bud.y + 60, angle: -Math.PI / 2 });
  advance(game, .2);
  assert.equal(bud.bloomed, false, 'a shot into the closed side glances off');
  assert(game.drainEvents().some(e => e.type === 'shield' && e.shell));
  game.balls = []; bud.shellAngle = Math.PI / 2; game.spawnBall({ x: bud.x, y: bud.y + 60, angle: -Math.PI / 2 });
  advance(game, .2);
  assert.equal(bud.bloomed, true, 'a shot through the opening lands');
  const fresh = started(6, 1), crown = fresh.buds.find(b => b.shell && b.relay);
  const mates = fresh.buds.filter(b => b !== crown && b.group === crown.group && Math.hypot(b.x - crown.x, b.y - crown.y) <= b.r + crown.r + 6);
  mates.forEach(b => { b.hp = 1; b.maxHp = 1; });
  fresh.strike(crown); advance(fresh, .6);
  assert(mates.length >= 2 && mates.every(b => b.bloomed), 'the crown blooms the bunch-mates touching it, shells and all');
  const spun = started(6, 2), turning = spun.buds.find(b => b.shell), a0 = turning.shellAngle;
  advance(spun, 1); assert(Math.abs(turning.shellAngle - a0) > 1, 'shells keep turning');
});
test('A late geode crack leaves enough space to react to its new gems', () => {
  const game = started(8, 1), geode = game.buds.find(b => b.geode);
  game.buds = [geode]; game.drops = []; game.descentSpeed = 30;
  geode.y = game.dangerY - geode.r - 1;
  while (!geode.bloomed) game.strike(geode);
  const gems = game.buds.filter(b => b.gem);
  assert.equal(gems.length, 3); assert(gems.every(g => g.y + g.r <= game.dangerY - 60));
  advance(game, 1.5);
  assert.equal(game.lives, 3, 'a successful crack does not immediately cost a life');
  assert(gems.every(g => !g.bloomed && g.y + g.r < game.dangerY));
});

test('A geode cracks into gems that must bloom before the wave clears, unless a big bloom takes it', () => {
  const game = started(8, 1), geode = game.buds.find(b => b.geode);
  game.drops = []; game.buds.filter(b => !b.geode).forEach(b => { b.bloomed = true; });
  game.strike(geode); assert.equal(geode.bloomed, false); game.strike(geode);
  const gems = game.buds.filter(b => b.gem);
  assert.equal(geode.bloomed, true); assert.equal(gems.length, 3); assert(gems.every(g => g.group === geode.group && !g.bloomed));
  assert(game.drainEvents().some(e => e.type === 'geode' && e.count === 3));
  advance(game, 1); assert.equal(game.wave, 1, 'the gems hold the wave open');
  gems.forEach(g => game.strike(g)); advance(game, 1); assert.equal(game.wave, 2);
  const boss = started(8, 10), big = boss.buds.find(b => b.boss);
  boss.drops = []; while (!big.bloomed) boss.strike(big);
  advance(boss, 2.5);
  assert.equal(boss.buds.filter(b => b.gem).length, 0, 'a big bloom opens geodes without scattering gems');
  assert(boss.buds.every(b => b.bloomed));
});
test('Briars grow back unless the whole patch blooms in time', () => {
  const game = started(9, 1), patch = game.buds.filter(b => b.briar && b.group === game.buds.find(x => x.briar).group);
  game.drops = [];
  // Each its own colour, so no colour link joins in: this is the briar rule alone (qa/test-links.cjs has links on briars).
  patch.forEach((b, i) => { b.type = 'only' + i; b.hp = b.maxHp = 1; });
  assert(patch.length >= 6); assert(patch.every(b => !b.relay));
  game.strike(patch[0]); game.strike(patch[1]);
  assert(patch.every(b => b.regrowAt > game.time));
  advance(game, 4.9); assert(patch[0].bloomed && patch[1].bloomed, 'still waiting');
  advance(game, .2);
  assert(patch.every(b => !b.bloomed && b.hp === b.maxHp), 'the patch grew back');
  assert(game.drainEvents().some(e => e.type === 'regrow' && e.count === 2));
  patch.forEach(b => game.strike(b)); advance(game, 6);
  assert(patch.every(b => b.bloomed && !b.regrowAt), 'a whole patch stays bloomed');
});
const botRuns = { supers: [], tricks: [], good: [] };
test('A careful bot clears each level; the small smoke sample checks welcoming openings and deeper pressure', () => {
  const good = { noise: 2.5, think: .3, thinkSpread: .3, bounces: 2 }, average = { noise: 4, think: .5, thinkSpread: .5, bounces: 1 };
  const lost = [];
  // With packed bunches the good bot clears 91-100% of a level (qa/MEASUREMENTS.md), so two seeds a level may hold one
  // loss: each level is cleared at least once, and 19 of the 20 runs win.
  for (const id of ids) {
    let cleared = 0;
    for (let s = 1; s <= 2; s++) {
      const run = bot.play(id, { seed: s * 31 + id, ...good }); botRuns.good.push({ id, ...run }); cleared += run.won ? 1 : 0;
    }
    assert(cleared >= 1, `a good player clears level ${id}`);
    let livesLost = 0;
    let supers = 0, tricks = 0;
    for (let s = 1; s <= 3; s++) {
      const run = bot.play(id, { seed: s * 7919 + id, ...average });
      livesLost += run.won ? 3 - run.lives : 3 + (10 - run.wave); supers += run.supers; tricks += run.tricks;
    }
    lost.push(livesLost); botRuns.supers.push(supers / 3); botRuns.tricks.push(tricks / 3);
  }
  assert(botRuns.good.filter(run => run.won).length >= 19, 'the good player wins 19 of its 20 runs');
  observations.averagePlayerLivesLost = lost;
  observations.averagePlayerSuperBlooms = botRuns.supers.map(n => +n.toFixed(1));
  observations.averagePlayerTricks = botRuns.tricks.map(n => +n.toFixed(1));
  observations.difficultySampleScope='Three average seeds per level are a smoke observation, not a reliable individual-level ranking. Validate the final curve with the frozen 128-average/32-heldout/48-boss/16-good corpus from qa/measure-depths.cjs and document it in qa/MEASUREMENTS.md.';
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  assert(lost[0] <= 1, 'the first level is gentle'); assert(lost[3] > lost[0] && lost[3] >= lost[1], 'the fourth level is the hardest free one');
  assert(mean(lost.slice(4)) > mean(lost.slice(0, 3)), 'the deeper levels are harder than the first three');
  assert(mean(lost.slice(4))>mean(lost.slice(0,4)),'the deeper layers as a group ask more than the free layers');
  assert(lost[9]>lost[0],'the final layer asks more than the welcoming opening');
});
test('An average player sees a few Super Blooms and a handful of trick shots per level', () => {
  assert.equal(botRuns.supers.length, ids.length, 'the practice runs finished');
  const mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  const supers = mean(botRuns.supers), tricks = mean(botRuns.tricks);
  assert(supers >= 2 && supers <= 8, `Super Blooms per level average ${supers.toFixed(1)}, want 2-8`);
  assert(tricks >= 4 && tricks <= 30, `tricks per level average ${tricks.toFixed(1)}, want 4-30`);
});
test('Mashing does not pay, for these seeds: firing anywhere loses from level 3 on, rough aim at full speed loses 3, 4, 6 and 7 (it still wins some of 2, 5, 8 and 9) and costs far more lives than aiming', () => {
  assert.equal(botRuns.good.length, ids.length * 2, 'the practice runs finished');
  const pain = r => r.won ? 3 - r.lives : 3 + (10 - r.wave), mean = list => list.reduce((a, b) => a + b, 0) / list.length;
  const wild = ids.map(id => ({ id, ...bot.mash(id, { seed: 101 + id, mode: 'wild' }) }));
  const lazy = ids.map(id => ({ id, ...bot.mash(id, { seed: 101 + id, mode: 'lazy' }) }));
  const tag = r => `L${r.id} ${r.won ? 'won with ' + r.lives : 'lost at wave ' + r.wave}`;
  observations.wildMasher = wild.map(tag); observations.lazyMasher = lazy.map(tag);
  observations.masherShotsPerSecond = [...wild, ...lazy].map(r => r.rate);
  observations.goodPlayerShotsPerSecond = botRuns.good.map(r => r.rate);
  assert([...wild, ...lazy].every(r => r.shots > 0 && r.dry > 0), 'the mashers really fire and run the pod dry');
  // The driver attempts a tap every .12s, sampled at60FPS (one attempt every8frames).
  // Refill failures should reduce accepted shots, not make this test demand extra free ammunition.
  const tapInterval=Math.ceil(.12*60)/60;
  assert([...wild,...lazy].every(r=>r.taps>r.shots && r.taps>=Math.floor(r.elapsedExact/tapInterval)-1),'rapid attempted input continues through misses and a dry pod');
  assert(wild.filter(r => r.won).length <= 2 && wild.every(r => !r.won || r.id === 1 || r.lives <= 2), 'firing anywhere wins at most twice, never cleanly past level 1');
  assert(wild.filter(r => r.won && r.id >= 3).length === 0, 'and never from level 3 on');
  assert([3, 4, 6, 7].every(id => !lazy[id - 1].won), 'rough aim at full speed loses levels 3, 4, 6 and 7');
  assert(lazy.filter(r => !r.won).length >= 4, 'and several levels in all');
  assert(mean(lazy.map(pain)) >= mean(botRuns.good.map(pain)) + 2, 'and costs far more lives than aiming');
  assert(mean(botRuns.good.map(r => r.rate)) >= 1.2, 'a good player still fires briskly');
});
test('Every boss has a name', () => {
  const names = ids.map(id => Depths.wave(id, 10).buds.find(b => b.boss).name);
  assert.deepEqual(names, ['Old Sunny', 'Rootknot', 'Mother Morel', 'Crystal Heart', 'Lantern Lily', 'Ammonite Queen', 'Ember Rose', 'Geode King', 'Thornmother', 'The Starseed']);
  assert.equal(Depths.checkpoint, 6, 'runs can restart from wave 6');
});
test('Wave hints fit on one short line', () => {
  every((id, n, w) => { if (w.hint) assert(w.hint.length <= 52, `level ${id} wave ${n} hint is ${w.hint.length} characters`); });
});
test('The whole smoke suite completes within its 60-second local budget', () => {
  const seconds = (Date.now() - startedAt) / 1000;
  observations.runtimeSeconds = +seconds.toFixed(1);
  // Ten moving encounters add visible-position prediction and real-part collision work. Keep every
  // original angle, simulation step and practice case; allow a minute for this expanded local smoke.
  assert(seconds <= 60, `took ${seconds.toFixed(1)} s`);
});

const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length, observations, results };
fs.writeFileSync(path.join(__dirname, 'depths-test-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
