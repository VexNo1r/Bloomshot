'use strict';
// Measures endless Meadow Rush with the average practice bot (qa/depths-bot.cjs's aim and choice, no powerups).
//   node qa/rush-visit-measure.cjs board [N]            old board vs the daily board, waves reached (no cleared levels)
//   node qa/rush-visit-measure.cjs guardian IDS [N]     each listed level's guardian visit, started at wave 10 with 3 lives
//   node qa/rush-visit-measure.cjs foes IDS [N]         each listed level's visiting foes, started at wave 5 and 15
// Prints one JSON line per row. Used to set VISIT_HP and FOE_PACE in rush.js.
const { RushGame, endlessRush } = require('../rush.js');
const bot = require('./depths-bot.cjs');
const AVG = { noise: 4, think: .5, thinkSpread: .5, bounces: 1 };
function rng(seed) {
  return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Plays one endless game until it is lost, `untilWave` starts, or maxTime passes. Returns the wave reached and lives.
function run(game, seed, { untilWave = Infinity, maxTime = 900, profile = AVG } = {}) {
  const random = rng(seed), gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += random(); return (s - 3) / Math.sqrt(.5); };
  let think = 0, t = 0, waveTime = 0;
  const startWave = game.wave;
  for (; t < maxTime && !game.over && game.wave < untilWave; t += 1 / 60) {
    think -= 1 / 60;
    if (game.wave === startWave) waveTime += 1 / 60;
    if (game.splitReady && random() < .5) game.split();
    if (think <= 0 && game.canFire) {
      let best = null;
      const prepared = bot.prepareTrace(game), angles = [];
      for (let deg = -170; deg <= -10; deg += 2.5) angles.push(deg * Math.PI / 180);
      for (const target of prepared.targets.slice(0, 12)) {
        const direct = Math.atan2(target.bud.y - game.launcher.y, target.bud.x - game.launcher.x);
        if (direct > -Math.PI + .16 && direct < -.16) for (const offset of [-.8, 0, .8]) angles.push(direct + offset * Math.PI / 180);
      }
      for (const angle of angles) {
        const hit = bot.trace(game, angle, profile.bounces, prepared);
        if (!hit) continue;
        const score = bot.value(game, hit, .1, prepared);
        if (score > 0 && (!best || score > best.score)) best = { angle, score };
      }
      if (best || !prepared.rich) {
        const angle = (best ? best.angle : -Math.PI / 2) + gauss() * profile.noise * Math.PI / 180;
        game.fire(Math.cos(angle), Math.sin(angle));
        think = game.superBloom > 0 ? .12 + random() * .1 : profile.think + random() * profile.thinkSpread;
      } else think = .12;
    }
    game.step(1 / 60); game.drainEvents();
  }
  return { wave: game.wave, lives: game.lives, lost: game.status === 'lost', firstWaveSeconds: +waveTime.toFixed(1), timedOut: t >= maxTime };
}
const days = n => Array.from({ length: n }, (_, k) => { const d = new Date(2027, 0, 1 + k * 3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
const mean = a => +(a.reduce((x, y) => x + y, 0) / (a.length || 1)).toFixed(2);
const [mode = 'board', idsArg = '1', nArg] = process.argv.slice(2);
if (mode === 'board') {
  const N = +(idsArg === '1' && !nArg ? 16 : nArg || idsArg);
  const old = [], daily = [];
  days(N).forEach((day, k) => {
    old.push(run(new RushGame(), 7 + k * 31, { untilWave: 21 }).wave);
    daily.push(run(new RushGame({ endless: endlessRush({ day, cleared: [] }) }), 7 + k * 31, { untilWave: 21 }).wave);
  });
  console.log(JSON.stringify({ mode, n: N, oldMeanWave: mean(old), dailyMeanWave: mean(daily), old: old.join(','), daily: daily.join(',') }));
} else {
  const N = +(nArg || 12);
  for (const id of idsArg.split(',').map(Number)) {
    const starts = mode === 'guardian' ? [10] : [5, 15];
    for (const start of starts) {
      const rows = days(N).map((day, k) => run(new RushGame({ endless: endlessRush({ day, cleared: [id] }), startWave: start }), 11 + k * 53 + id, { untilWave: start + 1, maxTime: 400 }));
      const wins = rows.filter(r => r.wave > start).length;
      console.log(JSON.stringify({ mode, id, start, n: N, winRate: +(wins / N).toFixed(2), livesLeft: mean(rows.filter(r => r.wave > start).map(r => r.lives)), seconds: mean(rows.map(r => r.firstWaveSeconds)), timedOut: rows.filter(r => r.timedOut).length }));
    }
  }
}
