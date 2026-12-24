'use strict';
// Daily goals: selection, progress, one-time completion and the all-three bonus. Run: node qa/test-goals.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Goals = require('../goals.js');
const Garden = require('../garden.js');
const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
const DAY = '2026-10-09';
const days = Array.from({ length: 240 }, (_, i) => new Date(Date.UTC(2026, 9, 1 + i)).toISOString().slice(0, 10));
// A player with everything a goal can need (a guardian beaten, a meadow friend), and one with nothing yet.
const ALL = { hall: true, friend: true }, NONE = {};
// Finds a date whose goals (for a player with everything) include the given id, so each rule is tested on a real day's set.
function dayWith(id, context = ALL) { const date = days.find(d => Goals.forDay(d, context).some(g => g.id === id)); assert(date, `no day offers ${id}`); return date; }
const slotOf = (date, id, context = ALL) => Goals.forDay(date, context).findIndex(g => g.id === id);
const rec = (state, date, event) => Goals.record(state, date, event, ALL);
// What a level run reports at its end (app.js): blooms, the wave reached, best chain, clean waves, and won/stars.
const levelRun = extra => ({ type: 'rush', level: true, won: false, stars: 0, blooms: 10, wave: 3, chain: 2, clean: 0, ...extra });

test('Browser and CommonJS builds expose the same API', () => {
  const context = vm.createContext({});
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../goals.js'), 'utf8'), context);
  assert.deepEqual(Object.keys(context.BloomGoals).sort(), Object.keys(Goals).sort());
  assert.deepEqual(Object.keys(context.BloomGoals.wreath).sort(), Object.keys(Goals.wreath).sort());
});
test('About 25 goals in the same three groups, with level and guardian goals', () => {
  assert(Goals.catalog.length >= 24 && Goals.catalog.length <= 28, `pool size ${Goals.catalog.length}`);
  assert.deepEqual(Goals.groups, ['rush', 'puzzle', 'explore']);
  for (const group of Goals.groups) assert(Goals.catalog.filter(g => g.group === group).length >= 7, group);
  for (const id of ['level-clear', 'guardian', 'clean-wave', 'level-chain', 'hall-ribbon', 'level-stars']) assert(Goals.byId[id], id);
  assert.equal(Goals.byId['clean-wave'].text, 'Win a wave without losing a life');
  assert.equal(Goals.byId['level-chain'].target, 15);
  assert.equal(new Set(Goals.catalog.map(g => g.id)).size, Goals.catalog.length, 'ids are unique');
  assert.equal(new Set(Goals.catalog.map(g => g.short)).size, Goals.catalog.length, 'short labels are unique');
});
test('Every day has three goals, one per group, the same for the same player and day, and the mix varies', () => {
  for (const context of [ALL, NONE]) for (const date of days) {
    const list = Goals.forDay(date, context);
    assert.deepEqual(list.map(g => g.group), ['rush', 'puzzle', 'explore']);
    assert.deepEqual(Goals.forDay(date, { ...context }), list, 'deterministic per player-day');
  }
  const seen = new Set(days.flatMap(d => Goals.forDay(d, ALL).map(g => g.id)));
  assert.deepEqual([...seen].sort(), Goals.catalog.map(g => g.id).sort(), 'every goal comes up within eight months');
  const sets = new Set(days.map(d => Goals.forDay(d, ALL).map(g => g.id).join()));
  assert(sets.size >= 100, 'the daily mix varies');
  assert.throws(() => Goals.forDay('2026-02-30'), TypeError); assert.throws(() => Goals.forDay('soon'), TypeError);
});
test('Goals are offered only when the player can do them: no Hall ribbon before a guardian is beaten, no hello before a friend', () => {
  for (const date of days) {
    const ids = Goals.forDay(date, NONE).map(g => g.id);
    assert(!ids.includes('hall-ribbon'), `${date}: a Hall ribbon goal before any guardian is beaten`);
    assert(!ids.includes('greet'), `${date}: a hello goal before any friend moved in`);
    assert(!Goals.forDay(date, { friend: true }).some(g => g.id === 'hall-ribbon'));
    assert(!Goals.forDay(date, { hall: true }).some(g => g.id === 'greet'));
  }
  assert(days.some(d => Goals.forDay(d, { hall: true }).some(g => g.id === 'hall-ribbon')), 'offered once a guardian is beaten');
  assert(days.some(d => Goals.forDay(d, { friend: true }).some(g => g.id === 'greet')), 'offered once a friend has moved in');
  // A fresh save picks with the player's context; a guardian beaten later today does not swap today's goals.
  const date = days.find(d => Goals.forDay(d, NONE).map(g => g.id).join() !== Goals.forDay(d, ALL).map(g => g.id).join());
  const morning = Goals.normalize(null, date, NONE);
  assert.deepEqual(Goals.normalize(morning, date, ALL).ids, morning.ids, 'kept for the rest of the day');
  assert.deepEqual(Goals.summary(morning, date, ALL).goals.map(g => g.id), morning.ids);
});
test('Goals read plainly and every one points at a place to play it', () => {
  for (const g of Goals.catalog) {
    // The meadow goal names all three ways to finish it; the clean-wave goal says exactly what counts.
    assert(g.text.length <= (['meadow', 'clean-wave'].includes(g.id) ? 36 : 30), g.text); assert(Number.isInteger(g.target) && g.target >= 1);
    assert(['rush', 'levels', 'hall', 'puzzles', 'daily', 'moon', 'koi', 'meadow'].includes(g.play), g.id); assert(Object.isFrozen(g));
    assert(typeof g.short === 'string' && g.short.length >= 4 && g.short.length <= 10, `short label for ${g.id}: ${g.short}`);
  }
  // The ★★★ goals say which kind of play they count.
  assert.equal(Goals.byId.perfect.short, '★★★ puzzle'); assert.equal(Goals.byId['level-stars'].short, '★★★ level');
});
test('The old three-goal picks stay exactly as before, for saves from before the pool grew', () => {
  const picks = { '2026-01-01': 'rush-chain,perfect,moon', '2026-06-15': 'rush-wave,puzzles,moon', '2026-10-04': 'rush-wave,puzzles,meadow',
    '2026-11-02': 'rush-wave,daily,moon', '2027-03-09': 'rush-blooms,daily,meadow' };
  for (const [date, ids] of Object.entries(picks)) assert.equal(Goals.legacyForDay(date).map(g => g.id).join(), ids, date);
  assert.deepEqual(Goals.catalog.slice(0, 9).map(g => g.id), ['rush-blooms', 'rush-wave', 'rush-chain', 'puzzles', 'perfect', 'daily', 'moon', 'koi', 'meadow']);
});
test("A save of today's goals from before this change loads with the same goals and progress", () => {
  for (const date of days.slice(0, 40)) {
    const legacy = Goals.legacyForDay(date), old = { day: date, progress: [3, 1, 0], done: [false, false, false], bonus: false };
    legacy.forEach((g, i) => { old.progress[i] = Math.min(g.target, old.progress[i]); old.done[i] = old.progress[i] >= g.target; });
    const loaded = Goals.normalize(old, date, ALL);
    assert.deepEqual(loaded.ids, legacy.map(g => g.id), date);
    assert.deepEqual([loaded.progress, loaded.done, loaded.bonus], [old.progress, old.done, old.bonus], date);
    assert.deepEqual(Goals.summary(old, date, ALL).goals.map(g => g.id), legacy.map(g => g.id));
    // And it keeps counting those goals: a Rush run moves the old Rush goal.
    const r = Goals.record(old, date, { type: 'rush', blooms: 60, wave: 5, chain: 9 }, ALL);
    assert.equal(r.state.done[0], true, `${date}: the old Rush goal still counts`);
    // Tomorrow it starts fresh from the new pool.
    const next = new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8) + 1)).toISOString().slice(0, 10);
    assert.deepEqual(Goals.normalize(r.state, next, ALL).ids, Goals.forDay(next, ALL).map(g => g.id));
  }
  // The old meadow goal, done, loads unchanged apart from its kept ids.
  const date = days.find(d => Goals.legacyForDay(d)[2].id === 'meadow'), old = { day: date, progress: [0, 0, 1], done: [false, false, true], bonus: false };
  assert.deepEqual(Goals.normalize(old, date), { ...old, ids: Goals.legacyForDay(date).map(g => g.id) });
  const summary = Goals.summary(old, date).goals[2]; assert.equal(summary.id, 'meadow'); assert.equal(summary.done, true); assert.equal(summary.short, 'Meadow');
});
test('Saying hi to a meadow friend finishes the meadow and hello goals and nothing else', () => {
  for (const id of ['meadow', 'greet']) {
    const date = dayWith(id), slot = slotOf(date, id);
    const r = rec(null, date, { type: 'greet' });
    assert.deepEqual(r.done, [slot], id); assert.equal(r.state.progress[slot], 1);
    assert.deepEqual(r.state.progress.filter((_, i) => i !== slot), [0, 0], 'a greeting moves no Rush or puzzle goal');
    assert.deepEqual(rec(r.state, date, { type: 'greet' }).done, [], 'a second hello pays nothing more');
  }
  const date = dayWith('greet'); assert.equal(rec(null, date, { type: 'meadow' }).state.progress[slotOf(date, 'greet')], 0, 'planting is not a hello');
});
test('Rush blooms add up across runs, while the wave and chain goals keep the best run', () => {
  let date = dayWith('rush-blooms'), slot = slotOf(date, 'rush-blooms');
  let r = rec(null, date, { type: 'rush', blooms: 30, wave: 3, chain: 5 });
  assert.equal(r.state.progress[slot], 30); assert.deepEqual(r.done, []);
  r = rec(r.state, date, { type: 'rush', blooms: 25, wave: 2, chain: 2 });
  assert.equal(r.state.progress[slot], 50); assert.deepEqual(r.done, [slot]);
  date = dayWith('rush-wave'); slot = slotOf(date, 'rush-wave');
  r = rec(null, date, { type: 'rush', blooms: 99, wave: 3, chain: 20 });
  assert.equal(r.state.progress[slot], 3);
  r = rec(r.state, date, { type: 'rush', blooms: 1, wave: 2, chain: 1 }); assert.equal(r.state.progress[slot], 3);
  r = rec(r.state, date, { type: 'rush', blooms: 1, wave: 6, chain: 1 }); assert.equal(r.state.progress[slot], 4); assert(r.done.includes(slot));
  date = dayWith('rush-chain'); slot = slotOf(date, 'rush-chain');
  r = rec(null, date, { type: 'rush', blooms: 9, wave: 1, chain: 9 }); assert.equal(r.state.progress[slot], 8); assert(r.done.includes(slot));
});
test('Level runs count clears, guardians, stars, level chains and clean waves; Rush counts only what it can', () => {
  for (const id of ['level-clear', 'guardian']) {
    const date = dayWith(id), slot = slotOf(date, id);
    let r = rec(null, date, levelRun({ won: false, wave: 9 })); assert.equal(r.state.progress[slot], 0, `${id}: a lost run`);
    r = rec(r.state, date, { type: 'rush', blooms: 300, wave: 12, chain: 30 }); assert.equal(r.state.progress[slot], 0, `${id}: endless Rush`);
    r = rec(r.state, date, levelRun({ won: true, stars: 1, wave: 10 })); assert.deepEqual(r.done, [slot], `${id}: a cleared level`);
  }
  let date = dayWith('levels-2'), slot = slotOf(date, 'levels-2');
  let r = rec(null, date, levelRun({ won: true, stars: 2 })); assert.equal(r.state.progress[slot], 1);
  r = rec(r.state, date, levelRun({ won: true, stars: 3 })); assert.deepEqual(r.done, [slot]);
  date = dayWith('level-stars'); slot = slotOf(date, 'level-stars');
  r = rec(null, date, levelRun({ won: true, stars: 2 })); assert.equal(r.state.progress[slot], 0, 'two stars is not three');
  r = rec(r.state, date, { type: 'clear', mode: 'campaign', stars: 3 }); assert.equal(r.state.progress[slot], 0, 'a puzzle is not a level');
  r = rec(r.state, date, levelRun({ won: true, stars: 3 })); assert.deepEqual(r.done, [slot]);
  date = dayWith('level-chain'); slot = slotOf(date, 'level-chain');
  r = rec(null, date, { type: 'rush', blooms: 50, wave: 6, chain: 30 }); assert.equal(r.state.progress[slot], 0, 'a Rush chain is not a level chain');
  r = rec(r.state, date, levelRun({ chain: 11 })); assert.equal(r.state.progress[slot], 11);
  r = rec(r.state, date, levelRun({ chain: 4 })); assert.equal(r.state.progress[slot], 11, 'the best chain is kept');
  r = rec(r.state, date, levelRun({ chain: 16 })); assert.equal(r.state.progress[slot], 15); assert.deepEqual(r.done, [slot]);
  date = dayWith('clean-wave'); slot = slotOf(date, 'clean-wave');
  r = rec(null, date, levelRun({ clean: 0, wave: 4 })); assert.equal(r.state.progress[slot], 0, 'every wave lost a life');
  r = rec(r.state, date, levelRun({ clean: 2 })); assert.deepEqual(r.done, [slot]);
  // Lost level runs still count their blooms, waves and chains toward the Rush-style goals.
  date = dayWith('rush-wave'); slot = slotOf(date, 'rush-wave');
  assert.deepEqual(rec(null, date, levelRun({ wave: 5 })).done, [slot]);
});
test('A Hall ribbon counts only for the ribbon goal; a rematch moves nothing else', () => {
  const date = dayWith('hall-ribbon'), slot = slotOf(date, 'hall-ribbon');
  let r = rec(null, date, { type: 'hall', ribbon: '' }); assert.equal(r.state.progress[slot], 0, 'no ribbon, no goal');
  r = rec(r.state, date, { type: 'hall', ribbon: 'bronze' }); assert.deepEqual(r.done, [slot]);
  for (const id of ['level-clear', 'guardian', 'rush-wave', 'puzzles']) {
    const d = dayWith(id); assert.deepEqual(rec(null, d, { type: 'hall', ribbon: 'gold' }).state.progress, [0, 0, 0], id);
  }
});
test('Puzzle goals count clears in any garden mode; stars, daily, Moon and Koi each count only their own', () => {
  for (const [id, need] of [['puzzle-1', 1], ['puzzles', 2], ['puzzles-3', 3]]) {
    const date = dayWith(id), slot = slotOf(date, id); let r = { state: null };
    for (let i = 0; i < need; i++) r = rec(r.state, date, { type: 'clear', mode: ['moon', 'campaign', 'koi'][i], stars: 1 });
    assert.equal(r.state.progress[slot], need, id); assert(r.done.includes(slot), id);
  }
  let date = dayWith('perfect'), slot = slotOf(date, 'perfect');
  let r = rec(null, date, { type: 'clear', mode: 'koi', stars: 2 }); assert.equal(r.state.progress[slot], 0);
  r = rec(r.state, date, { type: 'clear', mode: 'daily', stars: 3 }); assert.equal(r.state.progress[slot], 1);
  date = dayWith('perfect-2'); slot = slotOf(date, 'perfect-2');
  r = rec(null, date, { type: 'clear', mode: 'moon', stars: 3 }); r = rec(r.state, date, { type: 'clear', mode: 'campaign', stars: 3 }); assert.deepEqual(r.done.includes(slot), true);
  for (const id of ['daily', 'moon', 'koi', 'moon-2', 'koi-2']) {
    const mode = id.replace('-2', ''), need = id.endsWith('-2') ? 2 : 1;
    date = dayWith(id); slot = slotOf(date, id);
    const other = mode === 'moon' ? 'koi' : 'moon';
    r = rec(null, date, { type: 'clear', mode: other, stars: 3 }); assert.equal(r.state.progress[slot], 0, id);
    for (let i = 0; i < need; i++) r = rec(r.state, date, { type: 'clear', mode, stars: 1 });
    assert.equal(r.state.progress[slot], need, id); assert(r.done.includes(slot), id);
  }
  for (const id of ['daily-perfect', 'moon-perfect', 'koi-perfect']) {
    const mode = id.split('-')[0]; date = dayWith(id); slot = slotOf(date, id);
    r = rec(null, date, { type: 'clear', mode, stars: 2 }); assert.equal(r.state.progress[slot], 0, id);
    r = rec(r.state, date, { type: 'clear', mode: mode === 'koi' ? 'moon' : 'koi', stars: 3 }); assert.equal(r.state.progress[slot], 0, id);
    r = rec(r.state, date, { type: 'clear', mode, stars: 3 }); assert(r.done.includes(slot), id);
  }
  date = dayWith('meadow'); slot = slotOf(date, 'meadow');
  r = rec(null, date, { type: 'rush', blooms: 50, wave: 9, chain: 9 }); assert.equal(r.state.progress[slot], 0);
  r = rec(r.state, date, { type: 'meadow' }); assert.equal(r.state.progress[slot], 1); assert(r.done.includes(slot));
  r = rec(null, date, { type: 'clear', mode: 'preview', stars: 3 }); assert.deepEqual(r.state.progress, [0, 0, 0]);
});
test('A goal completes once; finishing all three gives the bonus once', () => {
  const date = days.find(d => { const ids = Goals.forDay(d, ALL).map(g => g.id); return ids[0] === 'rush-wave' && ids[1] === 'puzzles' && ids[2] === 'meadow'; })
    || days.find(d => { const ids = Goals.forDay(d, ALL).map(g => g.id); return ids[0] === 'level-clear' && ids[1] === 'puzzles' && ids[2] === 'meadow'; });
  assert(date, 'a day with a level, puzzles and meadow goal');
  const first = Goals.forDay(date, ALL)[0].id, run = first === 'rush-wave' ? w => ({ type: 'rush', blooms: 5, wave: w, chain: 1 }) : () => levelRun({ won: true, stars: 1 });
  let r = rec(null, date, run(4)); assert.equal(r.done.length, 1); assert.equal(r.bonus, false);
  r = rec(r.state, date, run(9)); assert.deepEqual(r.done, []);
  r = rec(r.state, date, { type: 'clear', mode: 'campaign', stars: 1 });
  r = rec(r.state, date, { type: 'clear', mode: 'campaign', stars: 1 }); assert.equal(r.done.length, 1);
  r = rec(r.state, date, { type: 'meadow' }); assert.equal(r.done.length, 1); assert.equal(r.bonus, true);
  r = rec(r.state, date, { type: 'meadow' }); assert.deepEqual(r.done, []); assert.equal(r.bonus, false);
  const s = Goals.summary(r.state, date, ALL); assert.equal(s.done, 3); assert.equal(s.bonus, true);
});
test('A new day starts fresh, and damaged or forged saves cannot mark a goal done', () => {
  const r = rec(null, DAY, { type: 'meadow' });
  assert.deepEqual(Goals.normalize(r.state, '2026-10-10', ALL), { day: '2026-10-10', ids: Goals.forDay('2026-10-10', ALL).map(g => g.id), progress: [0, 0, 0], done: [false, false, false], bonus: false });
  assert.deepEqual(Goals.normalize(JSON.parse(JSON.stringify(r.state)), DAY), r.state);
  for (const raw of [null, [], 'x', { day: DAY, progress: 'x', done: 'x' }]) assert.deepEqual(Goals.normalize(raw, DAY).done, [false, false, false]);
  const forged = Goals.normalize({ day: DAY, progress: [0, -5, 1e9], done: [true, true, true], bonus: true }, DAY);
  assert.equal(forged.done[0], false); assert.equal(forged.done[1], false); assert.equal(forged.bonus, false);
  assert.equal(forged.progress[2], Goals.legacyForDay(DAY)[2].target);
  // Ids that are not real goals in the right groups fall back to the day's old picks, never to anything forged.
  for (const ids of [['koi', 'puzzles', 'meadow'], ['nope', 'puzzles', 'meadow'], 'x', ['rush-wave', 'puzzles']]) {
    assert.deepEqual(Goals.normalize({ day: DAY, ids, progress: [0, 0, 0] }, DAY).ids, Goals.legacyForDay(DAY).map(g => g.id), String(ids));
  }
  const before = JSON.stringify(r.state); Object.freeze(r.state); rec(r.state, DAY, { type: 'meadow' });
  assert.equal(JSON.stringify(r.state), before, 'record never changes the caller state');
});
test('The garden pays 4 seeds per goal and a 6-seed bonus, once per day and slot', () => {
  const pay = (slot, runId = `goal-${DAY}-${slot}`) => ({ mode: 'goal', completed: true, runId, day: DAY, slot });
  let result = Garden.grant(Garden.normalize({ seeds: 0 }), pay(0)); assert.equal(result.awarded, 4);
  result = Garden.grant(result.state, pay(0)); assert.equal(result.awarded, 0); assert.equal(result.duplicate, true);
  result = Garden.grant(result.state, pay('bonus')); assert.equal(result.awarded, 6); assert.equal(result.state.seeds, 10);
  for (const bad of [pay(3), pay('extra'), { ...pay(1), day: '2026-02-30' }, { ...pay(1), day: undefined }]) assert.equal(Garden.grant(Garden.normalize(), bad).reason, 'invalid-reward');
  assert.deepEqual([Garden.daily.goalSeeds, Garden.daily.goalBonus], [4, 6]);
});

const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length,
  observations: { goalsPerDay: 3, groups: ['rush', 'puzzle', 'explore'], seedsPerGoal: 4, bonusForAllThree: 6, poolSize: Goals.catalog.length, gated: Goals.catalog.filter(g => g.needs).map(g => `${g.id}: ${g.needs}`), catalog: Goals.catalog.map(g => g.id) }, results };
fs.writeFileSync(path.join(__dirname, 'goals-test-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
