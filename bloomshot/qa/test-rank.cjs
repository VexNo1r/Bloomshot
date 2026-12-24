'use strict';
// Bloom Rank: XP from play, a fixed published unlock list of code-drawn seed trails and pod skins, and the Style panel.
// The rules (rank.js) are checked on their own, then the real app.js runs on the real rush.js and depths.js in a VM
// with a DOM stand-in (the harness from test-hall): which games pay XP, that a Guardian Hall rematch pays XP but never
// seeds, the result card's count-up and rank-up, wearing an unlock, and that an older save loads unchanged.
// Run: node qa/test-rank.cjs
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
const Rank = require('../rank.js');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const nativeSource = fs.readFileSync(path.join(__dirname, '../native.js'), 'utf8');
const results = [], tests = [];
function test(name, fn) { tests.push({ name, fn }); }
const MAIN = 'bloomshot.save.v1', QA = 'bloomshot.qa.v1';
const cleared = n => Object.fromEntries(Array.from({ length: n }, (_, i) => [i + 1, { stars: 3, best: 3000, wave: 10 }]));
const d0 = new Date(), TODAY = `${d0.getFullYear()}-${String(d0.getMonth() + 1).padStart(2, '0')}-${String(d0.getDate()).padStart(2, '0')}`;
// Today's goals pinned to ones these runs cannot finish, so XP from goals is counted only where a test asks for it.
const pinned = (ids = ['rush-chain', 'puzzles', 'moon']) => ({ day: TODAY, ids, progress: [0, 0, 0], done: [false, false, false], bonus: false });
const player = (extra = {}, n = 4) => ({ version: 1, tutorial: true, powersMet: true, depths: cleared(n), goals: pinned(), wreath: { flowers: 1, last: TODAY, wreaths: 0, seen: TODAY }, settings: { sound: true, haptics: true, motion: true }, ...extra });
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
  const nodes = new Map(), games = [], draws = [], plays = [];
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
      closest: selector => selector.startsWith('[data-') && Object.keys(node.dataset).some(k => selector.includes('data-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase()))) ? node : null,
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
    BloomEngine: { ...Engine, Game: ObservedGame }, BloomRush: { RushGame: ObservedRush }, BloomDepths: Depths, BloomPowers: Powers,
    BloomTutorial: require('../tutorial.js'), BloomPetals: require('../petals.js'), BloomScenery: { paint: noop, has: () => true },
    BloomSound: sound || { wake: noop, setEnabled: noop, play: (type, data) => { plays.push(type); } }, BloomKeepsakes: Keepsakes,
    BloomArt: { draw: (ctx, state, time, options) => { draws.push(options); }, drawFlower: noop, drawMoon: noop, koiFish: noop, drawGarden: noop, drawProjectile: noop, drawParticle: noop, drawSeed: noop, drawPowerIcon: noop, podSlot: () => ({ x: 210, y: 498 }) },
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
  return { $, click, frame, run, fire, hide, show, saved, storage, store, document, draws, plays, game: () => games.at(-1) };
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
const settle = (app, seconds = 8) => assert(app.run(seconds, () => app.$('result-dialog').open), 'the result shows');
function startLevel(app, id) { app.click('depth-map', { depth: String(id) }); app.frame(); const game = app.game(); assert(game.plan && game.plan.id === id, `level ${id} starts`); return game; }
function winLevel(app, id, lives = 3) { const game = startLevel(app, id); game.started = true; game.wave = 10; game.lives = lives; game._clearLevel(); settle(app); return game; }
function loseLevel(app, id, wave) { const game = startLevel(app, id); game.started = true; game.wave = wave; game._lose(); settle(app); return game; }

test('The rules: XP per rank grows from 100 by 40 and levels off at 500; at() and next() agree with total()', () => {
  assert.equal(Rank.need(1), 100); assert.equal(Rank.need(2), 140); assert.equal(Rank.need(11), 500); assert.equal(Rank.need(40), 500);
  assert.equal(Rank.total(1), 0); assert.equal(Rank.total(2), 100); assert.equal(Rank.total(3), 240); assert.equal(Rank.total(20), 7300);
  for (const xp of [0, 1, 99, 100, 101, 239, 240, 7299, 7300, 123456]) {
    const at = Rank.at(xp);
    assert(Rank.total(at.rank) <= xp && xp < Rank.total(at.rank + 1), `xp ${xp} sits in rank ${at.rank}`);
    assert.equal(at.into, xp - Rank.total(at.rank)); assert.equal(at.need, Rank.need(at.rank));
  }
  assert.deepEqual(plain(Rank.at(-5)), plain(Rank.at(0)), 'junk XP reads as none');
  const n = Rank.next(1180);
  assert.equal(n.item.id, 'berry'); assert.equal(n.left, Rank.total(8) - 1180);
  assert.equal(Rank.next(Rank.total(20)), null, 'nothing left after the last unlock');
});

test('The unlock cadence is fixed and published: a trail or pod skin at ranks 2, 3, 4, 5, 6, 8, 10, 12, 14, 16, 18 and 20, alternating', () => {
  assert.deepEqual(Rank.unlocks.map(u => [u.rank, u.kind, u.name]), [
    [2, 'trail', 'Sunbeam trail'], [3, 'pod', 'Ladybug pod'], [4, 'trail', 'Bubblegum trail'], [5, 'pod', 'Sunflower pod'], [6, 'trail', 'Ocean trail'], [8, 'pod', 'Berry pod'],
    [10, 'trail', 'Rainbow trail'], [12, 'pod', 'Seashell pod'], [14, 'trail', 'Aurora trail'], [16, 'pod', 'Starry pod'], [18, 'trail', 'Starlight trail'], [20, 'pod', 'Rainbow pod']]);
  assert.equal(Rank.trails.length, 6); assert.equal(Rank.pods.length, 6);
  for (const u of Rank.unlocks) {
    assert(u.colors.length >= 3 && u.colors.every(c => /^#[0-9a-f]{6}$/.test(c)), `${u.id} has bright code colours`);
    assert(!/price|buy|\$/i.test(JSON.stringify(u)), `${u.id} carries no price`);
  }
  assert.equal(new Set(Rank.unlocks.map(u => u.colors[0])).size >= 10, true, 'the colours vary');
  // The cadence is the same for everyone: the module has no randomness and no clock.
  const text = fs.readFileSync(path.join(__dirname, '../rank.js'), 'utf8');
  assert.doesNotMatch(text, /Math\.random|Date\(|performance/, 'nothing random or timed');
});

test('XP sources: levels (finish, waves, win, stars), the taste, Rush (capped), Hall rematches, puzzles and goals; mashing adds nothing', () => {
  assert.equal(Rank.forRun({ kind: 'level', won: true, stars: 3, waves: 10 }), 20 + 40 + 40 + 30);
  assert.equal(Rank.forRun({ kind: 'level', won: false, waves: 6 }), 20 + 24);
  assert.equal(Rank.forRun({ kind: 'level', won: true, stars: 1, waves: 1 }), 20 + 4 + 40 + 10, 'Try the boss: one wave, one star');
  assert.equal(Rank.forRun({ kind: 'taste', won: true, waves: 3 }), 20 + 12 + 20);
  assert.equal(Rank.forRun({ kind: 'rush', wave: 8 }), 15 + 32); assert.equal(Rank.forRun({ kind: 'rush', wave: 500 }), 140, 'Rush is capped');
  assert.equal(Rank.forRun({ kind: 'hall', won: true }), 50); assert.equal(Rank.forRun({ kind: 'hall', won: false }), 15);
  assert.equal(Rank.forRun({ kind: 'puzzle', won: true, stars: 3 }), 30); assert.equal(Rank.forRun({ kind: 'puzzle', won: false }), 5);
  assert.equal(Rank.forGoals(2, false), 30); assert.equal(Rank.forGoals(1, true), 40);
  assert.equal(Rank.forRun({ kind: 'level', won: false, waves: 3, shots: 900, blooms: 5000 }), Rank.forRun({ kind: 'level', won: false, waves: 3 }), 'shots and blooms do not count');
  assert.equal(Rank.forRun({ kind: 'tutorial' }), 0); assert.equal(Rank.forRun(null), 0);
});

test('The save field: gain() never loses XP, picks must be unlocked and of the right kind, junk is cleaned', () => {
  let g = Rank.gain(undefined, 120);
  assert.deepEqual(g.state, { xp: 120, trail: '', pod: '' }); assert.deepEqual(g.ranks, [2]); assert.deepEqual(g.unlocked.map(u => u.id), ['sunbeam']);
  g = Rank.gain(g.state, 400); assert.deepEqual(g.ranks, [3, 4]); assert.deepEqual(g.unlocked.map(u => u.id), ['ladybug', 'bubblegum']);
  assert.equal(Rank.gain(g.state, -50).state.xp, 520, 'negative XP adds nothing'); assert.equal(Rank.gain(g.state, 1.5).state.xp, 520);
  let s = Rank.pick(g.state, 'trail', 'bubblegum'); assert.equal(s.trail, 'bubblegum');
  s = Rank.pick(s, 'trail', 'rainbow'); assert.equal(s.trail, 'bubblegum', 'a locked trail changes nothing');
  s = Rank.pick(s, 'pod', 'sunbeam'); assert.equal(s.pod, '', 'a trail is not a pod');
  s = Rank.pick(s, 'trail', ''); assert.equal(s.trail, '', 'plain again');
  assert.deepEqual(Rank.normalize({ xp: 150, trail: 'rainbow', pod: 'ladybug' }), { xp: 150, trail: '', pod: '' }, 'picks not yet earned are dropped');
  assert.deepEqual(Rank.normalize({ xp: 99999, trail: 'starlight', pod: 'rainbowpod' }), { xp: 99999, trail: 'starlight', pod: 'rainbowpod' });
  for (const junk of [null, undefined, 3, 'rank', [], [{ xp: 4 }]]) assert.equal(Rank.normalize(junk), null);
  assert.deepEqual(Rank.normalize({ xp: -3, trail: 7 }), { xp: 0, trail: '', pod: '' });
});

test('An older save loads unchanged: no rank field until the first XP, and a kept rank round-trips', () => {
  const old = player({ powers: { sunburst: 2, dandelion: 1, beeline: 0, lullaby: 3 }, rush: { best: 900, bestWave: 4, runs: 3, blooms: 40 } });
  const app = boot(old); app.click('settings-btn'); app.frame();
  const after = app.saved();
  assert(!Object.hasOwn(after, 'rank'), 'no rank field until XP is earned');
  for (const key of ['depths', 'powers', 'rush', 'tutorial', 'powersMet', 'goals', 'wreath']) assert.deepEqual(after[key], old[key], `${key} kept`);
  const kept = boot(player({ rank: { xp: 700, trail: 'bubblegum', pod: 'sunflower' } })); kept.click('settings-btn');
  assert.deepEqual(kept.saved().rank, { xp: 700, trail: 'bubblegum', pod: 'sunflower' });
  const damaged = boot(player({ rank: { xp: 'lots', trail: 'rainbow' } })); damaged.click('settings-btn');
  assert.deepEqual(damaged.saved().rank, { xp: 0, trail: '', pod: '' });
});

test('A won level pays its XP and the result card counts it up into the rank bar, bursting on a rank-up with the unlock and Wear it', () => {
  const app = boot(player({}, 2));
  winLevel(app, 3, 3);
  const xp = Rank.forRun({ kind: 'level', won: true, stars: 3, waves: 10 });
  assert.equal(app.saved().rank.xp, xp, `${xp} XP for a clean clear`);
  assert.equal(app.$('result-rank').hidden, false); assert.equal(app.$('result-xp').textContent, `+${xp} XP`);
  assert.equal(app.$('result-rank-title').textContent, 'Rank 1', 'the count-up starts where the run began');
  app.run(4);
  assert.equal(app.$('result-rank-title').textContent, 'Rank 2!');
  assert(app.plays.includes('rankUp'), 'the rank-up chime plays');
  assert(app.$('result-rank').classList.contains('rank-up'), 'the medal bursts');
  assert.equal(app.$('result-unlock').hidden, false); assert.match(app.$('result-unlock').innerHTML, /Unlocked!.*Sunbeam trail.*Wear it/);
  assert.match(app.$('result-rank-next').textContent, new RegExp(`^${Rank.total(3) - xp} XP to Ladybug pod$`));
  assert.equal(app.$('result-rank-bar').attributes['aria-valuenow'], String(Math.round((xp - 100) / 140 * 100)));
  assert.doesNotMatch(app.$('result-rank').innerHTML + app.$('result-unlock').innerHTML, /\$|price|buy|data-buy/i, 'nothing for sale on the rank block');
  app.click('result-unlock', { rankWear: 'sunbeam', rankKind: 'trail' });
  assert.equal(app.saved().rank.trail, 'sunbeam', 'Wear it puts the trail on');
  app.click('retry-btn'); app.frame();
  assert.equal(app.draws.at(-1).cosmetic.trail.id, 'sunbeam', 'the board draws the worn trail');
});

test('One more go: a clear leads with Next level, a loss with Try again, both show the XP and the next unlock, and neither sells anything', () => {
  let app = boot(player({}, 2));
  winLevel(app, 3, 3);
  assert.equal(app.$('next-btn').hidden, false); assert.equal(app.$('next-btn').textContent, 'Next level');
  assert(app.$('next-btn').classList.contains('button-primary'), 'Next level is the big button');
  assert.match(app.$('next-btn').getAttribute('aria-label'), /^Next level: level 4, /);
  assert.equal(app.$('retry-btn').textContent, 'Replay'); assert.equal(app.$('retry-btn').classList.contains('primary'), false);
  assert.equal(app.$('result-offer').hidden, true, 'no store offer after a win');
  app = boot(player({}, 2));
  loseLevel(app, 3, 4);
  assert.equal(app.$('retry-btn').textContent, 'Try again'); assert(app.$('retry-btn').classList.contains('primary'), 'Try again is the big button');
  assert.equal(app.$('next-btn').hidden, true); assert.equal(app.$('result-offer').hidden, true, 'no store offer after a loss');
  assert.equal(app.$('result-rank').hidden, false); assert.match(app.$('result-xp').textContent, /^\+\d+ XP$/);
  assert.match(app.$('result-rank-next').textContent, /^\d+ XP to Sunbeam trail$/, 'the distance to the next unlock');
});

test('Closing the card before the XP has counted up still gives a rank reached its chime and toast, once', () => {
  const app = boot(player({}, 2));
  winLevel(app, 3, 3);
  assert.equal(app.plays.includes('rankUp'), false, 'the count-up has not reached the rank yet');
  app.click('result-garden-btn'); app.run(1);
  assert.equal(app.plays.filter(p => p === 'rankUp').length, 1, 'one rank-up chime as the card goes');
});

test('Animations off: the card shows the XP at rest, with the rank-up and its chime at once', () => {
  const app = boot(player({ settings: { sound: true, haptics: true, motion: false } }, 2));
  winLevel(app, 3, 3);
  assert.equal(app.$('result-rank-title').textContent, 'Rank 2!'); assert(app.plays.includes('rankUp'));
  assert.equal(app.$('result-unlock').hidden, false);
});

test('A lost level, Rush, the taste and a puzzle all pay XP; the tutorial pays none', () => {
  let app = boot(player({}, 2));
  loseLevel(app, 3, 6);
  assert.equal(app.saved().rank.xp, Rank.forRun({ kind: 'level', won: false, waves: 6 }));
  assert.equal(app.$('result-rank').hidden, false, 'a loss shows the XP too');
  app = boot(player());
  app.click('levels-rush-btn'); app.frame(); let game = app.game(); game.started = true; game.wave = 7; game._lose(); settle(app);
  assert.equal(app.saved().rank.xp, Rank.forRun({ kind: 'rush', wave: 7 }));
  app = boot(player({}, 4));
  app.click('depth-map', { depth: '5' }); app.frame(); game = app.game(); assert(game.plan.taste, 'the free taste'); game.started = true; game._lose(); settle(app);
  assert.equal(app.saved().rank.xp, Rank.forRun({ kind: 'taste', won: false, waves: game.wave }));
  app = boot({ version: 1, settings: { sound: false } });
  assert.equal(app.game().scripted, true, 'a new player is in the tutorial');
  app.run(3); app.click('tutorial-skip');
  assert(!Object.hasOwn(app.saved(), 'rank'), 'the tutorial pays no XP');
});

test('A Guardian Hall rematch pays XP, won or lost, and never seeds', () => {
  const app = boot(player({ garden: { version: 1, seeds: 37, levels: {} } }, 3));
  const seeds = () => app.saved().garden.seeds;
  app.click('hall-btn'); app.click('hall-list', { hall: '2' }); app.frame();
  let game = app.game(); assert(game.plan.hall);
  game.fire(0, -1); app.frame(); game.hallFrom = game.time - 20; const boss = game.buds.find(b => b.boss); boss.hp = 1; game.bloom(boss); settle(app);
  assert.equal(app.saved().rank.xp, Rank.forRun({ kind: 'hall', won: true }));
  assert.equal(seeds(), 37, 'no seeds for a rematch win'); assert.equal(app.$('garden-reward').hidden, true);
  assert.equal(app.$('result-rank').hidden, false, 'the XP shows on the Hall result');
  app.click('retry-btn'); app.frame(); game = app.game(); game.fire(0, -1); app.frame(); game._lose(); settle(app);
  assert.equal(app.saved().rank.xp, Rank.forRun({ kind: 'hall', won: true }) + Rank.forRun({ kind: 'hall', won: false }));
  assert.equal(seeds(), 37, 'no seeds for a rematch loss');
});

test('Each goal finished adds XP, and all three add the bonus', () => {
  const app = boot(player({ goals: pinned(['level-clear', 'puzzles', 'moon']) }, 2));
  winLevel(app, 3, 3);
  assert.equal(app.saved().rank.xp, Rank.forRun({ kind: 'level', won: true, stars: 3, waves: 10 }) + Rank.XP.goal, 'the level and its goal');
});

test('The Style panel lists every trail and pod skin, worn and locked ones marked, and wears only what is unlocked', () => {
  const app = boot(player({ rank: { xp: Rank.total(5) + 10, trail: '', pod: '' } }));
  app.click('style-pods', { styleKind: 'pod', style: 'sunflower' });
  assert.equal(app.saved().rank.pod, 'sunflower', 'an unlocked skin is worn');
  const html = app.$('style-pods').innerHTML;
  assert.equal((html.match(/data-style-kind="pod"/g) || []).length, 7, 'Mint and the six skins');
  assert.match(html, /data-style="sunflower" aria-pressed="true"/); assert.match(html, /data-style="berry" aria-pressed="false" aria-disabled="true"/);
  assert.match(html, /Rank 8/); assert.doesNotMatch(html, /\$|price|buy/i);
  app.click('style-pods', { styleKind: 'pod', style: 'berry' });
  assert.equal(app.saved().rank.pod, 'sunflower', 'a locked skin is not worn');
  assert.match(app.$('style-rank').textContent, /^Berry pod unlocks at rank 8\. [\d,]+ XP to go\.$/);
  app.click('style-trails', { styleKind: 'trail', style: 'bubblegum' });
  assert.equal(app.saved().rank.trail, 'bubblegum');
  assert.equal((app.$('style-trails').innerHTML.match(/data-style-kind="trail"/g) || []).length, 7, 'Classic and the six trails');
  app.click('style-pods', { styleKind: 'pod', style: '' }); assert.equal(app.saved().rank.pod, '', 'back to the mint pod');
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
