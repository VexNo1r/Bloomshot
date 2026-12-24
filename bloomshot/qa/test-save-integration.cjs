'use strict';
const Rank = require('../rank.js');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Garden = require('../garden.js');
const Goals = require('../goals.js');
// Daily goals change with the date and pay their own seeds, so most tests keep them quiet; goal tests opt in.
// The bloom wreath pays a flower's seeds on the first finished run of a day, so it stays quiet with them
// (qa/test-streak.cjs checks it).
const QuietGoals = { ...Goals, record: (state, date) => ({ state: Goals.normalize(state, date), done: [], bonus: false }),
  wreath: { ...Goals.wreath, mark: raw => ({ state: Goals.wreath.normalize(raw), added: false, day: 0, complete: false }) } };
const Levels = require('../levels.js');
const Moon = require('../moon.js');
const Koi = require('../koi.js');
const Keepsakes = require('../keepsakes.js');
const Engine = require('../engine.js');
const Rush = require('../rush.js');
const Depths = require('../depths.js');
const Powers = require('../powers.js');
const source = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const results = [];
function test(name, fn) {
  try { fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
// Flows that wait on the store or the share sheet run one after another once the synchronous tests are done.
const later = [];
function testAsync(name, fn) { later.push({ name, fn }); }
const settled = () => new Promise(resolve => setTimeout(resolve, 0));
const clone = value => JSON.parse(JSON.stringify(value));
function legacySave() {
  return { version: 1, progress: { 1: { best: 1234, stars: 3, attempts: 2 }, 2: { best: 5678, stars: 2, attempts: 5 } },
    daily: { 'daily-2026-10-01': { best: 1350, stars: 2, attempts: 1 } },
    rush: { best: 2100, bestWave: 3, runs: 5, blooms: 25 }, lastLevel: 2,
    settings: { sound: false, haptics: false, motion: false } };
}
// Future worlds still open as visual previews; one is added here so that path stays covered.
const FUTURE = { id: 'orchard', name: 'Night Orchard', tagline: 'Soon.', description: 'A future garden.', price: null, theme: 'moon', available: false, mechanic: 'Planned.' };
const BUNDLE = 'bloomshot.bundle.complete1';
// Mirrors store.js: a product grants one or more entitlements; owned means all of them, partial means some.
// Powerups are consumables: the store hands each purchase to the game's grant handler, then reports it, in the
// real store's shape: `items` lists [{ power, count }]; `power` is set only for one kind, and `count` is the total.
function fakeStore({ owned = [], live = false, available = false, price = '$4.99', stylePrice = '$1.99', bundlePrice = '$6.99', levelsPrice = '$2.99', amounts = [4.99, 1.99, 6.99, 2.99], currency = 'USD', mode = 'native', powers = false, powerPrice = '$0.29' } = {}) {
  const have = new Set(owned), listeners = [], purchases = [];
  let grant = null, serial = 0;
  const consumables = powers ? [...Powers.list.map(p => ({ id: p.product, entitlements: [], kind: 'power', consumable: true, power: p.id, count: 1, price: powerPrice, amount: .25, currency })),
    ...Powers.packs.map(p => ({ id: p.product, entitlements: [], kind: 'power', consumable: true, power: p.single, count: Object.values(p.contents).reduce((n, c) => n + c, 0), items: Object.entries(p.contents).map(([power, count]) => ({ power, count })), price: p.single ? '$0.49' : '$1.00', amount: p.single ? .49 : 1, currency }))] : [];
  const catalog = [...consumables, { id: Koi.product, entitlements: [Koi.entitlement], kind: 'world', price, amount: amounts[0], currency },
    { id: Keepsakes.product, entitlements: [Keepsakes.entitlement], kind: 'style', price: stylePrice, amount: amounts[1], currency },
    { id: BUNDLE, entitlements: [Depths.entitlement, Koi.entitlement, Keepsakes.entitlement], kind: 'bundle', price: bundlePrice, amount: amounts[2], currency },
    { id: Depths.product, entitlements: [Depths.entitlement], kind: 'levels', price: levelsPrice, amount: amounts[3], currency }];
  const handOver = (item, transaction) => grant({ productId: item.id, power: item.power, count: item.count, items: item.items || [{ power: item.power, count: item.count }], transaction });
  const held = item => item.entitlements.filter(e => have.has(e)).length;
  return { mode, busy: false, purchases, isLive: () => live, owns: id => have.has(id), revoke: id => have.delete(id),
    products: () => catalog.map(item => ({ ...item, entitlement: item.entitlements[0], available, owned: !item.consumable && held(item) === item.entitlements.length, partial: held(item) > 0 && held(item) < item.entitlements.length })),
    onConsumable: fn => { grant = fn; },
    // The store handing a purchase over again, as after a crash before it was finished.
    replay: (id, transaction) => handOver(catalog.find(entry => entry.id === id), transaction),
    purchase: id => {
      purchases.push(id); const item = catalog.find(entry => entry.id === id);
      if (item.consumable) { const transaction = `T${++serial}`; const kept = handOver(item, transaction); return Promise.resolve({ ok: kept, consumable: true, power: item.power, count: item.count, transaction }); }
      if (held(item) > 0) return Promise.resolve({ ok: false, reason: 'partly-owned' });
      item.entitlements.forEach(e => have.add(e)); listeners.forEach(fn => fn({ type: 'entitlements' })); return Promise.resolve({ ok: true, entitlements: item.entitlements });
    },
    subscribe: fn => { listeners.push(fn); } };
}
// A clock fixed at one local moment, so the daily garden and its week are known in advance.
function fixedDate(moment) {
  return class extends Date { constructor(...args) { if (args.length) super(...args); else super(moment); } static now() { return new Date(moment).getTime(); } };
}
function boot(raw, { storageFails = false, storageDrops = false, search = '', otherSave, store, native, nativeFactory, today, goals = false } = {}) {
  const key = search.includes('qa') || search.includes('alllevels') && !native?.isNative ? 'bloomshot.qa.v1' : 'bloomshot.save.v1';
  const storage = new Map();
  // Goal tests were written against the first nine goals. A save holding today's goals from before the pool grew (no
  // ids) keeps that day's old pick, so each goal test starts from one (qa/test-goals.cjs covers the bigger pool).
  if (goals && today && raw && typeof raw === 'object' && raw.goals === undefined) raw = { ...raw, goals: { day: today.slice(0, 10), progress: [0, 0, 0], done: [false, false, false], bonus: false } };
  if (raw !== undefined) storage.set(key, JSON.stringify(raw));
  if (otherSave) storage.set(key === 'bloomshot.qa.v1' ? 'bloomshot.save.v1' : 'bloomshot.qa.v1', JSON.stringify(otherSave));
  const writes = [], reloads = [], nodes = new Map(), games = [], meadowDraws = [], boardDraws = [];
  let nextFrame, now = 0, uuid = 0;
  const noop = () => {};
  const brush = new Proxy({ globalAlpha: 1, createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }) }, { get: (target, name) => name in target ? target[name] : noop });
  function element(id = '') {
    const handlers = new Map(), childrenBySelector = new Map(), classes = new Set();
    const node = { id, dataset: {}, children: [], style: { setProperty: noop }, attributes: {}, nextElementSibling: { textContent: '' },
      hidden: false, disabled: false, open: false, checked: false, textContent: '', width: 0, height: 0, scrolled: 0, scrollIntoView: () => { node.scrolled++; },
      classList: { add: (...names) => names.forEach(n => classes.add(n)), remove: (...names) => names.forEach(n => classes.delete(n)),
        toggle: (name, force) => { const active = force === undefined ? !classes.has(name) : force; active ? classes.add(name) : classes.delete(name); return active; }, contains: name => classes.has(name) },
      setAttribute: (name, value) => { node.attributes[name] = value; }, getAttribute: name => node.attributes[name],
      removeAttribute: name => { delete node.attributes[name]; },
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
  // Page and window listeners are kept, so a test can hide the page (a call, the home button) or fire a window event.
  const listeners = { document: new Map(), window: new Map() };
  const listen = map => (name, fn) => { if (!map.has(name)) map.set(name, []); map.get(name).push(fn); };
  const fire = (target, name) => { for (const fn of listeners[target].get(name) || []) fn({ type: name }); };
  const document = { getElementById: $, createElement: () => element(), body: element('body'), hidden: false, addEventListener: listen(listeners.document) };
  class ObservedGame extends Engine.Game { constructor(level) { super(level); games.push(this); } }
  class ObservedRush extends Rush.RushGame { constructor(options) { super(options); games.push(this); } }
  const context = vm.createContext({ console, structuredClone, URLSearchParams, Date: today ? fixedDate(today) : Date, Math, Map, Set,
    document, location: { search, reload: () => { reloads.push(true); } }, navigator: {}, crypto: { randomUUID: () => 'test-run-' + (++uuid) },
    localStorage: { getItem: name => storage.get(name) || null, setItem: (name, value) => {
      if (storageFails) throw new Error('Storage blocked'); if (storageDrops) return;
      storage.set(name, value); writes.push({ key: name, value });
    } },
    performance: { now: () => now }, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false, addEventListener: noop }),
    requestAnimationFrame: fn => { nextFrame = fn; }, setTimeout: () => 1, clearTimeout: noop,
    BloomLevels: { ...Levels, worlds: [...Levels.worlds, FUTURE] }, BloomMoon: Moon, BloomKoi: Koi, BloomGarden: Garden, BloomRank: require('../rank.js'), BloomGoals: goals ? { ...Goals, wreath: QuietGoals.wreath } : QuietGoals, ...(store ? { BloomStore: store } : {}), ...(native ? { BloomNative: native } : {}), BloomEngine: { ...Engine, Game: ObservedGame }, BloomRush: { RushGame: ObservedRush }, BloomDepths: Depths, BloomPowers: Powers, BloomTutorial: require('../tutorial.js'), BloomPetals: require('../petals.js'), BloomScenery: { paint: noop, has: () => true },
    BloomSound: { wake: noop, play: noop, setEnabled: noop }, BloomKeepsakes: Keepsakes,
    BloomArt: { draw: (ctx, state, time, options) => boardDraws.push(options.keepsake ? options.keepsake.id : 'meadow'), drawFlower: noop, drawMoon: noop, koiFish: noop,
      drawGarden: noop, drawProjectile: noop, drawParticle: noop, drawSeed: noop, drawPowerIcon: noop, podSlot: i => ({ x: 240 + 22 * i, y: 513 }) },
    BloomMeadow: { plots: Garden.plots.map((p, i) => ({ id: p.id, x: 65 + i * 50, y: 150, labelY: 180, accent: p.color })),
      decor: Garden.decor.map((d, i) => ({ id: d.id, x: 40 + i * 60, y: 200, accent: '#ffffff', icon: [40 + i * 60, 190, 40] })),
      friends: Garden.decor.map((d, i) => ({ id: d.friend.id, decorId: d.id, x: 40 + i * 60, y: 180 })), reactSeconds: 1.1,
      drawDecorIcon: noop, drawFriendIcon: noop, drawHedgeIcon: noop, drawHedges: noop, hedgeSpots: Garden.hedges.map((h, i) => ({ id: h.id, x: 40 + i * 45, y: 150, s: 1 })), draw: (ctx, options) => meadowDraws.push(clone(options)) }
  });
  context.window = context; context.addEventListener = listen(listeners.window);
  if (nativeFactory) context.BloomNative = nativeFactory(context.localStorage, context);
  vm.runInContext(source, context, { filename: 'app.js' });
  function frame(milliseconds = 17) { now += milliseconds; const fn = nextFrame; assert.equal(typeof fn, 'function'); fn(now); }
  function click(id, dataset) {
    const target = dataset ? Object.assign(element(), { dataset }) : $(id);
    $(id).emit('click', { target });
  }
  function preview() { click('worlds-btn'); click('worlds-grid', { world: 'orchard' }); click('world-preview-btn'); }
  function finishRush(blooms = 24, wave = 3) {
    const game = games.at(-1); assert.equal(game.mode, 'rush');
    // The game opens on the level map, so the endless board is brought up first when it is not showing.
    if (context.bloomshotState.route !== 'game') click('levels-rush-btn');
    // An engine completion fixture tests the app's event boundary, not the run's physics.
    game.totalBlooms = blooms; game.wave = wave; game.score = 3200; game._lose(); frame(); return game;
  }
  const hide = () => { document.hidden = true; fire('document', 'visibilitychange'); };
  const show = () => { document.hidden = false; fire('document', 'visibilitychange'); };
  return { $, click, frame, preview, finishRush, context, games, meadowDraws, boardDraws, writes, reloads, storage, hide, show, fire,
    saved: () => JSON.parse(storage.get(key)), key };
}

test('The privacy policy is readable without leaving the app or changing the save', () => {
  const app = boot(legacySave()); const before = app.saved();
  app.click('settings-btn'); assert.equal(app.$('settings-dialog').open, true);
  app.click('privacy-btn'); assert.equal(app.$('settings-dialog').open, false);
  assert.equal(app.$('privacy-dialog').open, true);
  app.click('close-privacy'); assert.equal(app.$('privacy-dialog').open, false);
  assert.equal(app.$('settings-dialog').open, true);
  assert.deepEqual(app.saved(), before);
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  assert.match(html, /src="privacy\.html" title="Bloomshot privacy policy"/);
  assert.match(fs.readFileSync(path.join(__dirname, '../sw.js'), 'utf8'), /'\.\/privacy\.html'/);
  const policy = fs.readFileSync(path.join(__dirname, '../privacy.html'), 'utf8');
  assert.equal(policy, require('../../.github/scripts/build-privacy.cjs').renderPolicy());
  assert.match(policy, /hello@harborlineleadrecovery\.com/);
});

test('How to play describes Meadow Rush as it really plays: faster, richer waves and a gift every other wave, with no big bloom', () => {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const help = html.slice(html.indexOf('<summary><span>Meadow Rush</span>'), html.indexOf('</details>', html.indexOf('<summary><span>Meadow Rush</span>')));
  assert(help.length > 100, 'the Meadow Rush help section');
  assert.doesNotMatch(help, /fifth wave|big bloom/i, 'endless Rush has no big bloom');
  assert.match(help, /Each wave falls a little faster and scores a little more, up to double\. A free gift floats down every other wave\./);
  // The rules the line describes: tempo from 1 to a cap of 2, faster falling, and a gift on even waves only, never a boss.
  const tempo = wave => { const g = new Rush.RushGame({ random: () => .5 }); g.wave = wave; return g.tempo; };
  assert.deepEqual([tempo(1), tempo(2), tempo(11), tempo(30)], [1, 1.1, 2, 2]);
  const gifts = [];
  for (let wave = 1; wave <= 10; wave++) { const g = new Rush.RushGame({ random: () => .5 }); g.wave = wave; g.bossWave = false; g._rollGift(); if (g.giftAt !== null) gifts.push(wave); }
  assert.deepEqual(gifts, [2, 4, 6, 8, 10]);
  const endless = new Rush.RushGame({ random: () => .5 });
  for (let wave = 1; wave <= 12; wave++) { endless.wave = wave; endless._loadWave?.(); assert(!endless.buds.some(b => b.boss), `no boss on endless wave ${wave}`); }
});
test('Startup migrates an old save once and preserves all existing progress and preferences', () => {
  const before = legacySave(); const app = boot(before); const after = app.saved();
  for (const field of ['progress', 'daily', 'rush', 'lastLevel']) assert.deepEqual(after[field], before[field]);
  assert.deepEqual(after.settings, { ...before.settings, graphics: 'maximum', frameRate: false }, 'only the two additive graphics defaults are introduced');
  assert.equal(after.garden.seeds, 4); assert.equal(after.garden.starterSeeds, 4);
  assert.equal(Garden.summary(after.garden).totalStages, 0); assert(app.writes.length >= 1);
  assert.deepEqual(boot(after).saved(), after);
});
test('Every rehaul field survives a reload together: badges, their seed receipts, the wreath, hedges, Rush milestones, boss losses and Hall ribbons', () => {
  const raw = legacySave();
  raw.depths = { 1: { stars: 3, best: 3000, wave: 10 }, 2: { stars: 1, best: 900, wave: 10 }, 3: { stars: 0, best: 400, wave: 7 } };
  raw.badges = { 1: ['guardian', 'chain'], 2: ['climb'] }; raw.bossLosses = { 3: 1 }; raw.hall = { 1: { wins: 1, bestTime: 22.5, ribbon: 'silver' } };
  raw.wreath = { flowers: 2, last: '2026-10-12', wreaths: 1, seen: '2026-10-12' };
  const app = boot(raw), first = app.saved();
  first.garden = { ...first.garden, badgePaid: ['1-chain', '1-guardian', '2-climb'], hedges: ['bunny'], rushMilestones: [10, 20] };
  const after = boot(first).saved();
  assert.deepEqual(after.badges, raw.badges); assert.deepEqual(after.bossLosses, raw.bossLosses); assert.deepEqual(after.hall, raw.hall);
  assert.deepEqual(after.wreath, Goals.wreath.normalize(raw.wreath)); assert.equal(after.wreath.flowers, 2);
  assert.deepEqual(after.garden.badgePaid, ['1-chain', '1-guardian', '2-climb']); assert.deepEqual(after.garden.hedges, ['bunny']); assert.deepEqual(after.garden.rushMilestones, [10, 20]);
  assert.deepEqual(boot(after).saved(), after, 'and a second reload changes nothing');
  // An older save gains none of the absent-until-earned fields.
  const old = boot(legacySave()).saved();
  for (const field of ['badges', 'wreath', 'hall']) assert.equal(old[field], undefined, field);
  assert.equal(old.garden.badgePaid, undefined);
});
test('Music has its own switch: an old save shows it on, turning it off is saved and survives a reload, and older settings stay the same', () => {
  const before = legacySave(); const app = boot(before);
  assert.equal(app.$('toggle-music').checked, true, 'an old save, with no music setting, shows Music on');
  const settingsOnLoad = { ...before.settings, graphics: 'maximum', frameRate: false };
  assert.deepEqual(app.saved().settings, settingsOnLoad, 'graphics defaults are added, while Music remains implicit until used');
  const music = []; app.context.BloomSound.setMusic = on => music.push(on);
  app.$('toggle-music').checked = false; app.$('toggle-music').emit('change');
  const saved = app.saved();
  assert.equal(saved.settings.music, false);
  assert.deepEqual({ ...saved.settings, music: undefined }, { ...settingsOnLoad, music: undefined }, 'the other settings are untouched');
  assert.deepEqual(music, [false]);
  const reloaded = boot(saved);
  assert.equal(reloaded.$('toggle-music').checked, false, 'off survives a reload'); assert.deepEqual(reloaded.saved().settings, saved.settings);
  // The soundtrack plays only with both Sound and Music on.
  const both = boot({ ...legacySave(), settings: { sound: true, haptics: false, motion: false } }), calls = [];
  both.context.BloomSound.setMusic = on => calls.push(on);
  both.$('toggle-music').checked = false; both.$('toggle-music').emit('change');
  both.$('toggle-music').checked = true; both.$('toggle-music').emit('change');
  both.$('toggle-sound').checked = false; both.$('toggle-sound').emit('change');
  assert.deepEqual(calls, [false, true, false]); assert.equal(both.saved().settings.music, true);
  // The soundtrack hears the board: home in the menus and endless Rush, a level's own groove in that level.
  const states = []; both.context.BloomSound.music = { frame: state => states.push(state) };
  both.frame(); assert.equal(states.at(-1).route, 'home'); assert.equal(states.at(-1).groove, 'home');
  both.click('levels-rush-btn'); both.frame(200);
  assert.equal(states.at(-1).route, 'game'); assert.equal(states.at(-1).groove, 'home'); assert.equal(states.at(-1).threat >= 0, true);
  both.click('rush-btn'); both.click('home-levels'); both.frame(200); assert.equal(states.at(-1).route, 'levels'); assert.equal(states.at(-1).groove, 'home');
  both.click('depth-map', { depth: '1' }); both.frame(200);
  assert.equal(states.at(-1).route, 'game'); assert.equal(states.at(-1).groove, 'meadow');
  const count = states.length; both.frame(); assert.equal(states.length, count, 'about ten times a second, not every frame');
  for (const state of states) for (const key of ['heat', 'threat']) assert(Number.isFinite(state[key]));
});
test('Malformed individual daily entries cannot reset valid campaign, Rush, or planted meadow records', () => {
  const before = legacySave(); before.garden = Garden.plant(Garden.normalize(), 'moon').state;
  Object.assign(before.daily, { 'daily-2026-10-02': null, 'daily-2026-10-03': [], 'daily-2026-10-04': false,
    'daily-2026-10-05': 'bad', 'daily-2026-10-06': { best: 'bad', stars: 2 }, 'daily-2026-10-07': { best: 10, stars: 9 } });
  const after = boot(before).saved();
  for (const field of ['progress', 'rush', 'lastLevel', 'garden']) assert.deepEqual(after[field], before[field]);
  assert.deepEqual(after.settings, { ...before.settings, graphics: 'maximum', frameRate: false });
  assert.deepEqual(after.daily, { 'daily-2026-10-01': before.daily['daily-2026-10-01'] });
  assert.equal(after.garden.seeds, 0); assert.equal(after.garden.levels.moon, 1);
});
test('Actual selection and planting handlers persist exactly one stage, including a zero-balance reload', () => {
  const app = boot(legacySave()); app.click('garden-btn'); app.click('plot-markers', { plot: 'dawn' }); app.click('plant-btn');
  const after = app.saved(); assert.equal(after.garden.selectedId, 'dawn'); assert.equal(after.garden.levels.dawn, 1);
  assert.equal(after.garden.seeds, 0); assert.equal(after.garden.totalSeedsSpent, 4);
  app.click('plant-btn'); assert.deepEqual(app.saved(), after);
  const reloaded = boot(after); reloaded.click('garden-btn');
  assert.deepEqual(reloaded.saved().garden, after.garden); assert.equal(reloaded.$('plant-btn').disabled, true);
  assert.equal(reloaded.$('garden-seeds').textContent, '0');
});
test('Completed Rush rewards are saved before the result dialog and cannot repeat on dialog reopen', () => {
  const app = boot(legacySave()); app.finishRush();
  const completed = app.saved(); assert.equal(completed.garden.seeds, 12); assert.equal(completed.garden.totalSeedsEarned, 8);
  assert.equal(completed.rush.runs, 6); assert.equal(completed.garden.receipts.length, 1);
  assert.equal(app.$('result-dialog').open, false);
  for (let i = 0; i < 40; i++) app.frame();
  assert.equal(app.$('result-dialog').open, true); assert.equal(app.$('reward-seeds').textContent, '+8 seeds');
  app.click('grow-garden-btn'); app.click('rush-btn'); app.click('home-levels');
  assert.equal(app.context.bloomshotState.route, 'levels'); assert.equal(app.$('resume-btn').hidden, true, 'a finished run is not offered to resume');
  assert.deepEqual(app.saved(), completed);
});
test('Restarting an unfinished run does not grant rewards', () => {
  const app = boot(legacySave()); const before = app.saved();
  const game = app.games.at(-1); game.totalBlooms = 24; game.wave = 3;
  // Restart sits next to Split: the first tap on a run with progress only asks for a second one.
  app.click('restart-btn');
  assert.equal(app.games.length, 1, 'one tap does not wipe the run'); assert(app.$('restart-btn').classList.contains('armed'));
  assert.equal(app.$('restart-btn').attributes['aria-label'], 'Tap again to restart');
  assert.equal(app.context.document.body.dataset.restart, 'armed', 'the hint line steps back while the tip shows');
  app.click('restart-btn');
  assert.equal(app.context.document.body.dataset.restart, '', 'and comes back');
  // The restarted board is the first one played, so it shows the powerups tip once; nothing else changes.
  assert.equal(app.games.length, 2); assert.deepEqual({ ...app.saved(), powersMet: false }, before);
  assert.equal(app.$('restart-btn').classList.contains('armed'), false);
});
test('Starting an endless run over keeps a new best score and wave, and still pays nothing', () => {
  const app = boot(legacySave()); const before = app.saved();
  const game = app.games.at(-1); game.started = true; game.score = 5000; game.wave = 4;
  app.click('restart-btn'); app.click('restart-btn');
  assert.equal(app.games.length, 2);
  const after = app.saved();
  assert.equal(after.rush.best, 5000); assert.equal(after.rush.bestWave, 4);
  assert.equal(after.rush.runs, before.rush.runs, 'an abandoned run is not counted'); assert.deepEqual(after.garden, before.garden, 'and earns no seeds');
});
test('Visual previews grant no progress and restore the original in-progress run ID for its reward', () => {
  const app = boot(legacySave()); const original = app.games.at(-1); const before = app.saved();
  app.preview(); assert.equal(app.context.bloomshotState.preview, true);
  const previewGame = app.games.at(-1); previewGame.win(); app.frame();
  assert.deepEqual(app.saved(), before);
  app.click('worlds-btn'); app.click('rush-btn'); app.click('home-levels');
  assert.equal(app.context.bloomshotState.preview, false); assert.equal(app.context.bloomshotState.mode, 'rush');
  const count = app.games.length; app.click('levels-rush-btn'); assert.equal(app.games.length, count, 'the waiting run is picked up, not replaced');
  original.totalBlooms = 24; original.wave = 3; original._lose(); app.frame();
  assert.equal(app.saved().garden.totalSeedsEarned, 8);
  assert.deepEqual(app.saved().garden.receipts, ['test-run-1']);
});
test('Visual preview restoration never regrants an already-earned result', () => {
  const app = boot(legacySave()); app.finishRush(); app.click('garden-btn'); const earned = app.saved();
  app.preview(); app.click('worlds-btn'); app.click('rush-btn'); app.click('home-levels');
  assert.equal(app.context.bloomshotState.preview, false); assert.equal(app.context.bloomshotState.route, 'levels');
  for (let i = 0; i < 40; i++) app.frame();
  assert.deepEqual(app.saved(), earned);
});
test('Campaign integration supplies pre-mutation stars so only new stars earn seeds', () => {
  const app = boot(legacySave()); app.click('garden-btn'); app.click('level-grid', { level: '2' });
  app.games.at(-1).win(); app.frame();
  const saved = app.saved(); assert.equal(saved.progress[2].stars, 3); assert.equal(saved.garden.totalSeedsEarned, 2);
  assert.equal(saved.garden.campaignBest[2], 3); assert.equal(saved.garden.seeds, 6);
  app.click('retry-btn'); app.games.at(-1).win(); app.frame();
  assert.equal(app.saved().garden.seeds, 6); assert.equal(app.saved().garden.totalSeedsEarned, 2);
});
test('Reduced-motion planting draws the final saved growth and stops unnecessary meadow redraws', () => {
  const app = boot(legacySave()); app.click('garden-btn'); app.click('plant-btn'); app.frame();
  const draw = app.meadowDraws.at(-1); assert.equal(draw.motion, false); assert.equal(draw.state.levels.sunbell, 1);
  const frames = app.meadowDraws.length; app.frame(100); app.frame(100);
  assert.equal(app.meadowDraws.length, frames); assert.equal(app.saved().garden.levels.sunbell, 1);
});
test('QA and normal storage namespaces remain isolated', () => {
  const normal = legacySave(), qa = legacySave(); qa.rush.best = 9999;
  const app = boot(qa, { search: '?qa=1', otherSave: normal }); app.click('garden-btn'); app.click('plant-btn');
  assert.equal(app.saved().rush.best, 9999); assert.equal(app.saved().garden.seeds, 0);
  assert.deepEqual(JSON.parse(app.storage.get('bloomshot.save.v1')), normal);
  assert(app.writes.every(write => write.key === 'bloomshot.qa.v1'));
});
test('Unavailable device storage reports the limitation while keeping this visit playable', () => {
  const app = boot(legacySave(), { storageFails: true });
  assert.equal(app.context.bloomshotState.storageAvailable, false);
  app.click('garden-btn'); app.click('plant-btn');
  assert.equal(app.$('garden-seeds').textContent, '0'); assert.equal(app.$('meadow-canvas').dataset.stages, 1);
  assert.equal(app.saved().garden, undefined); assert.equal(app.writes.length, 0);
});
test('Moon trials use separate records, reward new stars, unlock the next trial, and keep Meadow progress', () => {
  const before = legacySave(), app = boot(before);
  app.click('worlds-btn'); app.click('worlds-grid', { world: 'moon' }); app.click('world-preview-btn');
  const game = app.games.at(-1); assert.equal(game.level.id, 'moon-1'); assert.equal(app.context.bloomshotState.preview, false);
  assert.equal(game.rules.ballsPerShot, 1); assert.equal(game.rules.guide, false);
  game.fire(0, -1); game.win(); app.frame();
  const after = app.saved(); assert.equal(after.moon['moon-1'].stars, 3); assert.equal(after.garden.moonBest['moon-1'], 3);
  assert.equal(after.garden.seeds, 16); assert.deepEqual(after.progress, before.progress); assert.deepEqual(after.daily, before.daily);
  app.click('next-btn'); assert.equal(app.games.at(-1).level.id, 'moon-2');
  const reloaded = boot(after); assert.deepEqual(reloaded.saved().moon, after.moon);
  reloaded.click('worlds-btn'); reloaded.click('worlds-grid', { world: 'moon' }); reloaded.click('world-preview-btn');
  assert.equal(reloaded.games.at(-1).level.id, 'moon-2');
});
test('Locked Moon buttons and malformed individual Moon records cannot grant or erase progress', () => {
  const before = legacySave(); before.moon = { 'moon-1': null, 'moon-2': { best: 100, stars: 7 }, 'moon-6': { best: 400, stars: 1, attempts: 1 } };
  const app = boot(before); const initial = app.games.at(-1);
  app.click('world-detail', { trial: 'moon-2', chapter: 'moon' }); assert.equal(app.games.at(-1), initial);
  assert.deepEqual(app.saved().moon, { 'moon-6': before.moon['moon-6'] }); assert.deepEqual(app.saved().progress, before.progress);
  assert.equal(app.saved().garden.seeds, 4);
});
test('A world preview restores a Moon trial and its reward without leaking it to Meadow or daily records', () => {
  const app = boot(legacySave()); app.click('worlds-btn'); app.click('worlds-grid', { world: 'moon' }); app.click('world-preview-btn');
  app.games.at(-1).fire(0, -1); app.games.at(-1).win(); app.frame(); const after = app.saved();
  app.click('garden-btn'); app.preview(); app.games.at(-1).win(); app.frame();
  app.click('worlds-btn'); app.click('rush-btn'); app.click('home-levels');
  assert.equal(app.context.bloomshotState.level, 'moon-1'); assert.equal(app.context.bloomshotState.theme, 'moon');
  assert.deepEqual(app.saved(), after);
});
test('Koi pools 1 and 2 are free, keep their own records, and pools 3 to 8 never start without the pack', () => {
  const app = boot(legacySave());
  app.click('worlds-btn'); app.click('worlds-grid', { world: 'koi' });
  assert.match(app.$('world-detail').innerHTML, /unlock in the Bloomshot app/); assert(!app.$('world-detail').innerHTML.includes('data-buy'));
  app.click('world-preview-btn'); let game = app.games.at(-1);
  assert.equal(game.level.id, 'koi-1'); assert.equal(app.context.bloomshotState.theme, 'koi'); assert.equal(game.rules.guide, false);
  game.fire(0, -1); game.win(); app.frame();
  let after = app.saved(); assert.equal(after.koi['koi-1'].stars, 3); assert.equal(after.garden.koiBest['koi-1'], 3); assert.deepEqual(after.moon, {});
  assert.equal(after.garden.seeds, 16);
  app.click('next-btn'); game = app.games.at(-1); assert.equal(game.level.id, 'koi-2');
  game.fire(0, -1); game.win(); for (let i = 0; i < 12; i++) app.frame(60);
  assert.equal(app.$('result-dialog').open, true); assert.equal(app.$('next-btn').textContent, 'See all pools');
  const started = app.games.length; app.click('next-btn');
  assert.equal(app.games.length, started); assert.equal(app.$('world-dialog').open, true);
  app.click('world-detail', { trial: 'koi-3', chapter: 'koi' }); assert.equal(app.games.length, started);
  after = app.saved(); assert.deepEqual(boot(after).saved().koi, after.koi);
  const paid = boot(after, { store: fakeStore({ owned: [Koi.entitlement] }) });
  paid.click('worlds-btn'); paid.click('worlds-grid', { world: 'koi' });
  assert(!paid.$('world-detail').innerHTML.includes('unlock-panel')); paid.click('world-preview-btn');
  assert.equal(paid.games.at(-1).level.id, 'koi-3');
});
test('The Koi unlock names its contents and store price and buys only through the store', () => {
  const save = legacySave(); save.koi = { 'koi-1': { best: 900, stars: 3, attempts: 1 }, 'koi-2': { best: 800, stars: 2, attempts: 2 } };
  const notForSale = boot(save, { store: fakeStore({ live: true, available: false }) });
  notForSale.click('worlds-btn'); notForSale.click('worlds-grid', { world: 'koi' });
  assert.match(notForSale.$('world-detail').innerHTML, /Not on sale yet/); assert(!notForSale.$('world-detail').innerHTML.includes('data-buy'));
  const store = fakeStore({ live: true, available: true, price: '$4.99' }), app = boot(save, { store });
  app.click('worlds-btn'); app.click('worlds-grid', { world: 'koi' });
  const html = app.$('world-detail').innerHTML;
  assert.match(html, /Unlock all 8 pools · \$4\.99/); assert.match(html, /6 more pools/); assert.match(html, /one-time purchase/i);
  const started = app.games.length;
  app.click('world-detail', { trial: 'koi-3', chapter: 'koi' }); assert.equal(app.games.length, started);
  app.click('world-detail', { buy: Koi.product }); assert.deepEqual(store.purchases, [Koi.product]);
  assert(!app.$('world-detail').innerHTML.includes('unlock-panel'));
  app.click('world-detail', { trial: 'koi-3', chapter: 'koi' }); assert.equal(app.games.at(-1).level.id, 'koi-3');
  assert.deepEqual(app.saved().koi, save.koi);
});
test('Clearing a Rush wave shows the next tempo, and the HUD and result carry the tempo reached', () => {
  const app = boot(legacySave()); app.click('levels-rush-btn'); const game = app.games.at(-1);
  assert(game.fire(0, -1)); app.frame();
  // The opening seed flies up through the petal now, so it is cleared away before it can reach wave 2.
  for (const bud of game.buds) while (!bud.bloomed) game.strike(bud, true);
  game.balls = [];
  app.frame(20); app.frame(20);
  const banner = game.floaters.find(f => f.kind === 'wave');
  assert(banner, 'a wave-clear banner is shown'); assert.equal(banner.text, 'Wave clear!'); assert.equal(banner.label, 'next ×1.1');
  for (let i = 0; i < 50; i++) app.frame(20);
  assert.equal(game.wave, 2); assert.match(app.$('level-label').textContent, /^Wave 2 · ×1\.1$/);
  assert.match(app.$('game-hint').textContent, /×1\.1 points/);
  game._lose(); for (let i = 0; i < 40; i++) app.frame();
  assert.match(app.$('result-message').textContent, /tempo\u00a0×1\.1/);
});
test('The Complete Garden states its price and exact saving everywhere it is offered, buys all three at once, and then disappears', () => {
  const store = fakeStore({ live: true, available: true }), app = boot(legacySave(), { store });
  const saving = /\$2\.98 less than buying all three \(\$2\.99 \+ \$4\.99 \+ \$1\.99\)\./;
  const levelsMap = app.$('depth-map').innerHTML;
  assert.match(levelsMap, /Unlock levels 5 to 10 · \$2\.99/); assert.match(levelsMap, /Get everything · \$6\.99/); assert.match(levelsMap, saving);
  assert(levelsMap.indexOf('Unlock levels 5 to 10') < levelsMap.indexOf('Get everything'), 'the levels unlock comes first, the Complete Garden beside it');
  app.click('worlds-btn'); app.click('worlds-grid', { world: 'koi' });
  const koiPanel = app.$('world-detail').innerHTML;
  assert.match(koiPanel, /Unlock all 8 pools · \$4\.99/); assert.match(koiPanel, /Get everything · \$6\.99/); assert.match(koiPanel, saving);
  app.click('collection-btn'); assert.match(app.$('keepsake-offer').innerHTML, /Get everything · \$6\.99/);
  app.click('keepsake-shelf', { keepsake: 'firefly' });
  app.click('keepsake-shelf', { buy: BUNDLE }); assert.deepEqual(store.purchases, [BUNDLE]);
  assert(store.owns(Depths.entitlement) && store.owns(Koi.entitlement) && store.owns(Keepsakes.entitlement));
  assert.equal(app.$('keepsake-offer').innerHTML, '');
  app.click('keepsake-shelf', { keepsake: 'firefly' }); assert.equal(app.saved().keepsake, 'firefly');
  app.click('worlds-btn'); app.click('worlds-grid', { world: 'koi' });
  assert(!app.$('world-detail').innerHTML.includes('data-buy'));
  app.click('rush-btn'); app.click('home-levels'); assert(!app.$('depth-map').innerHTML.includes('data-buy'), 'nothing left to sell on the level map');
  app.click('keepsake-shelf', { buy: BUNDLE }); assert.deepEqual(store.purchases, [BUNDLE], 'an owned bundle never opens the store again');
});
test('Owning any part offers only the parts still missing, never the Complete Garden', () => {
  const koiOwner = boot(legacySave(), { store: fakeStore({ live: true, available: true, owned: [Koi.entitlement] }) });
  koiOwner.click('collection-btn');
  assert.match(koiOwner.$('keepsake-offer').innerHTML, /Get all three · \$1\.99/); assert(!koiOwner.$('keepsake-offer').innerHTML.includes(BUNDLE));
  assert(!koiOwner.$('depth-map').innerHTML.includes(BUNDLE)); assert.match(koiOwner.$('depth-map').innerHTML, /Unlock levels 5 to 10 · \$2\.99/);
  koiOwner.click('keepsake-shelf', { buy: BUNDLE }); assert.equal(koiOwner.context.BloomStore.purchases.length, 0);
  const styleOwner = boot(legacySave(), { store: fakeStore({ live: true, available: true, owned: [Keepsakes.entitlement] }) });
  styleOwner.click('worlds-btn'); styleOwner.click('worlds-grid', { world: 'koi' });
  assert.match(styleOwner.$('world-detail').innerHTML, /Unlock all 8 pools · \$4\.99/); assert(!styleOwner.$('world-detail').innerHTML.includes(BUNDLE));
  const levelsOwner = boot(legacySave(), { store: fakeStore({ live: true, available: true, owned: [Depths.entitlement] }) });
  levelsOwner.click('collection-btn'); assert(!levelsOwner.$('keepsake-offer').innerHTML.includes(BUNDLE));
});
test('Without comparable amounts the bundle still says it costs less, but names no number; off sale or on the website it is not offered', () => {
  const mixed = boot(legacySave(), { store: fakeStore({ live: true, available: true, amounts: [4.99, NaN, 6.99, 2.99] }) });
  mixed.click('collection-btn'); const html = mixed.$('keepsake-offer').innerHTML;
  assert.match(html, /Less than buying all three \(\$2\.99 \+ \$4\.99 \+ \$1\.99\)\./); assert(!/\$\d+\.\d+ less/.test(html));
  const offSale = boot(legacySave(), { store: fakeStore({ live: true, available: false }) });
  offSale.click('collection-btn'); assert(!offSale.$('keepsake-offer').innerHTML.includes(BUNDLE));
  const web = boot(legacySave(), { store: fakeStore({ live: false, available: true, mode: 'web' }) });
  web.click('collection-btn'); assert(!web.$('keepsake-offer').innerHTML.includes(BUNDLE));
});
const moonThrough = count => Object.fromEntries(Moon.levels.slice(0, count).map(level => [level.id, { best: 700, stars: 2, attempts: 1 }]));
test('Keepsakes: a fresh garden wears Meadow, every style previews, and locked styles never go on the seed', () => {
  const before = legacySave(), app = boot(before);
  assert.equal(app.saved().keepsake, 'meadow'); assert.deepEqual(app.saved().settings, { ...before.settings, graphics: 'maximum', frameRate: false });
  app.click('collection-btn'); app.frame();
  const grid = app.$('keepsake-grid').innerHTML + app.$('keepsake-grow').innerHTML; // the grown styles have their own row
  for (const style of Keepsakes.styles) assert(grid.includes(`data-keepsake="${style.id}"`), style.id);
  assert.match(grid, />Wearing</); assert.match(grid, /Moon 0\/6/); assert.match(grid, /Keepsake Collection/);
  assert.match(app.$('keepsake-offer').innerHTML, /Available in the Bloomshot app/); assert(!app.$('keepsake-offer').innerHTML.includes('data-buy'));
  for (const id of ['sakura', 'moonlit']) {
    app.click('keepsake-shelf', { keepsake: id }); app.frame();
    assert.equal(app.saved().keepsake, 'meadow'); assert.match(app.$('keepsake-grid').innerHTML, new RegExp(`data-keepsake="${id}" aria-pressed="true"`));
  }
  assert.match(app.$('keepsake-caption').innerHTML, /Earned, never sold/);
  app.click('levels-rush-btn'); app.frame(); assert.equal(app.boardDraws.at(-1), 'meadow');
});
test('Clearing the last Moon trial earns Moonlit once, the result offers to wear it, and play draws it', () => {
  const before = legacySave(); before.moon = moonThrough(5);
  const app = boot(before);
  app.click('worlds-btn'); app.click('worlds-grid', { world: 'moon' });
  assert.match(app.$('world-detail').innerHTML, /Clear all 6 to earn the Moonlit seed/);
  app.click('world-preview-btn'); const game = app.games.at(-1); assert.equal(game.level.id, 'moon-6');
  game.fire(0, -1); game.win(); for (let i = 0; i < 12; i++) app.frame(60);
  assert.equal(app.$('result-dialog').open, true); assert.equal(app.$('reward-flower').hidden, false);
  assert.match(app.$('reward-flower').innerHTML, /New seed style!/); assert.match(app.$('reward-flower').innerHTML, /data-wear="moonlit"/);
  assert.equal(app.saved().keepsake, 'meadow');
  app.click('reward-flower', { wear: 'moonlit' }); assert.equal(app.saved().keepsake, 'moonlit');
  app.click('retry-btn'); app.games.at(-1).fire(0, -1); app.games.at(-1).win(); for (let i = 0; i < 12; i++) app.frame(60);
  assert.equal(app.$('reward-flower').hidden, true, 'a replay does not announce it again');
  assert.equal(app.boardDraws.at(-1), 'moonlit');
  const reloaded = boot(app.saved()); reloaded.click('levels-rush-btn'); reloaded.frame(); assert.equal(reloaded.boardDraws.at(-1), 'moonlit');
  reloaded.click('worlds-btn'); reloaded.click('worlds-grid', { world: 'moon' });
  assert.match(reloaded.$('world-detail').innerHTML, /Moonlit seed earned!/);
});
test('The Keepsake Collection shows the store price, buys only through the store, and a refund falls back to Meadow without forgetting', () => {
  const save = legacySave(); save.settings.motion = true;
  const notForSale = boot(save, { store: fakeStore({ live: true, available: false }) });
  notForSale.click('collection-btn'); assert.match(notForSale.$('keepsake-offer').innerHTML, /Not on sale yet/);
  assert(!notForSale.$('keepsake-offer').innerHTML.includes('data-buy'));
  const store = fakeStore({ live: true, available: true, stylePrice: '$1.99' }), app = boot(save, { store });
  app.click('collection-btn');
  const offer = app.$('keepsake-offer').innerHTML;
  assert.match(offer, /Get all three · \$1\.99/); assert.match(offer, /Sakura Breeze, Firefly Night and Gilded Leaf/);
  assert.match(offer, /Looks only: every shot flies the same/); assert.match(offer, /One payment/);
  app.click('keepsake-shelf', { keepsake: 'sakura' }); assert.equal(app.saved().keepsake, 'meadow'); assert.deepEqual(store.purchases, []);
  app.click('keepsake-shelf', { buy: Keepsakes.product }); assert.deepEqual(store.purchases, [Keepsakes.product]);
  assert.equal(app.$('keepsake-offer').innerHTML, ''); assert(!app.$('keepsake-grid').innerHTML.includes('Keepsake Collection'));
  app.click('keepsake-shelf', { keepsake: 'gilded' }); assert.equal(app.saved().keepsake, 'gilded');
  app.click('levels-rush-btn'); app.frame(); assert.equal(app.boardDraws.at(-1), 'gilded');
  const game = app.games.at(-1); game.particles = []; game.events.push({ type: 'bloom', bud: { x: 200, y: 200, r: 12, type: 'gold' }, combo: 1, gain: 10 }); app.frame();
  assert(game.particles.some(p => p.kind === 'flake'), 'a bloom throws gold leaf'); assert(!game.particles.some(p => p.kind === 'blossom'));
  store.revoke(Keepsakes.entitlement); app.frame();
  assert.equal(app.boardDraws.at(-1), 'meadow'); assert.equal(app.saved().keepsake, 'gilded');
  assert.deepEqual(app.saved().koi, save.koi || {}); assert.deepEqual(app.saved().progress, save.progress);
});
// Saturday 3 October 2026; its week runs Monday 28 September to Sunday 4 October.
const SATURDAY = '2026-10-03T12:00:00';
function finishDaily(app) {
  const game = app.games.at(-1); assert.equal(game.level.id, 'daily-2026-10-03');
  game.win(); for (let i = 0; i < 60 && !app.$('result-dialog').open; i++) app.frame(); assert(app.$('result-dialog').open);
  return game;
}
test('The daily garden card shows today, this week and the bouquet, and its first clear pays seeds plus the bouquet on the fourth day', () => {
  const save = legacySave(); save.daily = {}; save.garden = { seeds: 0, levels: {}, dailyBest: { 'daily-2026-09-28': 2, 'daily-2026-09-29': 1, 'daily-2026-10-01': 3 } };
  const app = boot(save, { today: SATURDAY });
  assert(app.$('garden-btn').classList.contains('has-daily'), 'the Garden tab marks a daily garden not yet cleared');
  app.click('garden-btn');
  assert.equal(app.$('daily-eyebrow').textContent, 'Saturday');
  assert.match(app.$('daily-status').innerHTML, /^.+, remixed\. Clear it for 6–10 seeds\.$/);
  assert.equal(app.$('daily-bouquet').textContent, 'Bouquet 3/4 · +12 seeds');
  const days = app.$('daily-week').innerHTML.match(/<span class="[^"]*">/g);
  assert.deepEqual(days, ['<span class="bloomed">', '<span class="bloomed">', '<span class="">', '<span class="bloomed">', '<span class="">', '<span class="today">', '<span class="later">']);
  app.click('daily-btn'); finishDaily(app);
  const saved = app.saved();
  assert.equal(saved.daily['daily-2026-10-03'].stars, 3); assert.equal(saved.garden.dailyBest['daily-2026-10-03'], 3);
  assert.equal(saved.garden.seeds, 10 + 12); assert.deepEqual(saved.garden.bouquets, ['week-2026-09-28']);
  assert.equal(app.$('result-eyebrow').textContent, 'Daily clear!');
  assert.equal(app.$('reward-seeds').textContent, '+22 seeds'); assert.equal(app.$('garden-reward').hidden, false);
  assert.match(app.$('reward-flower').innerHTML, /Weekly bouquet!.*\+12 bonus seeds/); assert.equal(app.$('reward-flower').hidden, false);
  assert.equal(app.$('reward-goal').textContent, 'Enough to plant Sunbell now.');
  // Playing it again the same day pays nothing more and never repeats the bouquet.
  app.click('retry-btn'); finishDaily(app);
  assert.equal(app.saved().garden.seeds, 22); assert.equal(app.$('garden-reward').hidden, true); assert.equal(app.$('reward-flower').hidden, true);
  app.click('result-garden-btn');
  assert(!app.$('garden-btn').classList.contains('has-daily'));
  assert.match(app.$('daily-status').innerHTML, /^<span class="daily-stars" aria-hidden="true">(<span>★<\/span>){3}<\/span> New garden tomorrow\.$/);
  assert.equal(app.$('daily-bouquet').textContent, 'Bouquet earned · +12 seeds');
});
test('A daily garden cleared before this update pays only for new stars, and the seed reward names the next thing to grow', () => {
  const save = legacySave(); save.daily = { 'daily-2026-10-03': { best: 9000, stars: 2, attempts: 3 } };
  save.garden = { seeds: 0, levels: { sunbell: 1 }, selectedId: 'sunbell' };
  const app = boot(save, { today: SATURDAY });
  assert(!app.$('garden-btn').classList.contains('has-daily'), 'a day already cleared is not marked as new');
  app.click('garden-btn'); assert.match(app.$('daily-status').innerHTML, /<span>★<\/span><span>★<\/span><span class="off">★<\/span><\/span> \+2 seeds per new star\./);
  app.click('daily-btn'); finishDaily(app);
  assert.equal(app.saved().garden.seeds, 2); assert.equal(app.$('reward-seeds').textContent, '+2 seeds');
  assert.equal(app.$('reward-goal').textContent, '6 more seeds to grow Sunbell.');
  assert.equal(app.saved().daily['daily-2026-10-03'].attempts, 4);
});
function fakeNative({ restored = false } = {}) {
  const calls = { haptic: [], mirror: [], restore: [] }; let reloading = false;
  // Sharing fixtures simulate a later configured public release; private-preview cases override this link.
  return { calls, link: 'https://vexno1r.github.io/Bloomshot/', haptic: kind => calls.haptic.push(kind), mirror: (key, json) => calls.mirror.push({ key, json }),
    get reloading() { return reloading; },
    // A synchronous thenable keeps this suite synchronous while still exercising the .then(restored => ...) path.
    // Like the real bridge, a restore that wrote the backup back marks the page as about to reload.
    restore: key => { calls.restore.push(key); reloading = restored; return { then: fn => { fn(restored); } }; } };
}
test('Decorate: a card names what is missing, builds once with seeds, shows in the meadow and survives a reload', () => {
  const save = legacySave(); save.garden = { seeds: 25, levels: { sunbell: 3, coral: 3, lilac: 3, honey: 3, moon: 3, dawn: 3 } };
  let app = boot(save); app.click('garden-btn');
  const bench = app.$('decor-grid').querySelector('[data-decor="bench"]'), tree = app.$('decor-grid').querySelector('[data-decor="tree"]');
  assert.equal(app.$('decor-count').textContent, '0/6 built'); assert.equal(app.$('meadow-summary').textContent, 'Full bloom · 0/6 built');
  assert(bench.classList.contains('ready')); assert(!tree.classList.contains('ready'));
  assert.equal(tree.getAttribute('aria-label'), 'Apple tree. 100 seeds. Shade, apples and a rope swing.');
  assert(app.$('garden-btn').classList.contains('has-seeds'), 'an affordable decoration marks the Garden tab');
  app.click('decor-grid', { decor: 'tree' });
  assert.equal(app.$('toast').textContent, '75 more seeds for the apple tree.'); assert.deepEqual(app.saved().garden.decor, []);
  app.click('decor-grid', { decor: 'bench' });
  assert.deepEqual(app.saved().garden.decor, ['bench']); assert.equal(app.saved().garden.seeds, 5);
  assert.equal(app.$('toast').textContent, 'Garden bench built!');
  assert(bench.classList.contains('built')); assert.equal(bench.getAttribute('aria-disabled'), 'true');
  assert.equal(bench.querySelector('.decor-price').innerHTML, 'Built!');
  assert(!app.$('garden-btn').classList.contains('has-seeds'));
  assert.equal(app.$('decor-count').textContent, '1/6 built');
  app.click('decor-grid', { decor: 'bench' }); assert.equal(app.saved().garden.seeds, 5, 'a built decoration never charges again');
  app.frame(); const drawn = app.meadowDraws.at(-1);
  assert.deepEqual(drawn.state.decor, ['bench']); assert.equal(drawn.growth.decorId, 'bench');
  app = boot(app.saved()); app.click('garden-btn');
  assert(app.$('decor-grid').querySelector('[data-decor="bench"]').classList.contains('built'));
});
test('Meadow friends: each moves in with its decoration, says hello when tapped, and is met in the Collection', () => {
  const save = legacySave(); save.garden = { seeds: 0, levels: {}, decor: ['bench', 'lilies'] };
  const app = boot(save); app.click('garden-btn');
  const spots = app.$('friend-spots');
  assert.equal(spots.querySelector('[data-friend="biscuit"]').hidden, false); assert.equal(spots.querySelector('[data-friend="hopper"]').hidden, false);
  assert.equal(spots.querySelector('[data-friend="pip"]').hidden, true, 'Pip waits for the birdhouse');
  assert.match(spots.innerHTML, /aria-label="Biscuit the cat\. Say hi\."/);
  app.click('friend-spots', { friend: 'hopper' });
  assert.equal(app.$('friend-bubble').textContent, 'Ribbit!'); assert.equal(app.$('friend-bubble').hidden, false);
  app.frame(); assert(Number.isFinite(app.meadowDraws.at(-1).pokes.hopper), 'the meadow is told Hopper was just tapped');
  app.click('collection-btn');
  assert.equal(app.$('friend-count').textContent, '2/6');
  const grid = app.$('friend-grid').innerHTML;
  assert.match(grid, /<strong>Biscuit<\/strong><span class="friend-kind">Cat<\/span><p>Naps on the bench all day\.<\/p>/);
  assert.match(grid, /<strong>Hopper<\/strong>/); assert.match(grid, /Build the birdhouse to meet them\./); assert.match(grid, /Build the apple tree to meet them\./);
  assert.equal((grid.match(/<strong>\?\?\?<\/strong>/g) || []).length, 4);
  app.click('friend-grid', { friend: 'biscuit' }); assert.equal(app.$('toast').textContent, 'Biscuit: Mrrp?');
});
test('After the beds, the seed reward points at the cheapest decoration, and a finished meadow says so', () => {
  const full = { sunbell: 3, coral: 3, lilac: 3, honey: 3, moon: 3, dawn: 3 };
  const save = legacySave(); save.garden = { seeds: 0, levels: full, decor: ['bench'] };
  const settle = app => { for (let i = 0; i < 40; i++) app.frame(); };
  let app = boot(save); app.finishRush(24, 3); settle(app);
  assert.equal(app.$('reward-seeds').textContent, '+8 seeds'); assert.equal(app.$('reward-goal').textContent, '22 more seeds to build the birdhouse.');
  save.garden = { seeds: 30, levels: full, decor: ['bench'] };
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('reward-goal').textContent, 'Enough to build the birdhouse now.');
  save.garden = { seeds: 0, levels: full, decor: Garden.decor.map(d => d.id), grown: Garden.seedStyles.map(s => s.id) };
  // With every seed style grown, the Hedge Garden is next; with every topiary trimmed too, it is all done.
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('reward-goal').textContent, '172 more seeds to trim the hedge bunny.');
  assert.equal(app.$('grow-garden-btn').dataset.to, 'garden');
  save.garden = { ...save.garden, hedges: Garden.hedges.map(h => h.id) };
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('reward-goal').textContent, 'Your meadow and Hedge Garden are complete!');
  assert.equal(app.$('grow-garden-btn').dataset.to, 'garden');
  app.click('result-garden-btn'); assert.equal(app.$('meadow-summary').textContent, 'Your meadow is complete!');
  assert.equal(app.$('meadow-styles-btn').hidden, true, 'with every seed style grown there is nothing left to point at');
  assert.equal(app.$('garden-earning-hint').textContent, 'Every patch is in full bloom.');
});
test('A finished meadow says new seed styles wait in the Collection, and the seed reward points there too', () => {
  const full = { sunbell: 3, coral: 3, lilac: 3, honey: 3, moon: 3, dawn: 3 }, built = Garden.decor.map(d => d.id);
  const settle = app => { for (let i = 0; i < 40; i++) app.frame(); };
  const save = legacySave(); save.garden = { seeds: 0, levels: full, decor: built };
  let app = boot(save); app.finishRush(24, 3); settle(app);
  assert.equal(app.$('reward-goal').textContent, '142 more seeds to grow Dewdrop in your Collection.');
  assert.equal(app.$('grow-garden-btn').dataset.to, 'collection'); assert.match(app.$('grow-garden-btn').innerHTML, /^Collection /);
  app.click('grow-garden-btn');
  // It opens on the style it named, flying in the preview, with that style's Grow button (here off, with what is missing).
  assert.equal(app.context.bloomshotState.route, 'collection');
  assert.match(app.$('keepsake-caption').innerHTML, /^<strong>Dewdrop<\/strong>/); assert.match(app.$('keepsake-caption').innerHTML, /data-grow="dewdrop" disabled>Grow · 150 seeds</);
  assert.match(app.$('keepsake-grow').innerHTML, /data-keepsake="dewdrop" aria-pressed="true"/);
  assert.equal(app.saved().garden.seeds, 8, 'pointing never spends'); assert.deepEqual(app.saved().garden.grown, []);
  app.click('garden-btn');
  assert.equal(app.$('meadow-summary').textContent, 'Your meadow is complete!');
  assert.equal(app.$('garden-earning-hint').textContent, 'New seed styles wait in the Collection. Grow them with the seeds you earn.');
  assert.equal(app.$('meadow-styles-btn').hidden, false);
  // Left scrolled down at the seed styles, the Collection scrolls back up to the preview, where the Grow button is.
  const view = app.$('collection-view'), caption = app.$('keepsake-caption');
  view.getBoundingClientRect = () => ({ top: 46, bottom: 583 }); caption.getBoundingClientRect = () => ({ top: -300, bottom: -100 });
  app.click('meadow-styles-btn'); assert.equal(app.context.bloomshotState.route, 'collection');
  assert.match(caption.innerHTML, /^<strong>Dewdrop<\/strong>/); assert.equal(app.$('keepsake-stage').scrolled, 1, 'the preview is brought into view');
  // Picking a grown style from its row, far below the preview, brings the preview and its Grow button into view too.
  app.click('keepsake-shelf', { keepsake: 'maple' }); assert.equal(app.$('keepsake-stage').scrolled, 2);
  assert.match(caption.innerHTML, /data-grow="maple" disabled>Grow · 400 seeds</);
  // With the preview already in sight nothing moves; below the fold, the caption is scrolled up to.
  caption.getBoundingClientRect = () => ({ top: 200, bottom: 400 }); app.click('keepsake-shelf', { keepsake: 'bramble' });
  assert.equal(app.$('keepsake-stage').scrolled, 2); assert.equal(caption.scrolled, 0);
  caption.getBoundingClientRect = () => ({ top: 500, bottom: 700 }); app.click('keepsake-shelf', { keepsake: 'dewdrop' });
  assert.equal(app.$('keepsake-stage').scrolled, 2); assert.equal(caption.scrolled, 1);
  // With the seeds in hand it says so, and it names the next one once the first is grown.
  save.garden = { seeds: 150, levels: full, decor: built };
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('reward-goal').textContent, 'Enough to grow Dewdrop in your Collection.');
  // The nearer of the next seed style and the next topiary: the hedge bunny (180) before Bramble Berry (250).
  save.garden = { seeds: 0, levels: full, decor: built, grown: ['dewdrop'] };
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('reward-goal').textContent, '172 more seeds to trim the hedge bunny.');
  assert.equal(app.$('grow-garden-btn').dataset.to, 'garden');
  save.garden = { seeds: 0, levels: full, decor: built, grown: ['dewdrop'], hedges: ['bunny', 'swan'] };
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('reward-goal').textContent, '242 more seeds to grow Bramble Berry in your Collection.');
  // A meadow still being built keeps pointing at the meadow, and shows no Collection button.
  save.garden = { seeds: 0, levels: full, decor: ['bench'] };
  app = boot(save); app.finishRush(24, 3); settle(app); assert.equal(app.$('grow-garden-btn').dataset.to, 'garden');
  app.click('garden-btn'); assert.equal(app.$('meadow-styles-btn').hidden, true);
});
test('The Hedge Garden is locked until the meadow is complete, then trims each topiary once with earned seeds', () => {
  const save = legacySave(); save.garden = { seeds: 500, levels: { sunbell: 3 }, decor: ['bench'] };
  let app = boot(save); app.click('garden-btn');
  assert.equal(app.$('hedge-panel').classList.contains('locked'), true); assert.equal(app.$('hedge-lock').hidden, false);
  assert.equal(app.$('hedge-count').textContent, 'Locked');
  assert.match(app.$('hedge-grid').innerHTML, /data-hedge="bunny"/);
  app.click('hedge-grid', { hedge: 'bunny' });
  assert.equal(app.$('toast').textContent, 'Finish your meadow to open the Hedge Garden.');
  assert.equal(app.saved().garden.seeds, 500); assert.deepEqual(app.saved().garden.hedges, []);
  // Complete: the lock lifts, a trim spends seeds once, too few seeds says how many more, and it all survives a reload.
  save.garden = { seeds: 200, levels: Object.fromEntries(Garden.plots.map(p => [p.id, 3])), decor: Garden.decor.map(d => d.id) };
  app = boot(save); app.click('garden-btn');
  assert.equal(app.$('hedge-panel').classList.contains('locked'), false); assert.equal(app.$('hedge-lock').hidden, true);
  assert.equal(app.$('hedge-count').textContent, '0/8 trimmed'); assert.equal(app.$('garden-btn').classList.contains('has-seeds'), true, 'a topiary to afford lights the Garden tab');
  app.click('hedge-grid', { hedge: 'bunny' });
  assert.deepEqual(app.saved().garden.hedges, ['bunny']); assert.equal(app.saved().garden.seeds, 20);
  assert.equal(app.$('toast').textContent, 'Hedge bunny trimmed!'); assert.equal(app.$('announcement').textContent, 'Hedge bunny trimmed. 20 seeds left.');
  assert.equal(app.$('hedge-count').textContent, '1/8 trimmed');
  assert.equal(app.$('hedge-grid').querySelector('[data-hedge="bunny"]').getAttribute('aria-disabled'), 'true');
  const after = app.saved(); app.click('hedge-grid', { hedge: 'bunny' }); assert.deepEqual(app.saved(), after, 'a trimmed topiary cannot be bought again');
  app.click('hedge-grid', { hedge: 'swan' }); assert.equal(app.$('toast').textContent, '220 more seeds for the hedge swan.'); assert.deepEqual(app.saved(), after);
  const reloaded = boot(after); reloaded.click('garden-btn');
  assert.deepEqual(reloaded.saved().garden.hedges, ['bunny']); assert.equal(reloaded.$('hedge-count').textContent, '1/8 trimmed');
});
// Sunday 4 October 2026 offers: reach wave 4, clear 2 puzzles, grow, build or say hi in the meadow.
const GOAL_DAY = '2026-10-04T10:00:00';
const settle = app => { for (let i = 0; i < 60 && !app.$('result-dialog').open; i++) app.frame(); };
test("Today's goals: the Garden card lists all three with progress, and each one opens a place to play it", () => {
  assert.deepEqual(Goals.legacyForDay('2026-10-04').map(g => g.id), ['rush-wave', 'puzzles', 'meadow']);
  const app = boot(legacySave(), { today: GOAL_DAY, goals: true }); app.click('garden-btn');
  assert.equal(app.$('goals-count').textContent, '0/3 done');
  const html = app.$('goals-list').innerHTML;
  assert.match(html, /Reach wave 4<\/span><span class="goal-count">0\/4<\/span>/); assert.match(html, /Clear 2 puzzles/); assert.match(html, /Grow, build or say hi in your meadow/);
  assert.equal((html.match(/\+4<\/span>/g) || []).length, 3); assert.equal(app.$('goals-bonus').textContent, 'Finish all 3 for +6 bonus seeds.');
  app.click('goals-list', { goal: 'rush' }); assert.equal(app.games.at(-1).mode, 'rush');
  app.click('garden-btn'); app.click('goals-list', { goal: 'moon' }); assert.equal(app.$('world-dialog').open, true);
});
test('A Rush run that reaches the wave goal pays 4 more seeds once, says so on the result, and remembers it today only', () => {
  let app = boot(legacySave(), { today: GOAL_DAY, goals: true }); app.finishRush(24, 5); settle(app);
  assert.equal(app.saved().garden.seeds, 4 + 10 + 4); assert.equal(app.$('reward-seeds').textContent, '+14 seeds');
  assert.equal(app.$('result-goals').hidden, false); assert.match(app.$('result-goals').innerHTML, /Goal done! Reach wave 4\.<\/span><span class="goal-today">1\/3 today/);
  assert.deepEqual(app.saved().goals, { day: '2026-10-04', ids: ['rush-wave', 'puzzles', 'meadow'], progress: [4, 0, 0], done: [true, false, false], bonus: false });
  app.click('retry-btn'); app.finishRush(24, 6); settle(app);
  assert.equal(app.saved().garden.seeds, 18 + 11, 'the goal never pays twice'); assert.equal(app.$('result-goals').hidden, true);
  app = boot(app.saved(), { today: '2026-10-05T09:00:00', goals: true });
  assert.deepEqual(app.saved().goals.done, [false, false, false], 'a new day brings new goals');
});
test('Growing in the meadow and clearing two puzzles finish the day, paying each goal and the 6-seed bonus', () => {
  const save = legacySave(); save.garden = { seeds: 4, levels: {}, selectedId: 'sunbell' };
  const app = boot(save, { today: GOAL_DAY, goals: true }); app.click('garden-btn');
  app.click('plant-btn'); assert.equal(app.saved().garden.seeds, 4); assert.equal(app.$('toast').textContent, 'Goal done! Grow, build or say hi in your meadow. +4 seeds.');
  app.click('rush-btn'); app.click('home-levels'); app.finishRush(24, 4); settle(app); assert.match(app.$('result-goals').innerHTML, /1\/3 today|2\/3 today/); app.click('result-garden-btn');
  app.click('level-grid', { level: '1' }); app.games.at(-1).win(); settle(app);
  assert.equal(app.$('result-goals').hidden, true);
  app.click('retry-btn'); app.games.at(-1).win(); settle(app);
  assert.match(app.$('result-goals').innerHTML, /All 3 goals done! \+6 bonus seeds\./); assert.doesNotMatch(app.$('result-goals').innerHTML, /today/);
  assert.equal(app.$('reward-seeds').textContent, '+10 seeds');
  assert.deepEqual(app.saved().goals, { day: '2026-10-04', ids: ['rush-wave', 'puzzles', 'meadow'], progress: [4, 2, 1], done: [true, true, true], bonus: true });
  app.click('result-garden-btn'); assert.equal(app.$('goals-count').textContent, '3/3 done'); assert.equal(app.$('goals-bonus').textContent, 'All done! New goals tomorrow.');
});
test('A finished meadow never strands its goal: saying hi to a friend there pays it once, and the day can still reach its bonus', () => {
  const save = legacySave(); save.garden = { seeds: 0, levels: Object.fromEntries(Garden.plots.map(p => [p.id, 3])), decor: Garden.decor.map(d => d.id) };
  const app = boot(save, { today: GOAL_DAY, goals: true }); app.click('garden-btn');
  assert.equal(app.$('meadow-summary').textContent, 'Your meadow is complete!');
  app.click('friend-spots', { friend: 'biscuit' });
  assert.equal(app.$('toast').textContent, 'Goal done! Grow, build or say hi in your meadow. +4 seeds.');
  assert.equal(app.saved().garden.seeds, 4); assert.deepEqual(app.saved().goals, { day: '2026-10-04', ids: ['rush-wave', 'puzzles', 'meadow'], progress: [0, 0, 1], done: [false, false, true], bonus: false });
  assert.equal(app.$('goals-count').textContent, '1/3 done', 'the goal list ticks the meadow goal right away');
  app.click('friend-spots', { friend: 'pip' }); assert.equal(app.saved().garden.seeds, 4, 'a second hello pays nothing more');
  app.click('rush-btn'); app.click('home-levels'); app.finishRush(24, 4); settle(app); app.click('result-garden-btn');
  app.click('level-grid', { level: '1' }); app.games.at(-1).win(); settle(app);
  app.click('retry-btn'); app.games.at(-1).win(); settle(app);
  assert.match(app.$('result-goals').innerHTML, /All 3 goals done! \+6 bonus seeds\./);
  assert.deepEqual(app.saved().goals, { day: '2026-10-04', ids: ['rush-wave', 'puzzles', 'meadow'], progress: [4, 2, 1], done: [true, true, true], bonus: true });
});
test('Growing, building, planting or saying hi that finishes the meadow goal is read as one announcement with the goal in it', () => {
  // The toast is hidden from screen readers, so the goal's seeds must be in the one live region next to the action's own line.
  const goalLine = 'Goal done! Grow, build or say hi in your meadow.';
  const fresh = garden => { const save = legacySave(); save.garden = garden; const app = boot(save, { today: GOAL_DAY, goals: true }); app.click('garden-btn'); return app; };
  let app = fresh({ seeds: 500, levels: {}, selectedId: 'sunbell' });
  app.click('keepsake-shelf', { grow: 'dewdrop' });
  assert.equal(app.saved().keepsake, 'dewdrop'); assert.equal(app.$('toast').textContent, 'Dewdrop grown! Goal done, +4 seeds.');
  assert.equal(app.$('announcement').textContent, 'Dewdrop grown and on your seed. Goal done, +4 seeds. 354 seeds left.');
  app.click('keepsake-shelf', { grow: 'bramble' });
  assert.equal(app.$('announcement').textContent, 'Bramble Berry grown and on your seed. 104 seeds left.', 'the goal pays once');
  app = fresh({ seeds: 500, levels: {}, selectedId: 'sunbell' });
  app.click('decor-grid', { decor: 'bench' });
  assert.equal(app.$('announcement').textContent, 'Garden bench built. Goal done, +4 seeds. 484 seeds left.');
  let said;
  app = fresh({ seeds: 4, levels: {}, selectedId: 'sunbell' });
  // The planting is said first, as growing and building are, and every line ends before the next begins.
  app.click('plant-btn');
  assert.equal(app.$('announcement').textContent, `Sunbell planted. ${goalLine} +4 seeds. 4 seeds left.`);
  app = fresh({ seeds: 0, levels: Object.fromEntries(Garden.plots.map(p => [p.id, 3])), decor: Garden.decor.map(d => d.id) });
  app.click('friend-spots', { friend: 'biscuit' }); said = app.$('announcement').textContent;
  assert(said.startsWith('Biscuit says') && said.endsWith(`${goalLine} +4 seeds.`), said);
  // Separate taps are read on their own: the next one starts the announcement afresh.
  app.click('friend-spots', { friend: 'pip' }); assert(app.$('announcement').textContent.startsWith('Pip says'), app.$('announcement').textContent);
  assert(!app.$('announcement').textContent.includes('Biscuit'));
});
test('Only a friend who has moved in can be greeted for the goal, and a hello on a day without the meadow goal changes nothing', () => {
  const save = legacySave(); save.garden = { seeds: 0, levels: {}, decor: ['bench'] };
  let app = boot(save, { today: GOAL_DAY, goals: true }); app.click('garden-btn');
  app.click('friend-spots', { friend: 'hopper' }); assert.equal(app.saved().garden.seeds, 0, 'Hopper waits for the lilies');
  app.click('friend-spots', { friend: 'biscuit' }); assert.equal(app.saved().garden.seeds, 4);
  app = boot(save, { today: '2026-11-02T10:00:00', goals: true }); app.click('garden-btn');
  assert.deepEqual(Goals.legacyForDay('2026-11-02').map(g => g.id), ['rush-wave', 'daily', 'moon']);
  app.click('friend-spots', { friend: 'biscuit' }); assert.equal(app.saved().garden.seeds, 0);
});
test("The Today strip on the Play home shows the day's three goals and the bonus, and each goal goes where it is played", () => {
  let app = boot(legacySave(), { today: GOAL_DAY, goals: true });
  assert.equal(app.context.bloomshotState.route, 'home');
  let html = app.$('today-goals').innerHTML;
  assert.equal((html.match(/class="today-goal"/g) || []).length, 3);
  assert.match(html, /data-goal="rush" style="--p:0" aria-label="Reach wave 4\. 0 of 4\."><span class="today-ring" aria-hidden="true"><\/span><span class="today-name" aria-hidden="true">Wave 4<\/span>/);
  assert.match(html, /data-goal="puzzles"[^>]*>.*2 puzzles/); assert.match(html, /data-goal="meadow"[^>]*aria-label="Grow, build or say hi in your meadow\. 0 of 1\."/);
  assert.equal(app.$('today-strip').getAttribute('aria-label'), "Today's goals, 0 of 3 done. Finish all 3 for +6 bonus seeds.");
  assert.match(app.$('today-bonus').innerHTML, /purse-leaf"><\/span>\+6$/);
  app.finishRush(24, 2); settle(app); app.click('result-garden-btn');
  assert.match(app.$('today-goals').innerHTML, /data-goal="rush" style="--p:50"/, 'the ring fills as the goal moves');
  app.click('levels-rush-btn'); app.finishRush(24, 5); settle(app); app.click('result-garden-btn');
  assert.equal(app.context.bloomshotState.route, 'levels'); app.click('rush-btn'); assert.equal(app.context.bloomshotState.route, 'home');
  assert.match(app.$('today-goals').innerHTML, /class="today-goal done" type="button" data-goal="rush" style="--p:100" aria-disabled="true" aria-label="Reach wave 4\. Done\."/);
  assert.equal(app.$('today-strip').getAttribute('aria-label'), "Today's goals, 1 of 3 done. Finish all 3 for +6 bonus seeds.");
  const next = app.$('depth-map').querySelector('.depth-card.next'), before = next.scrolled;
  app.click('today-goals', { goal: 'rush' }); assert.equal(app.context.bloomshotState.route, 'levels'); assert.equal(next.scrolled, before + 1, 'from home, a Rush goal opens the map on the level to play next');
  app.click('today-goals', { goal: 'meadow' }); assert.equal(app.context.bloomshotState.route, 'garden'); assert(app.$('meadow-canvas').scrolled > 0);
  app.click('rush-btn'); app.click('today-goals', { goal: 'puzzles' }); assert.equal(app.context.bloomshotState.route, 'game'); assert.equal(app.games.at(-1).mode, undefined);
  app.click('rush-btn'); app.click('today-goals', { goal: 'moon' }); assert.equal(app.$('world-dialog').open, true);
  const done = legacySave(); done.goals = { day: '2026-10-04', ids: ['rush-wave', 'puzzles', 'meadow'], progress: [4, 2, 1], done: [true, true, true], bonus: true };
  app = boot(done, { today: GOAL_DAY, goals: true });
  assert.equal(app.$('today-strip').getAttribute('aria-label'), "Today's goals, 3 of 3 done. All done, +6 bonus seeds earned. New goals tomorrow.");
  assert(app.$('today-bonus').classList.contains('done')); assert.match(app.$('today-bonus').innerHTML, /today-tick/);
});
test('Grown seed styles: the Collection grows one with earned seeds, once, wears it, counts for the meadow goal and survives a reload', () => {
  const save = legacySave(); save.garden = { seeds: 260, levels: {}, selectedId: 'sunbell' };
  const app = boot(save, { today: GOAL_DAY, goals: true, store: fakeStore({ live: true, available: true }) });
  app.click('collection-btn'); app.frame();
  const row = app.$('keepsake-grow').innerHTML, grid = app.$('keepsake-grid').innerHTML, offer = app.$('keepsake-offer').innerHTML;
  assert.match(row, /Grow with seeds/); assert.match(row, /Never sold/); assert.match(row, /0\/3 grown/);
  for (const id of Keepsakes.grown) { assert(row.includes(`data-keepsake="${id}"`), id); assert(!grid.includes(`data-keepsake="${id}"`), `${id} sits apart from the paid styles`); }
  assert.match(row, /grow it with 150 earned seeds/); assert.match(row, /<\/span>400<\/span>/);
  assert(!/Dewdrop|Bramble|Maple/.test(offer), 'the paid Keepsake Collection names only its own three'); assert.match(offer, /Get all three/);
  assert(!/data-buy/.test(row) && !/unlock-btn/.test(app.$('keepsake-caption').innerHTML), 'nothing in the grown row opens the store');
  // Previewing never spends; a style the seeds cannot cover shows how many more, with the button off.
  app.click('keepsake-shelf', { keepsake: 'maple' }); app.frame();
  assert.equal(app.saved().keepsake, 'meadow'); assert.equal(app.saved().garden.seeds, 260);
  assert.match(app.$('keepsake-caption').innerHTML, /data-grow="maple" disabled>Grow · 400 seeds</); assert.match(app.$('keepsake-caption').innerHTML, /140 more seeds to grow it\./);
  app.click('keepsake-shelf', { grow: 'maple' }); assert.equal(app.saved().garden.seeds, 260); assert.deepEqual(app.saved().garden.grown, []);
  assert.equal(app.$('toast').textContent, '140 more seeds to grow Autumn Maple.');
  app.click('keepsake-shelf', { keepsake: 'bramble' });
  assert.match(app.$('keepsake-caption').innerHTML, /class="button-primary grow-btn" type="button" data-grow="bramble">Grow · 250 seeds</);
  assert.match(app.$('keepsake-caption').innerHTML, /Grown with seeds\. Never sold\./);
  // Keyboard and screen-reader focus stays with the style: from the Grow button, which goes away, to its card.
  const shelf = app.$('keepsake-shelf'), focused = [];
  shelf.querySelector('[data-keepsake="bramble"]').focus = options => focused.push(['card', options.preventScroll]);
  shelf.querySelector('[data-grow="bramble"]').focus = options => focused.push(['grow', options.preventScroll]);
  app.context.document.activeElement = { dataset: { grow: 'bramble' } };
  app.click('keepsake-shelf', { grow: 'bramble' });
  assert.deepEqual(focused, [['card', true]]);
  app.context.document.activeElement = { dataset: { keepsake: 'maple' } };
  shelf.querySelector('[data-keepsake="maple"]').focus = options => focused.push(['maple', options.preventScroll]);
  app.click('keepsake-shelf', { keepsake: 'maple' }); assert.deepEqual(focused, [['card', true], ['maple', true]], 'a picked card keeps focus too');
  app.click('keepsake-shelf', { keepsake: 'bramble' }); app.context.document.activeElement = undefined;
  let after = app.saved();
  assert.deepEqual(after.garden.grown, ['bramble']); assert.equal(after.keepsake, 'bramble', 'a grown style goes straight on the seed');
  assert.equal(after.garden.seeds, 260 - 250 + 4, 'it counts for the meadow goal, which pays its 4 seeds'); assert.equal(after.garden.totalSeedsSpent, 250);
  assert.deepEqual(after.goals.done, [false, false, true]); assert.equal(app.$('toast').textContent, 'Bramble Berry grown! Goal done, +4 seeds.');
  assert.match(app.$('keepsake-grow').innerHTML, /1\/3 grown/); assert(!app.$('keepsake-caption').innerHTML.includes('data-grow'));
  app.click('keepsake-shelf', { grow: 'bramble' }); assert.deepEqual(app.saved(), after, 'growing it again changes nothing');
  app.click('levels-rush-btn'); app.frame(); assert.equal(app.boardDraws.at(-1), 'bramble');
  const reloaded = boot(after, { today: GOAL_DAY, goals: true });
  assert.deepEqual(reloaded.saved().garden.grown, ['bramble']); reloaded.click('levels-rush-btn'); reloaded.frame(); assert.equal(reloaded.boardDraws.at(-1), 'bramble');
  // The paid collection never opens a grown style, and a grown list never opens a paid one.
  const owner = boot({ ...legacySave(), garden: { seeds: 0, grown: ['dewdrop'] } }, { store: fakeStore({ owned: [Keepsakes.entitlement] }) });
  owner.click('collection-btn'); owner.click('keepsake-shelf', { keepsake: 'maple' }); assert.equal(owner.saved().keepsake, 'meadow');
  owner.click('keepsake-shelf', { keepsake: 'dewdrop' }); assert.equal(owner.saved().keepsake, 'dewdrop');
  const none = boot({ ...legacySave(), garden: { seeds: 999, grown: ['sakura', 'dewdrop'] } });
  assert.deepEqual(none.saved().garden.grown, ['dewdrop']); none.click('collection-btn'); none.click('keepsake-shelf', { keepsake: 'sakura' }); assert.equal(none.saved().keepsake, 'meadow');
});
test('Native bridge: planting buzzes through BloomNative only while the Vibration setting is on', () => {
  const on = legacySave(); on.settings.haptics = true;
  const loud = fakeNative(); const a = boot(on, { native: loud }); a.click('garden-btn'); a.click('plant-btn');
  assert.deepEqual(loud.calls.haptic, ['tap']);
  const quiet = fakeNative(); const b = boot(legacySave(), { native: quiet }); b.click('garden-btn'); b.click('plant-btn');
  assert.deepEqual(quiet.calls.haptic, []);
});
test('Native bridge: every save is mirrored exactly as stored, under the active storage key', () => {
  const bridge = fakeNative(); const app = boot(legacySave(), { native: bridge });
  app.click('garden-btn'); app.click('plant-btn');
  const last = bridge.calls.mirror.at(-1);
  assert.equal(last.key, 'bloomshot.save.v1'); assert.equal(last.json, app.storage.get('bloomshot.save.v1'));
  const qa = fakeNative(); boot(legacySave(), { native: qa, search: '?qa=1' });
  assert(qa.calls.mirror.every(call => call.key === 'bloomshot.qa.v1'));
});
testAsync('Native bridge: a restored backup reloads the page once, and no restore means no reload', async () => {
  const restored = fakeNative({ restored: true }); const a = boot(legacySave(), { native: restored });
  await settled();
  assert.deepEqual(restored.calls.restore, ['bloomshot.save.v1']); assert.equal(a.reloads.length, 1);
  const plain = fakeNative(); assert.equal(boot(legacySave(), { native: plain }).reloads.length, 0);
});
test('Native bridge: the real bridge in its web form changes nothing, vibrating exactly as before only while the Vibration setting is on', () => {
  const Native = require('../native.js'); const buzzes = [];
  const on = legacySave(); on.settings.haptics = true;
  const loud = boot(on, { native: Native.create({ navigator: { vibrate: pattern => buzzes.push(pattern) } }) }); loud.click('garden-btn'); loud.click('plant-btn');
  assert.deepEqual(buzzes, [12]); assert.equal(loud.reloads.length, 0);
  const quiet = []; const off = boot(legacySave(), { native: Native.create({ navigator: { vibrate: pattern => quiet.push(pattern) } }) }); off.click('garden-btn'); off.click('plant-btn');
  assert.deepEqual(quiet, []); assert.equal(off.reloads.length, 0);
});
test('Native bridge: when web storage is blocked the phone backup still gets every save, and the game runs without a bridge at all', () => {
  const bridge = fakeNative(); const blocked = boot(legacySave(), { storageFails: true, native: bridge });
  blocked.click('garden-btn'); blocked.click('plant-btn');
  assert(bridge.calls.mirror.length > 0); assert.equal(blocked.writes.length, 0);
  for (const call of bridge.calls.mirror) assert.equal(JSON.parse(call.json).version, 1);
  const app = boot(legacySave()); app.click('garden-btn'); app.click('plant-btn'); assert.equal(Garden.summary(app.saved().garden).totalStages, 1);
});
testAsync('Native bridge: once a backup has been restored and a reload is pending, the page saves nothing, so it cannot overwrite the restore', async () => {
  const bridge = fakeNative({ restored: true }); const app = boot(legacySave(), { native: bridge });
  app.click('garden-btn'); app.click('plant-btn');
  await settled();
  assert.equal(app.reloads.length, 1); assert.equal(app.writes.length, 0); assert.equal(bridge.calls.mirror.length, 0);
});
// Compose the actual app, native backup bridge, and durable store ledger. Preferences can answer after the
// store has already offered a paid receipt, as happens when native bridge calls finish in a different order.
function paidRecovery({ search = '', raw, otherSave, verified = false, ledger, dropMarker = false } = {}) {
  const SAVE = 'bloomshot.save.v1', SYNC = 'bloomshot.native.synced.v1', GRANTS = 'bloomshot.grants.v1';
  const initial = raw || { ...legacySave(), powers: { sunburst: 0, lullaby: 0, beeline: 0, dandelion: 0 } };
  const receipt = { transaction: 'native-paid-recovery', productId: Powers.byId.sunburst.product, power: 'sunburst', count: 1 };
  const control = { reads: 0, mirrors: [], receipt };
  const answer = new Promise((resolve, reject) => { control.answer = value => resolve({ value }); control.reject = reject; });
  const Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: { Preferences: {
    get: () => { control.reads++; return answer; },
    set: async value => { control.mirrors.push(value); }
  } } };
  const app = boot(initial, { search, otherSave, nativeFactory: (storage, context) => {
    if (verified) storage.setItem(SYNC, '1');
    storage.setItem(GRANTS, JSON.stringify(ledger || { v: 1, baseline: true, seen: [receipt.transaction], inflight: [], owed: [receipt] }));
    if (dropMarker) { const put = storage.setItem; storage.setItem = (key, value) => { if (key !== SYNC) put(key, value); }; }
    control.store = require('../store.js').create({ storage, Capacitor, config: { products: [{ id: receipt.productId, consumable: true, power: 'sunburst', count: 1 }] } });
    context.BloomStore = control.store;
    control.bridge = require('../native.js').create({ storage, Capacitor, setTimeout: () => 1, clearTimeout: () => {} });
    return control.bridge;
  } });
  return { app, ...control, ledger: () => JSON.parse(app.storage.get(GRANTS)), main: () => JSON.parse(app.storage.get(SAVE)) };
}
testAsync('Native paid receipts never enter or acknowledge a QA save', async () => {
  const main = { ...legacySave(), powers: { sunburst: 7, lullaby: 2, beeline: 3, dandelion: 4 }, powerReceipts: ['old-main'] };
  const run = paidRecovery({ search: '?qa=1', otherSave: main });
  await run.store.init(); await settled();
  assert.equal(run.store.pendingGrants().length, 1); assert.equal(run.ledger().owed.length, 1);
  assert.deepEqual(run.main(), main, 'the real save is unchanged');
  assert.equal(run.app.saved().powers.sunburst, 0); assert.deepEqual(run.app.saved().powerReceipts, []);
  assert.equal(run.reads, 0, 'QA does not arbitrate or mirror the main backup');
  run.bridge.flush(); assert.deepEqual(run.mirrors, []);
});
testAsync('Native paid receipts wait for a delayed missing-backup answer, then deliver automatically once', async () => {
  const run = paidRecovery(), before = run.app.storage.get('bloomshot.save.v1');
  await run.store.init();
  assert.equal(run.bridge.saveReady, false); assert.equal(run.store.pendingGrants().length, 1);
  assert.equal(run.app.storage.get('bloomshot.save.v1'), before, 'startup cannot replace an unverified save');
  run.answer(null); await settled();
  assert.equal(run.bridge.saveReady, true); assert.equal(run.app.reloads.length, 0);
  assert.equal(run.main().powers.sunburst, 1); assert.deepEqual(run.main().powerReceipts, [run.receipt.transaction]);
  assert.deepEqual(run.main().progress, legacySave().progress); assert.equal(run.store.pendingGrants().length, 0);
  assert.equal(run.app.$('settings-storage').textContent, 'Saved on this device. No account needed.');
  assert.equal(run.ledger().owed.length, 0); run.store.deliver(() => { throw new Error('already delivered'); });
  assert.equal(run.main().powers.sunburst, 1);
});
testAsync('A recovered native backup reloads with its paid balance intact; the owed receipt is delivered only on the new page', async () => {
  const run = paidRecovery(); await run.store.init();
  const backup = { ...legacySave(), powers: { sunburst: 7, lullaby: 2, beeline: 3, dandelion: 4 }, powerReceipts: ['older-paid'], tutorial: true };
  run.answer(JSON.stringify(backup)); await settled();
  assert.equal(run.bridge.saveReady, false); assert.equal(run.app.reloads.length, 1);
  assert.deepEqual(run.main(), backup); assert.equal(run.ledger().owed.length, 1);
  const next = paidRecovery({ raw: run.main(), verified: true, ledger: run.ledger() });
  await next.store.init(); await settled();
  assert.equal(next.reads, 0); assert.equal(next.app.reloads.length, 0); assert.equal(next.bridge.saveReady, true);
  assert.deepEqual(next.main().powers, { sunburst: 8, lullaby: 2, beeline: 3, dandelion: 4 });
  assert.deepEqual(next.main().powerReceipts, ['older-paid', run.receipt.transaction]);
  assert.deepEqual(next.main().progress, backup.progress); assert.equal(next.ledger().owed.length, 0);
});
testAsync('Unreadable, foreign, unanswered or unverifiable native backup decisions keep paid receipts pending', async () => {
  for (const trouble of ['reject', 'foreign', 'hang', 'marker']) {
    const run = paidRecovery({ dropMarker: trouble === 'marker' }); await run.store.init();
    const before = run.app.storage.get('bloomshot.save.v1');
    if (trouble === 'reject') run.reject(new Error('Preferences unavailable'));
    if (trouble === 'foreign') run.answer(JSON.stringify({ version: 2 }));
    if (trouble === 'marker') run.answer(null);
    await settled();
    assert.equal(run.bridge.saveReady, false, trouble); assert.equal(run.app.reloads.length, 0, trouble);
    assert.equal(run.app.storage.get('bloomshot.save.v1'), before, trouble);
    assert.equal(run.ledger().owed.length, 1, trouble); assert.equal(run.store.pendingGrants().length, 1, trouble);
    run.bridge.flush(); assert.deepEqual(run.mirrors, [], trouble);
  }
});
// Levels: the map on Play, the ten-wave runs and what they save.
const depthGame = app => { const game = app.games.at(-1); assert.equal(game.mode, 'rush'); assert(game.plan, 'a level is running'); return game; };
const settleLevel = app => { for (let i = 0; i < 40; i++) app.frame(); };
test('The game opens on the level map: level 1 is open, the rest wait their turn, and a locked card never starts', () => {
  // A brand-new player gets the tutorial first; skipping it lands on the Play home, one tap from the map.
  const app = boot(undefined); app.click('tutorial-skip');
  assert.equal(app.context.bloomshotState.route, 'home'); assert.equal(app.$('home-view').hidden, false); app.click('home-levels');
  assert.equal(app.context.bloomshotState.route, 'levels'); assert.equal(app.$('levels-view').hidden, false); assert.equal(app.$('game-view').hidden, true);
  assert(app.$('rush-btn').classList.contains('active'), 'Play is the active tab');
  const map = app.$('depth-map').innerHTML;
  for (let id = 1; id <= 10; id++) assert.match(map, new RegExp(`data-depth="${id}"`));
  assert.match(map, /class="depth-card next" type="button" data-depth="1"/); assert.match(map, /class="depth-card locked" type="button" data-depth="2"/);
  assert.match(map, /Sunny Meadow/); assert.match(map, /Crystal Caves/); assert.match(map, /Clear level 3 to open/);
  assert.match(map, /class="depth-card locked paid" type="button" data-depth="5"/); assert.match(map, /Starseed Core/); assert.match(map, /Clear level 4 to try it free/);
  assert(map.indexOf('id="depth-unlock"') > map.indexOf('data-depth="5"') && map.indexOf('id="depth-unlock"') < map.indexOf('data-depth="6"'), 'the unlock sits between level 5 (the free taste) and level 6');
  assert.match(map, /Levels 5 to 10 unlock in the Bloomshot app/); assert(!map.includes('data-buy'), 'the web build sells nothing');
  const started = app.games.length;
  app.click('depth-map', { depth: '2' }); assert.equal(app.games.length, started); assert.equal(app.$('toast').textContent, 'Clear level 1 to open Root Tunnels.');
  app.click('depth-map', { depth: '5' }); assert.equal(app.games.length, started); assert.equal(app.$('toast').textContent, 'Clear level 4 to try Glowworm Lake free.');
  // A deeper level scrolls to the unlock card instead of putting a toast over it; screen readers still hear why.
  app.click('depth-map', { depth: '6' }); assert.equal(app.games.length, started); assert.equal(app.$('announcement').textContent, 'Fossil Beds is part of levels 5 to 10.');
  assert.equal(app.$('depth-unlock').scrolled, 2, 'and the map shows what the unlock holds');
  app.click('depth-map', { depth: '1' }); const game = depthGame(app);
  assert.equal(game.plan.id, 1); assert.equal(app.context.bloomshotState.theme, 'depth-meadow'); assert.equal(app.context.bloomshotState.route, 'game');
  app.frame(); assert.equal(app.$('level-label').textContent, 'Level 1 · Wave 1/10'); assert.equal(app.$('level-name').textContent, 'Sunny Meadow');
});
// The first-time tutorial, played through the app's own board and buttons the way a player would: wait about a
// second on each card, then do what it says.
const Tutorial = require('../tutorial.js');
const TRAY_GROUP = { sunburst: 'power-left', dandelion: 'power-left', beeline: 'power-right', lullaby: 'power-right' };
function tapTutorial(app, action, finger) {
  if (action === 'fire') {
    const [x, y] = finger, canvas = app.$('game-canvas');
    canvas.emit('pointerdown', { isPrimary: true, pointerId: 1, clientX: x, clientY: y }); canvas.emit('pointerup', { pointerId: 1, clientX: x, clientY: y });
  } else if (action === 'rotate') { assert(!app.$('rotate-btn').hidden, 'the Turn petal button is there to tap'); app.click('rotate-btn'); }
  else if (action === 'split') app.click('split-btn');
  else app.click(TRAY_GROUP[action.slice(6)], { power: action.slice(6) });
}
function playTutorial(app, react = .8) {
  let shown = '', since = 0, acted = false, seconds = 0;
  const box = app.$('tutorial');
  while (box.dataset.phase !== 'end' && seconds < 90) {
    app.frame(17); seconds += .017;
    const key = `${app.$('tutorial-step').textContent}|${app.$('tutorial-text').textContent}|${box.dataset.phase}`;
    if (key !== shown) { shown = key; since = 0; acted = false; } else since += .017;
    if (box.dataset.phase !== 'prompt' || acted || since < react) continue;
    const step = Tutorial.steps[parseInt(app.$('tutorial-step').textContent, 10) - 1];
    const prompt = step.prompts.find(p => p.text === app.$('tutorial-text').textContent);
    tapTutorial(app, prompt.allow[0], prompt.finger); acted = true;
  }
  return seconds;
}
test('A brand-new player starts in the tutorial; a returning player goes straight to the levels', () => {
  const fresh = boot(undefined); fresh.frame(); fresh.frame();
  assert.equal(fresh.context.bloomshotState.route, 'game'); assert.equal(fresh.$('level-name').textContent, 'How to play');
  assert.equal(fresh.$('level-label').textContent, 'Tutorial'); assert.equal(fresh.context.document.body.dataset.tutorial, 'on');
  assert.equal(fresh.$('tutorial').hidden, false); assert.equal(fresh.$('tutorial-title').textContent, 'Aim and fire');
  assert.equal(fresh.$('tutorial-step').textContent, '1 of 2'); assert.equal(fresh.saved().tutorial, false);
  const back = boot(legacySave());
  assert.equal(back.context.bloomshotState.route, 'home'); assert.equal(back.$('tutorial').hidden, true); assert.equal(back.saved().tutorial, true);
  // Someone who started a level or Rush before the tutorial existed but never finished one has seen the powerups tip.
  assert.equal(boot({ version: 1, powersMet: true }).context.bloomshotState.route, 'home');
  assert.equal(fresh.saved().powersMet, false, 'the tutorial does not count as having started a run');
});
test('The all-levels web preview opens every level in separate progress and never unlocks a native install', () => {
  const normal = legacySave(), app = boot(legacySave(), { search: '?alllevels', otherSave: normal });
  assert.equal(app.key, 'bloomshot.qa.v1'); assert.equal(app.context.bloomshotState.reviewAll, true);
  assert.match(app.$('levels-summary').textContent, /All levels preview.*separate/);
  for (const level of Depths.levels) { app.click('depth-map', { depth: String(level.id) }); assert.equal(depthGame(app).plan.id, level.id); }
  assert.deepEqual(JSON.parse(app.storage.get('bloomshot.save.v1')), normal);
  const nativeApp = boot(legacySave(), { search: '?alllevels', native: { isNative: true, restore: async () => false, mirror: () => {} } });
  assert.equal(nativeApp.key, 'bloomshot.save.v1'); assert.equal(nativeApp.context.bloomshotState.reviewAll, false);
  nativeApp.click('depth-map', { depth: '10' }); assert.equal(nativeApp.games.length, 1, 'paid level still waits for its purchase');
});
test('The web boss-review link starts wave ten and cannot bypass native purchases', () => {
  const normal = legacySave(), app = boot(legacySave(), { search: '?alllevels&bosses', otherSave: normal });
  assert.equal(app.context.bloomshotState.reviewBosses, true);
  for (let id = 1; id <= 10; id++) { app.click('depth-map', { depth: String(id) }); assert.equal(app.games.at(-1).wave, 10); }
  assert.deepEqual(JSON.parse(app.storage.get('bloomshot.save.v1')), normal);
  const phone = boot(legacySave(), { search: '?alllevels&bosses', native: { isNative: true, restore: async () => false, mirror: () => {} } });
  assert.equal(phone.context.bloomshotState.reviewBosses, false);
  phone.click('depth-map', { depth: '10' }); assert.equal(phone.games.length, 1);
});

test('Played through on the real board, the tutorial finishes in under 30 seconds, spends none of the player\'s powerups and records nothing', () => {
  const app = boot(undefined), before = app.saved();
  const seconds = playTutorial(app);
  assert.equal(app.$('tutorial').dataset.phase, 'end'); assert(seconds < 30, `took ${seconds.toFixed(1)} s`);
  assert.equal(app.$('tutorial-go').hidden, false); assert.equal(app.$('tutorial-go').textContent, 'Play level 1');
  const during = app.saved();
  assert.deepEqual(during.powers, before.powers, 'the tutorial hands out its own uses');
  assert.deepEqual(during.rush, before.rush); assert.deepEqual(during.depths, {}); assert.equal(during.garden.seeds, before.garden.seeds);
  app.click('tutorial-go');
  const game = depthGame(app); assert.equal(game.plan.id, 1); assert.equal(app.context.document.body.dataset.tutorial, '');
  assert.equal(app.$('tutorial').hidden, true); assert.equal(app.saved().tutorial, true); assert.deepEqual(app.saved().taught, [], 'the short tutorial teaches no powerups');
  assert.equal(app.$('game-hint').textContent, 'New: powerups! Tap one above Split, then fire.', 'so the powerups tip comes in the first level, in the board');
  assert.equal(app.saved().powersMet, true);
  assert.equal(boot(app.saved()).context.bloomshotState.route, 'home', 'it plays once');
});
test('While a card waits, only the control it names works; anything else just nudges the card', () => {
  const app = boot(undefined), before = app.saved().powers;
  for (let i = 0; i < 30; i++) app.frame(17);
  assert.equal(app.$('tutorial').dataset.phase, 'prompt'); const game = app.games.at(-1);
  app.click('power-left', { power: 'sunburst' }); assert.equal(game.armed, null);
  assert.equal(app.$('tutorial').dataset.nudge, '1');
  app.click('split-btn'); app.click('rotate-btn'); assert.equal(app.$('tutorial').dataset.nudge, '1', 'each blocked tap nudges again');
  assert.equal(game.balls.length, 0); assert.deepEqual(app.saved().powers, before);
  tapTutorial(app, 'fire', Tutorial.steps[0].prompts[0].finger); assert.equal(game.balls.length, 1, 'the shot on the card fires');
});
test('The petal, Split and each powerup are taught once, in play, where they are first needed; a save from before knows them', () => {
  const app = boot(undefined); app.click('tutorial-skip'); app.click('home-levels'); app.click('depth-map', { depth: '1' });
  for (let i = 0; i < 4; i++) app.frame(17);
  const game = depthGame(app), tips = [];
  const hint = () => app.$('game-hint').textContent;
  game.started = true;
  game.event('bounce', { caught: true, x: 210, y: 330 }); app.frame(17); tips.push(hint());
  assert.match(tips[0], /petal caught your seed! Tap Turn petal/);
  game.event('bounce', { caught: true, x: 210, y: 330 }); app.$('game-hint').textContent = ''; app.frame(17);
  assert.equal(hint(), '', 'said once');
  game.splitCharge = 1; game.fire(0, -300); app.frame(17);
  assert.match(hint(), /^Split is charged!/);
  app.click('power-left', { power: 'sunburst' }); assert.equal(game.armed, 'sunburst');
  assert.match(hint(), /^Sunburst: Blooms nearby flowers\. Now fire!$/);
  game.buds.push({ id: 'near', x: 210, y: game.dangerY - 20, r: 11, type: 'gold', bloomed: false }); app.frame(17);
  assert.match(hint(), /^Flowers near the line! Tap Lullaby/);
  assert.deepEqual([...app.saved().taught].sort(), ['lullaby', 'petal', 'split', 'sunburst']);
  // Taught tips stay taught after a reload, and a save from before the short tutorial never sees them.
  assert.deepEqual([...boot(app.saved()).saved().taught].sort(), ['lullaby', 'petal', 'split', 'sunburst']);
  const old = boot(legacySave()); assert.deepEqual(old.saved().taught, ['petal', 'split', 'sunburst', 'dandelion', 'beeline', 'lullaby']);
  old.click('home-levels'); old.click('depth-map', { depth: '1' }); const g = depthGame(old); g.started = true;
  old.$('game-hint').textContent = ''; g.event('bounce', { caught: true, x: 210, y: 330 }); old.frame(17);
  assert.doesNotMatch(old.$('game-hint').textContent, /Turn petal/);
});
test('Color links are named once, the first time a bloom sets one off, for new and older players alike', () => {
  const app = boot(legacySave()); app.click('home-levels'); app.click('depth-map', { depth: '1' });
  for (let i = 0; i < 4; i++) app.frame(17);
  const game = depthGame(app), bud = game.buds.find(b => !b.bloomed && !b.boss);
  // The board waits for its first seed while the opening hint's toast runs out (the harness runs no timers).
  for (let i = 0; i < 400; i++) app.frame(17);
  app.$('game-hint').textContent = '';
  game.event('bloom', { bud, combo: 1 }); app.frame(17);
  assert(!app.saved().taught.includes('color'), 'a plain bloom says nothing');
  game.event('bloom', { bud, combo: 2, linkStep: 1, via: 'color' }); app.frame(17);
  assert.equal(app.$('toast').textContent, 'Touching flowers of one color bloom together. Aim for big patches!');
  assert(app.saved().taught.includes('color'));
  for (let i = 0; i < 400; i++) app.frame(17);
  app.$('toast').textContent = ''; game.event('bloom', { bud, combo: 3, linkStep: 2, via: 'color' }); app.frame(17);
  assert.equal(app.$('toast').textContent, '', 'said once'); assert.equal(app.saved().taught.filter(id => id === 'color').length, 1);
  // A save with its own list keeps it as it was until the tip is seen; the reload keeps it taught.
  assert(boot(app.saved()).saved().taught.includes('color'));
  const listed = legacySave(); listed.taught = ['petal']; assert.deepEqual(boot(listed).saved().taught, ['petal']);
});
test('Skip ends it for good, and How to play can start it again', () => {
  const app = boot(undefined); app.frame(); app.click('tutorial-skip');
  assert.equal(app.context.bloomshotState.route, 'home'); assert.equal(app.saved().tutorial, true); assert.equal(app.$('tutorial').hidden, true);
  assert.equal(app.$('toast').textContent, 'You can play the tutorial again from the ? button.');
  app.click('help-btn'); assert.equal(app.$('tutorial-replay').hidden, false);
  app.click('tutorial-replay'); app.frame();
  assert.equal(app.context.bloomshotState.route, 'game'); assert.equal(app.$('level-name').textContent, 'How to play'); assert.equal(app.$('help-dialog').open, false);
  app.click('help-btn'); assert.equal(app.$('tutorial-replay').hidden, true, 'no replay button while it plays');
  app.$('help-dialog').close(); app.$('toast').textContent = '';
  app.click('tutorial-skip'); assert.equal(app.context.bloomshotState.route, 'home'); assert.equal(app.$('toast').textContent, '', 'the reminder only shows the first time');
});
test('The tip Skip leaves on the map is put away when Level 1 opens, so it never covers the level\'s name and score', () => {
  const app = boot(undefined); app.frame(); app.click('tutorial-skip');
  assert(app.$('toast').classList.contains('visible'), 'the tip shows on the map');
  app.click('depth-map', { depth: '1' }); app.frame();
  assert.equal(app.context.bloomshotState.route, 'game');
  assert.notEqual(app.$('toast').textContent, 'You can play the tutorial again from the ? button.', 'and is gone as the level opens');
  // A pop-up the level itself raises still shows.
  const game = app.games.at(-1); game.started = true; game.event('giftAppear', { power: 'lullaby', x: 210, y: 150 }); app.frame();
  assert(app.$('toast').classList.contains('visible')); assert.match(app.$('toast').textContent, /^Gift bubble!/);
});
// Pause. A level with a seed in the air: the page hides (a call, the home button) and comes back.
const moving = () => ({ ...legacySave(), settings: { sound: false, haptics: false, motion: true } });
function pausedLevel(raw = moving()) {
  const app = boot(raw); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app); assert(game.fire(0, -1)); app.frame(); app.frame();
  return { app, game };
}
const frames = (app, seconds) => { for (let t = 0; t < seconds - 1e-9; t += .017) app.frame(17); };
test('A phone interruption opens the Paused card; nothing moves until Resume and its 3, 2, 1 have played', () => {
  const { app, game } = pausedLevel();
  assert.equal(app.$('pause-btn').hidden, false, 'the pause button shows in a level');
  app.hide(); const time = game.time;
  assert.equal(app.$('pause-dialog').open, true, 'the card is waiting');
  assert.equal(app.$('pause-where').textContent, 'Level 1 · wave 1 of 10');
  app.show(); frames(app, 2);
  assert.equal(game.time, time, 'the board did not move behind the card');
  app.click('pause-resume'); assert.equal(app.$('pause-dialog').open, false);
  assert.equal(app.$('resume-count').hidden, false); assert.equal(app.$('resume-number').textContent, '3');
  frames(app, .65); assert.equal(app.$('resume-number').textContent, '2');
  frames(app, .6); assert.equal(app.$('resume-number').textContent, '1');
  assert.equal(game.time, time, 'still frozen while it counts');
  // A tap on the board while it counts fires nothing.
  const shots = game.shotNumber, canvas = app.$('game-canvas');
  canvas.emit('pointerdown', { isPrimary: true, pointerId: 1, clientX: 210, clientY: 120 }); canvas.emit('pointerup', { pointerId: 1, clientX: 210, clientY: 120 });
  assert.equal(game.shotNumber, shots);
  frames(app, .6);
  assert.equal(app.$('resume-count').hidden, true); assert(game.time > time, 'play picks up after the count');
});
test('With Animations off the count is a short Ready, and leaving the page while it counts brings the card back', () => {
  const { app, game } = pausedLevel({ ...legacySave(), settings: { sound: false, haptics: false, motion: false } });
  app.click('pause-btn'); assert.equal(app.$('pause-dialog').open, true, 'the header button pauses too');
  app.click('pause-resume'); assert.equal(app.$('resume-number').textContent, 'Ready…');
  const time = game.time; frames(app, 1.1); assert.equal(game.time, time);
  app.hide(); assert.equal(app.$('pause-dialog').open, true); assert.equal(app.$('resume-count').hidden, true, 'the count starts again from the card');
  app.show(); app.click('pause-resume'); frames(app, 1.3);
  assert(game.time > time, 'Ready is over in about a second');
});
test('Escape or a tap outside the card resumes through the same count; a settings card opened from it comes back to it', () => {
  const { app, game } = pausedLevel();
  app.hide(); app.show(); app.click('pause-settings');
  assert.equal(app.$('settings-dialog').open, true); assert.equal(app.$('pause-dialog').open, true, 'the Paused card waits under Settings');
  app.click('close-settings'); assert.equal(app.$('pause-dialog').open, true);
  const time = game.time; app.$('pause-dialog').close(); app.$('pause-dialog').emit('close');
  assert.equal(app.$('resume-count').hidden, false); frames(app, 1); assert.equal(game.time, time);
  // How to play opened while it counts holds the count; closing it finishes the count first.
  app.click('help-btn'); frames(app, 2); assert.equal(game.time, time); app.click('close-help');
  frames(app, .5); assert.equal(game.time, time); frames(app, .5); assert(game.time > time);
});
test('A Paused card that opens again before the last one has finished closing stays a pause, with no count under it', () => {
  const { app, game } = pausedLevel();
  app.hide(); app.show(); app.click('pause-resume'); assert.equal(app.$('resume-count').hidden, false, 'Resume counts in');
  // The page hides again before the browser has sent the first card's close event.
  app.hide(); app.show(); assert.equal(app.$('pause-dialog').open, true); assert.equal(app.$('resume-count').hidden, true);
  const time = game.time; app.$('pause-dialog').emit('close');
  assert.equal(app.$('resume-count').hidden, true, 'the late close event starts no count under the open card');
  frames(app, 3); assert.equal(game.time, time, 'and nothing moves until Resume');
  app.click('pause-resume'); frames(app, 2.5); assert(game.time > time);
});
test('Restart on the Paused card starts over at once, and Levels leaves the run waiting with a count when picked up', () => {
  let { app, game } = pausedLevel(); game.score = 900;
  app.click('pause-btn'); const count = app.games.length;
  app.click('pause-restart');
  assert.equal(app.games.length, count + 1, 'one tap restarts'); assert.equal(app.$('restart-btn').classList.contains('armed'), false);
  assert.equal(depthGame(app).plan.id, 1); assert.equal(app.$('pause-dialog').open, false);
  ({ app, game } = pausedLevel());
  app.click('pause-btn'); app.click('pause-levels');
  assert.equal(app.context.bloomshotState.route, 'levels'); assert.equal(app.$('resume-btn').hidden, false);
  const time = game.time; app.click('resume-btn');
  assert.equal(app.games.at(-1), game, 'the same run'); assert.equal(app.$('resume-count').hidden, false);
  frames(app, 1); assert.equal(game.time, time); frames(app, 1); assert(game.time > time);
  // An endless run over the card keeps its best like the Restart button does.
  app = boot(legacySave()); app.click('levels-rush-btn'); game = app.games.at(-1); game.started = true; game.score = 5000; game.wave = 4;
  app.click('pause-btn'); app.click('pause-restart');
  assert.equal(app.games.length, 2); assert.equal(app.saved().rush.best, 5000);
});
test('No Paused card over the tutorial, a result, a won or lost board, a preview or a run not yet started, and never on window blur', () => {
  const fresh = boot(undefined); fresh.frame(); assert(fresh.games.at(-1).scripted, 'the tutorial runs');
  assert.equal(fresh.$('pause-btn').hidden, true, 'the tutorial hides the pause button');
  fresh.hide(); assert.equal(fresh.$('pause-dialog').open, false); fresh.show();
  let { app, game } = pausedLevel();
  app.fire('window', 'blur'); assert.equal(app.$('pause-dialog').open, false, 'blur is not an interruption');
  app.fire('window', 'pagehide'); assert.equal(app.$('pause-dialog').open, true, 'pagehide is'); app.click('pause-resume'); frames(app, 2);
  game.wave = 6; game._lose(); frames(app, 2);
  assert.equal(app.$('result-dialog').open, true); assert.equal(app.$('pause-btn').hidden, true);
  app.hide(); assert.equal(app.$('pause-dialog').open, false, 'never over a result'); app.show();
  ({ app, game } = pausedLevel()); game.wave = 10; game._clearLevel(); for (let i = 0; i < 3; i++) app.frame();
  assert(game.over); app.hide(); assert.equal(app.$('pause-dialog').open, false, 'never over a won board'); app.show();
  app = boot(legacySave()); app.click('depth-map', { depth: '1' }); settleLevel(app);
  app.hide(); assert.equal(app.$('pause-dialog').open, false, 'nothing moves before the first seed'); app.show();
  app.click('pause-btn'); assert.equal(app.$('pause-dialog').open, true, 'though the button still pauses');
  app = boot(legacySave()); app.preview(); app.hide(); assert.equal(app.$('pause-dialog').open, false, 'never over a preview');
  assert.equal(app.$('pause-btn').hidden, true);
});
test('Clearing a level saves its stars, pays run and first-clear seeds once, opens the next level and Next starts it', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 10; game.totalBlooms = 200; game.lives = 2; game.score = 5400; game._clearLevel(); settleLevel(app);
  let saved = app.saved();
  assert.deepEqual(saved.depths, { 1: { stars: 2, best: 5400, wave: 10 } }); assert.equal(saved.garden.depthBest[1], 2);
  // Run, first clear, and two badges (no life lost on the guardian's wave, cleared from wave 1) at 5 seeds each.
  assert.equal(saved.garden.seeds, 4 + 24 + 10 + 10); assert.equal(app.$('reward-seeds').textContent, '+44 seeds');
  assert.deepEqual(saved.badges, { 1: ['guardian', 'climb'] });
  assert.equal(app.$('result-dialog').open, true); assert.equal(app.$('result-eyebrow').textContent, 'Level 1 clear!');
  assert.equal(app.$('result-stars').hidden, false); assert.match(app.$('result-message').textContent, /Level 2, Root Tunnels, is open!/);
  assert.equal(app.$('next-btn').hidden, false); assert.equal(app.$('next-btn').textContent, 'Next level'); assert.match(app.$('next-btn').getAttribute('aria-label'), /^Next level: level 2, /); assert.equal(app.$('result-garden-btn').textContent, 'All levels');
  app.click('retry-btn'); game = depthGame(app); assert.equal(game.plan.id, 1);
  game.started = true; game.wave = 10; game.totalBlooms = 200; game.lives = 2; game._clearLevel(); settleLevel(app);
  assert.equal(app.saved().garden.seeds, saved.garden.seeds + 24, 'the same stars and badges pay only the run');
  game = depthGame(app); app.click('next-btn'); game = depthGame(app);
  assert.equal(game.plan.id, 2); assert.equal(app.context.bloomshotState.theme, 'depth-roots');
  const reloaded = boot(app.saved()); assert.match(reloaded.$('depth-map').innerHTML, /class="depth-card next" type="button" data-depth="2"/);
  assert.match(reloaded.$('levels-summary').textContent, /1 of 10 cleared · 2 ★/);
});
test('A level opened by a first clear greets the player on the map until they play it', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(app);
  app.click('result-garden-btn');
  assert.match(app.$('depth-map').innerHTML, /class="depth-card next fresh" type="button" data-depth="2"/); assert.match(app.$('depth-map').innerHTML, /<span class="depth-new">New!<\/span>/);
  assert.equal((app.$('depth-map').innerHTML.match(/ fresh"/g) || []).length, 1, 'only the new level');
  app.click('depth-map', { depth: '2' }); app.click('rush-btn'); app.click('home-levels');
  assert(!app.$('depth-map').innerHTML.includes('fresh'), 'played once, it is just the next level');
  game = depthGame(app); assert.equal(game.plan.id, 2);
  app.click('depth-map', { depth: '1' }); game = depthGame(app); game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(app);
  app.click('result-garden-btn'); assert(!app.$('depth-map').innerHTML.includes('fresh'), 'a replayed level opens nothing new');
});
test('Running out of lives keeps the best wave, pays for the blooms, and Start over restarts the same level', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 6; game.totalBlooms = 90; game.score = 2100; game._lose(); settleLevel(app);
  const saved = app.saved(); assert.deepEqual(saved.depths, { 1: { stars: 0, best: 2100, wave: 6 } }); assert.deepEqual(saved.garden.depthBest, {});
  assert.equal(saved.garden.seeds, 4 + 14);
  assert.equal(app.$('result-eyebrow').textContent, 'Out of lives'); assert.equal(app.$('result-title').textContent, 'Wave 6 of 10');
  assert.equal(app.$('next-btn').hidden, true); assert.equal(app.$('retry-btn').textContent, 'Try again'); assert.equal(app.$('waves-btn').hidden, false);
  app.click('retry-btn'); game = depthGame(app); assert.equal(game.plan.id, 1); assert.equal(game.wave, 1);
  app.click('back-btn'); assert.equal(app.context.bloomshotState.route, 'levels');
  assert.match(app.$('depth-map').innerHTML, /Best: wave 6 of 10/); assert.match(app.$('depth-map').innerHTML, /class="depth-card locked" type="button" data-depth="2"/);
});
test('Back goes to the level map, and an unfinished level resumes from its card or the resume card without restarting', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); assert(game.fire(0, -1)); app.frame();
  app.click('back-btn'); assert.equal(app.context.bloomshotState.route, 'levels');
  assert.equal(app.$('resume-btn').hidden, false); assert.equal(app.$('resume-title').textContent, 'Resume level 1');
  const count = app.games.length;
  app.click('resume-btn'); assert.equal(app.context.bloomshotState.route, 'game'); assert.equal(app.games.length, count);
  app.click('rush-btn'); app.click('home-levels'); app.click('depth-map', { depth: '1' }); assert.equal(app.games.length, count); assert.equal(app.games.at(-1), game);
  app.click('restart-btn'); assert.equal(app.games.length, count + 1); assert.equal(depthGame(app).plan.id, 1);
  app.click('rush-btn'); app.click('home-levels'); app.click('levels-rush-btn'); assert.equal(app.games.at(-1).plan, null, 'Meadow Rush is endless');
});
const cleared = (...ids) => { const save = legacySave(); save.depths = Object.fromEntries(ids.map(id => [id, { stars: 2, best: 1000, wave: 10 }])); return save; };
test('The levels unlock says what it holds and what it costs, buys only through the store, and opens level 5', () => {
  const offSale = boot(cleared(1, 2, 3, 4), { store: fakeStore({ live: true, available: false }) });
  assert.match(offSale.$('depth-map').innerHTML, /Not on sale yet\. Levels 1 to 4 are free to play now\./); assert(!offSale.$('depth-map').innerHTML.includes('data-buy'));
  const store = fakeStore({ live: true, available: true }), app = boot(cleared(1, 2, 3, 4), { store });
  const map = app.$('depth-map').innerHTML;
  assert.match(map, /data-buy="bloomshot\.levels\.full">Unlock levels 5 to 10 · \$2\.99</); assert.match(map, /6 deeper levels/);
  assert.match(map, /One-time purchase, no ads/); assert.match(map, /One payment\. Restore it any time in Settings\./);
  assert.match(map, /class="depth-card paid taste next" type="button" data-depth="5"/); assert.match(map, /First 3 waves free/);
  assert.match(map, /class="depth-card locked paid" type="button" data-depth="6"/);
  const count = app.games.length;
  app.click('depth-map', { depth: '6' }); assert.equal(app.games.length, count, 'a paid level never starts before the unlock');
  app.click('depth-map', { buy: Depths.product }); assert.deepEqual(store.purchases, [Depths.product]);
  const after = app.$('depth-map').innerHTML;
  assert(!after.includes('depth-unlock'), 'the offer is gone once owned'); assert.match(after, /class="depth-card next" type="button" data-depth="5"/);
  assert.match(after, /class="depth-card locked" type="button" data-depth="6"/, 'deeper levels still open in order');
  app.click('depth-map', { depth: '5' }); const game = depthGame(app);
  assert.equal(game.plan.id, 5); assert.equal(app.context.bloomshotState.theme, 'depth-lake'); assert(game.currents.length > 0, 'the lake brings its currents');
  assert.deepEqual(app.saved().depths, cleared(1, 2, 3, 4).depths, 'buying changes no progress');
});
test('Clearing level 4 offers a free taste of level 5; with the levels owned, Next goes straight to level 5', () => {
  const free = boot(cleared(1, 2, 3)); free.click('depth-map', { depth: '4' });
  let game = depthGame(free); game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(free);
  assert.equal(free.$('result-eyebrow').textContent, 'Level 4 clear!');
  assert.equal(free.$('result-message').textContent, 'Try the first 3 waves of level 5, Glowworm Lake, free!');
  assert.equal(free.$('next-btn').hidden, false); assert.equal(free.$('next-btn').textContent, 'Try it free');
  assert(free.$('next-btn').classList.contains('button-primary'), 'the taste is play, so it is the main button');
  assert(!free.$('retry-btn').classList.contains('primary')); assert.equal(free.$('result-offer').hidden, true, 'nothing is sold on this card');
  free.click('result-garden-btn');
  assert.match(free.$('depth-map').innerHTML, /class="depth-card paid taste next fresh" type="button" data-depth="5"/, 'the map greets the taste as new');
  free.click('rush-btn'); free.click('home-levels'); free.click('depth-map', { depth: '4' }); game = depthGame(free); game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(free);
  free.click('next-btn'); game = depthGame(free);
  assert.equal(game.plan.id, 5); assert.equal(game.plan.taste, true); assert.equal(game.finalWave, 3); assert.equal(free.context.bloomshotState.theme, 'depth-lake');
  free.frame(); assert.equal(free.$('level-label').textContent, 'Level 5 · Wave 1/3');
  const owner = boot(cleared(1, 2, 3), { store: fakeStore({ owned: [Depths.entitlement] }) }); owner.click('depth-map', { depth: '4' });
  game = depthGame(owner); game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(owner);
  assert.match(owner.$('result-message').textContent, /Level 5, Glowworm Lake, is open!/); assert.equal(owner.$('next-btn').textContent, 'Next level');
  assert(owner.$('next-btn').classList.contains('button-primary'));
  owner.click('next-btn'); assert.equal(depthGame(owner).plan.id, 5);
});
test('A won level counts its score up and chimes each star; with Animations off the score shows at once', () => {
  const win = save => {
    const app = boot(save), sounds = []; app.context.BloomSound.play = (type, data) => sounds.push(type === 'star' ? `star${data.index}` : type);
    app.click('depth-map', { depth: '2' }); const game = depthGame(app);
    game.started = true; game.wave = 10; game.lives = 3; game.score = 2400; game._clearLevel();
    for (let i = 0; i < 200 && !app.$('result-dialog').open; i++) app.frame();
    assert.equal(app.$('result-dialog').open, true);
    return { app, sounds, final: app.$('result-score').textContent };
  };
  const { app, sounds, final } = win({ ...cleared(1), settings: { sound: true, haptics: true, motion: true } }), score = () => Number(app.$('result-score').textContent.replace(/\D/g, ''));
  assert(Number(final.replace(/\D/g, '')) >= 2400, 'the dialog opens with the real score in place');
  assert.match(app.$('result-stars').innerHTML, /^<span class="on" style="--i:0">★<\/span><span class="on" style="--i:1">★<\/span><span class="on" style="--i:2">★<\/span>$/);
  app.frame(); assert.equal(score(), 0, 'then counts up from zero');
  app.frame(400); assert(score() > 0 && score() < Number(final.replace(/\D/g, '')));
  for (let i = 0; i < 12; i++) app.frame(100);
  assert.equal(app.$('result-score').textContent, final); assert.deepEqual(sounds.filter(s => s.startsWith('star')), ['star0', 'star1', 'star2']);
  const still = win({ ...cleared(1), settings: { sound: true, haptics: true, motion: false } });
  for (let i = 0; i < 12; i++) still.app.frame(100);
  assert.equal(still.app.$('result-score').textContent, still.final); assert.deepEqual(still.sounds.filter(s => s.startsWith('star')), []);
});
test('A save from before powerups starts with one of each, and counts survive a reload', () => {
  const app = boot(legacySave()), saved = app.saved();
  assert.deepEqual(saved.powers, { sunburst: 1, dandelion: 1, beeline: 1, lullaby: 1 }); assert.deepEqual(saved.powerReceipts, []);
  const later = { ...saved, powers: { sunburst: 0, dandelion: 5, beeline: 2, lullaby: 0 } };
  assert.deepEqual(boot(later).saved().powers, later.powers, 'an emptied powerup stays empty after a reload');
});
test('The powerups tip waits for the first level, not the level map', () => {
  const app = boot(legacySave());
  assert.equal(app.saved().powersMet, false); assert.notEqual(app.$('toast').textContent, 'New: powerups! Tap one above Split, then fire.');
  app.click('depth-map', { depth: '1' });
  assert.equal(app.$('toast').textContent, 'New: powerups! Tap one above Split, then fire.'); assert.equal(app.saved().powersMet, true);
});
test('Picking a powerup and firing spends exactly one; picking it again first puts it back', () => {
  const app = boot(cleared(1)); app.click('depth-map', { depth: '1' });
  const game = depthGame(app);
  assert.match(app.$('power-left').innerHTML, /data-power="sunburst"/); assert.match(app.$('power-right').innerHTML, /data-power="lullaby"/);
  app.click('power-left', { power: 'sunburst' }); assert.equal(game.armed, 'sunburst');
  assert.match(app.$('power-left').innerHTML, /power-chip armed/); assert.equal(app.$('game-hint').textContent, 'Sunburst ready. Fire into a crowd!');
  app.click('power-left', { power: 'sunburst' }); assert.equal(game.armed, null); assert.equal(app.saved().powers.sunburst, 1, 'putting it back is free');
  app.click('power-left', { power: 'sunburst' }); game.fire(0, -1); app.frame();
  assert.equal(app.saved().powers.sunburst, 0); assert.equal(game.armed, null);
  app.click('power-left', { power: 'sunburst' }); assert.equal(game.armed, null);
  assert.equal(app.$('toast').textContent, 'No Sunburst left. Gift bubbles in the waves hold more.', 'an empty powerup sells nothing mid-run');
  assert.match(app.$('power-left').innerHTML, /power-chip empty/);
});
test('Lullaby waits for the first shot, then spends one', () => {
  const app = boot(cleared(1)); app.click('depth-map', { depth: '1' });
  const game = depthGame(app);
  app.click('power-right', { power: 'lullaby' }); assert.equal(game.lullaby, 0); assert.equal(app.saved().powers.lullaby, 1);
  assert.equal(app.$('toast').textContent, 'Fire your first seed, then use Lullaby.');
  game.fire(0, -1); app.frame(); app.click('power-right', { power: 'lullaby' }); app.frame();
  assert(game.lullaby > 0); assert.equal(app.saved().powers.lullaby, 0);
});
test('A caught gift is saved at once, before the run ends', () => {
  const app = boot(cleared(1)); app.click('depth-map', { depth: '1' });
  const game = depthGame(app);
  game.started = true; game._collect({ gift: 'beeline', x: 120, y: 90 }); app.frame();
  assert.equal(app.saved().powers.beeline, 2); assert.match(app.$('game-hint').textContent, /You caught a Bee Line! You have 2\./);
  assert.match(app.$('power-right').innerHTML, /aria-label="Bee Line, 2 left\./);
});
test('The powerup shelf shows counts, never sells on the web or before launch, and buys exactly one per tap', () => {
  const web = boot(legacySave()); web.click('rush-btn'); web.click('home-levels');
  assert.match(web.$('power-shelf').innerHTML, /You have 1/); assert(!web.$('power-shelf').innerHTML.includes('data-buy'));
  assert.match(web.$('power-shelf').innerHTML, /You can buy more in the Bloomshot app\. Gift bubbles in the waves hold more, free\./);
  assert.equal(web.$('power-total').textContent, '4 in your bag');
  const offSale = boot(legacySave(), { store: fakeStore({ live: true, available: false, powers: true }) }); offSale.click('rush-btn'); offSale.click('home-levels');
  assert.match(offSale.$('power-shelf').innerHTML, /Not on sale yet\./); assert(!offSale.$('power-shelf').innerHTML.includes('data-buy'));
  const store = fakeStore({ live: true, available: true, powers: true }), app = boot(legacySave(), { store }); app.click('rush-btn'); app.click('home-levels');
  assert.match(app.$('power-shelf').innerHTML, /data-buy="bloomshot\.power\.dandelion"[^>]*>Get 1 · \$0\.29</);
  assert.match(app.$('power-shelf').innerHTML, /Each button buys exactly what it says\./);
  app.click('power-shelf', { buy: 'bloomshot.power.dandelion' });
  assert.deepEqual(store.purchases, ['bloomshot.power.dandelion']); assert.equal(app.saved().powers.dandelion, 2);
  assert.deepEqual(app.saved().powerReceipts, ['T1']);
  assert.equal(store.replay('bloomshot.power.dandelion', 'T1'), true, 'a replayed purchase is acknowledged');
  assert.equal(app.saved().powers.dandelion, 2, 'and adds nothing');
  store.replay('bloomshot.power.lullaby', 'T9'); assert.equal(app.saved().powers.lullaby, 2, 'a purchase finished after a restart still arrives');
  for (const id of ['sunburst', 'beeline']) assert.equal(app.saved().powers[id], 1, 'buying one never touches the others');
});
test('Packs on the shelf: five of one kind or the bag with five of each, shown in full, each counted once', () => {
  const offSale = boot(legacySave(), { store: fakeStore({ live: true, available: false, powers: true }) }); offSale.click('rush-btn'); offSale.click('home-levels');
  assert(!offSale.$('power-shelf').innerHTML.includes('Get 5') && !offSale.$('power-shelf').innerHTML.includes('20-powerup Bag'));
  const store = fakeStore({ live: true, available: true, powers: true }), app = boot(legacySave(), { store }); app.click('rush-btn'); app.click('home-levels');
  const shelf = app.$('power-shelf').innerHTML;
  for (const p of Powers.list) assert.match(shelf, new RegExp(`data-buy="bloomshot\\.pack\\.${p.id}5"[^>]*>Get 5 · \\$0\\.49<`));
  assert.match(shelf, /20-powerup Bag/); assert.match(shelf, /5 of each, 20 in all\./); assert.match(shelf, /data-buy="bloomshot\.pack\.bag20"[^>]*>Get the bag · \$1\.00</);
  app.click('power-shelf', { buy: 'bloomshot.pack.sunburst5' });
  assert.equal(app.saved().powers.sunburst, 6);
  assert.deepEqual(['dandelion', 'beeline', 'lullaby'].map(id => app.saved().powers[id]), [1, 1, 1]);
  app.click('power-shelf', { buy: 'bloomshot.pack.bag20' });
  assert.deepEqual(app.saved().powers, { sunburst: 11, dandelion: 6, beeline: 6, lullaby: 6 });
  assert.deepEqual(app.saved().powerReceipts, ['T1', 'T2']);
  assert.equal(store.replay('bloomshot.pack.bag20', 'T2'), true); assert.equal(store.replay('bloomshot.pack.sunburst5', 'T1'), true);
  assert.deepEqual(app.saved().powers, { sunburst: 11, dandelion: 6, beeline: 6, lullaby: 6 }, 'a pack handed over again adds nothing');
  store.replay('bloomshot.pack.bag20', 'T7'); assert.deepEqual(app.saved().powers, { sunburst: 16, dandelion: 11, beeline: 11, lullaby: 11 }, 'a bag finished after a restart still arrives whole');
  assert.deepEqual(store.purchases, ['bloomshot.pack.sunburst5', 'bloomshot.pack.bag20']);
});
const tasteReady = (store) => { const app = boot(cleared(1, 2, 3, 4), store ? { store } : {}); app.click('depth-map', { depth: '5' }); return { app, game: depthGame(app) }; };
test('The free taste plays the first three waves of level 5, records no progress, and pays only for its blooms', () => {
  const { app, game } = tasteReady();
  assert.equal(game.plan.id, 5); assert.equal(game.plan.taste, true); assert.equal(game.finalWave, 3);
  const before = app.saved();
  game.started = true; game.wave = 3; game.totalBlooms = 40; game.lives = 3; game.score = 1900; game._clearLevel(); settleLevel(app);
  const after = app.saved();
  assert.deepEqual(after.depths, before.depths, 'a taste records no level progress'); assert(!after.garden.depthBest[5], 'and earns no stars');
  assert.equal(after.garden.seeds, before.garden.seeds + 6, 'its blooms and waves pay like any finished run');
  assert.equal(app.$('result-eyebrow').textContent, 'Free taste done!'); assert.equal(app.$('result-stars').hidden, true);
  assert.equal(app.$('result-message').textContent, 'Waves 4 to 10 of Glowworm Lake, and the 5 levels below it, come with the one-time unlock.');
  assert.equal(app.$('result-offer').hidden, false); assert.match(app.$('result-offer').innerHTML, /Levels 5 to 10 unlock in the Bloomshot app/);
  assert.equal(app.$('next-btn').hidden, true); assert.equal(app.$('share-btn').hidden, true, 'a taste is not a clear to share');
  app.click('retry-btn'); const again = depthGame(app); assert.equal(again.plan.taste, true, 'Play the taste again replays the taste');
  again.started = true; again.wave = 2; again._lose(); settleLevel(app);
  assert.equal(app.$('result-eyebrow').textContent, 'Out of lives'); assert.equal(app.$('result-offer').hidden, true, 'nothing is offered after a loss');
  assert.equal(app.$('result-offer').innerHTML, '');
});
test('Bought from the taste card, the unlock gives way to the full level 5', () => {
  const store = fakeStore({ live: true, available: true }), { app, game } = tasteReady(store);
  game.started = true; game.wave = 3; game.lives = 2; game._clearLevel(); settleLevel(app);
  const offer = app.$('result-offer').innerHTML;
  assert.match(offer, /data-buy="bloomshot\.levels\.full">Unlock levels 5 to 10 · \$2\.99</); assert.match(offer, /Get everything · \$6\.99/);
  app.click('result-offer', { buy: Depths.product }); assert.deepEqual(store.purchases, [Depths.product]);
  assert.equal(app.$('result-offer').hidden, true); assert.equal(app.$('next-btn').hidden, false); assert.equal(app.$('next-btn').textContent, 'Play Glowworm Lake');
  app.click('next-btn'); const full = depthGame(app); assert.equal(full.plan.id, 5); assert.equal(full.plan.taste, false); assert.equal(full.finalWave, 10);
  app.click('rush-btn'); app.click('home-levels'); assert(!app.$('depth-map').innerHTML.includes('taste'), 'owned, level 5 is just the next level');
});
test('No taste before level 4 is cleared or once the levels are owned', () => {
  const early = boot(cleared(1, 2, 3)); const count = early.games.length;
  early.click('depth-map', { depth: '5' }); assert.equal(early.games.length, count);
  const owner = boot(cleared(1, 2, 3, 4), { store: fakeStore({ owned: [Depths.entitlement] }) });
  owner.click('depth-map', { depth: '5' }); assert.equal(depthGame(owner).plan.taste, false); assert.equal(depthGame(owner).finalWave, 10);
});
test('Picking the level 5 taste up again from its map card counts in like every other paused run', () => {
  const { app, game } = tasteReady(); settleLevel(app); assert(game.fire(0, -1)); app.frame(); app.frame();
  app.click('back-btn'); assert.equal(app.context.bloomshotState.route, 'levels'); assert.equal(app.$('resume-btn').hidden, false);
  const time = game.time, count = app.games.length;
  app.click('depth-map', { depth: '5' });
  assert.equal(app.games.length, count, 'the same taste'); assert.equal(app.context.bloomshotState.route, 'game');
  assert.equal(app.$('resume-count').hidden, false, 'it counts in');
  frames(app, 1); assert.equal(game.time, time, 'nothing moves while it counts');
  frames(app, 1.5); assert(game.time > time, 'play picks up after the count');
});
test('Level records are cleaned on load and a cleared level opens the next one', () => {
  const before = legacySave(); before.depths = { 1: { stars: 9, best: -5, wave: 3 }, 2: 'bad', 3: [], 12: { stars: 1, best: 1, wave: 1 } };
  const app = boot(before); assert.deepEqual(app.saved().depths, { 1: { stars: 3, best: 0, wave: 3 } });
  assert.match(app.$('depth-map').innerHTML, /class="depth-card next" type="button" data-depth="2"/);
  for (const field of ['progress', 'rush', 'daily']) assert.deepEqual(app.saved()[field], before[field]);
  assert.deepEqual(app.saved().settings, { ...before.settings, graphics: 'maximum', frameRate: false });
});
testAsync('Buying says exactly what arrived: one, five, or the bag', async () => {
  const store = fakeStore({ live: true, available: true, powers: true }), app = boot(legacySave(), { store }); app.click('rush-btn'); app.click('home-levels');
  app.click('power-shelf', { buy: 'bloomshot.power.dandelion' }); await settled(); assert.equal(app.$('toast').textContent, '+1 Dandelion! You have 2.');
  app.click('power-shelf', { buy: 'bloomshot.pack.sunburst5' }); await settled(); assert.equal(app.$('toast').textContent, '+5 Sunburst! You have 6.');
  app.click('power-shelf', { buy: 'bloomshot.pack.bag20' }); await settled(); assert.equal(app.$('toast').textContent, '+20 powerups! 5 of each.');
  app.click('depth-map', { buy: BUNDLE }); await settled();
  assert.equal(app.$('toast').textContent, 'Complete Garden unlocked! Levels 5 to 10, Koi pools and Keepsake styles are yours.');
});

testAsync('A paid powerup or pack must fit entirely before the store can open', async () => {
  const before = legacySave(); before.powers = { sunburst: 998, dandelion: 1, beeline: 1, lullaby: 1 };
  const store = fakeStore({ live: true, available: true, powers: true }), app = boot(before, { store });
  assert.match(app.$('power-shelf').innerHTML, /data-buy="bloomshot\.pack\.sunburst5" disabled/);
  assert.match(app.$('power-shelf').innerHTML, /data-buy="bloomshot\.pack\.bag20" disabled/);
  app.click('power-shelf', { buy: 'bloomshot.pack.sunburst5' }); await settled();
  app.click('power-shelf', { buy: 'bloomshot.pack.bag20' }); await settled();
  assert.deepEqual(store.purchases, []); assert.equal(app.saved().powers.sunburst, 998);
  assert.equal(store.replay('bloomshot.pack.bag20', 'WAITING'), false, 'a delayed overflowing bag stays owed');
  assert.equal(app.saved().powers.dandelion, 1); assert(!app.saved().powerReceipts.includes('WAITING'));
  app.click('power-shelf', { buy: 'bloomshot.power.sunburst' }); await settled();
  assert.deepEqual(store.purchases, ['bloomshot.power.sunburst']); assert.equal(app.saved().powers.sunburst, 999);
  app.click('power-shelf', { buy: 'bloomshot.power.sunburst' }); await settled();
  assert.equal(store.purchases.length, 1, 'a full bag never opens the store');
});

testAsync('A powerup purchase requires a verified game save, including storage that silently drops writes', async () => {
  for (const trouble of [{ storageFails: true }, { storageDrops: true }]) {
    const store = fakeStore({ live: true, available: true, powers: true }), app = boot(legacySave(), { store, ...trouble });
    app.click('power-shelf', { buy: 'bloomshot.power.sunburst' }); await settled();
    assert.deepEqual(store.purchases, []); assert.equal(app.context.bloomshotState.storageAvailable, false);
    assert.equal(app.$('toast').textContent, 'Saving is unavailable. Reopen Bloomshot before buying. Nothing was charged.');
  }
});
const clearDepth = (app, id, lives = 3) => { app.click('depth-map', { depth: String(id) }); const game = depthGame(app); game.started = true; game.wave = 10; game.lives = lives; game.score = 5400; game._clearLevel(); settleLevel(app); return game; };
testAsync('A level clear shares a short note and the web link through the phone\'s share sheet', async () => {
  const shared = [], play = 'https://play.google.com/store/apps/details?id=dev.bloomshot.game';
  const bridge = { ...fakeNative(), link: play, share: async payload => { shared.push(payload); return { ok: true, via: 'sheet' }; } };
  const app = boot(cleared(1, 2, 3, 4), { native: bridge, store: fakeStore({ owned: [Depths.entitlement] }) });
  clearDepth(app, 5, 2); assert.equal(app.$('share-btn').hidden, false);
  app.click('share-btn'); await settled();
  assert.equal(shared.length, 1); assert.equal(shared[0].url, play, 'the app shares the link it was given (the Play Store page on Android)');
  assert.equal(shared[0].text, 'Bloomshot · Level 5, Glowworm Lake 🌸\n⭐⭐ 2/3 · 5,400 points');
  const lost = boot(cleared(1)); lost.click('depth-map', { depth: '2' }); const game = depthGame(lost); game.started = true; game.wave = 4; game._lose(); settleLevel(lost);
  assert.equal(lost.$('share-btn').hidden, true, 'a lost level has nothing to share');
});
testAsync('A new Meadow Rush best can be shared; without a share sheet the note is copied for pasting', async () => {
  const app = boot(legacySave(), { native: { ...fakeNative(), link: 'https://vexno1r.github.io/Bloomshot/' } }); let copied = null;
  app.context.navigator.clipboard = { writeText: async text => { copied = text; } };
  app.finishRush(); for (let i = 0; i < 40; i++) app.frame();
  assert.equal(app.$('share-btn').hidden, false);
  app.click('share-btn'); await settled();
  assert.equal(copied, 'Bloomshot · Meadow Rush 🌼\nNew best: wave 3 · 3,200 points\nhttps://vexno1r.github.io/Bloomshot/');
  assert.equal(app.$('toast').textContent, 'Copied! Paste it in a chat.');
  app.click('retry-btn'); app.finishRush(); for (let i = 0; i < 40; i++) app.frame();
  assert.equal(app.$('share-btn').hidden, true, 'a run that sets no new best shows no share');
});
testAsync('The daily garden shares its number, stars and a tiny picture of each shot, like a word-game grid', async () => {
  const shared = [], bridge = { ...fakeNative(), link: 'https://vexno1r.github.io/Bloomshot/', share: async payload => { shared.push(payload); return { ok: true }; } };
  const app = boot(legacySave(), { today: SATURDAY, native: bridge }); app.click('garden-btn'); app.click('daily-btn');
  const game = app.games.at(-1), total = game.buds.length;
  // Three shots: one misses, one blooms a few, the last blooms the rest and wins.
  const bloom = count => game.buds.slice(0, count).forEach(bud => { bud.bloomed = true; });
  game.event('ready', { blooms: 0 }); app.frame();
  bloom(Math.ceil(total * .3)); game.event('ready', { blooms: game.bloomedCount }); app.frame();
  bloom(total); finishDaily(app);
  assert.equal(app.$('share-btn').hidden, false);
  app.click('share-btn'); await settled();
  assert.match(shared[0].text, /^Bloomshot daily garden #3\n⭐+ \d\/3\n🍂🌷💐$/u);
  const cancelled = { ...fakeNative(), share: async () => ({ ok: false, cancelled: true }) }, quiet = boot(legacySave(), { today: SATURDAY, native: cancelled });
  quiet.click('garden-btn'); quiet.click('daily-btn'); finishDaily(quiet); quiet.click('share-btn'); await settled();
  assert.notEqual(quiet.$('toast').textContent, 'Sharing is not available here.', 'closing the share sheet is not an error');
  const copier = { ...fakeNative(), share: async () => ({ ok: true, via: 'copied' }) }, copy = boot(legacySave(), { today: SATURDAY, native: copier });
  copy.click('garden-btn'); copy.click('daily-btn'); finishDaily(copy); copy.click('share-btn'); await settled();
  assert.equal(copy.$('toast').textContent, 'Copied! Paste it in a chat.', 'a share that fell back to the clipboard says so');
  const none = { ...fakeNative(), share: async () => ({ ok: false }) }, stuck = boot(legacySave(), { today: SATURDAY, native: none });
  stuck.click('garden-btn'); stuck.click('daily-btn'); finishDaily(stuck); stuck.click('share-btn'); await settled();
  assert.equal(stuck.$('toast').textContent, 'Sharing is not available here.');
});
testAsync('Private test builds hide Share and never send an unpublished link, even after a new best', async () => {
  for (const native of [null, { ...fakeNative(), link: '', links: { web: '' }, share: async () => { throw new Error('Private sharing must stay closed'); } }]) {
    const app = boot(legacySave(), { native }); let copied = false;
    app.context.navigator.clipboard = { writeText: async () => { copied = true; } };
    app.finishRush(); for (let i = 0; i < 40; i++) app.frame();
    assert.equal(app.$('share-btn').hidden, true);
    app.click('share-btn'); await settled(); assert.equal(copied, false);
  }
});
// The wave picker: a level starts again from wave 1 or any wave reached, free, with fewer stars the later it starts.
const pick = (app, wave) => { app.click('waves-btn'); assert.equal(app.$('waves-dialog').open, true); app.click('waves-grid', { wave: String(wave) }); return depthGame(app); };
test('A lost level offers Pick a wave: every wave reached is open, with its star cap, and a pick starts there with three fresh lives', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 7; game.score = 2400; game.lives = 0; game._lose(); settleLevel(app);
  assert.equal(app.$('result-dialog').open, true); assert.equal(app.$('result-eyebrow').textContent, 'Out of lives');
  assert.equal(app.$('waves-btn').hidden, false);
  assert.equal(app.$('checkpoint-btn').hidden, true, 'Try the boss waits for a guardian loss');
  assert.equal(app.$('retry-btn').textContent, 'Try again');
  assert.match(app.$('result-message').textContent, /Pick a wave to start from any wave you reached\.$/);
  app.click('waves-btn'); assert.equal(app.$('waves-dialog').open, true);
  const grid = app.$('waves-grid').innerHTML;
  assert.equal((grid.match(/class="wave-chip/g) || []).length, 10);
  assert.equal((grid.match(/ disabled/g) || []).length, 3, 'waves 8 to 10 are not reached yet');
  assert.match(grid, /aria-label="Wave 1, up to 3 stars"/); assert.match(grid, /aria-label="Wave 5, up to 2 stars"/);
  assert.match(grid, /aria-label="Wave 6, up to 1 star"/); assert.match(grid, /aria-label="Wave 8, not reached yet"/);
  assert.match(fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), /id="waves-note"[^>]*>[^<]*Seeds and XP count the waves you play\./);
  app.click('waves-grid', { wave: '9' }); assert.equal(depthGame(app), game, 'a wave not reached starts nothing');
  const count = app.games.length;
  app.click('waves-grid', { wave: '4' }); game = depthGame(app);
  assert.equal(app.games.length, count + 1, 'a new run'); assert.equal(game.plan.id, 1); assert.equal(game.plan.taste, false);
  assert.equal(game.wave, 4); assert.equal(game.startWave, 4); assert.equal(game.lives, 3); assert.equal(game.score, 0);
  assert.equal(app.$('result-dialog').open, false); assert.equal(app.$('waves-dialog').open, false); assert.equal(app.$('waves-btn').hidden, true);
  app.frame(); assert.equal(app.$('level-label').textContent, 'Level 1 · Wave 4/10');
  // The picker has no limit, and Try again begins at wave 1.
  game.started = true; game.wave = 9; game._lose(); settleLevel(app);
  assert.equal(app.$('waves-btn').hidden, false);
  app.click('retry-btn'); game = depthGame(app); assert.equal(game.wave, 1, 'Try again begins at wave 1'); assert.equal(game.startWave, 1);
});
test('A level that never got past wave 1 offers no picker, on its result or its map card', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); game.started = true; game._lose(); settleLevel(app);
  assert.equal(app.$('waves-btn').hidden, true); assert.match(app.$('result-message').textContent, /Try a new angle\.$/);
  app.click('result-garden-btn'); app.frame();
  assert(!app.$('depth-map').innerHTML.includes('data-waves'), 'no Waves button on the map');
});
test('A picked-wave run pays seeds and XP only for the waves it played, so a late start is never a seed farm', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 6; game._lose(); settleLevel(app);
  const seeds = () => app.saved().garden.seeds, xp = () => app.saved().rank?.xp || 0, before = seeds(), xpBefore = xp();
  game = pick(app, 6); assert.equal(game.startWave, 6);
  game.started = true; game._lose(); settleLevel(app);
  assert.equal(seeds() - before, 0, 'losing straight away at wave 6 earns nothing for waves 1 to 5');
  const one = xp() - xpBefore;
  game = pick(app, 6);
  game.started = true; game.wave = 8; game.totalBlooms = 40; game._lose(); settleLevel(app);
  assert.equal(seeds() - before, 4 + 2, 'forty blooms and the two waves it cleared');
  assert.equal(xp() - xpBefore - one, Rank.forRun({ kind: 'level', won: false, stars: 0, waves: 3 }), 'XP for the three waves it played');
});
test('Stars from a picked wave: up to two from waves 2 to 5, one from wave 6 on, and the card says how to earn three', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 8; game._lose(); settleLevel(app);
  game = pick(app, 6); assert.equal(game.startWave, 6);
  game.started = true; game.wave = 10; game.lives = 3; game.score = 5000; game._clearLevel(); settleLevel(app);
  assert.equal(game.stars, 1); assert.equal(app.saved().depths[1].stars, 1, 'three lives kept, but one star from wave 6');
  assert.equal(app.$('result-message').textContent, 'Cleared from wave 6! Level 2 is open. Start at wave 1 for ★★★.');
  assert.equal(app.$('checkpoint-btn').hidden, true); assert.equal(app.$('retry-btn').textContent, 'Replay');
  assert.equal(app.$('waves-btn').hidden, false, 'a cleared level can still pick a wave');
  game = pick(app, 3); game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(app);
  assert.equal(game.stars, 2); assert.equal(app.saved().depths[1].stars, 2, 'two from wave 3');
  // Replay starts the full run from wave 1, which can still earn the third star.
  app.click('retry-btn'); game = depthGame(app); assert.equal(game.wave, 1); assert.equal(game.startWave, 1);
  game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(app);
  assert.equal(app.saved().depths[1].stars, 3);
});
test('Nothing is offered for sale after a loss, even with the picker showing, and a free taste has no picker', () => {
  const store = fakeStore({ live: true, available: true }), app = boot(cleared(1, 2, 3), { store });
  app.click('depth-map', { depth: '4' });
  let game = depthGame(app); game.started = true; game.wave = 7; game._lose(); settleLevel(app);
  assert.equal(app.$('waves-btn').hidden, false); assert.equal(app.$('result-offer').hidden, true); assert.equal(app.$('result-offer').innerHTML, '');
  game = pick(app, 6); assert.equal(game.plan.id, 4); assert.equal(game.wave, 6);
  game.started = true; game.wave = 6; game._lose(); settleLevel(app);
  assert.equal(app.$('result-offer').hidden, true); assert.deepEqual(store.purchases, [], 'no purchase was started');
  const taste = boot(cleared(1, 2, 3, 4), { store: fakeStore({ live: true, available: true }) }); taste.click('depth-map', { depth: '5' });
  const sample = depthGame(taste); assert.equal(sample.plan.taste, true);
  sample.started = true; sample.wave = 3; sample._lose(); settleLevel(taste);
  assert.equal(taste.$('checkpoint-btn').hidden, true); assert.equal(taste.$('waves-btn').hidden, true); assert.equal(taste.$('result-offer').hidden, true);
});
test('Locked and unowned levels never offer the picker, even with waves reached in the save', () => {
  // A save that reached wave 7 of levels 3 and 6 (say from an earlier unlock on another device) without owning levels 5 to 10.
  const raw = cleared(1); raw.reached = { 3: 7, 6: 7 }; raw.depths[6] = { stars: 0, best: 500, wave: 7 };
  const app = boot(raw, { store: fakeStore({ live: true, available: true }) });
  const map = app.$('depth-map').innerHTML;
  assert(!map.includes('data-waves="3"'), 'level 3 is not open yet'); assert(!map.includes('data-waves="6"'), 'level 6 is not owned');
  assert.match(map, /data-waves="1"/, 'level 1, cleared, offers it');
  app.click('depth-map', { waves: '6' }); assert.equal(app.$('waves-dialog').open, false, 'a forged tap opens nothing');
  app.click('depth-map', { waves: '1' }); assert.equal(app.$('waves-dialog').open, true);
  app.click('waves-grid', { wave: '10' }); const game = depthGame(app); assert.equal(game.plan.id, 1); assert.equal(game.startWave, 10);
});
test('The map card offers Waves beside an open level once a wave past the first is reached; old saves read their best wave', () => {
  // An older save has no reached field: the picker reads each level's own furthest wave, and loading adds nothing.
  const raw = legacySave(); raw.depths = { 1: { stars: 2, best: 900, wave: 10 }, 2: { stars: 0, best: 400, wave: 4 } };
  const app = boot(raw); assert(!Object.hasOwn(app.saved(), 'reached'), 'nothing added on load');
  const map = app.$('depth-map').innerHTML;
  assert.match(map, /<li class="depth-stop depth-node has-waves"[^>]*data-key="meadow"/);
  assert.match(map, /data-waves="1" aria-label="Pick a wave for level 1\. Reached wave 10\."/);
  assert.match(map, /data-waves="2" aria-label="Pick a wave for level 2\. Reached wave 4\."/);
  app.click('depth-map', { waves: '2' }); const grid = app.$('waves-grid').innerHTML;
  assert.equal((grid.match(/ disabled/g) || []).length, 6, 'waves 5 to 10 wait');
  assert.equal(app.$('waves-eyebrow').textContent, `Level 2 · ${Depths.level(2).name}`);
  app.click('close-waves'); assert.equal(app.$('waves-dialog').open, false);
  // Reaching a wave notes it at once (save.reached), so a run given up part way still counts.
  app.click('depth-map', { depth: '2' }); const game = depthGame(app); game.started = true; game.wave = 4; game.drops = []; game._loadWave(); app.frame();
  assert.deepEqual(app.saved().reached, { 2: 5 });
  // A damaged field is cleaned on load: unknown levels, wave 1 and junk are dropped.
  const messy = legacySave(); messy.reached = { 1: 4, 2: 1, 3: 'x', 4: 11, 12: 5 };
  assert.deepEqual(boot(messy).saved().reached, { 1: 4, 4: 10 });
});
test('One loss at any level\'s guardian offers a free boss-only run, for one star at most, and remembers the offer after reloading', () => {
  const store = fakeStore({ owned: [Depths.entitlement], live: true, available: true });
  // Before any guardian loss, a late loss offers the wave picker only.
  const app = boot(cleared(1, 2, 3, 4), { store }); app.click('depth-map', { depth: '5' });
  let game = depthGame(app); game.started = true; game.wave = 8; game._lose(); settleLevel(app);
  assert(!app.saved().bossLosses?.[5]); assert.equal(app.$('checkpoint-btn').hidden, true); assert.equal(app.$('waves-btn').hidden, false);
  app.click('retry-btn'); game = depthGame(app); game.started = true; game.wave = 10; game.bossReached = true; game._lose(); settleLevel(app);
  assert.equal(app.saved().bossLosses[5], 1); assert.equal(app.$('checkpoint-btn').textContent, 'Try the boss');
  assert.equal(app.$('checkpoint-btn').hidden, false); assert(app.$('checkpoint-btn').classList.contains('primary'));
  assert.match(app.$('result-message').textContent, /So close! Try the boss.*free.*one star/); assert.equal(app.$('result-offer').hidden, true);
  assert.deepEqual(store.purchases, []); app.click('checkpoint-btn'); game = depthGame(app);
  assert.equal(game.startWave, 10); assert.equal(game.wave, 10); assert.equal(game.lives, 3); assert.equal(game.score, 0);
  game.started = true; game.lives = 3; game._clearLevel(); settleLevel(app);
  assert.equal(game.stars, 1); assert.equal(app.saved().depths[5].stars, 1);
  assert.match(app.$('result-message').textContent, /Cleared from wave 10.*wave 1 for ★★★/);
  const reloaded = boot(app.saved(), { store }); reloaded.click('depth-map', { depth: '5' }); game = depthGame(reloaded);
  game.started = true; game._lose(); settleLevel(reloaded);
  assert.equal(reloaded.saved().bossLosses[5], 1, 'an earlier-wave loss is not another boss loss');
  assert.equal(reloaded.$('checkpoint-btn').textContent, 'Try the boss');
  assert.doesNotMatch(reloaded.$('result-message').textContent, /So close!/, 'a wave-1 loss is not called close');
});
test('Try the boss comes on the free levels too, from the first guardian loss, and a boss-only win never beats its one-star cap', () => {
  const app = boot({ version: 1, tutorial: true, powersMet: true, podMet: true, settings: { sound: false, haptics: false, motion: false } });
  app.click('depth-map', { depth: '1' });
  let game = depthGame(app); game.started = true; game.wave = 10; game.bossReached = true; game._lose(); settleLevel(app);
  assert.equal(app.saved().bossLosses[1], 1); assert.equal(app.$('checkpoint-btn').hidden, false); assert.equal(app.$('checkpoint-btn').textContent, 'Try the boss');
  app.click('checkpoint-btn'); game = depthGame(app); assert.equal(game.plan.id, 1); assert.equal(game.startWave, 10); assert.equal(game.lives, 3);
  game.started = true; game.lives = 3; game._clearLevel(); settleLevel(app);
  assert.equal(app.saved().depths[1].stars, 1, 'three lives kept, still one star');
  // A wave-1 replay can still earn every star after a boss-only win.
  app.click('retry-btn'); game = depthGame(app); assert.equal(game.startWave, 1);
  game.started = true; game.wave = 10; game.lives = 3; game._clearLevel(); settleLevel(app);
  assert.equal(app.saved().depths[1].stars, 3);
});
test('Boss retry history is additive, validates individual fields, and never removes existing stars', () => {
  const raw = cleared(1, 2, 3, 4); raw.bossLosses = { 4: 2, 5: 3, 6: -1, 7: '2', 8: 1.5, 99: 4 };
  const app = boot(raw); assert.deepEqual(app.saved().depths, raw.depths);
  assert.deepEqual(app.saved().bossLosses, { 4: 2, 5: 3 });
  app.click('depth-map', { depth: '4' }); const game = depthGame(app);
  game.started = true; game.wave = 10; game.bossReached = true; game._lose(); settleLevel(app);
  assert.equal(app.$('checkpoint-btn').textContent, 'Try the boss', 'an older save\'s losses on a free level offer it too');
  assert.equal(app.saved().bossLosses[4], 3); assert.equal(app.saved().depths[4].stars, raw.depths[4].stars);
});
test('Super Bloom, trick shots and long chains reach the board, the hint line and the run summary', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); game.started = true; game.status = 'flying'; app.frame();
  game._charge(28.8, { by: 1 }); app.frame();
  assert.equal(app.$('fever-banner').hidden, false); assert.equal(app.$('fever-banner').textContent, 'Super Bloom!');
  assert.equal(app.$('fever-banner').getAttribute('aria-label'), 'Super Bloom, double points');
  assert(Number(app.$('game-canvas').dataset.superBloom) > 5); assert.equal(app.$('game-canvas').dataset.sun, '0.00');
  assert.equal(app.$('game-hint').textContent, 'Super Bloom! Seeds fly through flowers.');
  assert(game.floaters.some(f => f.kind === 'wave' && f.text === 'Super Bloom!' && f.label === 'seeds fly through flowers'), 'the first one says what it does');
  game.superBloom = .001; app.frame();
  assert.equal(game.superBloom, 0); assert.equal(app.$('fever-banner').hidden, true);
  assert.equal(app.$('game-hint').textContent, 'Drag up, let go. Crowns bloom the buds they touch.', 'the wave hint comes back');
  game.floaters = []; game._charge(48, { by: 1 }); app.frame();
  // Later ones leave the middle of the board to the flowers: the gold sky, the banner (straight away) and the hint say it.
  assert(!game.floaters.some(f => f.kind === 'wave' && f.text === 'Super Bloom!'), 'later ones keep the board clear');
  assert.equal(app.$('fever-banner').hidden, false); assert(app.$('fever-banner').classList.contains('soon'), 'the banner comes at once');
  assert.equal(app.$('game-hint').textContent, 'Super Bloom! Double points.');
  // A new wave's ribbon rides the same top edge as the banner: the banner steps aside while the ribbon shows.
  const body = app.context.document.body;
  assert.equal(body.dataset.ribbon, '', 'no ribbon yet');
  game.floaters.push({ kind: 'title', size: 'small', x: 210, y: 32, life: .9, maxLife: .9, text: 'Wave 2 of 10', label: '' }); app.frame();
  assert.equal(body.dataset.ribbon, 'on', 'the banner makes way for "Wave 2 of 10"');
  game.floaters = game.floaters.filter(f => !(f.kind === 'title' && f.size === 'small')); app.frame();
  assert.equal(body.dataset.ribbon, '', 'and comes back once it has gone');
  const bud = game.buds.find(b => !b.bloomed); game._trick('bank', bud, 1, false); app.frame();
  const stamp = game.floaters.find(f => f.kind === 'trick');
  assert.deepEqual({ trick: stamp.trick, text: stamp.text, label: stamp.label }, { trick: 'bank', text: 'Bank shot!', label: '+300' });
  assert(stamp.y > game.dangerY && stamp.y < 545, 'the stamp lands in the lane by the pod, under the danger line, clear of the flowers');
  assert.equal(app.$('announcement').textContent, 'Bank shot!');
  // One stamp at a time, at most one every two seconds; the trick still counts and is announced.
  const tricks = game.trickCount; game._trick('rebound', bud, 1, false); app.frame();
  assert.equal(game.floaters.filter(f => f.kind === 'trick').length, 1); assert.equal(game.floaters.find(f => f.kind === 'trick').trick, 'bank');
  assert.equal(game.trickCount, tricks + 1); assert.equal(app.$('announcement').textContent, 'Rebound!');
  // Praise waits for real chains: nothing at 5, the first word at 8, the next at 16.
  const praise = () => game.floaters.filter(f => f.kind === 'combo').map(f => f.text);
  game.floaters = []; game.event('bloom', { bud, gain: 100, combo: 5, mult: 2, chain: false }); app.frame(); assert.deepEqual(praise(), []);
  game.event('bloom', { bud, gain: 100, combo: 8, mult: 2, chain: false }); app.frame(); assert.deepEqual(praise(), ['Lovely!']);
  game.event('bloom', { bud, gain: 100, combo: 16, mult: 4, chain: false }); app.frame(); assert.deepEqual(praise(), ['Blooming!']);
  // Past 50 the praise keeps coming at 75, 100 and 125 (with Animations off, the words without the rings).
  for (const [combo, word] of [[75, 'Spectacular!'], [100, 'Unstoppable!'], [125, 'Mythical!']]) {
    game.floaters = []; game.particles = []; game.event('bloom', { bud, gain: 100, combo, mult: 5, chain: false }); app.frame();
    assert.deepEqual(praise(), [word]); assert.equal(game.floaters.find(f => f.kind === 'combo').label, `${combo} in a row`);
    assert.equal(game.particles.filter(p => p.kind === 'ring').length, 0, 'no rings with Animations off');
  }
  game.event('bloom', { bud, gain: 100, combo: 16, mult: 4, chain: false }); app.frame();
  game.event('chainEnd', { chain: 6 }); app.frame(); assert.deepEqual(praise(), ['Blooming!'], 'a short chain ends quietly');
  game.event('chainEnd', { chain: 17 }); app.frame(); assert.deepEqual(praise(), ['17 in a row!']);
  // The endless run's summary counts its trick shots.
  app.click('back-btn'); app.click('levels-rush-btn');
  const run = app.games.at(-1); assert.equal(run.plan, null); run.started = true; run.trickCount = 3; run.totalBlooms = 30; run.wave = 4; run._lose(); settleLevel(app);
  assert.match(app.$('result-message').textContent, / · 3\u00a0tricks$/); assert.equal(app.$('checkpoint-btn').hidden, true);
});
test('A bloom throws its own colour\'s shapes, more of them down a chain, with light rays at 5, 10 and 20', () => {
  const app = boot(moving()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app); game.started = true; game.status = 'flying'; app.frame();
  const bud = game.buds.find(b => !b.bloomed);
  const at = (combo, type) => { frames(app, .2); game.particles = []; game.event('bloom', { bud: { ...bud, type }, gain: 10, combo, mult: 1, chain: false }); app.frame(); return game.particles; };
  for (const [type, shape] of [['gold', 'star'], ['coral', 'heart'], ['sky', 'drop'], ['lilac', 'gem'], ['poppy', 'blossom5']])
    assert(at(2, type).some(p => p.kind === 'shape' && p.shape === shape), `${type} throws ${shape}s`);
  const shapes = combo => at(combo, 'gold').filter(p => p.kind === 'shape').length;
  assert(shapes(12) > shapes(1), 'a long chain throws more');
  for (const combo of [5, 10, 20, 30]) assert(at(combo, 'gold').some(p => p.kind === 'streak'), `rays at ${combo}`);
  for (const combo of [4, 6, 11]) assert(!at(combo, 'gold').some(p => p.kind === 'streak'), `no rays at ${combo}`);
  assert(!at(4, 'gold').some(p => p.chain) && at(6, 'gold').some(p => p.chain), 'a chain ring from 5 in a row');
  frames(app, .3); game.floaters = []; game.event('bloom', { bud, gain: 10, combo: 1, mult: 1, chain: false }); app.frame();
  const pop = game.floaters.find(f => f.kind === 'pop'); assert(pop && pop.fly && !pop.guard, 'score pops fly to the score');
});
test('Super Bloom turns up the scene\'s colour while it lasts', () => {
  const app = boot(moving()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app); game.started = true; app.frame();
  const body = app.context.document.body;
  assert.equal(body.dataset.fever || '', '', 'calm before');
  game.superBloom = 3; app.frame(); assert.equal(body.dataset.fever, 'on', 'on during Super Bloom');
  game.superBloom = 0; app.frame(); assert.equal(body.dataset.fever, '', 'and off after');
});
test('The heat meter under the score fills and warms with the chain', () => {
  const app = boot(moving()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app); game.started = true; app.frame();
  const meter = app.$('heat-meter');
  game.combo = 1; game.lastHitAt = game.time; app.frame(); assert.equal(meter.hidden, true, 'hidden for a single bloom');
  game.combo = 2; game.lastHitAt = game.time; app.frame(); assert.equal(meter.hidden, false, 'shown from 2 in a row');
  const low = Number(meter.getAttribute('aria-valuenow'));
  game.combo = 30; game.lastHitAt = game.time; app.frame();
  assert(Number(meter.getAttribute('aria-valuenow')) > low, 'fills');
  assert(meter.classList.contains('blazing'), 'and blazes past 25');
  assert.equal(meter.getAttribute('aria-valuetext'), '30 in a row');
  game.combo = 0; app.frame(); assert.equal(meter.hidden, true, 'gone when the chain breaks');
});
test('Chain milestones past 50 open wider rings around the flower each time', () => {
  const app = boot(moving()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app); game.started = true; game.status = 'flying'; app.frame();
  const bud = game.buds.find(b => !b.bloomed);
  const praise = () => game.floaters.filter(f => f.kind === 'combo').map(f => f.text);
  // A milestone's hit-stop holds the next frame or two, so each bloom is given a few frames to land.
  const ringsAt = combo => { frames(app, .2); game.floaters = []; game.particles = []; game.event('bloom', { bud, gain: 100, combo, mult: 5, chain: false }); frames(app, .12); return game.particles.filter(p => p.kind === 'ring' && !p.chain); }; // (chain: the chain step's own ring)
  const reach = rings => Math.max(...rings.map(r => r.size + r.grow));
  assert.equal(ringsAt(50).length, 0, 'the old milestones keep their look');
  const r75 = ringsAt(75); assert.deepEqual(praise(), ['Spectacular!']);
  const r100 = ringsAt(100), r125 = ringsAt(125);
  assert(r75.length >= 2 && r100.length > r75.length && r125.length > r100.length, 'more rings each time');
  assert(reach(r100) > reach(r75) && reach(r125) > reach(r100), 'and wider');
  assert(r125.every(r => Math.hypot(r.x - bud.x, r.y - bud.y) < 1), 'around the flower that hit the milestone');
  assert.equal(ringsAt(76).length, 0); assert.deepEqual(praise(), [], 'only the milestones themselves');
});
test('From 8 in a row a level\'s seeds wear the long-chain rim, while the rainbow stays Super Bloom\'s', () => {
  const app = boot(moving()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app); assert(game.fire(0, -1)); app.frame(); app.frame();
  const ball = () => game.balls[0];
  assert(ball(), 'a seed is in the air');
  game.combo = 7; game.lastHitAt = game.time; app.frame(); assert.equal(ball().chainHot, false, 'not before 8');
  game.combo = 8; game.lastHitAt = game.time; app.frame(); assert.equal(ball().chainHot, true, 'from 8 in a row');
  assert.equal(ball().hot, false, 'the rainbow hot trail stays off in levels');
  assert.equal(ball().heat, 0, 'the flame starts gold at 8');
  game.combo = 24; game.lastHitAt = game.time; app.frame(); assert(ball().heat > .45 && ball().heat < .55, 'and heats up as the chain grows');
});
test('Boss tells name the flower change in the hint and announce both the attack and the change', () => {
  const app = boot(legacySave()); app.click('depth-map', { depth: '1' });
  const game = depthGame(app); settleLevel(app);
  game.wave = 9; game._loadWave(); game.started = true; game.status = 'flying';
  game.bossState.next = 0; game.step(.02);
  const warning = game.bossWarning;
  assert(warning.flowerText, 'the actual controller supplied an eligible flower tell');
  app.frame();
  assert.equal(app.$('game-hint').textContent, warning.flowerText);
  // The wave began in the same frame here, so the one announcement carries the wave's line first, then the warning.
  const said = app.$('announcement').textContent;
  assert(said.startsWith('Wave 10 of 10.') && said.endsWith(`${warning.name}: ${warning.text} ${warning.flowerText}`), said);
  game.event('bossWarning', { name: 'Old Sunny', text: 'Quick sprouts! Pop both.' }); app.frame();
  assert.equal(app.$('announcement').textContent, 'Old Sunny: Quick sprouts! Pop both.', 'a warning in a later frame is read on its own');
  assert.equal(app.$('game-hint').textContent, 'Quick sprouts! Pop both.', 'no flower change keeps the main attack hint');
});

test('The seed pod in the app: its tip shows once and is saved, the hint and sign follow the pod, a held aim waits for its seed, and refund sparks stay few', () => {
  const app = boot({ ...legacySave(), settings: { sound: false, haptics: false, motion: true } });
  assert.equal(app.saved().podMet, false, 'an older save has not met the pod yet');
  app.click('depth-map', { depth: '1' }); const game = depthGame(app); settleLevel(app);
  // A still board with one flower far off in a corner and nothing to bounce off, so straight-up shots feed nothing.
  const far = { id: 'far', group: 'far', x: 40, y: 60, baseX: 40, startY: 60, r: 11, type: 'gold', relay: false, hp: 1, maxHp: 1, fall: 1, sway: 0, swayW: 0, swayPhase: 0, hitAt: -100, bloomed: false, bloomAt: -100 };
  game.buds = [far]; game.descentSpeed = 0; game.drops = []; game.bumpers = []; game.giftAt = null; game.giftChance = 0;
  const canvas = app.$('game-canvas'), hint = () => app.$('game-hint').textContent, label = () => app.$('guide-label').textContent;
  const press = (x, y) => canvas.emit('pointerdown', { isPrimary: true, pointerId: 1, clientX: x, clientY: y });
  const release = (x, y) => canvas.emit('pointerup', { pointerId: 1, clientX: x, clientY: y });
  const wait = ms => { for (let t = 0; t < ms; t += 17) app.frame(17); };
  const until = (check, ms = 6000) => { for (let t = 0; t < ms && !check(); t += 17) app.frame(17); assert(check(), 'timed out'); };
  app.$('toast').textContent = '';
  for (let i = 0; i < 4; i++) { press(210, 120); release(210, 120); wait(220); }
  assert.equal(game.shotNumber, 4); assert.equal(game.pod, 0);
  assert.equal(app.$('toast').textContent, 'Your pod holds 4 seeds. Quick hits grow new ones!'); assert.equal(app.saved().podMet, true);
  app.frame(); assert.equal(label(), 'Refilling');
  app.$('toast').textContent = '';
  // A quick tap on the empty pod is dropped and says why.
  press(210, 120); release(210, 120);
  assert.equal(game.shotNumber, 4); assert.equal(game.dryTaps, 1); assert.equal(hint(), 'Out of seeds! Aim for quick hits to refill.');
  // Pressing on an empty pod never says let go: it says a seed is coming, then let go once it is in.
  press(210, 120); assert.equal(hint(), 'Seed coming… keep aiming.');
  until(() => game.pod >= 1); app.frame(); assert.equal(hint(), 'Let go to fire.'); assert.equal(label(), 'Fire!');
  release(210, 120); assert.equal(game.shotNumber, 5);
  // A held aim let go a little before its seed regrows is kept, its line stays up, and it flies when the seed is in.
  until(() => game.pod < 1 && game.fireCooldown < .5);
  press(150, 120); wait(300); release(150, 120);
  assert(game.kept, 'kept for its seed'); assert(game.aim.length > 0, 'its line stays on the board');
  until(() => game.shotNumber === 6, 800); assert.equal(game.kept, null); assert(game.balls.at(-1).vx < 0, 'it flew where it was aimed');
  // Let go well before the seed, the aim stays on the board; once the seed is in, a quick tap on or near its line sends it.
  until(() => game.pod < 1 && game.fireCooldown > 1.2 && game.fireCooldown < 2.5);
  press(300, 120); wait(300); release(300, 120);
  assert.equal(game.shotNumber, 6); assert.equal(hint(), 'Too soon! Tap to fire when the seed is in.'); assert(game.aim.length > 0, 'the aim waits');
  until(() => game.pod >= 1); app.frame(); assert.equal(hint(), 'Seed in! Tap to fire.');
  press(255, 309); release(255, 309);
  assert.equal(game.shotNumber, 7); assert(game.balls.at(-1).vx > 0, 'a quick tap near its line sent the remembered aim');
  // A quick tap anywhere else forgets it and aims where the finger touched, so a seed never flies somewhere unexpected.
  game.pod = 0; game.podGrow = 0;
  until(() => game.fireCooldown > 1.2 && game.fireCooldown < 2.5);
  press(300, 120); wait(300); release(300, 120);
  assert.equal(game.shotNumber, 7); assert(game.aim.length > 0, 'the aim waits again');
  until(() => game.pod >= 1); app.frame();
  press(100, 200); release(100, 200);
  assert.equal(game.shotNumber, 8); assert(game.balls.at(-1).vx < 0, 'a tap elsewhere aims there, not along the old line');
  assert.equal(app.$('toast').textContent, '', 'the pod tip is shown only once');
  // Refunds: a seed-earned hit sends a spark to the pod; many at once stay at eight sparks.
  game.pod = 0; game.podGrow = 0; game.buds.push({ ...far, id: 'near', group: 'near', x: 300, y: 200, baseX: 300, startY: 200 });
  game.striker = { id: 99, touches: 0 }; game.strike(game.buds.at(-1)); game.striker = null; app.frame();
  const sparks = () => game.particles.filter(p => p.kind === 'podSpark').length;
  assert.equal(sparks(), 1);
  for (let i = 0; i < 12; i++) game.event('podRefund', { amount: .5, slot: 1, pod: 0, x: 120 + i * 10, y: 150 });
  app.frame(); assert.equal(sparks(), 8);
  assert.equal(boot(app.saved()).saved().podMet, true, 'the tip stays met after a reload');
});
test('Taps on an empty pod tick the phone at most once a quarter second, and only with Vibration on', () => {
  const ticks = (haptics, taps) => {
    const native = fakeNative(), app = boot({ ...legacySave(), settings: { sound: false, haptics, motion: true } }, { native });
    app.click('depth-map', { depth: '1' }); const game = depthGame(app); settleLevel(app);
    // Nothing to aim at and the aim dial already on its notch, so the only ticks are the pod's.
    game.buds = []; game.descentSpeed = 0; game.drops = []; game.bumpers = []; game.pod = 0; game.podGrow = 0; app.frame();
    const canvas = app.$('game-canvas');
    canvas.emit('pointerdown', { isPrimary: true, pointerId: 1, clientX: 210, clientY: 120 }); canvas.emit('pointercancel', { pointerId: 1 });
    native.calls.haptic.length = 0;
    for (const gap of taps) {
      for (let t = 0; t < gap; t += 17) app.frame(17);
      canvas.emit('pointerdown', { isPrimary: true, pointerId: 1, clientX: 210, clientY: 120 }); canvas.emit('pointerup', { pointerId: 1, clientX: 210, clientY: 120 });
    }
    return { dry: game.dryTaps, ticks: native.calls.haptic.filter(kind => kind === 'tick').length };
  };
  assert.deepEqual(ticks(true, [0, 0, 0, 0, 0]), { dry: 5, ticks: 1 }, 'five taps at once tick once');
  assert.deepEqual(ticks(true, [0, 300, 0, 300]), { dry: 4, ticks: 3 }, 'a tap a quarter second later ticks again, one with it does not');
  assert.deepEqual(ticks(false, [0, 300]), { dry: 2, ticks: 0 });
});
test('A weaker buzz never cuts a stronger one still playing: a warning is felt whole, not cut to the tick that follows it', () => {
  // A phone vibrator plays one pattern at a time, so Ember Rose's stomp warning followed by its first castanet tick in
  // the same frame was felt as one 8 ms tick.
  const native = fakeNative(), app = boot({ ...legacySave(), settings: { sound: false, haptics: true, motion: true } }, { native });
  app.click('depth-map', { depth: '1' }); const game = depthGame(app); settleLevel(app);
  const click = n => game.event('bossAbility', { kind: 'ember', move: 'stomp', act: 'click', n, x: 210, y: 100 });
  native.calls.haptic.length = 0;
  game.event('bossWarning', { kind: 'ember', move: 'stomp', name: 'Ember Rose', text: 'Stomp!', x: 210, y: 100, at: game.time, until: game.time + 1.3 }); click(1); app.frame(17);
  assert.deepEqual(native.calls.haptic, ['warn'], 'the tick in the warning\'s frame waits');
  for (let i = 0; i < 5; i++) app.frame(17);
  click(2); click(3); app.frame(17);
  assert.deepEqual(native.calls.haptic, ['warn', 'tick', 'tick'], 'once the warning has played, ticks (even two at once) go through');
});
(async () => {
for (const { name, fn } of later) {
  try { await fn(); results.push({ name, passed: true }); }
  catch (error) { results.push({ name, passed: false, error: error.stack }); }
}
const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length,
  methodology: 'Executes the complete current app.js in an isolated Node VM using real garden/level/engine modules, fake localStorage, and DOM/canvas adapters. Completion fixtures exercise actual engine completion events and app handlers. No real browser or user saves are read or changed.',
  limitations: ['DOM and canvas adapters verify integration state, not visual appearance, accessibility behavior, or browser-specific storage.',
    'Completion fixtures do not measure gameplay difficulty; dedicated physics and Rush tests cover mechanics.'], results };
fs.writeFileSync(path.join(__dirname, 'save-integration-results.json'), JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report, null, 2));
process.exitCode = report.failed ? 1 : 0;
})();
