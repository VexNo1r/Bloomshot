(function (root, factory) {
  'use strict';
  var rank = factory();
  if (typeof module === 'object' && module.exports) module.exports = rank;
  else root.BloomRank = rank;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  // Bloom Rank: every finished game pays a little XP, XP fills ranks, and set ranks unlock a seed trail or a pod skin.
  // Earn-only and fixed: the same XP for the same play, the same unlock at the same rank for everyone, nothing random,
  // nothing sold, nothing that ever goes down or runs out. A Guardian Hall rematch pays XP (never seeds). XP comes from
  // waves played and wins, never from shots fired, so mashing earns nothing extra.
  var XP = Object.freeze({
    // A level run: a share for finishing, more for each wave played, a win bonus and a bonus per star.
    level: Object.freeze({ finish: 20, wave: 4, win: 40, star: 10 }),
    // The free taste of level 5: the same, with no stars to earn.
    taste: Object.freeze({ finish: 20, wave: 4, win: 20 }),
    // Meadow Rush: finishing, then each wave reached, up to a cap so an endless run never runs away with it.
    rush: Object.freeze({ finish: 15, wave: 4, cap: 140 }),
    // A Guardian Hall rematch: XP only, never seeds.
    hall: Object.freeze({ finish: 15, win: 35 }),
    // A garden puzzle, the daily garden, a Moon trial or a Koi pool.
    puzzle: Object.freeze({ finish: 5, clear: 15, star: 5 }),
    // Each of today's goals, and the all-three bonus.
    goal: 15, bonus: 25
  });
  // XP from one rank to the next: 100 for rank 2, then 40 more each rank, levelling off at 500.
  var STEP = Object.freeze({ first: 100, grow: 40, most: 500 });
  function need(r) { r = Math.max(1, Math.floor(Number(r) || 1)); return Math.min(STEP.most, STEP.first + STEP.grow * (r - 1)); }
  // Total XP to reach rank r.
  function total(r) { var sum = 0; for (var i = 1; i < r; i++) sum += need(i); return sum; }

  // The published unlocks, in rank order: a seed trail or a pod skin, all drawn in code (art.js). colors feed both the
  // board drawing and the Style panel's little pictures.
  function item(id, kind, name, rank, colors, look) {
    return Object.freeze({ id: id, kind: kind, name: name, rank: rank, colors: Object.freeze(colors), look: look || id });
  }
  var unlocks = Object.freeze([
    item('sunbeam', 'trail', 'Sunbeam trail', 2, ['#ffd23f', '#ff9f1c', '#fff3b0'], 'sparkle'),
    item('ladybug', 'pod', 'Ladybug pod', 3, ['#ff4f5e', '#ffe0e2', '#2b1a24'], 'spots'),
    item('bubblegum', 'trail', 'Bubblegum trail', 4, ['#ff6fc4', '#7ad3ff', '#ffffff'], 'bands'),
    item('sunflower', 'pod', 'Sunflower pod', 5, ['#ffc21a', '#fff3c4', '#8a4b12'], 'petals'),
    item('ocean', 'trail', 'Ocean trail', 6, ['#18c8c0', '#3a7bff', '#c9fbff'], 'bands'),
    item('berry', 'pod', 'Berry pod', 8, ['#b0418f', '#ffd9f1', '#5a1748'], 'seeds'),
    item('rainbow', 'trail', 'Rainbow trail', 10, ['#ff4d6d', '#ffbe0b', '#3ddc97', '#3a86ff', '#9b5de5'], 'rainbow'),
    item('seashell', 'pod', 'Seashell pod', 12, ['#ff9e8a', '#fff1ea', '#c2553f'], 'ridges'),
    item('aurora', 'trail', 'Aurora trail', 14, ['#5df2a0', '#7b5cff', '#2de2e6'], 'bands'),
    item('starry', 'pod', 'Starry pod', 16, ['#3b3f9e', '#dfe3ff', '#ffd84a'], 'stars'),
    item('starlight', 'trail', 'Starlight trail', 18, ['#ffffff', '#b28dff', '#ffe66d'], 'sparkle'),
    item('rainbowpod', 'pod', 'Rainbow pod', 20, ['#ff4d6d', '#ffbe0b', '#3ddc97', '#3a86ff', '#9b5de5'], 'rainbow')
  ]);
  var byId = Object.freeze(unlocks.reduce(function (map, entry) { map[entry.id] = entry; return map; }, {}));
  var cap = Number.MAX_SAFE_INTEGER;
  var whole = function (n) { return Number.isSafeInteger(n) && n >= 0; };

  // Where an XP total stands: the rank, XP into it, XP the rank needs, and the total for the next rank.
  function at(xp) {
    xp = whole(xp) ? xp : 0;
    var r = 1, start = 0;
    while (start + need(r) <= xp && r < 9999) { start += need(r); r++; }
    return { rank: r, into: xp - start, need: need(r), start: start, next: start + need(r), xp: xp };
  }
  var unlocked = function (xp, id) { var entry = byId[id]; return Boolean(entry) && at(xp).rank >= entry.rank; };
  // The next unlock not yet reached and how much XP is left to it, or null once all are earned.
  function next(xp) {
    var r = at(xp).rank;
    for (var i = 0; i < unlocks.length; i++) if (unlocks[i].rank > r) return { item: unlocks[i], left: total(unlocks[i].rank) - (whole(xp) ? xp : 0) };
    return null;
  }

  // The save field: { xp, trail, pod }. Absent until the first XP, so an older save round-trips unchanged. A worn trail
  // or skin must be one the XP has unlocked, of the right kind; anything else is dropped (plain is '').
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var xp = whole(raw.xp) ? raw.xp : 0;
    var wear = function (id, kind) { return typeof id === 'string' && byId[id] && byId[id].kind === kind && unlocked(xp, id) ? id : ''; };
    return { xp: xp, trail: wear(raw.trail, 'trail'), pod: wear(raw.pod, 'pod') };
  }
  // Adds XP. Returns the new state, where it started and ended, each rank newly reached and each item it unlocked.
  function gain(raw, amount) {
    var state = normalize(raw) || { xp: 0, trail: '', pod: '' };
    var add = whole(amount) ? amount : 0, before = state.xp, after = Math.min(cap, before + add);
    var from = at(before).rank, to = at(after).rank, ranks = [];
    for (var r = from + 1; r <= to; r++) ranks.push(r);
    var fresh = unlocks.filter(function (entry) { return entry.rank > from && entry.rank <= to; });
    return { state: { xp: after, trail: state.trail, pod: state.pod }, before: before, after: after, gained: after - before, ranks: ranks, unlocked: fresh };
  }
  // Wears an unlocked trail or skin ('' for plain); a locked or unknown id changes nothing.
  function pick(raw, kind, id) {
    var state = normalize(raw) || { xp: 0, trail: '', pod: '' };
    if (kind !== 'trail' && kind !== 'pod') return state;
    if (id === '' || (byId[id] && byId[id].kind === kind && unlocked(state.xp, id))) state[kind] = id;
    return state;
  }

  // XP for one finished game. kind: 'level', 'taste', 'rush', 'hall', 'puzzle'. waves: waves played in the run (a level
  // started at wave 10 played one); wave: the wave a Rush run reached; stars as recorded.
  function forRun(report) {
    report = report || {};
    var won = report.won === true, stars = Math.max(0, Math.min(3, Math.floor(Number(report.stars) || 0)));
    var waves = Math.max(0, Math.min(10, Math.floor(Number(report.waves) || 0)));
    if (report.kind === 'level') return XP.level.finish + XP.level.wave * waves + (won ? XP.level.win + XP.level.star * stars : 0);
    if (report.kind === 'taste') return XP.taste.finish + XP.taste.wave * waves + (won ? XP.taste.win : 0);
    if (report.kind === 'rush') return Math.min(XP.rush.cap, XP.rush.finish + XP.rush.wave * Math.max(0, Math.floor(Number(report.wave) || 0)));
    if (report.kind === 'hall') return XP.hall.finish + (won ? XP.hall.win : 0);
    if (report.kind === 'puzzle') return won ? XP.puzzle.clear + XP.puzzle.star * stars : XP.puzzle.finish;
    return 0;
  }
  function forGoals(done, bonus) { return XP.goal * Math.max(0, Math.floor(Number(done) || 0)) + (bonus ? XP.bonus : 0); }

  return Object.freeze({ XP: XP, STEP: STEP, need: need, total: total, at: at, next: next, unlocks: unlocks, byId: byId, unlocked: unlocked,
    normalize: normalize, gain: gain, pick: pick, forRun: forRun, forGoals: forGoals,
    trails: unlocks.filter(function (e) { return e.kind === 'trail'; }), pods: unlocks.filter(function (e) { return e.kind === 'pod'; }) });
});
