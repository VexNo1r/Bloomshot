'use strict';
// Level badges, the near-miss loss card and Bloom Master. The rules (Depths.badges, Depths.lossTrack, Depths.master and
// the garden's once-only badge seeds) are checked on their own, then the real app.js runs on the real rush.js and depths.js
// in a VM with a DOM stand-in (the harness from test-hall).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Garden = require('../garden.js');
const Goals = require('../goals.js');
// Daily goals pay nothing here, so the seed sums count only runs and badges.
const QuietGoals = { ...Goals, record: (state, date) => ({ state: Goals.normalize(state, date), done: [], bonus: false }) };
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
// Tests run one after another at the end (a test may wait, as the phone's preferences answer asynchronously).
function test(name, fn) { tests.push({ name, fn }); }
const MAIN = 'bloomshot.save.v1', QA = 'bloomshot.qa.v1';
const cleared = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { stars: 3, best: 3000, wave: 10 }]));
// A player who has cleared the first `n` levels (by default the four free ones).
const player = (extra = {}, n = 4) => ({ version: 1, tutorial: true, powersMet: true, depths: cleared(n), settings: { sound: true, haptics: true, motion: true }, ...extra });
const kept = (extra = {}) => ({ level: 3, wave: 8, lives: 2, score: 4321, from: 1, blooms: 77, chain: 9, gift: false, ...extra });
// The store, as far as the levels need it: whether the levels unlock is owned, and whether the store has answered yet.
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
    BloomLevels: worlds ? { ...Levels, worlds } : Levels, BloomMoon: Moon, BloomKoi: Koi, BloomGarden: Garden, BloomRank: require('../rank.js'), BloomGoals: QuietGoals, ...(store ? { BloomStore: store } : {}), ...(native ? { BloomNative: native } : {}),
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
const plain = value => JSON.parse(JSON.stringify(value));
const shoot = app => { assert(app.game().fire(0, -1), 'a seed flies'); app.frame(); };
const openHall = app => { app.click('hall-btn'); assert.equal(app.$('hall-view').hidden, false, 'the Hall opens'); };
// Starts the rematch with the guardian of level id from the Hall, and fires its first seed (the clock starts there).
function rematch(app, id) {
  openHall(app); const before = app.game();
  app.click('hall-list', { hall: String(id) }); app.frame();
  const game = app.game(); assert.notEqual(game, before, `the rematch with guardian ${id} starts`);
  assert(game.plan.hall && game.plan.id === id && game.wave === 10 && game.startWave === 10 && game.lives === 3, 'on the level\'s guardian wave with three lives');
  shoot(app); return game;
}
// Blooms the guardian `seconds` after the first seed and plays on to the result card.
function win(app, seconds, lives = 3) {
  const game = app.game(); game.hallFrom = game.time - seconds; game.lives = lives;
  const boss = game.buds.find(b => b.boss); boss.hp = 1; game.bloom(boss);
  assert(app.run(8, () => app.$('result-dialog').open), 'the result shows'); assert.equal(game.status, 'won');
}
function lose(app) { const game = app.game(); game._lose(); assert(app.run(6, () => app.$('result-dialog').open), 'the result shows'); assert.equal(game.status, 'lost'); }
const countDone = app => app.run(3, () => app.$('resume-count').hidden);
const seeds = save => Garden.summary(save.garden).seeds;
// Picks up a kept level run (from wave `from`) on its wave `wave`: wave 10 starts the real guardian fight.
function resume(app) { app.click('resume-btn'); app.frame(); countDone(app); return app.game(); }
function settle(app) { assert(app.run(8, () => app.$('result-dialog').open), 'the result shows'); }
// Blooms the guardian with `lost` lives lost on its wave first.
function beatGuardian(app, game, lost = 0) {
  game.waveBreaches = lost; game.lives = 3 - lost;
  const boss = game.buds.find(b => b.boss); boss.hp = 1; game.bloom(boss); settle(app);
  assert.equal(game.status, 'won');
}

test('The rules: which badges a run earns, kept once each in catalog order, damaged saves cleaned', () => {
  const B = Depths.badges;
  assert.deepEqual(B.ids, ['guardian', 'chain', 'climb']); assert.equal(B.chain, 25);
  assert.deepEqual(B.list.map(b => b.name), ['Untouched guardian', 'Chain 25', 'Clean climb']);
  assert.deepEqual(B.earned({ won: true, startWave: 1, bossBreaches: 0, chain: 25 }), ['guardian', 'chain', 'climb']);
  assert.deepEqual(B.earned({ won: true, startWave: 6, bossBreaches: 1, chain: 24 }), [], 'a life lost on the guardian wave, a checkpoint start and a 24 chain earn nothing');
  assert.deepEqual(B.earned({ won: true, startWave: 10, bossBreaches: 0, chain: 3 }), ['guardian'], 'Try the boss can earn the guardian badge');
  assert.deepEqual(B.earned({ won: false, startWave: 1, bossBreaches: 0, chain: 30 }), ['chain'], 'a lost run still earns its chain');
  let r = B.record({}, 3, { won: true, startWave: 1, bossBreaches: 0, chain: 2 });
  assert.deepEqual(r.badges, { 3: ['guardian', 'climb'] }); assert.deepEqual(r.fresh, ['guardian', 'climb']);
  r = B.record(r.badges, 3, { won: false, chain: 40 });
  assert.deepEqual(r.badges, { 3: ['guardian', 'chain', 'climb'] }, 'kept in catalog order'); assert.deepEqual(r.fresh, ['chain']);
  const again = B.record(r.badges, 3, { won: true, startWave: 1, bossBreaches: 0, chain: 99 });
  assert.deepEqual(again.fresh, [], 'nothing is won twice'); assert.deepEqual(again.badges, r.badges);
  assert.deepEqual(B.record({}, 11, { won: true, chain: 99 }), { badges: {}, fresh: [] }, 'no such level');
  assert.deepEqual(B.normalize({ 1: ['climb', 'climb', 'gold', 7, 'guardian'], 2: 'chain', 3: [], 11: ['chain'], x: ['chain'] }), { 1: ['guardian', 'climb'] });
  for (const junk of [null, undefined, 3, 'b', [], [['chain']]]) assert.deepEqual(B.normalize(junk), {});
  assert.equal(B.total({ 1: ['guardian', 'chain'], 4: ['climb'] }), 3);
});

test('Badge seeds pay 5 once per badge, ever, through the garden; a replayed or forged receipt pays nothing', () => {
  const start = Garden.normalize({ seeds: 10 });
  assert(!Object.hasOwn(start, 'badgePaid'), 'a garden that never earned a badge keeps its shape');
  let g = Garden.grant(start, { mode: 'badge', levelId: 2, badge: 'chain', completed: true, runId: 'badge-2-chain' });
  assert.equal(g.awarded, 5); assert.deepEqual(g.state.badgePaid, ['2-chain']);
  assert.equal(Garden.grant(g.state, { mode: 'badge', levelId: 2, badge: 'chain', completed: true, runId: 'another-id' }).awarded, 0, 'a new receipt id pays nothing for the same badge');
  // The receipt list keeps only the last 64; the badge list is kept for good, so a flood of runs cannot reopen it.
  let state = g.state;
  for (let i = 0; i < 80; i++) state = Garden.grant(state, { mode: 'rush', blooms: 4, wave: 1, completed: true, runId: `rush-${i}` }).state;
  assert.equal(Garden.grant(state, { mode: 'badge', levelId: 2, badge: 'chain', completed: true, runId: 'badge-2-chain' }).awarded, 0);
  assert.deepEqual(Garden.normalize(JSON.parse(JSON.stringify(state))).badgePaid, ['2-chain'], 'it survives a save round trip');
  for (const bad of [{ levelId: 0, badge: 'chain' }, { levelId: 11, badge: 'chain' }, { levelId: 2, badge: 'gold' }, { levelId: '2', badge: 'chain' }])
    assert.equal(Garden.grant(start, { mode: 'badge', completed: true, runId: 'x', ...bad }).awarded, 0, JSON.stringify(bad));
  assert.deepEqual(Garden.normalize({ badgePaid: ['2-chain', '2-chain', '11-chain', '3-gold', 4, '1-climb'] }).badgePaid, ['1-climb', '2-chain']);
});

test('The loss track: ten nodes, the guardian last, the furthest wave pinned, the guardian\'s health as a percent', () => {
  let t = Depths.lossTrack({ wave: 7, bestWave: 9 });
  assert.deepEqual(t.nodes.map(n => n.state), ['done', 'done', 'done', 'done', 'done', 'done', 'here', 'ahead', 'ahead', 'ahead']);
  assert(t.nodes[9].boss && t.nodes.filter(n => n.boss).length === 1, 'the guardian is the last node');
  assert.equal(t.best, 9); assert(!t.newBest); assert.equal(t.bossLeft, null, 'no guardian, no health');
  t = Depths.lossTrack({ wave: 8, bestWave: 6 }); assert.equal(t.best, 8); assert(t.newBest, 'further than ever');
  t = Depths.lossTrack({ wave: 3, bestWave: 0 }); assert(!t.newBest, 'a first run is not called a new best');
  t = Depths.lossTrack({ wave: 10, bestWave: 10, bossHp: 2, bossMax: 9 }); assert.equal(t.bossLeft, 23);
  assert.equal(Depths.lossTrack({ wave: 10, bossHp: 0.01, bossMax: 50 }).bossLeft, 1, 'never shown as 0% left');
  assert.equal(Depths.lossTrack({ wave: 'x' }).wave, 1); assert.equal(Depths.lossTrack({ wave: 40 }).wave, 10);
});

test('A lost level shows its track, sooner: wave reached, best-wave pin, guardian health, the So close! copy, no offers', () => {
  const app = boot(player({ depths: { ...cleared(2), 3: { stars: 0, best: 900, wave: 10 } }, run: { level: 3, wave: 10, lives: 1, score: 5000, from: 1, blooms: 90, chain: 4, gift: false } }));
  const game = resume(app); assert(game.bossReached, 'the guardian fight is on');
  const boss = game.buds.find(b => b.boss); boss.hp = Math.ceil(boss.maxHp / 4);
  const lostAt = game.time; game._lose();
  assert(app.run(3, () => app.$('result-dialog').open), 'the card shows');
  const delay = game.time - lostAt;
  assert(delay < 1.0 && delay > .6, `the card comes in about 0.8 s, not 1.45 s (${delay.toFixed(2)} s)`);
  const track = app.$('result-track');
  assert.equal(track.hidden, false);
  assert.equal((track.innerHTML.match(/class="track-node /g) || []).length, 10, 'ten nodes');
  assert.equal((track.innerHTML.match(/track-node done/g) || []).length, 9); assert.match(track.innerHTML, /track-node here boss best/);
  assert.match(track.innerHTML, />Best</); assert.match(track.innerHTML, new RegExp(`The guardian had just ${Math.ceil(boss.hp / boss.maxHp * 100)}% left!`));
  assert.match(track.getAttribute('aria-label'), /^Reached wave 10 of 10\. The guardian had \d+% of its health left\./);
  assert.match(app.$('result-message').textContent, /So close!/, 'the So close! copy stays');
  assert.equal(app.$('result-offer').hidden, true, 'no purchase offer after a loss');
  assert.doesNotMatch(track.innerHTML + app.$('result-message').textContent, /\$|price|buy|unlock/i);
});

test('An early loss pins the best wave ahead of it, and a further run is called its furthest yet', () => {
  let app = boot(player({ depths: { ...cleared(2), 3: { stars: 0, best: 900, wave: 8 } }, run: { level: 3, wave: 4, lives: 1, score: 500, from: 1, blooms: 30, chain: 4, gift: false } }));
  let game = resume(app); game._lose(); settle(app);
  let html = app.$('result-track').innerHTML;
  assert.match(html, /track-node here" style/); assert.match(html, /track-node ahead best/); assert.match(html, /Your best is wave 8\./);
  assert.match(app.$('result-message').textContent, /Pick a wave to start from any wave you reached\./, 'wave 8 was reached, so the picker is offered');
  app = boot(player({ depths: { ...cleared(2), 3: { stars: 0, best: 900, wave: 5 } }, run: { level: 3, wave: 7, lives: 1, score: 500, from: 1, blooms: 30, chain: 4, gift: false } }));
  game = resume(app); game._lose(); settle(app);
  html = app.$('result-track').innerHTML;
  assert.match(html, /track-node here best/); assert.match(html, />New best</); assert.match(html, /Your furthest yet!/);
  assert.equal(app.saved().depths[3].wave, 7, 'the furthest wave is the save\'s own wave field');
  // A win shows no track.
  app = boot(player({ run: { level: 3, wave: 10, lives: 2, score: 500, from: 6, blooms: 30, chain: 4, gift: false } }, 2));
  game = resume(app); beatGuardian(app, game, 1);
  assert.equal(app.$('result-track').hidden, true);
});

test('A clean, untouched win earns all it can once: badges saved, 5 seeds each, Badge earned! lines with their chime', () => {
  const sounds = [], sound = { wake() {}, setEnabled() {}, play: (type, data) => sounds.push({ type, data }) };
  const app = boot(player({ run: { level: 3, wave: 10, lives: 3, score: 5000, from: 1, blooms: 120, chain: 26, gift: false } }, 2), { sound });
  const before = seeds(app.saved()), game = resume(app); game.bestCombo = 26; beatGuardian(app, game, 0);
  const saved = app.saved();
  assert.deepEqual(saved.badges, { 3: ['guardian', 'chain', 'climb'] });
  assert.deepEqual(saved.garden.badgePaid, ['3-chain', '3-climb', '3-guardian']);
  // The day's first finished run also adds the first bloom wreath flower (rh-streak), paid alongside.
  const wreath = saved.wreath && saved.wreath.flowers === 1 ? Garden.daily.wreathSeeds[0] : 0;
  assert.equal(wreath, Garden.daily.wreathSeeds[0], 'the first wreath flower of the day');
  // The guardian's fall blooms what is left of its board, so the run's blooms are read back, not assumed.
  const run = Math.min(Garden.depths.capFor(3), Math.floor(game.totalBlooms / 10) + 9) + 8 + 4;
  assert.equal(seeds(saved) - before, run + 15 + wreath, 'run, first clear, three badges and the wreath flower');
  assert.equal(app.$('reward-seeds').textContent, `+${run + 15} seeds`, 'the card counts them in (the wreath line shows its own gift)');
  const list = app.$('result-badges');
  assert.equal(list.hidden, false); assert.equal((list.innerHTML.match(/Badge earned!/g) || []).length, 3);
  for (const name of ['Untouched guardian', 'Chain 25', 'Clean climb']) assert(list.innerHTML.includes(name), name);
  assert.deepEqual(sounds.filter(s => s.type === 'badge').map(s => s.data.n), [3], 'one chime run for the three');
  // Won again the same way: no new badges, no badge seeds, no lines.
  app.click('retry-btn'); const replay = app.game(); replay.started = true; replay.wave = 10; replay.bestCombo = 30; replay.totalBlooms = 0; replay._clearLevel(); settle(app);
  assert.equal(app.$('result-badges').hidden, true); assert.deepEqual(app.saved().garden.badgePaid, saved.garden.badgePaid);
  assert.equal(seeds(app.saved()) - seeds(saved), 0 + 0, 'the same stars and badges pay nothing new (no blooms in this replay)');
});

test('A life lost on the guardian wave, or a checkpoint start, keeps those badges back; a lost run can still earn its chain', () => {
  let app = boot(player({ run: { level: 3, wave: 10, lives: 3, score: 5000, from: 6, blooms: 50, chain: 2, gift: false } }, 2));
  let game = resume(app); beatGuardian(app, game, 1);
  assert(!Object.hasOwn(app.saved(), 'badges'), 'from wave 6 with a life lost: none');
  app = boot(player({ run: { level: 3, wave: 10, lives: 3, score: 5000, from: 6, blooms: 50, chain: 2, gift: false } }, 2));
  game = resume(app); beatGuardian(app, game, 0);
  assert.deepEqual(app.saved().badges, { 3: ['guardian'] }, 'from wave 6, untouched: the guardian badge only');
  app = boot(player({ run: { level: 2, wave: 5, lives: 1, score: 500, from: 1, blooms: 50, chain: 25, gift: false } }, 1));
  game = resume(app); game._lose(); settle(app);
  assert.deepEqual(app.saved().badges, { 2: ['chain'] });
  assert.match(app.$('result-badges').innerHTML, /Chain 25/);
});

test('Badges are never earned in a Guardian Hall rematch, Meadow Rush or a free taste', () => {
  let app = boot(player({}, 2)); const game = rematch(app, 2); game.bestCombo = 40; win(app, 10);
  assert(!Object.hasOwn(app.saved(), 'badges') && !Object.hasOwn(app.saved().garden, 'badgePaid'), 'a rematch earns no badge');
  assert.equal(app.$('result-badges').hidden, true);
  app = boot(player({}, 2)); app.click('levels-rush-btn'); app.frame(); countDone(app);
  const rush = app.game(); assert(!rush.plan, 'Meadow Rush'); rush.started = true; rush.bestCombo = 60; rush.totalBlooms = 60; rush._lose(); settle(app);
  assert(!Object.hasOwn(app.saved(), 'badges'), 'Meadow Rush earns no badge'); assert.equal(app.$('result-badges').hidden, true);
  assert.equal(app.$('result-track').hidden, true, 'and shows no level track');
});

test('An older save loads unchanged: no badges field is added; a damaged one is cleaned; the map shows the slots', () => {
  const old = player({ powers: { sunburst: 2, dandelion: 1, beeline: 0, lullaby: 3 }, bossLosses: { 3: 1 } });
  let app = boot(old); app.click('settings-btn'); app.frame();
  const after = app.saved();
  assert(!Object.hasOwn(after, 'badges') && !Object.hasOwn(after.garden, 'badgePaid'), 'nothing added until a badge is won');
  for (const key of ['depths', 'powers', 'bossLosses', 'tutorial', 'powersMet']) assert.deepEqual(after[key], old[key], `${key} kept`);
  app = boot(player({ badges: { 1: ['chain', 'shiny', 'guardian'], 2: 'climb', 12: ['chain'] } }));
  app.frame();
  const map = app.$('depth-map').innerHTML;
  const card1 = map.split(/<li class="depth-stop depth-node[^"]*"[^>]*>/)[1], card5 = map.split(/<li class="depth-stop depth-node[^"]*"[^>]*>/)[5];
  assert.equal((card1.match(/class="lvl-badge on"/g) || []).length, 2); assert.equal((card1.match(/class="lvl-badge"/g) || []).length, 1);
  assert.match(card1, /Badges: 2 of 3, Untouched guardian, Chain 25\./);
  assert.match(map.split(/<li class="depth-stop depth-node[^"]*"[^>]*>/)[2], /Badges: 0 of 3\./);
  assert(!card5.includes('lvl-badges'), 'a locked level shows no slots');
  assert(!map.includes('shiny'));
});

test('Bloom Master: a teaser from level 4, counts from level 10, and the crown once every star, badge and gold ribbon is won', () => {
  const M = Depths.master;
  assert.deepEqual(M({}, {}, {}).max, 70);
  let app = boot(player({}, 3)); app.frame();
  assert.equal(app.$('master-card').hidden, true, 'hidden before level 4 is cleared');
  app = boot(player({}, 4)); app.frame();
  assert.equal(app.$('master-card').hidden, false); assert.equal(app.$('master-sub').textContent, 'Clear Level 10 to begin.');
  assert.equal(app.$('master-crown').hidden, true);
  const all = cleared(10), badges = Object.fromEntries(Depths.levels.map(l => [l.id, ['guardian', 'chain', 'climb']]));
  const gold = Object.fromEntries(Depths.levels.map(l => [l.id, { wins: 1, bestTime: 10, ribbon: 'gold' }]));
  const store = fakeStore({ owned: true });
  app = boot(player({ depths: all, badges, hall: { ...gold, 10: { wins: 1, bestTime: 10, ribbon: 'silver' } } }), { store }); app.frame();
  assert.equal(app.$('master-sub').textContent, 'Every star, every badge and every gold ribbon.');
  assert.match(app.$('master-rows').innerHTML, /Stars: 30 of 30/); assert.match(app.$('master-rows').innerHTML, /Badges: 30 of 30/); assert.match(app.$('master-rows').innerHTML, /Gold ribbons: 9 of 10/);
  assert.equal(app.$('master-crown').hidden, true, 'one silver ribbon keeps the crown back');
  app = boot(player({ depths: all, badges, hall: gold }), { store }); app.frame();
  assert.equal(app.$('master-crown').hidden, false, 'the crown on the map'); assert.equal(app.$('master-sub').textContent, 'You are a Bloom Master!');
});

test('Level 10 cleared points on to badges and the Guardian Hall, not a dead end', () => {
  const app = boot(player({ run: { level: 10, wave: 10, lives: 3, score: 5000, from: 1, blooms: 120, chain: 2, gift: false } }, 9), { store: fakeStore({ owned: true }) });
  const game = resume(app); beatGuardian(app, game, 1);
  const line = app.$('result-message').textContent;
  assert.doesNotMatch(line, /You reached the Starseed Core/); assert.match(line, /badges/); assert.match(line, /Guardian Hall/);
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
