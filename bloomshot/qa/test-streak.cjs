'use strict';
// The bloom wreath: a kind streak. Each local day with a finished run adds a flower; seven make a wreath. A missed day
// pauses it (never resets), a clock set back never pays twice, the seventh flower brings a powerup, and a save from
// before the wreath loads unchanged. The rules (BloomGoals.wreath, BloomGarden's 'wreath' reward) are checked on their
// own, then the real app.js runs in a VM with a DOM stand-in (the harness from test-hall) on a fixed local date, which
// also checks that level runs report clears, guardians, stars, chains and clean waves to today's goals.
// Run: node qa/test-streak.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Garden = require('../garden.js');
const Goals = require('../goals.js');
const Levels = require('../levels.js');
const Moon = require('../moon.js');
const Koi = require('../koi.js');
const Keepsakes = require('../keepsakes.js');
const Engine = require('../engine.js');
const Rush = require('../rush.js');
const Depths = require('../depths.js');
const Powers = require('../powers.js');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const nativeSource = fs.readFileSync(path.join(__dirname, '../native.js'), 'utf8');
const results = [], tests = [];
function test(name, fn) { tests.push({ name, fn }); }
const MAIN = 'bloomshot.save.v1', QA = 'bloomshot.qa.v1';
const W = Goals.wreath, DAY = '2026-12-22';
// A Date whose "now" is local noon on the given day, so localDate() in app.js reads that day.
function clockAt(day) {
  const now = new Date(`${day}T12:00:00`).getTime();
  return class extends Date { constructor(...args) { if (args.length) super(...args); else super(now); } static now() { return now; } };
}
const addDays = (day, n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const cleared = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { stars: 3, best: 3000, wave: 10 }]));
// Today's goals pinned, so seeds counted here are the wreath's (and the goal tests choose their own goals).
const pinned = (ids = ['rush-wave', 'puzzles', 'moon'], day = DAY) => ({ day, ids, progress: [0, 0, 0], done: [false, false, false], bonus: false });
const player = (extra = {}, n = 4) => ({ version: 1, tutorial: true, powersMet: true, depths: cleared(n), goals: pinned(), settings: { sound: true, haptics: true, motion: true }, ...extra });
function fakeStore({ owned = false, ready = true } = {}) {
  const listeners = [];
  const store = { mode: 'native', ready, owned, owns: id => store.owned && id === Depths.entitlement, products: () => [], isLive: () => false,
    subscribe: fn => { listeners.push(fn); }, onConsumable: () => {}, answer: (own) => { store.owned = own; store.ready = true; listeners.forEach(fn => fn({ type: 'ready' })); } };
  return store;
}
function boot(raw, { day = DAY, search = '', store = null, storage = new Map(), sound = null, worlds = null, prefs = null, native = null } = {}) {
  const clock = clockAt(day);
  const key = search.includes('alllevels') || search.includes('qa') ? QA : MAIN;
  if (raw !== undefined) storage.set(key, JSON.stringify(raw));
  const nodes = new Map(), games = [];
  let nextFrame, now = 0;
  const noop = () => {};
  const brush = new Proxy({ globalAlpha: 1, createLinearGradient: () => ({ addColorStop: noop }), createRadialGradient: () => ({ addColorStop: noop }) },
    { get: (target, name) => name in target ? target[name] : noop });
  function element(id = '') {
    const handlers = new Map(), childrenBySelector = new Map(), classes = new Set();
    const node = { id, dataset: {}, children: [], style: { setProperty: noop }, attributes: {}, nextElementSibling: { textContent: '' },
      hidden: false, disabled: false, open: false, checked: false, textContent: '', width: 0, height: 0, scrollIntoView: noop,
      classList: { add: (...names) => names.forEach(n => classes.add(n)), remove: (...names) => names.forEach(n => classes.delete(n)),
        toggle: (name, force) => { const active = force === undefined ? !classes.has(name) : force; active ? classes.add(name) : classes.delete(name); return active; }, contains: name => classes.has(name) },
      setAttribute: (name, value) => { node.attributes[name] = value; }, getAttribute: name => node.attributes[name], removeAttribute: name => { delete node.attributes[name]; },
      addEventListener: (name, fn) => { if (!handlers.has(name)) handlers.set(name, []); handlers.get(name).push(fn); },
      emit: (name, extra = {}) => { const event = { target: node, preventDefault: noop, ...extra }; for (const fn of handlers.get(name) || []) fn(event); },
      querySelector: selector => {
        if (!childrenBySelector.has(selector)) {
          const child = element(); const match = selector.match(/data-([\w-]+)="([^"]+)"/);
          if (match) child.dataset[match[1]] = match[2]; childrenBySelector.set(selector, child);
        }
        return childrenBySelector.get(selector);
      },
      closest: selector => selector.startsWith('[data-') && Object.keys(node.dataset).some(k => selector.includes('data-' + k)) ? node : null,
      getContext: () => brush, toDataURL: () => 'data:image/png;base64,test',
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 420, height: 560, right: 420, bottom: 560 }),
      hasPointerCapture: () => false, releasePointerCapture: noop, setPointerCapture: noop, focus: noop,
      showModal: () => { node.open = true; }, close: () => { node.open = false; },
      parentElement: { insertBefore: child => nodes.set(child.id, child) }
    };
    Object.defineProperty(node, 'innerHTML', { get: () => node.html || '', set: value => { node.html = value; node.children = value ? [{}] : []; } });
    return node;
  }
  const $ = id => { if (!nodes.has(id)) nodes.set(id, element(id)); return nodes.get(id); };
  // Page and window listeners are kept, so a test can hide the page (a call, the home button) or fire pagehide.
  const listeners = { document: new Map(), window: new Map() };
  const listen = map => (name, fn) => { if (!map.has(name)) map.set(name, []); map.get(name).push(fn); };
  const fire = (target, name) => { for (const fn of listeners[target].get(name) || []) fn({ type: name }); };
  const document = { getElementById: $, createElement: () => element(), body: element('body'), hidden: false, visibilityState: 'visible', addEventListener: listen(listeners.document) };
  class ObservedGame extends Engine.Game { constructor(level) { super(level); games.push(this); } }
  class ObservedRush extends Rush.RushGame { constructor(options) { super(options); games.push(this); } }
  const context = vm.createContext({ console, structuredClone, URLSearchParams, Date: clock, Math, Map, Set,
    document, location: { search, reload: noop }, navigator: {}, crypto: { randomUUID: () => 'run' },
    localStorage: { getItem: name => storage.get(name) || null, setItem: (name, value) => { storage.set(name, value); } },
    performance: { now: () => now }, devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener: noop }),
    requestAnimationFrame: fn => { nextFrame = fn; }, setTimeout: () => 1, clearTimeout: noop,
    BloomLevels: worlds ? { ...Levels, worlds } : Levels, BloomMoon: Moon, BloomKoi: Koi, BloomGarden: Garden, BloomRank: require('../rank.js'), BloomGoals: Goals, ...(store ? { BloomStore: store } : {}), ...(native ? { BloomNative: native } : {}),
    BloomEngine: { ...Engine, Game: ObservedGame }, BloomRush: { RushGame: ObservedRush }, BloomDepths: Depths, BloomPowers: Powers,
    BloomTutorial: require('../tutorial.js'), BloomPetals: require('../petals.js'), BloomScenery: { paint: noop, has: () => true },
    BloomSound: sound || { wake: noop, setEnabled: noop, play: noop }, BloomKeepsakes: Keepsakes,
    BloomArt: { draw: noop, drawFlower: noop, drawMoon: noop, koiFish: noop, drawGarden: noop, drawProjectile: noop, drawParticle: noop, drawSeed: noop, drawPowerIcon: noop, podSlot: () => ({ x: 210, y: 498 }) },
    BloomMeadow: { plots: Garden.plots.map((p, i) => ({ id: p.id, x: 65 + i * 50, y: 150, labelY: 180, accent: p.color })),
      decor: Garden.decor.map((d, i) => ({ id: d.id, x: 40 + i * 60, y: 200, accent: '#ffffff', icon: [40 + i * 60, 190, 40] })),
      friends: Garden.decor.map((d, i) => ({ id: d.friend.id, decorId: d.id, x: 40 + i * 60, y: 180 })), reactSeconds: 1.1,
      drawDecorIcon: noop, drawFriendIcon: noop, drawHedgeIcon: noop, drawHedges: noop, hedgeSpots: Garden.hedges.map((h, i) => ({ id: h.id, x: 40 + i * 45, y: 150, s: 1 })), draw: noop }
  });
  context.window = context; context.addEventListener = listen(listeners.window);
  if (prefs) {
    context.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios',
      Plugins: { Preferences: { get: async ({ key }) => ({ value: prefs.has(key) ? prefs.get(key) : null }), set: async ({ key, value }) => { prefs.set(key, value); } } } };
    vm.runInContext(nativeSource, context, { filename: 'native.js' });
  }
  vm.runInContext(source, context, { filename: 'app.js' });
  function frame(milliseconds = 17) { now += milliseconds; const fn = nextFrame; assert.equal(typeof fn, 'function'); fn(now); }
  function run(seconds, until) { for (let t = 0; t < seconds; t += .017) { frame(); if (until && until()) return true; } return false; }
  function click(id, dataset) { const target = dataset ? Object.assign(element(), { dataset }) : $(id); $(id).emit('click', { target }); }
  const hide = () => { document.hidden = true; document.visibilityState = 'hidden'; fire('document', 'visibilitychange'); };
  const show = () => { document.hidden = false; document.visibilityState = 'visible'; fire('document', 'visibilitychange'); };
  const saved = () => JSON.parse(storage.get(key));
  return { $, click, frame, run, fire, hide, show, saved, storage, store, document, game: () => games.at(-1) };
}
const seeds = save => Garden.summary(save.garden).seeds;
const shoot = app => { assert(app.game().fire(0, -1), 'a seed flies'); app.frame(); };
const showsResult = app => assert(app.run(8, () => app.$('result-dialog').open), 'the result shows');
// Plays level `id` from the map and loses it (a finished run all the same), or clears it with `lives` left.
function levelRun(app, id = 1, { won = false, lives = 3 } = {}) {
  app.click('depth-map', { depth: String(id) }); app.frame();
  const game = app.game(); assert(game.plan && game.plan.id === id, `level ${id} starts`);
  shoot(app);
  if (won) { game.lives = lives; game._clearLevel(); } else game._lose();
  showsResult(app); assert.equal(game.status, won ? 'won' : 'lost'); return game;
}
// Plays garden 1 (a puzzle) and runs out of seeds.
function puzzleRun(app) {
  app.click('level-grid', { level: '1' }); app.frame();
  const game = app.game(); assert.equal(game.level.id, 1, 'garden 1 starts');
  game.shotsLeft = 0; game.pending = []; game.finishShot();
  showsResult(app); assert.equal(game.status, 'lost'); return game;
}

// ---------- The rules ----------
test('A new day adds a flower; the same day again adds nothing', () => {
  let r = W.mark(undefined, DAY);
  assert.equal(r.added, true); assert.equal(r.day, 1); assert.deepEqual(r.state, { flowers: 1, last: DAY, wreaths: 0, seen: '' });
  const again = W.mark(r.state, DAY); assert.equal(again.added, false); assert.deepEqual(again.state, r.state);
  r = W.mark(r.state, addDays(DAY, 1)); assert.equal(r.day, 2); assert.equal(r.state.flowers, 2);
  assert.deepEqual(W.summary(r.state, addDays(DAY, 1)), { flowers: 2, size: 7, today: true, complete: false, wreaths: 0, next: 3 });
  assert.throws(() => W.mark(r.state, '2026-02-30'), TypeError);
});
test('A missed day pauses the wreath: nothing resets, nothing is lost, and the next day carries on', () => {
  let state = W.mark(W.mark(W.mark(undefined, DAY).state, addDays(DAY, 1)).state, addDays(DAY, 2)).state;
  assert.equal(state.flowers, 3);
  // A week away: the wreath still shows three flowers every day of it.
  for (let n = 3; n < 10; n++) assert.equal(W.summary(state, addDays(DAY, n)).flowers, 3, `day +${n}`);
  const back = W.mark(state, addDays(DAY, 30)); assert.equal(back.day, 4); assert.equal(back.state.flowers, 4, 'the next play adds the fourth');
  // Nothing in the save or summary counts time down or names a deadline.
  assert.deepEqual(Object.keys(back.state).sort(), ['flowers', 'last', 'seen', 'wreaths']);
  assert.deepEqual(Object.keys(W.summary(back.state, DAY)).sort(), ['complete', 'flowers', 'next', 'size', 'today', 'wreaths']);
  // A month apart, played once each time, still makes a wreath.
  state = undefined; for (let i = 0; i < 7; i++) state = W.mark(state, addDays(DAY, i * 30)).state;
  assert.deepEqual([state.flowers, state.wreaths], [0, 1]);
});
test('Day 7 finishes the wreath, counts it and starts a new one; a finished wreath shows full for the rest of that day', () => {
  let state;
  const days = [];
  for (let i = 0; i < 7; i++) { const r = W.mark(state, addDays(DAY, i)); state = r.state; days.push([r.day, r.complete]); }
  assert.deepEqual(days, [[1, false], [2, false], [3, false], [4, false], [5, false], [6, false], [7, true]]);
  assert.deepEqual([state.flowers, state.wreaths], [0, 1]);
  assert.deepEqual(W.summary(state, addDays(DAY, 6)), { flowers: 7, size: 7, today: true, complete: true, wreaths: 1, next: 1 });
  assert.deepEqual(W.summary(state, addDays(DAY, 7)), { flowers: 0, size: 7, today: false, complete: false, wreaths: 1, next: 1 });
  const next = W.mark(state, addDays(DAY, 7)); assert.deepEqual([next.day, next.state.flowers, next.state.wreaths], [1, 1, 1]);
});
test('A clock set back never adds a flower twice, and a damaged save cannot forge one', () => {
  const state = W.mark(W.mark(undefined, DAY).state, addDays(DAY, 1)).state;
  for (const day of [addDays(DAY, 1), DAY, addDays(DAY, -1), '2020-01-01']) {
    const r = W.mark(state, day); assert.equal(r.added, false, day); assert.deepEqual(r.state, state, day);
  }
  assert.equal(W.mark(state, addDays(DAY, 2)).added, true, 'the real next day still counts');
  for (const raw of [null, 'x', [], { flowers: -3, last: 'soon', wreaths: 'many' }]) assert.deepEqual(W.normalize(raw), { flowers: 0, last: '', wreaths: 0, seen: '' });
  assert.equal(W.normalize({ flowers: 99 }).flowers, 6, 'at most six flowers wait on a wreath');
});
test('The garden pays the rising seed gifts for flowers 1 to 6, once per day, and nothing for 7', () => {
  assert.deepEqual([...Garden.daily.wreathSeeds], [4, 5, 6, 7, 8, 10]);
  let garden = Garden.normalize({ seeds: 0 }), total = 0;
  for (let flower = 1; flower <= 6; flower++) {
    const day = addDays(DAY, flower), r = Garden.grant(garden, { mode: 'wreath', completed: true, runId: `wreath-${day}`, day, flower });
    assert.equal(r.awarded, Garden.daily.wreathSeeds[flower - 1]); garden = r.state; total += r.awarded;
    assert.equal(Garden.grant(garden, { mode: 'wreath', completed: true, runId: `wreath-${day}`, day, flower }).duplicate, true, 'once per day');
  }
  assert.equal(total, 40); assert.equal(garden.totalSeedsEarned, 40);
  for (const bad of [{ flower: 7 }, { flower: 0 }, { flower: 2.5 }, { day: '2026-02-30', flower: 1 }])
    assert.equal(Garden.grant(Garden.normalize(), { mode: 'wreath', completed: true, runId: 'w', day: DAY, flower: 1, ...bad }).reason, 'invalid-reward');
});

// ---------- In the app ----------
test('A save from before the wreath loads unchanged, shows an empty wreath on the map, and is never told it lost anything', () => {
  const app = boot(player());
  assert.equal(app.saved().wreath, undefined, 'no wreath field until the first flower');
  assert.match(app.$('wreath').attributes['aria-label'], /^Bloom wreath: 0 of 7 days\. Finish any game today to add a flower and 4 seeds\.$/);
  assert.doesNotMatch(app.$('wreath').innerHTML + app.$('wreath').attributes['aria-label'], /lose|left|hurry|expire|streak/i);
  // An old save with today's goals from before ids were kept loads the same goals and progress.
  const legacy = Goals.legacyForDay(DAY), old = { day: DAY, progress: [1, 0, 0], done: [false, false, false], bonus: false };
  const app2 = boot(player({ goals: old }));
  assert.deepEqual(app2.saved().goals, { ...old, ids: legacy.map(g => g.id) });
  assert.match(app2.$('today-goals').innerHTML, new RegExp(legacy[0].text.replace(/[★]/g, '.')));
});
test('Finishing a level run adds today\'s flower and its seeds on the result card; a second run today adds nothing', () => {
  const app = boot(player()), before = seeds(app.saved());
  levelRun(app);
  let saved = app.saved();
  assert.deepEqual(saved.wreath, { flowers: 1, last: DAY, wreaths: 0, seen: DAY }, 'a lost run counts and the card marks the gift seen');
  assert.equal(app.$('result-wreath').hidden, false); assert.match(app.$('result-wreath').innerHTML, /Bloom wreath · day 1 of 7.*\+4 seeds/);
  const levelSeeds = seeds(saved) - before - 4; assert(levelSeeds >= 0);
  assert.match(app.$('wreath').attributes['aria-label'], /^Bloom wreath: 1 of 7 days\. Today's flower is in\./);
  app.click('next-btn'); app.click('result-garden-btn');
  const mid = seeds(app.saved()); levelRun(app);
  assert.deepEqual(app.saved().wreath.flowers, 1); assert.equal(app.$('result-wreath').hidden, true, 'no wreath line the second time');
  assert(seeds(app.saved()) - mid <= Garden.depths.runCap + 20, 'only the run\'s own seeds');
});
test('A garden puzzle finished the next day adds the second flower, after a missed day too', () => {
  const app = boot(player({ wreath: { flowers: 1, last: addDays(DAY, -3), wreaths: 0, seen: addDays(DAY, -3) } }));
  assert.match(app.$('wreath').attributes['aria-label'], /^Bloom wreath: 1 of 7 days/, 'paused, not reset');
  const before = seeds(app.saved()); puzzleRun(app);
  assert.deepEqual(app.saved().wreath, { flowers: 2, last: DAY, wreaths: 0, seen: DAY });
  assert.equal(seeds(app.saved()) - before, 5, 'the second flower brings 5 seeds');
  assert.match(app.$('result-wreath').innerHTML, /day 2 of 7.*\+5 seeds/);
});
test('The seventh flower puts a free powerup in the bag through the powerups gift path, once, and the wreath starts again', () => {
  const app = boot(player({ wreath: { flowers: 6, last: addDays(DAY, -1), wreaths: 2, seen: addDays(DAY, -1) } }));
  const before = app.saved(), had = Powers.normalize(before.powers);
  levelRun(app);
  const after = app.saved(), power = Powers.ids[2 % Powers.ids.length];
  assert.deepEqual(after.wreath, { flowers: 0, last: DAY, wreaths: 3, seen: DAY });
  assert.equal(after.powers[power], had[power] + 1, `+1 ${power}`);
  assert(after.powerReceipts.includes('wreath-3'), 'kept with a receipt, like any gift');
  for (const id of Powers.ids) if (id !== power) assert.equal(after.powers[id], had[id]);
  assert.match(app.$('result-wreath').innerHTML, new RegExp(`Wreath complete!.*3 wreaths made.*\\+1 ${Powers.byId[power].name}`));
  assert.equal(app.$('result-wreath').classList.contains('complete'), true, 'the finished wreath animates');
  assert.match(app.$('wreath').attributes['aria-label'], /^Bloom wreath: 7 of 7 days\. Wreath finished today!/);
  // The same receipt never pays again, even if the save's wreath were rolled back.
  const again = Powers.grant(after.powers, after.powerReceipts, { power, count: 1, transaction: 'wreath-3' });
  assert.equal(again.repeat, true);
});
test('A clock set back to before the last flower adds nothing and pays nothing', () => {
  const later = addDays(DAY, 2), app = boot(player({ wreath: { flowers: 3, last: later, wreaths: 0, seen: later } }));
  const before = app.saved(); levelRun(app);
  const after = app.saved();
  assert.deepEqual(after.wreath, before.wreath); assert.equal(app.$('result-wreath').hidden, true);
});
test('A flower whose gift was never shown is mentioned once when the app opens', () => {
  const storage = new Map();
  boot(player({ wreath: { flowers: 4, last: DAY, wreaths: 0, seen: addDays(DAY, -1) } }), { storage });
  assert.equal(JSON.parse(storage.get(MAIN)).wreath.seen, DAY);
  assert.match(storage.get(MAIN), /"seen":"2026-12-22"/);
});
test('The tutorial adds no flower (a Guardian Hall rematch adds none either: test-hall)', () => {
  const app = boot({ version: 1, settings: { sound: true, haptics: true, motion: true } });
  assert(app.game().scripted, 'a new player starts on the tutorial');
  app.game()._lose?.(); app.run(4);
  assert.equal(app.saved().wreath, undefined);
});
test('Level runs report clears, guardians, ★★★, a 15 chain and clean waves to today\'s goals', () => {
  // A clean three-star clear of level 1 finishes "Clear a level", "Get ★★★ on a level" (both level goals in turn).
  for (const id of ['level-clear', 'guardian', 'level-stars', 'clean-wave']) {
    const app = boot(player({ goals: pinned([id, 'puzzles', 'moon']) }));
    const game = levelRun(app, 1, { won: true, lives: 3 });
    assert.equal(game.stars, 3);
    assert.deepEqual(app.saved().goals.done, [true, false, false], id);
    assert.match(app.$('result-goals').innerHTML, new RegExp(`Goal done! ${Goals.byId[id].text.replace(/★+/g, '.*')}`), id);
  }
  // A lost run clears no level and beats no guardian, but its chain counts toward the 15 chain.
  let app = boot(player({ goals: pinned(['guardian', 'puzzles', 'moon']) }));
  levelRun(app); assert.deepEqual(app.saved().goals.progress, [0, 0, 0]);
  app = boot(player({ goals: pinned(['level-chain', 'puzzles', 'moon']) }));
  app.click('depth-map', { depth: '1' }); app.frame(); shoot(app);
  app.game().bestCombo = 16; app.game()._lose(); showsResult(app);
  assert.deepEqual(app.saved().goals.done, [true, false, false], 'a 16 chain in a level');
  // A clear with a life lost on the last wave is not a clean wave unless an earlier wave was.
  app = boot(player({ goals: pinned(['clean-wave', 'puzzles', 'moon']) }));
  app.click('depth-map', { depth: '1' }); app.frame(); shoot(app);
  app.game().waveBreaches = 1; app.game().lives = 2; app.game()._clearLevel(); showsResult(app);
  assert.deepEqual(app.saved().goals.progress, [0, 0, 0]);
  // Today's goals offered to a player: a Hall ribbon only once a guardian is beaten.
  const fresh = boot({ version: 1, tutorial: true, settings: { sound: true, haptics: true, motion: true } });
  assert(!fresh.saved().goals.ids.includes('hall-ribbon'));
});

(async () => {
  for (const { name, fn } of tests) {
    try { await fn(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  }
  const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length,
    observations: { wreathSize: W.size, seedGifts: [...Garden.daily.wreathSeeds], day7: 'one powerup, rotating ' + Powers.ids.join(', ') }, results };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.failed ? 1 : 0;
})();
