'use strict';
// The first-time tutorial, played by a bot on the real engine: every step's control does what the card says it
// does to the flowers on the board, a miss goes back a step instead of getting stuck, and a player who acts
// within a second or two of each card finishes well inside 30 seconds. Run: node qa/test-tutorial.cjs
const assert = require('node:assert/strict');
const Rush = require('../rush.js');
const Tutorial = require('../tutorial.js');
const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
// Plays the whole tutorial. `react` is how long the bot reads a card before acting; `aim` can be swapped to miss.
function play({ react = 0.9, aim = null, splitAfter = 0.5 } = {}) {
  const game = new Rush.RushGame({ scripted: true }), t = Tutorial.create(), log = [];
  t.begin(game);
  const perStep = Array.from({ length: Tutorial.steps.length }, () => ({ blooms: 0, sunburst: 0, split: 0, time: 0 }));
  let guard = 0, before = 0;
  const dt = 1 / 60;
  while (t.phase !== 'end' && guard++ < 60 * 200) {
    const step = t.index, p = t.current, wait = p && p.allow.includes('split') ? splitAfter : react;
    // The bot acts once each time a card has been up for its reading time.
    if (p && t.clock >= wait && before < wait) {
      for (const action of p.allow) {
        if (action === 'fire') { const [x, y] = (aim && aim(step)) || p.finger; if (game.fire(x - 210, y - 498)) break; }
        else if (action === 'rotate') { if (game.rotate('petal')) break; }
        else if (action === 'split') { if (game.split()) break; }
        else if (action.startsWith('power:')) {
          const id = action.slice(6);
          if (id === 'lullaby' ? game.lull() : game.armed !== id && game.arm(id)) { if (id === 'lullaby') t.spend(id); break; }
        }
      }
    }
    before = t.clock;
    t.tick(game, dt);
    game.step(dt * t.scale);
    for (const event of game.drainEvents()) {
      t.observe(event); log.push(event.type);
      const s = perStep[Math.max(0, t.index)];
      if (s && event.type === 'bloom' && String(event.bud.id).startsWith(`t${t.index + 1}-`)) s.blooms++;
      if (s && event.type === 'sunburst') s.sunburst = event.count;
      if (s && event.type === 'split') s.split++;
    }
    if (perStep[t.index]) perStep[t.index].time += dt;
  }
  return { game, t, perStep, log, guard };
}

test('There are two steps, aim and fire then bloom a bunch; the petal, Split and powerups are taught later, in play', () => {
  assert.deepEqual(Tutorial.steps.map(s => s.id), ['fire', 'bloom']);
  for (const step of Tutorial.steps) for (const prompt of step.prompts) assert.deepEqual(prompt.allow, ['fire'], `${step.id} only asks for a shot`);
});
test('Every card points at the board and shows where to drag', () => {
  for (const step of Tutorial.steps) for (const prompt of step.prompts) {
    assert.equal(prompt.target, 'board', step.id); assert(prompt.finger, `${step.id}: shows where to drag`);
  }
});
test('A player who acts about a second after each card finishes in well under 30 seconds', () => {
  const run = play({ react: 0.9 });
  assert.equal(run.t.phase, 'end');
  assert(run.t.elapsed < 20, `took ${run.t.elapsed.toFixed(1)} s`);
});
test('Even reading each card for two seconds, the whole tutorial stays under 30 seconds', () => {
  const run = play({ react: 2 });
  assert.equal(run.t.phase, 'end');
  assert(run.t.elapsed < 30, `took ${run.t.elapsed.toFixed(1)} s`);
});
test('Each shot does what its card says to the flowers on the board', () => {
  const { perStep } = play();
  const [fire, bloom] = perStep;
  assert(fire.blooms >= 3, `aim and fire bloomed ${fire.blooms}: the crowned flower opens its bunch`);
  assert(bloom.blooms >= 3, `the crown bloomed its whole bunch (${bloom.blooms})`);
});
test('While a card waits the game almost stops, and once the control is used it plays at full speed', () => {
  const game = new Rush.RushGame({ scripted: true }), t = Tutorial.create();
  t.begin(game);
  for (let i = 0; i < 60; i++) t.tick(game, 1 / 60);
  assert.equal(t.phase, 'prompt');
  assert(t.scale <= Tutorial.SLOW + .01, `scale ${t.scale}`);
  game.fire(72, -284); for (const e of game.drainEvents()) t.observe(e);
  for (let i = 0; i < 30; i++) t.tick(game, 1 / 60);
  assert(t.scale > .9, `scale ${t.scale}`);
});
test('Only a shot works while the card waits', () => {
  const game = new Rush.RushGame({ scripted: true }), t = Tutorial.create();
  t.begin(game);
  for (let i = 0; i < 60; i++) t.tick(game, 1 / 60);
  assert.equal(t.allows('fire'), true);
  for (const other of ['split', 'rotate', 'power:sunburst', 'power:dandelion', 'power:beeline', 'power:lullaby']) assert.equal(t.allows(other), false, other);
});
test('A missed shot goes back to the card that sets it up', () => {
  const run1 = { missed: false };
  const run = play({ aim: step => step === 1 && !run1.missed ? (run1.missed = true, [40, 470]) : null });
  assert.equal(run.t.phase, 'end'); assert(run1.missed, 'the bot missed once');
  assert(run.perStep[1].blooms >= 3, 'the second try still bloomed the bunch');
});
test('Flowers stop just above the line and never cost a life, and the run never clears or ends by itself', () => {
  const game = new Rush.RushGame({ scripted: true }), t = Tutorial.create();
  t.begin(game);
  for (let i = 0; i < 120 * 90; i++) game.step(1 / 120);
  assert.equal(game.lives, 3); assert.equal(game.status, 'flying');
  assert(game.buds.every(b => b.y + b.r < game.dangerY), 'every flower is above the line');
  assert(!game.drainEvents().some(e => ['life', 'won', 'lost', 'cleared'].includes(e.type)));
});
test('The tutorial hands out its own powerups, one of each a step', () => {
  const t = Tutorial.create(), game = new Rush.RushGame({ scripted: true });
  t.begin(game);
  for (const id of ['sunburst', 'dandelion', 'beeline', 'lullaby']) assert.equal(t.count(id), 1);
  t.spend('sunburst'); assert.equal(t.count('sunburst'), 0);
  t.next(game); assert.equal(t.count('sunburst'), 1);
});
test('It ends with everything left on the board blooming and a card to start playing', () => {
  const run = play();
  assert(run.game.buds.every(b => b.bloomed), 'the finale blooms what was left');
  assert.equal(run.t.view().title, "You're ready!");
});

const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length, results };
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
