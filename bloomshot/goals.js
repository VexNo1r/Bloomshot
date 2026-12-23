(function (root, factory) {
  'use strict';
  var goals = factory();
  if (typeof module === 'object' && module.exports) module.exports = goals;
  else root.BloomGoals = goals;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Three small goals a day: one in the levels or Rush, one puzzle, one somewhere else. Each pays seeds once, and all three
  // pay a bonus. A missed day costs nothing, nothing counts down, and tomorrow simply brings three new goals.
  // short is the few words the Today strip on the Levels map shows under each goal's ring. needs names what a player must
  // have before the goal is offered (context passed to forDay): 'hall', a guardian open in the Guardian Hall; 'friend',
  // a meadow friend to say hi to.
  function goal(id, group, text, target, play, short, needs) {
    return Object.freeze({ id: id, group: group, text: text, target: target, play: play, short: short, needs: needs || null });
  }
  var catalog = Object.freeze([
    // The first nine are the goals from before the pool grew; their order is what legacyForDay picks from.
    goal('rush-blooms', 'rush', 'Bloom 50 flowers', 50, 'rush', '50 blooms'),
    goal('rush-wave', 'rush', 'Reach wave 4', 4, 'rush', 'Wave 4'),
    goal('rush-chain', 'rush', 'Make an 8 chain', 8, 'rush', '8 chain'),
    goal('puzzles', 'puzzle', 'Clear 2 puzzles', 2, 'puzzles', '2 puzzles'),
    goal('perfect', 'puzzle', 'Get ★★★ on a puzzle', 1, 'puzzles', '★★★ puzzle'),
    goal('daily', 'puzzle', "Clear today's garden", 1, 'daily', 'Daily'),
    goal('moon', 'explore', 'Clear a Moon trial', 1, 'moon', 'Moon trial'),
    goal('koi', 'explore', 'Clear a Koi pool', 1, 'koi', 'Koi pool'),
    // A finished meadow has nothing left to grow or build, so saying hi to a friend there counts too.
    goal('meadow', 'explore', 'Grow, build or say hi in your meadow', 1, 'meadow', 'Meadow'),
    // Level play: what a level run (or a Guardian Hall rematch, for the ribbon) reports at its end.
    goal('level-clear', 'rush', 'Clear a level', 1, 'levels', '1 level'),
    goal('levels-2', 'rush', 'Clear 2 levels', 2, 'levels', '2 levels'),
    goal('guardian', 'rush', 'Beat a guardian', 1, 'levels', 'Guardian'),
    goal('clean-wave', 'rush', 'Win a wave without losing a life', 1, 'levels', 'Clean wave'),
    goal('level-chain', 'rush', 'Get a 15 chain in a level', 15, 'levels', '15 chain'),
    goal('level-stars', 'rush', 'Get ★★★ on a level', 1, 'levels', '★★★ level'),
    goal('hall-ribbon', 'rush', 'Earn a Hall ribbon', 1, 'hall', 'Ribbon', 'hall'),
    goal('puzzle-1', 'puzzle', 'Clear a puzzle', 1, 'puzzles', '1 puzzle'),
    goal('puzzles-3', 'puzzle', 'Clear 3 puzzles', 3, 'puzzles', '3 puzzles'),
    goal('perfect-2', 'puzzle', 'Get ★★★ on 2 puzzles', 2, 'puzzles', '★★★ ×2'),
    goal('daily-perfect', 'puzzle', "Get ★★★ on today's garden", 1, 'daily', '★★★ daily'),
    goal('moon-2', 'explore', 'Clear 2 Moon trials', 2, 'moon', '2 trials'),
    goal('moon-perfect', 'explore', 'Get ★★★ on a Moon trial', 1, 'moon', '★★★ Moon'),
    goal('koi-2', 'explore', 'Clear 2 Koi pools', 2, 'koi', '2 pools'),
    goal('koi-perfect', 'explore', 'Get ★★★ in a Koi pool', 1, 'koi', '★★★ Koi'),
    goal('greet', 'explore', 'Say hi to a meadow friend', 1, 'meadow', 'Say hi', 'friend')
  ]);
  var byId = {};
  catalog.forEach(function (g) { byId[g.id] = g; });
  var LEGACY = catalog.slice(0, 9);
  var GROUPS = ['rush', 'puzzle', 'explore'];
  var DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
  function validDate(date) {
    var match = typeof date === 'string' && DATE.exec(date);
    if (!match) return false;
    var y = Number(match[1]), m = Number(match[2]) - 1, d = Number(match[3]), day = new Date(Date.UTC(y, m, d));
    return day.getUTCFullYear() === y && day.getUTCMonth() === m && day.getUTCDate() === d;
  }
  function hash(text) {
    var h = 2166136261;
    for (var i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function needDate(date, name) { if (!validDate(date)) throw new TypeError(name + ' expects a date in YYYY-MM-DD format.'); }
  // A goal is offered only when the player has what it needs (context from the app: { hall, friend }).
  function available(g, context) { return !g.needs || Boolean(context && context[g.needs]); }
  // The three goals from before the pool grew: the same for everyone on a date. A goals save from then (no ids) keeps them.
  function legacyForDay(date) {
    needDate(date, 'legacyForDay');
    var h = hash('goals:' + date);
    return GROUPS.map(function (group, index) {
      var options = LEGACY.filter(function (g) { return g.group === group; });
      return options[(h >>> (index * 5)) % options.length];
    });
  }
  // One goal from each group, picked by the date from the goals this player can do. The app saves the ids it picks
  // (state.ids), so something unlocked later in the day never swaps a goal out from under the player.
  function forDay(date, context) {
    needDate(date, 'forDay');
    return GROUPS.map(function (group) {
      var options = catalog.filter(function (g) { return g.group === group && available(g, context); });
      return options[hash('goals2:' + date + ':' + group) % options.length];
    });
  }
  function validIds(ids) {
    return Array.isArray(ids) && ids.length === 3 && ids.every(function (id, i) { return typeof id === 'string' && byId[id] && byId[id].group === GROUPS[i]; });
  }
  function goalsOf(state) { return state.ids.map(function (id) { return byId[id]; }); }
  function fresh(date, list) { return { day: date, ids: list.map(function (g) { return g.id; }), progress: [0, 0, 0], done: [false, false, false], bonus: false }; }
  // A save from another day (or a damaged one) starts today's goals from zero. Today's save keeps its goals: the ids it
  // holds, or, for a save from before ids were kept, the goals that day had then.
  function normalize(raw, date, context) {
    needDate(date, 'normalize');
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.day !== date) return fresh(date, forDay(date, context));
    var state = fresh(date, validIds(raw.ids) ? raw.ids.map(function (id) { return byId[id]; }) : legacyForDay(date));
    goalsOf(state).forEach(function (g, i) {
      var value = Array.isArray(raw.progress) ? raw.progress[i] : 0;
      state.progress[i] = typeof value === 'number' && Number.isFinite(value) ? Math.min(g.target, Math.max(0, Math.floor(value))) : 0;
      state.done[i] = Array.isArray(raw.done) && raw.done[i] === true && state.progress[i] >= g.target;
    });
    state.bonus = raw.bonus === true && state.done.every(Boolean);
    return state;
  }
  function count(value) { return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0; }
  // How far one finished run, clear, meadow action or friend greeting moves a goal. Returns [added, highest] where a goal
  // counts either a running total (added) or a best value (highest).
  // Events: { type: 'rush', blooms, wave, chain, clean } for every Rush or level run, and for a level run also level: true,
  // won (a full level cleared, guardian and all) and stars; { type: 'clear', mode, stars } for a cleared garden, daily,
  // Moon trial or Koi pool; { type: 'hall', ribbon } for a won rematch; { type: 'meadow' }; { type: 'greet' }.
  function step(g, event) {
    var type = event.type, mode = event.mode, id = g.id;
    if (type === 'rush') {
      var levelWin = event.level === true && event.won === true;
      if (id === 'rush-blooms') return [count(event.blooms), 0];
      if (id === 'rush-wave') return [0, count(event.wave)];
      if (id === 'rush-chain') return [0, count(event.chain)];
      if (id === 'clean-wave') return [count(event.clean), 0];
      if (id === 'level-chain') return [0, event.level === true ? count(event.chain) : 0];
      if (id === 'level-clear' || id === 'levels-2' || id === 'guardian') return [levelWin ? 1 : 0, 0];
      if (id === 'level-stars') return [levelWin && event.stars === 3 ? 1 : 0, 0];
      return [0, 0];
    }
    if (type === 'hall') return [id === 'hall-ribbon' && typeof event.ribbon === 'string' && event.ribbon ? 1 : 0, 0];
    if (type === 'clear' && ['campaign', 'daily', 'moon', 'koi'].indexOf(mode) >= 0) {
      var three = event.stars === 3 ? 1 : 0;
      if (id === 'puzzles' || id === 'puzzle-1' || id === 'puzzles-3') return [1, 0];
      if (id === 'perfect' || id === 'perfect-2') return [three, 0];
      if (id === 'daily' || id === 'moon' || id === 'koi') return [mode === id ? 1 : 0, 0];
      if (id === 'moon-2' || id === 'koi-2') return [mode === id.slice(0, -2) ? 1 : 0, 0];
      if (id === 'daily-perfect' || id === 'moon-perfect' || id === 'koi-perfect') return [mode === id.split('-')[0] ? three : 0, 0];
    }
    if (id === 'meadow') return [type === 'meadow' || type === 'greet' ? 1 : 0, 0];
    if (id === 'greet') return [type === 'greet' ? 1 : 0, 0];
    return [0, 0];
  }
  function record(state, date, event, context) {
    var next = normalize(state, date, context), list = goalsOf(next), done = [], bonus = false;
    if (!event || typeof event !== 'object') return { state: next, done: done, bonus: bonus };
    list.forEach(function (g, i) {
      var change = step(g, event);
      next.progress[i] = Math.min(g.target, Math.max(next.progress[i] + change[0], change[1], next.progress[i]));
      if (!next.done[i] && next.progress[i] >= g.target) { next.done[i] = true; done.push(i); }
    });
    if (!next.bonus && next.done.every(Boolean)) { next.bonus = true; bonus = true; }
    return { state: next, done: done, bonus: bonus };
  }
  function summary(state, date, context) {
    var current = normalize(state, date, context);
    var list = goalsOf(current).map(function (g, i) {
      return { id: g.id, text: g.text, short: g.short, target: g.target, play: g.play, slot: i, progress: current.progress[i], done: current.done[i] };
    });
    return { day: date, goals: list, done: current.done.filter(Boolean).length, bonus: current.bonus };
  }

  // The bloom wreath: each local day with at least one finished run adds a flower, seven make a wreath, and a new one
  // starts. A missed day only pauses it: flowers are never lost, nothing counts down. A date at or before the last
  // flower's (a clock set back) adds nothing, so no day pays twice. Saved as { flowers, last, wreaths, seen }:
  // flowers on the wreath now (0 to 6), the date of the last flower, wreaths completed, and the last flower date whose
  // gift the player has been shown. The gifts themselves are paid by garden.js (seeds) and powers.js (the day-7 powerup).
  var WREATH = 7;
  function wreathNormalize(raw) {
    var source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var whole = function (value, max) { return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, Math.floor(value))) : 0; };
    return { flowers: whole(source.flowers, WREATH - 1), last: validDate(source.last) ? source.last : '',
      wreaths: whole(source.wreaths, 1000000), seen: validDate(source.seen) ? source.seen : '' };
  }
  // Adds today's flower if today has none yet. Returns { state, added, day, complete }: day is the flower's place on the
  // wreath (1 to 7); on day 7 the wreath is complete and the next one starts empty.
  function wreathMark(raw, date) {
    needDate(date, 'wreath.mark');
    var next = wreathNormalize(raw);
    if (next.last && date <= next.last) return { state: next, added: false, day: 0, complete: false };
    var day = next.flowers + 1;
    next.last = date;
    if (day >= WREATH) { next.flowers = 0; next.wreaths++; }
    else next.flowers = day;
    return { state: next, added: true, day: day, complete: day >= WREATH };
  }
  // What the map shows on a date: the flowers on the wreath (a wreath finished today still shows all seven), whether
  // today already has its flower, and the wreaths made.
  function wreathSummary(raw, date) {
    var current = wreathNormalize(raw), today = Boolean(current.last) && current.last === date;
    var full = today && current.flowers === 0 && current.wreaths > 0;
    return { flowers: full ? WREATH : current.flowers, size: WREATH, today: today, complete: full, wreaths: current.wreaths,
      next: full ? 1 : current.flowers + 1 };
  }
  var wreath = Object.freeze({ size: WREATH, normalize: wreathNormalize, mark: wreathMark, summary: wreathSummary });

  return Object.freeze({ catalog: catalog, byId: Object.freeze(byId), groups: GROUPS.slice(), forDay: forDay, legacyForDay: legacyForDay,
    normalize: normalize, record: record, summary: summary, wreath: wreath });
});
