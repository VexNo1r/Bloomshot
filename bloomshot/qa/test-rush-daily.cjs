'use strict';
// Meadow Rush's daily board, visitors and milestones. rush.js endlessRush and garden.js rush-milestone are checked on
// their own, then the real app.js runs on the real rush.js in a VM with a DOM stand-in (the harness from test-hall).
// Level runs never read any of this; qa/rush-visit-measure.cjs measures the board and the guardian visits.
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
const cleared = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { stars: 3, best: 3000, wave: 10 }]));
const player = (extra = {}, n = 4) => ({ version: 1, tutorial: true, powersMet: true, depths: cleared(n), settings: { sound: true, haptics: true, motion: true }, ...extra });
function fakeStore({ owned = false, ready = true } = {}) {
  const listeners = [];
  const store = { mode: 'native', ready, owned, owns: id => store.owned && id === Depths.entitlement, products: () => [], isLive: () => false,
    subscribe: fn => { listeners.push(fn); }, onConsumable: () => {}, answer: (own) => { store.owned = own; store.ready = true; listeners.forEach(fn => fn({ type: 'ready' })); } };
  return store;
}
// raw: the save to start from (or storage: a whole storage map from an earlier boot). search: the page's query string.
// sound: a stand-in for BloomSound. native: a stand-in for BloomNative (its haptics). worlds: a different world list. prefs: run the real native.js first (as index.html
// does), as the native app with this map as the phone's preferences; its timers never fire, like a hidden app's.
function boot(raw, { search = '', store = null, storage = new Map(), sound = null, worlds = null, prefs = null, native = null } = {}) {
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
  const context = vm.createContext({ console, structuredClone, URLSearchParams, Date, Math, Map, Set,
    document, location: { search, reload: noop }, navigator: {}, crypto: { randomUUID: () => 'run' },
    localStorage: { getItem: name => storage.get(name) || null, setItem: (name, value) => { storage.set(name, value); } },
    performance: { now: () => now }, devicePixelRatio: 1, matchMedia: () => ({ matches: false, addEventListener: noop }),
    requestAnimationFrame: fn => { nextFrame = fn; }, setTimeout: () => 1, clearTimeout: noop,
    BloomLevels: worlds ? { ...Levels, worlds } : Levels, BloomMoon: Moon, BloomKoi: Koi, BloomGarden: Garden, BloomRank: require('../rank.js'), BloomGoals: Goals, ...(store ? { BloomStore: store } : {}), ...(native ? { BloomNative: native } : {}),
    BloomEngine: { ...Engine, Game: ObservedGame }, BloomRush: { ...Rush, RushGame: ObservedRush }, BloomDepths: Depths, BloomPowers: Powers,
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
const plain = value => JSON.parse(JSON.stringify(value));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
// A wave's board as the player sees it: where each bud sits, its color and toughness, and what kind it is.
const shape = spec => plain({ buds: spec.buds.map(b => [Math.round(b.x), Math.round(b.y), b.type, b.hp, b.boss || false, b.foe || null]), drops: (spec.drops || []).map(d => d.buds.length), visit: spec.visit, boss: spec.boss });

test('The daily board: the same day deals the same board, another day a different one, with a small name', () => {
  const a = Rush.endlessRush({ day: '2027-03-04', cleared: [] }), b = Rush.endlessRush({ day: '2027-03-04', cleared: [] });
  for (let n = 1; n <= 14; n++) assert.deepEqual(shape(a.wave(n)), shape(b.wave(n)), `wave ${n} is the same all day`);
  assert.equal(a.name, b.name); assert.match(a.name, /^[A-Z][a-z]+ [A-Z][a-z]+$/, 'two words, like "Breezy Hollow"');
  assert.equal(Rush.dayName('2027-03-04'), a.name);
  const days = ['2027-03-05', '2027-03-06', '2027-03-07', '2027-03-08'].map(day => Rush.endlessRush({ day, cleared: [] }));
  assert(days.some(other => [1, 2, 3, 4, 6].some(n => JSON.stringify(shape(other.wave(n))) !== JSON.stringify(shape(a.wave(n))))), 'another day changes the board');
  assert.equal(Rush.endlessRush({ day: 'today', cleared: [] }), null, 'not a day: no daily board (the old one is dealt)');
  assert.equal(Rush.dayName('nope'), '');
  // The wave sizes follow the levels' packed bunches: two big bunches on wave 1, three or four on waves 2 and 3.
  const size = n => [a.wave(n).buds.length, new Set(a.wave(n).buds.map(bud => bud.group)).size];
  const [n1, g1] = size(1); assert.equal(g1, 2); assert(n1 >= 16 && n1 <= 22, `wave 1 holds ${n1}`);
  for (const n of [2, 3]) { const [count, groups] = size(n); assert(groups >= 3 && groups <= 4 && count >= 24 && count <= 36, `wave ${n} holds ${count} in ${groups}`); }
});

test('No cleared levels: no visitors, every wave is today\'s board', () => {
  const rush = Rush.endlessRush({ day: '2027-03-04', cleared: [] });
  for (let n = 1; n <= 40; n++) { assert.equal(rush.visit(n), null, `wave ${n}`); const spec = rush.wave(n); assert.equal(spec.visit, null); assert.equal(spec.boss, false); }
  assert.deepEqual(Rush.endlessRush({ day: '2027-03-04', cleared: [99, 0, 'x', 2.5] }).cleared, [], 'unknown levels are ignored');
});

test('Visitors come only from cleared levels: foes on waves 5, 15, 25, a guardian on every tenth wave', () => {
  const ids = [2, 4, 7], rush = Rush.endlessRush({ day: '2027-03-04', cleared: ids });
  for (let n = 1; n <= 60; n++) {
    const visit = rush.visit(n), spec = rush.wave(n);
    if (n % 10 === 0) {
      assert.equal(visit.kind, 'guardian', `wave ${n} brings a guardian`); assert(ids.includes(visit.level));
      const boss = spec.buds.filter(b => b.boss); assert.equal(boss.length, 1); assert.equal(spec.boss, true);
      assert.equal(spec.visit.name, Depths.bosses[visit.level - 1].name);
      const full = Depths.wave(visit.level, Depths.waveCount).buds.find(b => b.boss);
      assert(boss[0].maxHp < full.maxHp, `the visiting ${spec.visit.name} is lighter than its level fight`);
      assert.equal(spec.drops.length, 0, 'no reinforcements');
    } else if (n >= 5 && n % 10 === 5) {
      assert.equal(visit.kind, 'foes', `wave ${n} brings visiting foes`); assert(ids.includes(visit.level));
      assert(spec.buds.some(b => b.foe), 'the level\'s foes are on the board');
    } else { assert.equal(visit, null, `wave ${n} has no visitors`); assert(!spec.buds.some(b => b.foe || b.boss)); }
  }
  assert.deepEqual([10, 20, 30].map(n => rush.visit(n).level), [7, 4, 2], 'guardians take turns, deepest first');
  // Level 1 has no foes: with only level 1 cleared, its guardian visits and waves 5, 15 stay today's board.
  const first = Rush.endlessRush({ day: '2027-03-04', cleared: [1] });
  assert.equal(first.visit(5), null); assert.equal(first.visit(15), null); assert.equal(first.visit(10).level, 1);
});

test('Level runs are untouched: dealing a visiting guardian never changes the level\'s own fight', () => {
  const before = plain(Depths.wave(4, Depths.waveCount));
  const rush = Rush.endlessRush({ day: '2027-03-04', cleared: [4] }); rush.wave(10); rush.wave(20);
  assert.deepEqual(plain(Depths.wave(4, Depths.waveCount)), before);
  // A level run (a plan) and a run without `endless` ignore the daily board.
  assert.equal(new Rush.RushGame({ random: () => .5 }).endless, null);
  const game = new Rush.RushGame({ random: () => .5, endless: Rush.endlessRush({ day: '2027-03-04', cleared: [4] }), startWave: 10 });
  assert.equal(game.wave, 10); assert(game.buds.some(b => b.boss), 'the endless run starts the guardian visit'); assert.equal(game.visit.kind, 'guardian');
  assert.equal(Garden.depths.runCap, 24, 'the level seed cap is unchanged');
});

test('Milestone gifts: 10, 15 and 20 seeds, each once ever; an older garden loads with none paid', () => {
  const old = { version: 1, seeds: 30, receipts: [], totalSeedsEarned: 30 };
  let state = Garden.normalize(old); assert.deepEqual(state.rushMilestones, []); assert.equal(state.seeds, 30);
  const pay = (wave, runId = `rush-milestone-${wave}`) => { const r = Garden.grant(state, { mode: 'rush-milestone', wave, completed: true, runId }); state = r.state; return r; };
  assert.equal(pay(10).awarded, 10); assert.equal(pay(10).duplicate, true);
  assert.equal(pay(10, 'another-run-id').awarded, 0, 'a new receipt cannot claim it twice');
  assert.equal(pay(20).awarded, 15); assert.equal(pay(30).awarded, 20); assert.equal(pay(15).reason, 'invalid-reward'); assert.equal(pay(40).reason, 'invalid-reward');
  assert.equal(state.seeds, 75); assert.deepEqual(state.rushMilestones, [10, 20, 30]);
  assert.deepEqual(Garden.normalize({ ...old, rushMilestones: [30, 'x', 7, 10] }).rushMilestones, [10, 30], 'a damaged list is cleaned');
});

test('The Rush card shows the best wave and today\'s meadow; a run deals today\'s board with visitors from cleared levels', () => {
  const app = boot(player({ rush: { best: 4200, bestWave: 12, runs: 3 } }, 4));
  assert.equal(app.$('levels-rush-best').textContent, 'Best wave 12 · 4,200 points');
  assert.equal(app.$('levels-rush-day').hidden, false); assert.equal(app.$('levels-rush-day').textContent, `Today's meadow: ${Rush.dayName(today())}`);
  assert.equal(app.$('rush-help-day').textContent, Rush.dayName(today()));
  app.click('levels-rush-btn'); app.frame();
  const game = app.game(); assert.equal(game.mode, 'rush'); assert(game.endless, 'the daily board');
  assert.equal(game.endless.day, today()); assert.deepEqual(game.endless.cleared, [4, 3, 2, 1]);
  const none = boot(player({}, 0)); none.click('levels-rush-btn'); none.frame();
  assert.deepEqual(none.game().endless.cleared, [], 'no cleared levels: today\'s board alone');
  assert.equal(none.$('levels-rush-best').textContent, 'Endless waves. How far can you go?');
});

test('Reaching wave 10, 20 or 30 the first time shows a ribbon, chimes and pays its gift once', () => {
  const sounds = [], noop = () => {};
  const app = boot(player({ garden: { version: 1, seeds: 5, receipts: [] } }, 2), { sound: { wake: noop, setEnabled: noop, play: name => sounds.push(name) } });
  app.click('levels-rush-btn'); app.frame();
  const game = app.game();
  const reach = wave => { game.wave = wave; game.event('wave', { wave }); assert(app.run(3, () => !game.events.some(e => e.type === 'wave')), 'the wave is handled'); };
  reach(9); assert.equal(app.saved().garden.seeds, 5, 'no milestone on wave 9');
  reach(10); assert.equal(app.saved().garden.seeds, 15); assert.deepEqual(app.saved().garden.rushMilestones, [10]);
  assert(sounds.includes('ribbon'), 'a chime');
  assert(game.floaters.some(f => f.milestone && f.text === 'Wave 10!' && /\+10 seeds/.test(f.label)), 'the milestone ribbon');
  assert.match(app.$('game-hint').textContent, /Wave 10/);
  reach(10); assert.equal(app.saved().garden.seeds, 15, 'never twice');
  // A later run and a new boot still never pay it again.
  const again = boot(undefined, { storage: app.storage }); again.click('levels-rush-btn'); again.frame();
  const g2 = again.game(); g2.wave = 10; g2.event('wave', { wave: 10 }); again.run(3, () => !g2.events.some(e => e.type === 'wave'));
  assert.equal(again.saved().garden.seeds, 15);
  g2.wave = 20; g2.event('wave', { wave: 20 }); again.run(3, () => !g2.events.some(e => e.type === 'wave'));
  assert.equal(again.saved().garden.seeds, 30); assert.deepEqual(again.saved().garden.rushMilestones, [10, 20]);
});

test('An older save loads unchanged: its Rush best, levels and seeds are kept and no milestone is paid', () => {
  const old = player({ rush: { best: 900, bestWave: 6, runs: 2 }, garden: { version: 1, seeds: 12, receipts: ['a'], totalSeedsEarned: 12 } }, 3);
  const app = boot(old);
  assert.equal(app.$('levels-rush-best').textContent, 'Best wave 6 · 900 points');
  app.click('levels-rush-btn'); app.frame();
  const saved = app.saved();
  assert.equal(saved.garden.seeds, 12); assert.deepEqual(saved.garden.rushMilestones || [], []);
  assert.deepEqual(saved.depths, old.depths); assert.equal(saved.rush.bestWave, 6);
});

(async () => {
  for (const { name, fn } of tests) {
    try { await fn(); results.push({ name, passed: true }); }
    catch (error) { results.push({ name, passed: false, error: error.stack }); }
  }
  const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length, results };
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.failed ? 1 : 0;
})();
