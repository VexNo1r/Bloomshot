(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const { Game, clamp } = BloomEngine;
  const { levels, flowers, worlds } = BloomLevels;
  // Five-seed chapters share one flow: Moon gates are free, Koi currents are free for two pools.
  const chapters = { moon: BloomMoon, koi: BloomKoi };
  const CHAPTER_NAMES = { moon: 'Moon', koi: 'Koi' };
  const store = window.BloomStore || null;
  const Keepsakes = window.BloomKeepsakes;
  const native = window.BloomNative || null;
  // The handoff's all-levels web playtest has separate progress and cannot unlock the native app.
  const reviewAll = !native?.isNative && new URLSearchParams(location.search).has('alllevels');
  const reviewBosses = reviewAll && new URLSearchParams(location.search).has('bosses');
  const STORAGE = reviewAll || new URLSearchParams(location.search).has('qa') ? 'bloomshot.qa.v1' : 'bloomshot.save.v1';
  const Goals = window.BloomGoals;
  const Rank = window.BloomRank;
  const Depths = window.BloomDepths;
  const Tutorial = window.BloomTutorial;
  const Powers = window.BloomPowers;
  const GRAPHICS = Object.freeze({
    maximum: { board: 2.5, scene: 2, effects: 0, warm: 4 },
    balanced: { board: 2, scene: 1.5, effects: 1, warm: 3 },
    performance: { board: 1.5, scene: 1, effects: 2, warm: 2 }
  });
  // The tutorial teaches aim, fire and bloom; these are taught once each, as a short tip where they are first needed.
  const TEACH = ['petal', 'split', 'sunburst', 'dandelion', 'beeline', 'lullaby', 'color'];
  const defaults = { version: 1, garden: BloomGarden.normalize(), goals: Goals.normalize(null, localDate()), progress: {}, moon: {}, koi: {}, daily: {}, rush: { best: 0, bestWave: 1, runs: 0, blooms: 0 }, depths: {}, bossLosses: {}, powers: Powers.normalize(), powerReceipts: [], powersMet: false, podMet: false, tutorial: false, taught: [], lastLevel: 1, keepsake: 'meadow', met: [], settings: { sound: true, haptics: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, graphics: 'maximum', frameRate: false } };
  let storageAvailable = true;
  // Who's who, the field guide in How to play: every piece with a rule and every guardian, under the level and wave
  // where it first shows up, in the order a player meets them. id is what save.met keeps: a classic piece's own id, a
  // foes.js family (kind 'foe'; its picture is that foe built at the middle of a board) or boss-<kind> for a guardian
  // (its name comes from depths.js). take says which piece of its first wave a classic piece's picture shows. line is
  // one short piece of advice on how to beat it (70 characters at most) that agrees with the piece's first-time tip in
  // play, and does says what it does (70 at most too). trick marks a piece a plain seed can't just shoot (it needs
  // timing, an angle, the right color or an order); its card wears a Tricky tag.
  // The picture's framing, set only where the plain square around the piece left it small or faint in its round frame
  // (measured in real Chromium; qa/check-responsive.cjs and qa/test-guide.cjs keep a floor under every picture):
  // gather pulls a spread-out piece's parts in toward their middle (each keeps that share of its distance), crop cuts
  // the square to that share of its side, and under is a backing in the level's own colors (middle, edge) for a piece
  // that is pale on the card, as the current's pale band reads only on Level 5's dark water. None of them cuts off a
  // defining part: a guardian's face and crown, a foe's whole body, both tunnel holes, all three briar buds.
  // qa/test-guide.cjs checks that every foes.js family and every guardian has an entry here, and that each level and
  // wave is where the piece really debuts.
  const GUIDE = [
    { id: 'crown', level: 1, wave: 1, name: 'Crowned flower', does: 'The bud with a crown leads its bunch.', line: 'Hit the crown and the buds touching it bloom too.', take: 'relay' },
    { id: 'gift', level: 1, wave: 2, name: 'Gift bubble', does: 'A bubble with a free powerup floats down.', line: 'Shoot the bubble to keep the free powerup inside.', take: 'gift' },
    { id: 'rings', level: 1, wave: 3, name: 'Ringed bud', does: 'Rings show it needs more than one hit.', line: 'Each ring takes one hit. Keep hitting until it opens.', take: 'rings' },
    { id: 'boss-sunny', level: 1, kind: 'guardian', does: 'A sleepy sun. His snooze makes your aim line nap.', line: 'Pop his bubble for double hits, and pop the sleepy Z he blows.' },
    { id: 'rock', level: 2, wave: 1, name: 'Rock', does: 'Rocks sit in the way, and seeds bounce off them.', line: 'Rocks bounce your seeds. Bank your shots around them.', take: 'rock', crop: .74, under: ['#8f5a35', '#5a361f'] },
    { id: 'rolypoly', level: 2, wave: 2, kind: 'foe', name: 'Rolypoly', does: 'A bug that curls up and rolls when bumped.', line: 'Bump it and it rolls away, bowling over the flowers in its path.' },
    { id: 'mole', level: 2, wave: 5, kind: 'foe', name: 'Peekaboo Mole', does: 'He hides under a hill and pops up for a moment.', line: 'Watch which hill rumbles, then bonk him when he pops up.', trick: true, gather: .76, crop: .86 },
    { id: 'boss-root', level: 2, kind: 'guardian', does: 'He builds root walls and spins flowers round.', line: 'Bank around his roots. Snap the knot when his carousel spins.' },
    { id: 'puffcap', level: 3, wave: 1, name: 'Puffcap', does: 'A mushroom full of bloom dust.', line: 'Pop it to bloom every flower close by.', take: 'puff', under: ['#5e4f98', '#2f2560'] },
    { id: 'cup', level: 3, wave: 2, name: 'Acorn cup', does: "An acorn cup covers a bud's bottom. Shots from below bounce.", line: 'Hit it from the side or the top. Bank off a wall.', trick: true, take: 'cup' },
    { id: 'fibcap', level: 3, wave: 4, kind: 'foe', name: 'Fibcap', does: 'A striped cap that pretends to be a flower.', line: "Don't shoot it, or it sneezes! Let it float by.", trick: true },
    { id: 'inkcap', level: 3, wave: 6, kind: 'foe', name: 'Drippy Inkcap', does: 'A mushroom that drips ink drops. Drops gulp seeds.', line: 'Two hits bloom it. Aim around its ink drops.', trick: true },
    { id: 'boss-puff', level: 3, kind: 'guardian', does: 'She hides among caps and makes it rain ink.', line: 'Puffcaps hurt her for two. Only the spotted cap is real.' },
    { id: 'chroma', level: 4, wave: 3, kind: 'foe', name: 'Chroma Crystal', does: 'A crystal that only opens for one color.', line: 'Wait for a seed of its own color. Check your next seed.', trick: true, opts: { type: 'sky' }, crop: .78 },
    { id: 'bat', level: 4, wave: 4, kind: 'foe', name: 'Echo Bat', does: 'It swoops down along a dashed line.', line: 'Watch its dashed swoop line, then catch it in mid-air.' },
    { id: 'boss-crystal', level: 4, kind: 'guardian', does: 'She splits into three hearts. Only one beats.', line: 'Follow the beating heart. Bank off her glass for a double hit.', gather: .62, crop: .8 },
    { id: 'current', level: 5, wave: 1, name: 'Current', does: 'Flowing water that bends your seeds.', line: 'Currents bend your shots. Follow the aim line.', take: 'current', under: ['#0e7d75', '#03464e'] },
    { id: 'jelly', level: 5, wave: 2, kind: 'foe', name: 'Moon Jelly', does: 'It pulses up, then glides. Seeds bounce off a pulse.', line: 'Hit it while it glides, not while it pulses up.', trick: true },
    { id: 'glowworm', level: 5, wave: 3, kind: 'foe', name: 'Glowworm', does: 'A long worm with a glowing head.', line: 'Hit the glowing head. A hit on its body snaps it in two.', trick: true },
    { id: 'boss-lotus', level: 5, kind: 'guardian', does: 'Her lily pads guard below and call up jellies.', line: 'Aim for the lantern. Shut her lily pads before jellies rise.' },
    { id: 'shell', level: 6, wave: 1, name: 'Turning shell', does: 'A shell turns round its bud. It blocks shots, but not its gap.', line: 'Wait for the gap to face you, then shoot through it.', trick: true, take: 'shell' },
    { id: 'amberkeeper', level: 6, wave: 2, kind: 'foe', name: 'Amberkeeper', does: 'A trilobite that seals buds in hard amber.', line: 'Two hits break him and free every bud he sealed.', trick: true },
    { id: 'boss-fossil', level: 6, kind: 'guardian', does: 'Her shell has two turning locks, and she throws pearls.', line: 'Open both turning locks. Catch her pearls in the air.', under: ['#7d5a62', '#46304a'] },
    { id: 'tunnel', level: 7, wave: 1, name: 'Tunnel', does: 'Two holes joined underground.', line: 'Shoot into one hole and your seed flies out of the other.', take: 'tunnel' },
    { id: 'whizzbang', level: 7, wave: 5, kind: 'foe', name: 'Whizzbang', does: 'A firework flower that rockets up when hit.', line: 'Light it under a crowd. It rockets up and blooms them all.' },
    { id: 'boss-ember', level: 7, kind: 'guardian', does: 'Her flames burn up plain seeds that hit her.', line: 'Tunnel hits count triple. Light whizzbangs right under her.' },
    { id: 'geode', level: 8, wave: 1, name: 'Geode', does: 'A rock with gems inside.', line: 'Crack it open, then bloom the gems before they fall.', take: 'geode' },
    { id: 'lodestone', level: 8, wave: 3, kind: 'foe', name: 'Lodestone', does: 'A magnet stone that tugs your seeds toward it.', line: 'Curl a shot onto the green moss, not the iron.', trick: true },
    { id: 'boss-geode', level: 8, kind: 'guardian', does: 'Stone plates guard him, and he lobs gems.', line: 'Break a plate, then aim through the gap. Catch his big gem.', gather: .92, crop: .76 },
    { id: 'briar', level: 9, wave: 1, name: 'Briar patch', does: 'Three thorny buds with no crown. They grow back.', line: 'Bloom all three fast, or the patch grows back.', trick: true, take: 'briar' },
    { id: 'sweetheart', level: 9, wave: 3, kind: 'foe', name: 'Sweetheart Roses', does: 'Two shy roses. Hit one and it blushes for a moment.', line: 'Hit one rose, then the other, quick! They bloom together.', trick: true, gather: .7, crop: .85 },
    { id: 'boss-briar', level: 9, kind: 'guardian', does: 'Her thorns take whole patches and lasso flowers.', line: 'Clear a patch to cut her vine. Untie the pink bow, fast.' },
    { id: 'wishstar', level: 10, wave: 2, kind: 'foe', name: 'Wishing Stars', does: 'Four numbered stars. Only the twinkling one opens.', line: 'Shoot them in order, 1 to 4. Wait for the twinkle.', trick: true, gather: .75, crop: .85, under: ['#4a3274', '#221c46'] },
    { id: 'boss-core', level: 10, kind: 'guardian', does: 'A dome guards her, and her stars hold it up.', line: 'Break her stars in order to drop the dome. Catch the comets.', gather: .72, crop: .9, under: ['#4a3274', '#221c46'] }
  ].map(entry => {
    if (entry.kind !== 'guardian') return Object.freeze({ kind: 'piece', ...entry });
    const boss = Depths.bosses.find(item => `boss-${item.kind}` === entry.id);
    return Object.freeze({ ...entry, wave: Depths.waveCount, boss: boss ? boss.kind : '', name: boss ? boss.name : 'Guardian' });
  });
  const GUIDE_IDS = new Set(GUIDE.map(entry => entry.id));
  // What a save has met: its own list when that is a clean list of strings (unknown ids are dropped), plus everything its
  // level progress shows was already on the board (a cleared level, or every wave up to the best one reached), so a
  // save from before the guide opens with what that player has seen. Kept in catalog order, each id once.
  function guideMet(raw, depths) {
    const own = Array.isArray(raw) && raw.length <= 4 * GUIDE.length && raw.every(id => typeof id === 'string') ? new Set(raw) : new Set();
    const reached = entry => { const record = depths && depths[entry.level]; return Boolean(record && (record.stars > 0 || record.wave >= entry.wave)); };
    return GUIDE.filter(entry => own.has(entry.id) || reached(entry)).map(entry => entry.id);
  }
  // What a day's goals may ask for: a Hall ribbon once a guardian (on a free level, so always open) is beaten, and a
  // hello once a meadow friend has moved in.
  function goalContextFor(data) {
    return { hall: Depths.levels.some(level => level.id <= Depths.free && Depths.hall.beaten(data.depths, data.hall || {}, level.id)),
      friend: BloomGarden.normalize(data.garden).decor.length > 0 };
  }
  function readSave() {
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE) || 'null');
      if (!raw || raw.version !== 1) return structuredClone(defaults);
      const valid = structuredClone(defaults);
      valid.garden = BloomGarden.normalize(raw.garden);
      valid.depths = Depths.normalize(raw.depths);
      for (const level of Depths.levels) {
        const losses = raw.bossLosses?.[level.id];
        if (Number.isSafeInteger(losses) && losses >= 0) valid.bossLosses[level.id] = losses;
      }
      // A level run the phone closed (save.run, kept by keepRun below). Every field is checked, or the whole run is dropped.
      const run = raw.run;
      if (run && typeof run === 'object' && !Array.isArray(run) && Number.isInteger(run.level) && Depths.level(run.level)
        && Number.isInteger(run.wave) && run.wave >= 1 && run.wave <= Depths.waveCount && Number.isInteger(run.lives) && run.lives >= 1 && run.lives <= 3
        && Number.isFinite(run.score) && run.score >= 0 && Number.isInteger(run.from) && run.from >= 1 && run.from <= run.wave
        && Number.isSafeInteger(run.blooms) && run.blooms >= 0 && Number.isSafeInteger(run.chain) && run.chain >= 0 && typeof run.gift === 'boolean'
        // spent (optional): powerups used on this wave, given back when the wave is played again from its start.
        && (run.spent === undefined || run.spent && typeof run.spent === 'object' && !Array.isArray(run.spent)
          && Object.entries(run.spent).every(([id, n]) => Object.hasOwn(Powers.byId, id) && Number.isInteger(n) && n >= 1 && n <= Powers.max))) {
        valid.run = { level: run.level, wave: run.wave, lives: run.lives, score: Math.floor(run.score), from: run.from, blooms: run.blooms, chain: run.chain, gift: run.gift };
        if (run.spent && Object.keys(run.spent).length) valid.run.spent = { ...run.spent };
      }
      // Powerups are counted, never reset; a save from before them starts with one of each.
      valid.powers = Powers.normalize(raw.powers); valid.powerReceipts = Powers.receipts(raw.powerReceipts); valid.powersMet = raw.powersMet === true;
      valid.podMet = raw.podMet === true;
      valid.met = guideMet(raw.met, valid.depths);
      // Guardian Hall ribbons (save.hall), absent until a rematch is won, so an older save round-trips unchanged.
      const hall = Depths.hall.normalize(raw.hall);
      if (Object.keys(hall).length) valid.hall = hall;
      // Waves reached per level (save.reached), absent until a run reaches wave 2, so an older save round-trips unchanged;
      // the wave picker also reads each level's own furthest wave (save.depths[id].wave).
      const reached = Depths.reached.normalize(raw.reached);
      if (Object.keys(reached).length) valid.reached = reached;
      // Level badges (save.badges), absent until the first is won, so an older save round-trips unchanged.
      const badges = Depths.badges.normalize(raw.badges);
      if (Object.keys(badges).length) valid.badges = badges;
      // The bloom wreath (save.wreath), absent until the first flower, so an older save round-trips unchanged.
      if (raw.wreath !== undefined) valid.wreath = Goals.wreath.normalize(raw.wreath);
      // Bloom Rank (save.rank: { xp, trail, pod }), absent until the first XP, so an older save round-trips unchanged.
      if (raw.rank !== undefined) { const rank = Rank.normalize(raw.rank); if (rank) valid.rank = rank; }
      for (const world of Object.keys(chapters)) for (const level of chapters[world].levels) {
        const record = raw[world]?.[level.id];
        if (record && Number.isFinite(record.best) && Number.isInteger(record.stars) && record.stars >= 0 && record.stars <= 3) valid[world][level.id] = { best: Math.max(0, record.best), stars: record.stars, attempts: Math.max(0, Number(record.attempts) || 0) };
      }
      for (const level of levels) {
        const record = raw.progress?.[level.id];
        if (record && Number.isFinite(record.best) && Number.isInteger(record.stars) && record.stars >= 0 && record.stars <= 3) valid.progress[level.id] = { best: Math.max(0, record.best), stars: record.stars, attempts: Math.max(0, Number(record.attempts) || 0) };
      }
      valid.lastLevel = clamp(Number(raw.lastLevel) || 1, 1, levels.length);
      // The chosen style is kept even while locked (a refund or a restore in progress); play shows Meadow until it is owned.
      if (typeof raw.keepsake === 'string' && Keepsakes.byId[raw.keepsake]) valid.keepsake = raw.keepsake;
      for (const key of ['best', 'bestWave', 'runs', 'blooms']) if (Number.isFinite(raw.rush?.[key]) && raw.rush[key] >= 0) valid.rush[key] = Math.floor(raw.rush[key]);
      for (const key of ['sound', 'haptics', 'motion', 'music', 'frameRate']) if (typeof raw.settings?.[key] === 'boolean') valid.settings[key] = raw.settings[key];
      if (Object.hasOwn(GRAPHICS, raw.settings?.graphics)) valid.settings.graphics = raw.settings.graphics;
      if (raw.daily && typeof raw.daily === 'object') for (const [key, value] of Object.entries(raw.daily).slice(-14)) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
        if (/^daily-\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(value.best) && value.best >= 0 && Number.isInteger(value.stars) && value.stars >= 0 && value.stars <= 3) valid.daily[key] = value;
      }
      // The tutorial plays once, for a new player. Anyone who has already played anything counts as having seen it.
      valid.tutorial = raw.tutorial === true || valid.powersMet || Object.keys(valid.depths).length > 0 || valid.rush.runs > 0 || Object.keys(valid.progress).length > 0
        || Object.keys(valid.daily).length > 0 || Object.keys(chapters).some(world => Object.keys(valid[world]).length > 0);
      // What the in-board tips have taught (TEACH). A save from before the short tutorial has no list: if that player
      // had seen the old tutorial, or played at all, they know it all already, so no tips, except color links, which came
      // after it.
      valid.taught = Array.isArray(raw.taught) ? TEACH.filter(id => raw.taught.includes(id)) : valid.tutorial ? TEACH.filter(id => id !== 'color') : [];
      // Today's goals last: which goals a new day offers depends on what the player has (goalContextFor).
      valid.goals = Goals.normalize(raw.goals, localDate(), goalContextFor(valid));
      return valid;
    } catch (_) { return structuredClone(defaults); }
  }
  const save = readSave();
  const nativeSavePending = () => native?.isNative && STORAGE === 'bloomshot.save.v1' && native.saveReady === false;
  function persist() {
    if (native && native.reloading) return false; // a restored save is about to replace this page, so nothing may overwrite it
    if (nativeSavePending()) {
      storageAvailable = false;
      $('settings-storage').textContent = "Your phone's save is still being checked. Reopen Bloomshot if it doesn't finish.";
      return false;
    }
    let json = '';
    try {
      json = JSON.stringify(save); localStorage.setItem(STORAGE, json);
      storageAvailable = localStorage.getItem(STORAGE) === json;
      if (!storageAvailable) throw new Error('Save was not kept');
      $('settings-storage').textContent = 'Saved on this device. No account needed.';
    }
    catch (_) { storageAvailable = false; $('settings-storage').textContent = "This browser won't save, so progress lasts for this visit only."; }
    if (native && json) native.mirror(STORAGE, json); // the phone's own preferences may still work when web storage does not
    return storageAvailable;
  }
  // A phone's vibrator plays one pattern at a time and a new call cuts the one still running, so a weaker buzz never
  // follows a stronger one inside its ~65 ms pattern (a warn or a payoff's surge is felt whole, not cut to a tick).
  const BUZZ_RANK = { tick: 1, tap: 2, surge: 3, warn: 3 };
  let buzzAt = -1e9, buzzRank = 0, hushed = false; // hushed: a beaten guardian's win settled as the page hides (settleWin)
  function haptic(kind) {
    if (!save.settings.haptics || !native || hushed) return;
    const now = performance.now(), rank = BUZZ_RANK[kind] || 2;
    if (now - buzzAt < 70 && rank < buzzRank) return;
    buzzAt = now; buzzRank = rank; native.haptic(kind);
  }
  // In the native app a second copy of the save lives in the phone's preferences. If the OS wiped the web
  // storage, put that copy back and reload once so the game starts from it.
  if (native) Promise.resolve(native.restore(STORAGE)).then(restored => {
    if (restored) { location.reload(); return; }
    if (native.isNative && STORAGE === 'bloomshot.save.v1' && native.saveReady === true) {
      // Startup may have offered owed purchases while Preferences was still answering. Retry only after
      // this copy wins; a restored backup reloads first and receives those purchases on the new page.
      if (persist() && typeof store?.deliver === 'function') store.deliver(grantPower);
    }
  }, () => { /* an unresolved backup keeps saving and paid delivery closed for this page */ });
  const canvas = $('game-canvas'), ctx = canvas.getContext('2d');
  const sceneCanvas = $('scene-canvas'), sceneCtx = sceneCanvas?.getContext('2d');
  const lifeCanvas = $('life-canvas'), lifeCtx = lifeCanvas?.getContext('2d');
  let fullScene = false, lifeFrame = 0, lifeWidth = 0, lifeHeight = 0, lifePainted = false;
  if (lifeCanvas) put(lifeCanvas.style, 'visibility', 'hidden');
  let resizePending = false, resizeKey = '', sceneKey = '';
  const meadowCanvas = $('meadow-canvas'), meadowCtx = meadowCanvas.getContext('2d');
  let meadowDirty = true, meadowFrame = 0, growth = null, bubbleTimer = 0;
  // The Hedge Garden's own canvas, drawn like the meadow's: when something changes, and at 15 fps for its butterflies.
  const hedgeCanvas = $('hedge-canvas'), hedgeCtx = hedgeCanvas.getContext('2d');
  let hedgeDirty = true, hedgeFrame = 0, hedgeGrowth = null;
  const friendPokes = {};
  let runId = '', runAward = 0, runBouquet = null, runGoals = null, runWreath = null, depthNews = null, hallNews = null, badgeNews = [], lossNews = null;
  // How many flowers each shot of a garden bloomed, for the shared daily result.
  let shotTrail = [], trailTotal = 0;
  // A level just opened by a first clear: its card greets the player on the map until they play it.
  let freshDepth = 0, freshShown = false;
  let game, route = 'game', theme = 'meadow', preview = false, returnSession = null, tutorial = null, tutorialKey = '', tutorialNudges = 0;
  let aiming = false, guiding = false, pointer = null, activePointer = null, angle = -Math.PI / 2, resultAt = Infinity, resultShown = false;
  // A Rush aim: when the finger went down and where (a held aim is kept for a seed about to regrow), and an aimed shot
  // let go too early, which stays on the board so one quick tap sends it once the seed is in.
  let pressAt = 0, pressPoint = null, remembered = null;
  const narrowLandscape = matchMedia('(orientation: landscape) and (max-height: 500px)');
  let lastFrame = 0, accumulator = 0, toastTimer, currentWorld = null, newFlower = null, newKeepsake = null;
  let displayScore = 0, hudKey = '', pulseTime = 0, rushRecordBroken = false;
  const graphics = () => GRAPHICS[save.settings.graphics] || GRAPHICS.maximum;
  const frameMeter = typeof window.BloomFeel?.createFrameMeter === 'function' ? BloomFeel.createFrameMeter({ capacity: 1800, target: 60 }) : null;
  let meterAt = 0;
  const dialogs = ['result-dialog', 'settings-dialog', 'privacy-dialog', 'help-dialog', 'world-dialog', 'pause-dialog', 'style-dialog', 'waves-dialog'];
  // Play holds while a card is open, while a phone is sideways, and while the count after a pause is still running.
  let countLeft = 0, countShown = '';
  // Whether a card was up over the board on the last frame, so the frame a card goes away on starts the count.
  let cardsUp = false;
  const holding = () => narrowLandscape.matches || dialogs.some(id => $(id).open) || countLeft > 0;
  // Three filled stars, the unearned ones dimmed, so a row of stars always reads the same width.
  const starHTML = n => '<span>★</span>'.repeat(n) + '<span class="off">★</span>'.repeat(3 - n);
  const fmt = number => Math.round(number).toLocaleString();
  const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  // #announcement is read once the task that wrote it is over, so a line written over another in the same go (one
  // frame, one tap) would never be heard: lines said together are joined, each once. A line that already holds an
  // earlier one (a wave announcement carrying a foe's first hint) takes its place.
  let sayLines = null;
  function say(text) {
    if (sayLines) {
      if (!text || sayLines.some(line => line.includes(text))) return;
      sayLines = sayLines.filter(line => !text.includes(line)); sayLines.push(text); text = sayLines.join(' ');
    }
    $('announcement').textContent = text;
  }
  // Runs fn as one go: everything it says is read as one announcement. saidTogether wraps a handler the same way.
  function sayTogether(fn, ...args) {
    if (sayLines) return fn(...args);
    sayLines = [];
    try { return fn(...args); } finally { sayLines = null; }
  }
  const saidTogether = fn => (...args) => sayTogether(fn, ...args);
  // The toast is aria-hidden, so #announcement is the one live region and a pop-up is read once.
  // speak: false when the caller has already said it (a guardian's mood line carries its new rule).
  const TOAST_LIFE = 2800, TIP_HELD = 1500;
  let toastAt = -Infinity, tipTimer = null, tipQueue = [], tipShown = null, scoreDigits = 0;
  // A guardian's entrance is its own: while its name card is up, plain pop-ups (a gift bubble, a foe's first hint) and
  // headlines other than the card wait, and show once it has gone. Chain praise is dropped instead, since a late
  // "Lovely!" reads wrong. A guardian's own tip (a 'guard:' level tip) still shows.
  // A guardian still dropping in counts too (stage.land), so a pop-up never lands on its entrance.
  const landing = () => { try { return Boolean(stage.land && stage.game === game); } catch (_) { return false; } }; // (stage is set up further down)
  const bossCardUp = () => Boolean(route === 'game' && game && (landing() || (game.stage && game.stage.vine && game.stage.vine.cardUntil > game.time && !game.stage.vine.bud?.bloomed)));
  let heldPopups = [];
  function holdPopup(entry) { heldPopups = heldPopups.filter(held => held.run === game).concat({ ...entry, run: game }).slice(-4); }
  function releasePopups() {
    if (!heldPopups.length || bossCardUp()) return;
    heldPopups = heldPopups.filter(held => held.run === game && !game.over);
    // Headlines go back through headline(), which keeps one at a time; an explainer whose effect has run out is gone.
    for (const held of heldPopups.filter(held => held.item)) if (!held.item.live || game[held.item.live] > 0) headline(held.item);
    heldPopups = heldPopups.filter(held => !held.item);
    // Pop-ups show one after another, each given a moment to be read.
    if (heldPopups.length && performance.now() - toastAt >= TIP_HELD) { const held = heldPopups.shift(); toast(held.text, held.speak); }
  }
  // A pop-up the game raises by itself (a gift bubble, a foe's first hint, a first-time note) waits for a guardian's
  // name card. A toast that answers the player's own tap ('Sound off', a refused turn) goes through toast() and shows
  // at once.
  function popup(text, speak = true) {
    if (bossCardUp()) { if (!heldPopups.some(held => held.text === text && held.run === game)) holdPopup({ text, speak }); return; }
    toast(text, speak);
  }
  // In play the note sits beside the score: it ends where the score box starts, however many digits the score has
  // grown. Measured when a note shows and when the score gains a digit, never every frame.
  // On the levels and in Rush a tip is an in-board speech bubble from the pod: it sits in the board's lower-left corner,
  // under the danger line's tag and left of the pod (board x 24 to 168, y 474 to 556), where nothing is ever in play.
  // Under 140 css px wide (360 px phones and smaller) the bubble keeps the corner in a smaller type. A board too small even
  // for that (under 112 css px there) shows the tip in the HUD lane between back and the score, over the level's name for
  // a moment, never over the score. Measured when a tip shows and on resize, never every frame.
  const TIP_ZONE = { x0: 24, x1: 168, y0: 474, y1: 556 }, TIP_MIN = 112, TIP_ROOMY = 140;
  function toastRoom() {
    try {
      const el = $('toast'), box = $('score-display').getBoundingClientRect();
      if (box.width > 0) putVar(el, '--toast-right', `${Math.max(96, Math.round(window.innerWidth - box.left + 8))}px`);
      const board = canvas.getBoundingClientRect(), u = board.width / 420, wide = (TIP_ZONE.x1 - TIP_ZONE.x0) * u;
      const pod = route === 'game' && isRush() && board.width > 40 && wide >= TIP_MIN;
      putData(el, 'place', pod ? 'pod' : 'lane'); putData(el, 'size', pod && wide < TIP_ROOMY ? 'small' : '');
      if (pod) {
        putVar(el, '--tip-left', `${Math.round(board.left + TIP_ZONE.x0 * u)}px`); putVar(el, '--tip-top', `${Math.round(board.top + TIP_ZONE.y0 * u)}px`);
        putVar(el, '--tip-width', `${Math.round(wide)}px`); putVar(el, '--tip-height', `${Math.round((TIP_ZONE.y1 - TIP_ZONE.y0) * u)}px`);
      }
    } catch (_) { /* no layout (tests): the stylesheet's own margin stands */ }
  }
  function toast(text, speak = true, tip = null) {
    // A plain toast (a gift bubble, a foe's first hint) that lands on a tip barely read puts the tip back to show next.
    if (!tip && tipShown && tipShown.tip.run === game && performance.now() - tipShown.at < TIP_HELD && !tipQueue.some(t => t.key === tipShown.tip.key)) {
      game.tipsSeen && game.tipsSeen.delete(tipShown.tip.key); tipQueue.unshift(tipShown.tip);
    }
    tipShown = tip ? { tip, at: performance.now() } : null;
    toastAt = performance.now(); tipYield = null; putClass($('toast'), 'yield', false);
    $('toast').textContent = text; $('toast').classList.add('visible');
    toastRoom();
    clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), TOAST_LIFE);
    if (speak) say(text);
    if (tipQueue.length) pumpTips(); // a tip that was waiting goes after this toast, never instead of it
  }
  // A pop-up left from the screen before (the map's tutorial tip, a locked card) is put away as a level opens, so it
  // never sits over the level's name and score.
  function clearToast() { clearTimeout(toastTimer); $('toast').classList.remove('visible'); toastAt = -Infinity; tipShown = null; tipYield = null; putClass($('toast'), 'yield', false); }
  // A trick stamp lands in the same corner as the pod's speech bubble (trickStamp, board 104,503). While a stamp shows
  // there the bubble steps out of sight and its reading time waits; it comes back for the rest of that time once the
  // stamp is gone (at least 1.2 s). Checked once a frame with a plain loop; the DOM is touched only when this changes.
  let tipYield = null;
  function podYield() {
    const el = $('toast');
    let stamp = false;
    if (game && game.floaters) for (const item of game.floaters) if (item.lane && item.life > 0) { stamp = true; break; }
    const hide = stamp && el.dataset.place === 'pod' && el.classList.contains('visible');
    if (hide === Boolean(tipYield)) return;
    if (hide) {
      clearTimeout(toastTimer); tipYield = { left: Math.max(1200, TOAST_LIFE - (performance.now() - toastAt)) };
    } else {
      const left = tipYield.left; tipYield = null;
      toastAt = performance.now() - (TOAST_LIFE - left);
      clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('visible'), left);
    }
    putClass(el, 'yield', hide);
  }
  // A tip that teaches something (a turned-away seed, a guardian's new rule). In a level or Rush the hint bar is hidden
  // (styles.css keeps the bottom edge for the pod), so there it is a toast. Each `key` waits `again` seconds of play
  // before it shows again (Infinity: once a run), counted from when it showed. A tip that comes while another toast is
  // being read waits for it to finish: two repeatable tips wait at most, and a once-a-run tip always waits its turn. A
  // tip shows only while the board is in play (not behind the pause card, on the map or over a result), and `due`, when
  // given, is asked again just before it shows: it gives the text as things are now, or '' when the tip no longer fits
  // (the guardian is warning about a move, or the star it named has bloomed).
  function levelTip(text, { again = 12, key = text, speak = true, due = null } = {}) {
    if (!text) return;
    $('game-hint').textContent = text;
    if (!game || !isRush() || isTutorial() || game.over) return;
    const last = game.tipsSeen && game.tipsSeen.get(key);
    if (last != null && game.time - last < again) return;
    // The same words on screen right now, or waiting, are not said twice.
    if (tipShown && tipShown.tip.run === game && $('toast').textContent === text && performance.now() - toastAt < TOAST_LIFE) return;
    tipQueue = tipQueue.filter(t => t.run === game);
    const queued = tipQueue.find(t => t.key === key || t.text === text);
    if (queued) { if (queued.key === key) Object.assign(queued, { text, due }); return; }
    if (again !== Infinity && tipQueue.filter(t => t.again !== Infinity).length >= 2) return;
    tipQueue.push({ text, key, again, speak, due, run: game });
    pumpTips();
  }
  // A first-need tip: said once ever (save.taught), in a level or Rush, never in the tutorial or a preview.
  function teach(id, text) {
    if (!text || save.taught.includes(id) || !game || !isRush() || isTutorial() || preview || game.over) return;
    save.taught.push(id); persist(); levelTip(text, { again: Infinity, key: `teach:${id}` });
  }
  function pumpTips() {
    clearTimeout(tipTimer); tipTimer = null;
    tipQueue = tipQueue.filter(t => t.run === game && !game.over);
    if (!tipQueue.length) return;
    const wait = Math.max(0, toastAt + TOAST_LIFE - performance.now());
    const heldBack = bossCardUp() && !String(tipQueue[0].key).startsWith('guard:');
    if (wait || route !== 'game' || holding() || resultShown || heldBack) { tipTimer = setTimeout(pumpTips, Math.max(wait, 400)); return; }
    const tip = tipQueue.shift(), text = tip.due ? tip.due() : tip.text;
    if (!text) { pumpTips(); return; }
    tip.text = text;
    (game.tipsSeen || (game.tipsSeen = new Map())).set(tip.key, game.time);
    toast(text, tip.speak, tip);
  }
  // A guardian is held while it changes mood (bosses.js held()): seeds glance off even its real heart then.
  function bossHeld() {
    const s = game && game.bossState;
    return Boolean(s && s.tierAt && (s.shiftPending || (s.warning && s.warning.move === 'stage') || (s.tier < 2 && s.boss.hp <= s.tierAt[s.tier])));
  }
  // A first-time piece tip stays in the hint bar when the wave's own ribbon already teaches that piece.
  const waveTeaches = pattern => isDepth() && pattern.test(game.waveHint || '');
  function showDialog(id) {
    cancelInteraction();
    const dialog = $(id);
    if (!dialog.open) dialog.showModal();
    // The result card starts on its main button, never on Share or an offer.
    if (id === 'result-dialog') { const main = $('next-btn').hidden ? $('retry-btn') : $('next-btn'); if (main.focus) main.focus({ focusVisible: false }); }
  }
  // Touch players never see a keyboard focus ring: rings show once a key is pressed and go away with the next tap.
  window.addEventListener('keydown', () => { if (document.body.dataset.input !== 'keys') document.body.dataset.input = 'keys'; }, true);
  window.addEventListener('pointerdown', () => { if (document.body.dataset.input) document.body.dataset.input = ''; }, true);
  function closeDialog(id) { if ($(id).open) $(id).close(); }
  function closeDialogs() { dialogs.forEach(closeDialog); }
  function unlocked(id) { return id === 1 || (save.progress[id - 1]?.stars || 0) > 0; }
  function earned(flower) { return (save.progress[flower.unlockLevel]?.stars || 0) > 0; }
  const isRush = () => game?.mode === 'rush';
  // The levels run on the Rush engine with a plan of ten waves each. Levels past the free ones wait for the full unlock.
  const isDepth = () => isRush() && Boolean(game.plan);
  // The first-time tutorial is a scripted Rush board; while it runs, only the control its card points at works.
  const isTutorial = () => Boolean(tutorial) && isRush() && Boolean(game.scripted);
  const gate = action => !isTutorial() || tutorial.allows(action);
  // A gift caught in a Guardian Hall rematch is only lent for that rematch (game.hallLoan), so the Hall never adds powerups.
  const powerCount = id => isTutorial() ? tutorial.count(id) : save.powers[id] + (isHall() && game.hallLoan?.[id] || 0);
  const depthsOwned = () => reviewAll || Boolean(store && store.owns(Depths.entitlement));
  const depthPaid = id => id <= Depths.free || depthsOwned();
  const depthOpen = id => reviewAll && Boolean(Depths.level(id)) || Depths.unlocked(save.depths, id, depthsOwned());
  const depthTheme = id => `depth-${Depths.level(id).key}`;
  // A free taste: once level 4 is cleared, anyone can play the first three waves of level 5. It records no
  // progress; when it is played through, the unlock is offered on the result card, never during play.
  const TASTE = Object.freeze({ level: Depths.free + 1, waves: Math.min(3, Depths.waveCount) });
  const tasteOpen = () => !depthsOwned() && Boolean(Depths.level(TASTE.level)) && (save.depths[TASTE.level - 1]?.stars || 0) > 0;
  const isTaste = () => isDepth() && Boolean(game.plan.taste);
  // The Guardian Hall: a rematch is the level's own guardian wave (the "Try the boss" start) with plan.hall set. It
  // earns a ribbon (save.hall) and nothing else: no stars, best, seeds, goals, boss-loss count or kept run.
  const isHall = () => isDepth() && Boolean(game.plan.hall);
  const hallSave = () => save.hall || {};
  const badgeSave = () => save.badges || {};
  const hallBeaten = id => Depths.hall.beaten(save.depths, hallSave(), id);
  const hallOpen = id => Depths.hall.open(save.depths, hallSave(), id, depthsOwned());
  const hallShown = () => !reviewBosses && Depths.levels.some(level => hallBeaten(level.id));
  // Hall times read m:ss, with tenths on the cards and results so a time just over par never reads as par. Tenths
  // round as the save and the ribbon do (Depths.hall.tenths), so the time shown is the time judged; the running clock
  // shows whole seconds.
  const clock = (seconds, tenths = true) => { const t = Math.max(0, Number(seconds) || 0), n = tenths ? Math.round(t * 10) : Math.floor(t) * 10, m = Math.floor(n / 600), s = Math.floor(n % 600 / 10);
    return `${m}:${String(s).padStart(2, '0')}${tenths ? `.${n % 10}` : ''}`; };
  const hallSeconds = () => game.hallTime ?? (Number.isFinite(game.hallFrom) ? game.time - game.hallFrom : 0);
  const clearTitle = () => isTaste() ? 'Nice run!' : isHall() ? 'Rematch won!' : `Level ${game.plan.id} clear!`;
  function depthPlan(id, taste, hall) { const level = Depths.level(id); return { id, name: level.name, waves: taste ? TASTE.waves : Depths.waveCount, wave: n => Depths.wave(id, n), taste: Boolean(taste), hall: Boolean(hall) }; }
  // A phone can close the app while it is hidden, so a level run keeps a checkpoint in the save (save.run): the wave
  // being played, the lives left, the wave the run began at (from, for its stars), the score, blooms and best chain it
  // had when this wave began (so replaying the wave never counts twice), and the powerups spent on this wave (given
  // back when it is played again). It is written when the first seed flies (or as the board opens, for a run that
  // starts past wave 1: Try from wave 6, Try the boss), at each wave start, on each lost life, when a gift shows, when a
  // powerup is spent and when the page hides. A finished run, Restart, or the first seed of any other run clears it;
  // opening another board and leaving it unplayed does not. The free taste, the tutorial and the all-levels preview
  // never keep one.
  const keepsRun = () => isDepth() && !isTaste() && !isHall() && !preview && !reviewAll && !game.over && (game.started || (game.startWave || 1) > 1);
  function keepRun() {
    if (!keepsRun()) return false;
    // A wave already cleared (the next one comes 0.7 s later) is kept as the next wave's start, as it will begin.
    const next = game.nextWaveAt !== null && game.wave < game.finalWave;
    const from = next ? { score: game.score, blooms: game.totalBlooms, chain: game.bestCombo } : game.waveFrom || { score: 0, blooms: 0, chain: 0 }, spent = next ? {} : game.waveSpent || {};
    save.run = { level: game.plan.id, wave: game.wave + (next ? 1 : 0), lives: game.lives, score: from.score, from: game.startWave || 1, blooms: from.blooms, chain: from.chain,
      gift: next ? false : game.bossWave ? Boolean(game.bossLastLifeGift) : game.giftWave === game.wave };
    if (Object.keys(spent).length) save.run.spent = { ...spent };
    noteReached(game.plan.id, save.run.wave);
    return persist();
  }
  // The wave picker: a level can start from wave 1 or any wave reached (noted at each wave start of a level run, so a
  // run given up part way still counts). Only open levels offer it, never a preview, the taste or the Guardian Hall.
  function noteReached(id, wave) {
    const next = Depths.reached.note(save.reached, id, wave);
    if (Object.keys(next).length && (save.reached?.[id] || 0) !== (next[id] || 0)) save.reached = next;
  }
  const reachedOf = id => Depths.reached.wave(save.depths, save.reached, id);
  const wavesOffered = id => !reviewAll && depthOpen(id) && reachedOf(id) >= 2;
  let wavesFor = 0;
  function openWaves(id) {
    if (!wavesOffered(id)) return;
    wavesFor = id; BloomSound.wake(); BloomSound.play('tap');
    const level = Depths.level(id), reached = reachedOf(id);
    $('waves-eyebrow').textContent = `Level ${id} · ${level.name}`;
    $('waves-grid').innerHTML = Array.from({ length: Depths.waveCount }, (_, i) => {
      const wave = i + 1, cap = Depths.starCap(wave), open = wave <= reached;
      const label = open ? `Wave ${wave}, up to ${cap} ${cap === 1 ? 'star' : 'stars'}` : `Wave ${wave}, not reached yet`;
      return `<button class="wave-chip cap-${cap}${open ? '' : ' locked'}" type="button" data-wave="${wave}"${open ? '' : ' disabled'} aria-label="${label}">`
        + `<strong aria-hidden="true">${wave}</strong><span class="wave-cap" aria-hidden="true">${open ? '★'.repeat(cap) : '<i class="level-lock"></i>'}</span></button>`;
    }).join('');
    showDialog('waves-dialog');
    const first = $('waves-grid').querySelector?.(`[data-wave="${reached}"]`);
    if (first && first.focus) first.focus({ focusVisible: false });
  }
  function pickWave(wave) {
    const id = wavesFor;
    if (!id || !wavesOffered(id) || !(wave >= 1 && wave <= reachedOf(id))) return;
    closeDialog('waves-dialog'); if ($('result-dialog').open) closeDialog('result-dialog');
    // A kept run of this level gives way to the new start, as Start over does.
    if (keepsRun()) dropRun();
    else if (save.run && save.run.level === id) dropRun(false);
    startDepth(id, false, wave);
  }
  // A beaten guardian wins the level, but the win (its stars and seeds, and letting the kept run go) only comes once
  // the wave's cascade has bloomed, about a second later with the finale. The phone may close the app in that gap, so
  // as the page hides the cascade blooms at once, with nothing falling meanwhile, and the win is recorded: leaving can
  // keep the win but never cost a life or a star. Only on the board: a cascade left waiting behind the map or the
  // garden keeps its wave-10 checkpoint, and the Resume card plays it out to its result as before.
  function settleWin() {
    // A Guardian Hall rematch keeps no run, but its won ribbon is settled the same way.
    if (route !== 'game' || !(keepsRun() || isHall() && !game.over) || !game.bossDown) return;
    // Nothing of it is heard or felt: the sound is put to sleep first, as a navigation or a reload sends pagehide while
    // the page is still showing, and nothing buzzes.
    BloomSound.music?.frame?.({ hidden: true });
    const lullaby = game.lullaby;
    for (let i = 0; i < 240 && !game.over; i++) {
      for (const item of game.pending) item.when = Math.min(item.when, game.time);
      game.lullaby = Math.max(game.lullaby, 1); game.step(1 / 120);
    }
    if (!game.over) game.lullaby = lullaby;
    hushed = true;
    try { processEvents(); } finally { hushed = false; }
    // A Paused card or a count left over the beaten board would hold its result back (and Restart there would start the
    // level again), so both go: coming back shows the result.
    if (game.over) { countLeft = 0; renderCount(); closeDialog('pause-dialog'); }
  }
  function dropRun(write = true) { if (!save.run || reviewAll) return; delete save.run; if (write) persist(); }
  // A run's first seed: a level run keeps its checkpoint from here, and any other run (Meadow Rush, the taste, the
  // tutorial, a garden, Moon or Koi board) takes the kept one's place. A world preview changes nothing.
  function firstShot() {
    if (game.shotSeen || preview) return;
    game.shotSeen = true;
    // A Guardian Hall rematch is timed from its first seed, and leaves a kept level run alone.
    if (isHall()) { game.hallFrom = game.time; return; }
    if (keepsRun()) keepRun(); else dropRun();
  }
  // The map offers the kept run only while its level is still open and owned; otherwise it is dropped. At startup the
  // store has not answered yet (store-ui.js asks it after this file has drawn the map), so a paid level's run is shown
  // until the answer comes (the map is drawn again then) and is only picked up once its level is known to be owned.
  const runReady = run => depthOpen(run.level) && depthPaid(run.level);
  function keptRun() {
    const run = save.run;
    if (!run || reviewAll) return null;
    if (runReady(run)) return run;
    if (!depthPaid(run.level) && store && store.ready === false) return run;
    dropRun(); return null;
  }
  // Picking the kept run up starts its level at the beginning of that wave and counts in, like any resume. Powerups
  // spent on that wave come back with it (the wave starts over), in the same save that starts it.
  function resumeRun(run) {
    if (!sayLines) return sayTogether(resumeRun, run);
    if (!runReady(run)) { BloomSound.play('tap'); toast('Checking your levels. Try again in a moment.'); return; }
    if (run.spent) { for (const [id, n] of Object.entries(run.spent)) save.powers = Powers.add(save.powers, id, n); delete run.spent; }
    startDepth(run.level, false, run.wave, run);
    // Its wave began before the phone closed the app, so the wave's own line (the guardian's name, the hint its ribbon
    // shows once the count ends) is said with where it is, and a foe whose first tip is that hint is not told it again.
    const boss = game.bossWave ? (game.buds.find(bud => bud.boss) || {}).name : '';
    if (game.waveHint) game.foesSeen.add(game.waveHint);
    startCount(`${boardLine()}. ${boss ? `${boss}! ` : ''}${game.waveHint ? `${game.waveHint} ` : ''}${livesLeft()} `);
  }
  // The level the map points at: the first open one without stars, otherwise the deepest open one.
  function nextDepth() { const open = Depths.levels.filter(level => depthOpen(level.id)); return (open.find(level => !save.depths[level.id]?.stars) || open.at(-1) || Depths.levels[0]).id; }
  // In a level the wave's own tip stays up while playing; waves without one keep the basic reminder.
  const depthHint = () => game.waveHint || 'Keep the flowers above the line.';
  const inProgress = () => Boolean(isRush() && game.started && !game.over && !preview);
  const isMoon = () => game?.level.worldId === 'moon';
  const isKoi = () => game?.level.worldId === 'koi';
  const isChapter = () => Boolean(game && chapters[game.level.worldId]);
  const isDaily = () => Boolean(game && typeof game.level.id === 'string' && game.level.id.startsWith('daily-'));
  const koiOwned = () => Boolean(store && store.owns(BloomKoi.entitlement));
  // A trial opens when the previous one has a star and, for paid pools, when the pack is owned.
  const trialPaid = (world, level) => world !== 'koi' || level.free || koiOwned();
  const trialCleared = (world, index) => index === 0 || (save[world][chapters[world].levels[index - 1].id]?.stars || 0) > 0;
  const trialOpen = (world, index) => trialCleared(world, index) && trialPaid(world, chapters[world].levels[index]);
  const nextTrial = level => { const list = chapters[level.worldId].levels; return list[list.findIndex(item => item.id === level.id) + 1] || null; };
  const productInfo = id => (store && store.products().find(item => item.id === id)) || null;
  function offerFor(productId) {
    const product = productInfo(productId);
    return { live: Boolean(store && store.isLive()), available: Boolean(product && product.available), price: product?.price || '', mode: store?.mode || 'web' };
  }
  // The Complete Garden is one store product that grants levels 5 to 10, the Koi Conservatory and the Keepsake
  // Collection. It is offered only to a player who owns none of the three, so nobody pays twice for a part.
  const BUNDLE = 'bloomshot.bundle.complete1';
  function bundleOffer() {
    const bundle = productInfo(BUNDLE);
    if (!store || !store.isLive() || !bundle || !bundle.available || bundle.owned || bundle.partial) return '';
    const parts = [Depths.product, BloomKoi.product, Keepsakes.product].map(productInfo);
    if (parts.some(part => !part || part.owned)) return '';
    // The exact saving is shown only when the store gives comparable amounts; otherwise the wording names no number.
    let saving = 'Less than buying all three';
    if ([bundle, ...parts].every(p => Number.isFinite(p.amount) && p.currency && p.currency === bundle.currency)) {
      const amount = Math.round((parts.reduce((sum, p) => sum + p.amount, 0) - bundle.amount) * 100) / 100;
      if (amount > 0) try { saving = `${new Intl.NumberFormat(undefined, { style: 'currency', currency: bundle.currency }).format(amount)} less than buying all three`; } catch (_) { /* keep the plain wording */ }
    }
    const separately = parts.every(p => p.price) ? ` (${parts.map(p => p.price).join(' + ')})` : '';
    return `<div class="bundle-offer"><span class="card-tag gold">Complete Garden</span><strong>Levels ${Depths.free + 1} to ${Depths.total}, Koi pools and Keepsake styles</strong><p>${escape(saving + separately)}.</p><button class="button-secondary bundle-btn" type="button" data-buy="${BUNDLE}">Get everything${bundle.price ? ` · ${escape(bundle.price)}` : ''}</button></div>`;
  }
  // Keepsakes: Meadow is free, Moonlit is earned in the Moon Garden, three come with the collection and three are grown
  // with earned seeds (the garden keeps which).
  const keepsakeContext = () => ({ moon: save.moon, moonLevels: BloomMoon.levels, owns: entitlement => Boolean(store && store.owns(entitlement)), grown: save.garden.grown });
  const keepsakeOpen = id => Keepsakes.unlocked(id, keepsakeContext());
  const currentKeepsake = () => Keepsakes.resolve(save.keepsake, keepsakeContext());
  const collectionOwned = () => Boolean(store && store.owns(Keepsakes.entitlement));
  function record() { return isTutorial() || isHall() ? null : isDepth() ? save.depths[game.plan.id] : isRush() ? save.rush : isChapter() ? save[game.level.worldId][game.level.id] : typeof game.level.id === 'number' ? save.progress[game.level.id] : save.daily[game.level.id]; }
  // Endless Meadow Rush's board for today (rush.js endlessRush): the same layout for everyone on this local day, with
  // visitors from the levels this player has cleared. Null where rush.js has no daily board (it then deals the old one).
  function rushToday() {
    if (!BloomRush.endlessRush) return null;
    return BloomRush.endlessRush({ day: localDate(), cleared: Depths.levels.filter(level => save.depths[level.id]?.stars > 0).map(level => level.id) });
  }
  const rushDayName = () => BloomRush.dayName ? BloomRush.dayName(localDate()) : '';
  // Rush milestones: the first time a run reaches wave 10, 20 or 30 a ribbon and a chime say so, and the garden pays
  // its one-time gift (garden.js rush-milestone, saved in garden.rushMilestones so it never pays twice).
  function rushMilestone() {
    const gifts = BloomGarden.rushMilestones || {}, wave = game.wave;
    if (!Object.hasOwn(gifts, wave) || (save.garden.rushMilestones || []).includes(wave)) return;
    const result = BloomGarden.grant(save.garden, { mode: 'rush-milestone', wave, completed: true, runId: `rush-milestone-${wave}` });
    if (result.duplicate || result.reason === 'invalid-reward') return;
    save.garden = result.state; persist(); showSeeds();
    BloomSound.play('ribbon', {}); haptic('surge');
    headline({ kind: 'wave', rank: 3, milestone: true, x: 210, y: 372, life: 2.2, maxLife: 2.2, text: `Wave ${wave}!`, label: result.awarded ? `milestone · +${result.awarded} seeds` : 'milestone' });
    say(`Milestone! You reached wave ${wave} for the first time.${result.awarded ? ` ${result.awarded} seeds.` : ''}`);
  }
  function localDate() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
  function setRoute(next) {
    route = next; cancelInteraction(); cardsUp = false;
    if (next !== 'game' && countLeft > 0) { countLeft = 0; renderCount(); }
    for (const name of ['game', 'home', 'levels', 'hall', 'garden', 'collection', 'worlds']) $(`${name}-view`).hidden = next !== name;
    for (const name of ['rush', 'garden', 'collection', 'worlds']) {
      const active = next === name || (name === 'rush' && (next === 'game' || next === 'home' || next === 'levels' || next === 'hall'));
      $(`${name}-btn`).classList.toggle('active', active); $(`${name}-btn`).setAttribute('aria-current', active ? 'page' : 'false');
    }
    if (next === 'garden') renderGarden();
    if (next === 'collection') { keepsakePreview = null; showcase.dirty = true; renderCollection(); }
    if (next === 'worlds') renderWorlds();
    if (next === 'home') renderHome();
    if (next === 'levels') renderLevels();
    if (next === 'hall') renderHall();
    document.body.dataset.view = next; orientationNote();
    $('tutorial').hidden = !(tutorial && next === 'game');
    if (next === 'game') resize();
  }
  function startLevel(level, options = {}) {
    closeDialogs(); if (!options.behind) clearToast();
    game = level.tutorial ? new BloomRush.RushGame({ scripted: true }) : level.depth ? new BloomRush.RushGame({ plan: depthPlan(level.depth, level.taste, level.hall), random: Math.random, startWave: level.from || 1, resume: level.resume || null }) : level.id === 'rush' ? new BloomRush.RushGame({ random: Math.random, endless: rushToday() }) : new Game(level); game.particles = []; game.floaters = []; if ($('checkpoint-btn')) $('checkpoint-btn').hidden = true; if ($('waves-btn')) $('waves-btn').hidden = true; $('resume-count').hidden = true;
    tutorial = level.tutorial ? Tutorial.create() : null; tutorialKey = ''; document.body.dataset.tutorial = tutorial ? 'on' : '';
    if (tutorial) tutorial.begin(game);
    preview = Boolean(options.preview); theme = options.theme || (isChapter() ? game.level.worldId : 'meadow');
    document.body.dataset.theme = theme;
    document.body.dataset.mode = isRush() ? 'rush' : 'campaign';
    document.body.dataset.world = isChapter() ? game.level.worldId : 'meadow';
    if (!isRush()) for (const key of ['wave', 'lives', 'elapsed', 'splitReady']) delete canvas.dataset[key];
    $('split-btn').hidden = !isRush();
    angle = -Math.PI / 2; pointer = null; aiming = false; guiding = false; resultAt = Infinity; resultShown = false; remembered = null; pressPoint = null;
    // The best to beat is read once at the start, so the end-of-run save never moves it mid-run.
    game.bestBar = isRush() && !isTutorial() && !preview && !isTaste() ? record()?.best || 0 : 0;
    // A run picked up after the phone closed the app has already had its "New best!" if its kept points are past the best.
    game.bestState = game.resumed && game.bestBar && game.score > game.bestBar ? 2 : 0;
    displayScore = game.score || 0; hudKey = ''; countLeft = 0; countShown = ''; newFlower = null; newKeepsake = null; accumulator = 0; rushRecordBroken = false; depthNews = null; hallNews = null; badgeNews = []; lossNews = null; game.shieldSeen = false; game.shellSeen = false; game.geodeSeen = false; game.foesSeen = new Set();
    runId = crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`; runAward = 0; runBouquet = null; runGoals = null; runWreath = null; shotTrail = []; trailTotal = 0; xpFrom = null; xpNews = null;
    if (!preview && typeof level.id === 'number') { save.lastLevel = level.id; persist(); }
    $('level-name').textContent = level.name;
    $('level-label').textContent = preview ? 'Preview' : typeof level.id === 'number' ? `Garden ${level.id}/${levels.length}` : 'Daily garden';
    $('game-hint').textContent = preview ? 'A look at a garden still being built.' : level.id === 1 ? 'Pull back, let go, then drag to steer.' : 'Aim, let go, then drag to steer.';
    canvas.setAttribute('aria-label', `${level.name}. Aim with arrow keys and press Space to launch three balls. While flying, arrow keys guide the swarm. Press R to turn a petal. Three shots to bloom the garden.`);
    if (isRush()) {
      $('level-name').textContent = 'Meadow Rush';
      $('game-hint').textContent = 'Keep the flowers above the line.';
      canvas.setAttribute('aria-label', 'Meadow Rush. Aim and release one seed at a time. Flowers descend after your first shot. Three breached clusters end your run. Arrow keys aim, Space fires, S splits after six direct hits, R turns the petal.');
    }
    if (isTutorial()) {
      $('level-name').textContent = 'How to play';
      $('game-hint').textContent = 'Follow the card to learn each button.';
      canvas.setAttribute('aria-label', 'How to play. A short guided run: each card names one control to try, and the game slows down while it waits. Arrow keys aim, Space fires, S splits, R turns the petal, 1 to 4 pick a powerup.');
    }
    if (isDepth()) {
      const depth = Depths.level(game.plan.id);
      $('level-name').textContent = depth.name;
      $('game-hint').textContent = game.waveHint || depth.twist;
      game.bossHint = game.waveHint || ''; // a run that starts on the guardian's wave sends no wave event (phaseBloom)
      canvas.setAttribute('aria-label', `Level ${depth.id}, ${depth.name}. ${isTaste() ? `The first ${TASTE.waves} waves, free to try.` : 'Ten waves of flowers.'} Keep them above the line: three clusters over it ends the level. Arrow keys aim, Space fires, S splits after six direct hits, R turns the petal.`);
    }
    if (isHall()) {
      const boss = Depths.bosses[game.plan.id - 1];
      game.hallLoan = {}; game.hallTime = null;
      $('level-name').textContent = boss.name;
      canvas.setAttribute('aria-label', `Guardian Hall rematch with ${boss.name}, from level ${game.plan.id}. Three lives. Bloom the guardian to win a ribbon. Arrow keys aim, Space fires, S splits after six direct hits, R turns the petal.`);
    }
    $('back-btn').querySelector('span').textContent = isHall() ? 'Hall' : isRush() ? 'Levels' : isChapter() ? 'Worlds' : 'Meadow';
    $('back-btn').setAttribute('aria-label', isHall() ? 'Back to the Guardian Hall' : isRush() ? 'Back to levels' : isChapter() ? 'Back to worlds' : 'Back to meadow');
    $('pause-levels-label').textContent = isHall() ? 'Hall' : 'Levels';
    $('score-display').setAttribute('aria-label', isHall() ? 'Time' : 'Score');
    if (isChapter()) {
      const list = chapters[level.worldId].levels;
      $('level-label').textContent = `${CHAPTER_NAMES[level.worldId]} ${list.findIndex(item => item.id === level.id) + 1}/${list.length}`;
      $('game-hint').textContent = level.hint || level.description;
      canvas.setAttribute('aria-label', `${level.name}. Five single-seed shots. ${isKoi() ? 'Flowing currents turn your seed toward the way the water runs.' : 'Paired moon gates transport your seed.'} Aim with arrows, Space fires, R turns a leaf between shots. No in-flight steering.`);
    }
    setRoute('game'); trayKey = ''; updateHud();
    if (!options.behind) meetBoard(); // the first wave never sends a wave event
    if (isRush() && !preview && !options.behind && !tutorial && !save.powersMet) { save.powersMet = true; persist(); levelTip('New: powerups! Tap one above Split, then fire.', { again: Infinity, key: 'teach:powers' }); }
    // A run that starts past wave 1 (Try from wave 6, Try the boss) or is picked up again keeps its checkpoint at once;
    // any other board takes the kept run's place only with its first seed (firstShot).
    if (keepsRun()) keepRun();
  }
  // The HUD is written every frame, so each write only happens when the value changed: an unchanged text, flag,
  // attribute or style property costs no style, layout or paint work.
  const styleCache = new WeakMap();
  function put(el, prop, value) { if (el[prop] !== value) el[prop] = value; }
  function putAttr(el, name, value) { value = String(value); if (el.getAttribute(name) !== value) el.setAttribute(name, value); }
  function putData(el, key, value) { value = String(value); if (el.dataset[key] !== value) el.dataset[key] = value; }
  function putVar(el, name, value) {
    let seen = styleCache.get(el);
    if (!seen) { seen = new Map(); styleCache.set(el, seen); }
    if (seen.get(name) !== value) { seen.set(name, value); el.style.setProperty(name, value); }
  }
  // The heat meter's colour: cool sky blue at 2 in a row warming to gold by 8, then the hot trail's ramp to violet at 40.
  // Remembered per chain length, so the HUD builds no new colour string each frame.
  const heatTints = new Map();
  function heatTint(combo) {
    const known = heatTints.get(combo);
    if (known) return known;
    let tint;
    if (combo >= 8 && typeof BloomArt.heatColor === 'function') tint = BloomArt.heatColor(BloomArt.heatOf(combo));
    else {
      const t = Math.max(0, Math.min(1, (combo - 2) / 6)), a = [69, 173, 255], b = [255, 201, 58];
      tint = `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * t)).join(',')})`;
    }
    if (heatTints.size < 64) heatTints.set(combo, tint);
    return tint;
  }
  function putClass(el, name, on) { if (el.classList.contains(name) !== Boolean(on)) el.classList.toggle(name, Boolean(on)); }
  function updateHud() {
    const rush = isRush();
    const key = `${game.shotsLeft}|${game.bloomedCount}|${game.status}|${game.rotationUsed}|${game.wave}|${game.lives}|${game.bumpers.length}|${game.bestState > 0}`;
    if (key !== hudKey) {
      hudKey = key;
      const remaining = rush ? game.lives : game.shotsLeft;
      const units = rush ? remaining === 1 ? 'life' : 'lives' : isChapter() ? remaining === 1 ? 'seed' : 'seeds' : remaining === 1 ? 'shot' : 'shots';
      $('seed-count').innerHTML = Array.from({ length: isChapter() ? game.rules.shots : 3 }, (_, index) => `<span class="seed-dot ${index < remaining ? 'available' : 'used'}" aria-hidden="true"></span>`).join('') + `<span class="seed-label">${remaining} ${units}</span>`;
      $('seed-count').setAttribute('aria-label', `${remaining} ${units} remaining`);
      $('bloom-count').textContent = rush ? `${game.bloomedCount} ${game.bloomedCount === 1 ? 'bloom' : 'blooms'}` : `${game.bloomedCount} / ${game.buds.length} bloomed`;
      if (rush) $('level-label').textContent = isTutorial() ? 'Tutorial' : isHall() ? 'Guardian Hall' : isDepth() ? `Level ${game.plan.id} · Wave ${game.wave}/${game.finalWave}` : `Wave ${game.wave} · ×${game.tempo.toFixed(1)}`;
      // Once the run passes the saved best, the caption under the score reads 'Best · beaten!' to the end of the run.
      $('best-value').textContent = preview ? 'Preview' : isHall() ? hallSave()[game.plan.id] ? clock(hallSave()[game.plan.id].bestTime) : '—' : game.bestState > 0 ? '· beaten!' : record()?.best ? fmt(record().best) : '—';
      canvas.dataset.status = game.status; canvas.dataset.blooms = game.bloomedCount; canvas.dataset.level = game.level.id; canvas.dataset.shots = game.shotsLeft;
      $('rotate-btn').disabled = game.status !== 'aiming' || game.rotationUsed || !game.bumpers.length;
      // A board with no petal (most Koi pools) has nothing to turn, so the button stays out of the way.
      put($('rotate-btn'), 'hidden', !game.bumpers.length);
      $('rotate-btn').textContent = game.rotationUsed ? 'Petal turned' : 'Turn petal';
    }
    // A rematch is timed, not scored: its headline is the running clock, over the best time.
    put($('score-value'), 'textContent', isHall() ? clock(hallSeconds(), false) : fmt(displayScore));
    podYield();
    if ($('score-value').textContent.length !== scoreDigits) { scoreDigits = $('score-value').textContent.length; if ($('toast').classList.contains('visible')) toastRoom(); }
    putClass($('score-value'), 'record', game.bestState > 0);
    put($('pause-btn'), 'hidden', !(rush && !isTutorial() && !preview && !game.over));
    putData(canvas, 'balls', game.balls.length);
    putData(canvas, 'world', isChapter() ? game.level.worldId : 'meadow');
    putData(canvas, 'gatePasses', game.gatePasses || 0);
    putData(document.body, 'boss', rush && game.bossWave && !game.over ? 'on' : '');
    // Super Bloom turns up the scene's colour behind the board (styles.css), unless the phone is on the lightest preset.
    putData(document.body, 'fever', rush && game.superBloom > 0 && !game.over && (game.quality || 0) < 2 ? 'on' : '');
    // A new wave's number rides the top edge where the Super Bloom banner sits; the banner steps aside while it shows.
    putData(document.body, 'ribbon', rush && game.floaters.some(item => item.kind === 'title' && item.size === 'small' && item.life > 0) ? 'on' : '');
    if (!rush && $('heat-meter')) put($('heat-meter'), 'hidden', true);
    if (!isChapter() && $('combo-meter').getAttribute('aria-valuetext') !== null) $('combo-meter').removeAttribute('aria-valuetext');
    if (isKoi()) {
      const rides = game.currentRides || 0, words = `${rides} ${rides === 1 ? 'current' : 'currents'} ridden`;
      $('combo-label').textContent = words;
      $('combo-meter').style.setProperty('--charge', '0%'); $('combo-meter').classList.remove('fever');
      $('combo-meter').setAttribute('aria-label', 'Koi currents ridden'); $('combo-meter').setAttribute('aria-valuenow', '0');
      $('combo-meter').setAttribute('aria-valuetext', words.toLowerCase());
      $('guide-label').textContent = game.status === 'flying' ? 'Ride it' : `★★★ in ${game.level.par}`;
      $('fever-banner').hidden = true; return;
    }
    if (isMoon()) {
      $('combo-label').textContent = `${game.gatePasses || 0} ${game.gatePasses === 1 ? 'gate' : 'gates'} crossed`;
      $('combo-meter').style.setProperty('--charge', '0%'); $('combo-meter').classList.remove('fever');
      $('combo-meter').setAttribute('aria-label', 'Moon gate crossings'); $('combo-meter').setAttribute('aria-valuenow', '0');
      $('combo-meter').setAttribute('aria-valuetext', `${game.gatePasses || 0} gate crossings`);
      $('guide-label').textContent = game.status === 'flying' ? 'Through the gate' : `★★★ in ${game.level.par}`;
      $('fever-banner').hidden = true; return;
    }
    if (rush) {
      putData(canvas, 'wave', game.wave); putData(canvas, 'lives', game.lives); putData(canvas, 'splitReady', game.splitReady);
      const rotate = $('rotate-btn'), meter = $('combo-meter'), split = $('split-btn'), banner = $('fever-banner');
      put(rotate, 'disabled', game.over || game.rotateCooldown > 0);
      put(rotate, 'textContent', game.rotateCooldown > 0 ? `Turn · ${Math.ceil(game.rotateCooldown)}s` : 'Turn petal');
      put($('combo-label'), 'textContent', game.splitCharge >= 1 ? 'Split ready!' : `Split ${Math.round(game.splitCharge * 6)}/6`);
      putVar(meter, '--charge', `${game.splitCharge * 100}%`);
      putClass(meter, 'fever', game.splitReady);
      putAttr(meter, 'aria-label', 'Manual split charge');
      putAttr(meter, 'aria-valuenow', Math.round(game.splitCharge * 100));
      put($('guide-label'), 'textContent', game.status === 'won' ? 'Cleared!' : game.status === 'lost' ? isDepth() ? 'Out of lives' : 'Run over' : game.balls.length >= 5 ? 'Max seeds' : podEmpty() ? 'Refilling' : 'Fire!');
      // While a finger aims, or a remembered aim waits, the hint follows the pod; a hint an event just set is left alone.
      const hint = $('game-hint');
      if (aiming && hint.textContent !== aimHint() && AIM_HINTS.includes(hint.textContent)) hint.textContent = aimHint();
      else if (remembered && !aiming && !podEmpty() && hint.textContent === 'Too soon! Tap to fire when the seed is in.') hint.textContent = 'Seed in! Tap to fire.';
      put(split, 'disabled', !game.splitReady);
      // Once the run is over the bar empties, so a full gold Split no longer looks pressable behind the finale.
      putVar(split, '--split-charge', `${game.over ? 0 : game.splitCharge * 100}%`);
      put(split, 'textContent', game.over ? 'Split' : game.splitReady ? 'Split! +2' : game.splitCharge >= 1 ? 'Split charged' : `Split ${Math.round(game.splitCharge * 6)}/6`);
      // Charged but not usable this instant (no seed flying, or too many in the air): the gold dims, so it never looks
      // ready, and the words stay friendly ("Split charged") instead of telling the player off.
      putClass(split, 'waiting', !game.over && !game.splitReady && game.splitCharge >= 1);
      putData(canvas, 'sun', (game.sun || 0).toFixed(2)); putData(canvas, 'mult', game.mult || 1); putData(canvas, 'superBloom', (game.superBloom || 0).toFixed(1));
      // The chain's heat under the score: shown from 2 in a row, full and blazing at 40; sky blue to gold by 8, then the
      // hot trail's colours (art.js heatColor). Hidden in the tutorial and once the run is over.
      const heat = $('heat-meter'), combo = game.combo || 0, showHeat = combo >= 2 && !game.over && !isTutorial() && !preview;
      put(heat, 'hidden', !showHeat);
      if (showHeat) {
        putVar(heat, '--heat-fill', Math.sqrt(Math.min(1, combo / 40)).toFixed(3)); // fills fast early, so every step shows
        putVar(heat, '--heat', heatTint(combo));
        putClass(heat, 'blazing', combo >= 25);
        putAttr(heat, 'aria-valuenow', Math.min(40, combo)); putAttr(heat, 'aria-valuetext', `${combo} in a row`);
      }
      put(banner, 'hidden', game.feverTime <= 0);
      put(banner, 'textContent', 'Super Bloom!');
      putAttr(banner, 'aria-label', 'Super Bloom, double points');
      renderTray();
      return;
    }
    if ($('combo-label')) $('combo-label').textContent = game.combo ? `${game.combo} chain · ×${Math.min(10, 1 + Math.floor((game.combo - 1) / 5))}` : 'Chain blooms';
    if ($('combo-meter')) {
      $('combo-meter').style.setProperty('--charge', `${game.feverTime > 0 ? 100 : game.combo % 12 / 12 * 100}%`);
      $('combo-meter').classList.toggle('fever', game.feverTime > 0);
      $('combo-meter').setAttribute('aria-label', `${game.combo} consecutive blooms`);
      $('combo-meter').setAttribute('aria-valuenow', String(game.feverTime > 0 ? 100 : Math.round(game.combo % 12 / 12 * 100)));
    }
    if ($('guide-label')) $('guide-label').textContent = game.status === 'flying' ? `Steer ${Math.ceil(game.guideCharge * 100)}%` : '3 seeds a shot';
    if ($('fever-banner')) { $('fever-banner').hidden = game.feverTime <= 0; $('fever-banner').textContent = 'Super Bloom!'; }
  }
  const flowerIcons = new Map();
  function flowerGraphic(flower, locked = false) {
    if (!flowerIcons.has(flower.id)) {
      const icon = document.createElement('canvas'); icon.width = 300; icon.height = 336;
      const brush = icon.getContext('2d'); brush.scale(3, 3);
      brush.strokeStyle = '#29a77f'; brush.lineWidth = 2.2; brush.beginPath(); brush.moveTo(50, 45); brush.bezierCurveTo(41, 69, 44, 91, 53, 108); brush.stroke();
      brush.fillStyle = '#52cc87'; brush.beginPath(); brush.moveTo(47, 88); brush.bezierCurveTo(22, 85, 20, 68, 27, 70); brush.bezierCurveTo(39, 71, 45, 78, 47, 88); brush.fill();
      brush.fillStyle = '#25a78c'; brush.beginPath(); brush.moveTo(47, 95); brush.bezierCurveTo(70, 95, 81, 75, 73, 78); brush.bezierCurveTo(58, 79, 49, 86, 47, 95); brush.fill();
      BloomArt.drawFlower(brush, 50, 43, 23, flower.type, 1, 0);
      flowerIcons.set(flower.id, icon.toDataURL('image/png'));
    }
    return `<svg viewBox="0 0 100 112" aria-hidden="true" class="collection-flower" style="${locked ? 'filter:saturate(.18);opacity:.6' : ''}"><image href="${flowerIcons.get(flower.id)}" width="100" height="112"/></svg>`;
  }
  // The daily garden: one new layout a day. It pays seeds once per new star, and any four clears in a
  // Monday-to-Sunday week gather a bouquet. A missed day takes nothing away, and nothing counts down.
  const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  let dailyDrawn = '';
  function renderDaily() {
    const level = BloomLevels.dailyLevel(localDate()), stars = save.daily[level.id]?.stars || 0;
    const week = BloomGarden.week(save.garden, level.id), { firstClear, perStar } = BloomGarden.daily;
    const source = levels.find(l => l.id === level.sourceLevelId);
    $('daily-eyebrow').textContent = WEEKDAYS[week.days.findIndex(d => d.today)];
    $('daily-status').innerHTML = !stars ? `${escape(source ? source.name : 'A favorite garden')}, remixed. Clear it for ${firstClear[0]}–${firstClear[2]} seeds.` : `<span class="daily-stars" aria-hidden="true">${starHTML(stars)}</span> ${stars < 3 ? `+${perStar} seeds per new star.` : 'New garden tomorrow.'}`;
    $('daily-week').innerHTML = week.days.map((d, i) => `<span class="${[d.stars ? 'bloomed' : '', d.today ? 'today' : '', d.future ? 'later' : ''].join(' ').trim()}"><i></i>${'MTWTFSS'[i]}</span>`).join('');
    $('daily-bouquet').textContent = week.claimed ? `Bouquet earned · +${week.seeds} seeds` : `Bouquet ${Math.min(week.cleared, week.goal)}/${week.goal} · +${week.seeds} seeds`;
    $('daily-btn').setAttribute('aria-label', `Play today's daily garden. ${stars ? `${stars} of 3 stars today.` : 'Not cleared yet.'} ${$('daily-bouquet').textContent}`);
    $('garden-btn').classList.toggle('has-daily', !stars);
    drawDailyBoard(level, stars > 0);
  }
  // A small map of today's layout; its buds open once the day is cleared.
  function drawDailyBoard(level, open) {
    const key = `${level.id}:${open}`; if (dailyDrawn === key) return; dailyDrawn = key;
    const board = $('daily-canvas'), brush = board.getContext('2d');
    brush.setTransform(board.width / 420, 0, 0, board.height / 560, 0, 0);
    BloomArt.drawGarden(brush, 420, 560, 'meadow');
    brush.lineCap = 'round'; brush.strokeStyle = '#2f9e7a'; brush.lineWidth = 12;
    for (const b of level.bumpers) {
      const dx = Math.cos(b.angle) * b.length / 2, dy = Math.sin(b.angle) * b.length / 2;
      brush.beginPath(); brush.moveTo(b.x - dx, b.y - dy); brush.lineTo(b.x + dx, b.y + dy); brush.stroke();
    }
    for (const bud of level.buds) BloomArt.drawFlower(brush, bud.x, bud.y, (bud.r || 16) * 1.3, bud.type, open ? 1 : 0, 0);
    brush.fillStyle = '#123d36'; brush.beginPath(); brush.arc(level.launcher.x, level.launcher.y, 16, 0, Math.PI * 2); brush.fill();
  }
  const lower = name => name.charAt(0).toLowerCase() + name.slice(1);
  const canSpend = data => data.plots.some(p => p.canPlant) || data.decor.some(d => d.canBuild) || data.hedges.some(h => h.canTrim);
  // Once the meadow is finished, the cheapest topiary still to trim in the Hedge Garden.
  const hedgeGoal = data => data.hedgeOpen ? data.hedges.filter(h => !h.trimmed).reduce((a, b) => !a || b.cost < a.cost ? b : a, null) : null;
  // What a finished meadow saves for next: a seed style or a topiary, whichever needs fewer seeds (a style on a tie).
  function savingFor(data) {
    const style = styleGoal(data), hedge = hedgeGoal(data);
    if (hedge && (!style || Math.max(0, hedge.cost - data.seeds) < style.need)) return { hedge };
    return style ? { style } : null;
  }
  // Once the meadow is finished, the next thing seeds can do is grow a seed style in the Collection.
  function styleGoal(data) {
    const style = data.complete && data.styles.find(s => !s.grown);
    return style ? { id: style.id, name: Keepsakes.byId[style.id].name, need: Math.max(0, style.cost - data.seeds) } : null;
  }
  // One plain next step for the seeds just earned: a patch to grow first, then something to build, then a seed style.
  function nextGoal() {
    const data = BloomGarden.summary(save.garden), open = data.plots.filter(p => p.stage < 3), unbuilt = data.decor.filter(d => !d.built);
    if (data.complete) {
      // A finished meadow saves for the next seed style or the next topiary, whichever is nearer.
      const style = styleGoal(data), target = savingFor(data), hedge = target && target.hedge;
      if (hedge) {
        const need = Math.max(0, hedge.cost - data.seeds);
        return need ? `${need} more ${need === 1 ? 'seed' : 'seeds'} to trim the ${lower(hedge.name)}.` : `Enough to trim the ${lower(hedge.name)} in the Hedge Garden.`;
      }
      if (!style) return data.hedgeOpen && !hedge ? 'Your meadow and Hedge Garden are complete!' : 'Your meadow is complete!';
      return style.need ? `${style.need} more ${style.need === 1 ? 'seed' : 'seeds'} to grow ${style.name} in your Collection.` : `Enough to grow ${style.name} in your Collection.`;
    }
    const ready = [data.plots.find(p => p.selected), ...open].find(p => p && p.canPlant);
    if (ready) return `Enough to ${ready.stage ? 'grow' : 'plant'} ${ready.name} now.`;
    const piece = unbuilt.find(d => d.canBuild);
    if (piece) return `Enough to build the ${lower(piece.name)} now.`;
    const targets = [...open.map(p => ({ cost: p.nextCost, text: `${p.stage ? 'grow' : 'plant'} ${p.name}`, selected: p.selected })),
      ...unbuilt.map(d => ({ cost: d.cost, text: `build the ${lower(d.name)}` }))];
    const target = targets.find(t => t.selected) || targets.reduce((a, b) => b.cost < a.cost ? b : a);
    const need = target.cost - data.seeds;
    return `${need} more ${need === 1 ? 'seed' : 'seeds'} to ${target.text}.`;
  }
  // Three stems from the daily gardens, tied with a ribbon, drawn with the same flower art as play.
  let bouquetIcon = '';
  function bouquetGraphic() {
    if (!bouquetIcon) {
      const icon = document.createElement('canvas'); icon.width = 300; icon.height = 336;
      const brush = icon.getContext('2d'); brush.scale(3, 3);
      brush.strokeStyle = '#29a77f'; brush.lineWidth = 2.2; brush.lineCap = 'round';
      for (const [x, y] of [[27, 44], [50, 30], [73, 44]]) { brush.beginPath(); brush.moveTo(x, y); brush.quadraticCurveTo((x + 50) / 2, 78, 50, 106); brush.stroke(); }
      brush.fillStyle = '#52cc87';
      brush.beginPath(); brush.moveTo(46, 80); brush.bezierCurveTo(26, 78, 22, 64, 28, 65); brush.bezierCurveTo(38, 66, 44, 72, 46, 80); brush.fill();
      brush.beginPath(); brush.moveTo(54, 80); brush.bezierCurveTo(74, 78, 78, 64, 72, 65); brush.bezierCurveTo(62, 66, 56, 72, 54, 80); brush.fill();
      brush.fillStyle = '#ef7aa0';
      brush.beginPath(); brush.moveTo(50, 88); brush.bezierCurveTo(40, 80, 36, 92, 44, 93); brush.closePath(); brush.fill();
      brush.beginPath(); brush.moveTo(50, 88); brush.bezierCurveTo(60, 80, 64, 92, 56, 93); brush.closePath(); brush.fill();
      brush.beginPath(); brush.moveTo(49, 89); brush.lineTo(43, 104); brush.lineTo(47, 103); brush.lineTo(51, 90); brush.moveTo(51, 89); brush.lineTo(58, 103); brush.lineTo(54, 104); brush.lineTo(49, 90); brush.fill();
      brush.fillStyle = '#d65583'; brush.beginPath(); brush.arc(50, 88.5, 3, 0, Math.PI * 2); brush.fill();
      BloomArt.drawFlower(brush, 27, 44, 16, 'coral', 1, 0); BloomArt.drawFlower(brush, 73, 44, 16, 'lilac', 1, 0); BloomArt.drawFlower(brush, 50, 30, 19, 'gold', 1, 0);
      bouquetIcon = icon.toDataURL('image/png');
    }
    return `<svg viewBox="0 0 100 112" aria-hidden="true" class="collection-flower"><image href="${bouquetIcon}" width="100" height="112"/></svg>`;
  }
  function renderGarden() {
    renderMeadow(); renderDaily(); renderGoals();
    $('rush-best').textContent = save.rush.runs || save.rush.best > 0 ? `Best ${fmt(save.rush.best)} · Wave ${save.rush.bestWave}` : 'Endless waves. Set your first best!';
    const rushLabel = isRush() && game.started && game.status !== 'lost' ? 'Resume Meadow Rush' : 'Play Meadow Rush';
    $('garden-rush-btn').setAttribute('aria-label', rushLabel);
    $('garden-rush-btn').querySelector('strong').textContent = rushLabel;
    $('level-grid').innerHTML = levels.map(level => {
      const data = save.progress[level.id], open = unlocked(level.id);
      return `<button class="level-card ${data?.stars ? 'completed' : ''} ${level.id === save.lastLevel ? 'current' : ''}" data-level="${level.id}" ${open ? '' : 'disabled'} aria-label="Garden ${level.id}, ${escape(level.name)}${open ? data?.stars ? `, ${data.stars} stars` : ', ready to play' : ', locked'}"><span class="level-number">${String(level.id).padStart(2, '0')}</span><span class="level-card-name">${escape(level.name)}</span><span class="level-stars" aria-hidden="true">${open ? starHTML(data?.stars || 0) : '<i class="level-lock"></i>'}</span></button>`;
    }).join('');
    const completed = Object.values(save.progress).filter(p => p.stars > 0).length;
    const total = Object.values(save.progress).reduce((n, p) => n + p.stars, 0);
    const summary = $('garden-summary'); if (summary) summary.textContent = `${completed}/${levels.length} · ${total} ★`;
  }
  // The level map on Play: a card per level showing a slice of its own scene, stacked the way the levels go down.
  const SCENE_SLICE = { meadow: 240, roots: 0, grotto: 350, crystal: 330, lake: 380, fossil: 390, ember: 370, geode: 10, briar: 10, core: 390 };
  const sceneSlices = new Map();
  function sceneSlice(level) {
    if (!sceneSlices.has(level.key)) {
      let url = '';
      try {
        const slice = document.createElement('canvas'); slice.width = 840; slice.height = 340;
        const brush = slice.getContext('2d'); brush.scale(2, 2); brush.translate(0, -(SCENE_SLICE[level.key] ?? 186));
        window.BloomScenery.paint(brush, `depth-${level.key}`, { frame: false });
        url = slice.toDataURL('image/jpeg', .9);
      } catch (_) { /* the card keeps its plain backing */ }
      sceneSlices.set(level.key, url);
    }
    return sceneSlices.get(level.key);
  }
  // ---------- Play home ----------
  // A returning player lands here: the rank card, one big Continue (a run to pick up, else the next level, else a level
  // to three-star, else today's Rush), Today's Rush, today's goals and wreath, and the Levels map one tap away. No
  // offers: Continue never points at a locked level or the taste, and nothing here is for sale.
  function continueTarget() {
    if (inProgress() && !isHall() && !isTutorial()) {
      if (isDepth()) return { kind: 'board', tag: 'Resume', id: game.plan.id, title: isTaste() ? `Level ${game.plan.id} taste` : `Level ${game.plan.id}`, sub: `${Depths.level(game.plan.id).name} · wave ${game.wave} of ${game.finalWave}` };
      return { kind: 'board', tag: 'Resume', id: 0, title: 'Meadow Rush', sub: `Wave ${game.wave} · ${fmt(game.score)} points` };
    }
    const kept = keptRun();
    if (kept) return { kind: 'kept', run: kept, tag: 'Resume', id: kept.level, title: `Level ${kept.level}`, sub: `${Depths.level(kept.level).name} · wave ${kept.wave} of ${Depths.waveCount}` };
    const open = Depths.levels.filter(level => depthOpen(level.id) && depthPaid(level.id));
    const fresh = open.find(level => !save.depths[level.id]?.stars);
    if (fresh) { const best = save.depths[fresh.id]?.wave || 0;
      return { kind: 'level', tag: best ? 'Continue' : fresh.id === 1 ? 'Play' : 'Next level', id: fresh.id, title: `Level ${fresh.id}`, sub: best ? `${fresh.name} · best wave ${best}` : fresh.name }; }
    const shine = open.find(level => (save.depths[level.id]?.stars || 0) < 3);
    if (shine) return { kind: 'level', tag: 'Go for ★★★', id: shine.id, title: `Level ${shine.id}`, sub: `${shine.name} · ${save.depths[shine.id].stars} of 3 stars` };
    return { kind: 'rush', tag: 'Play', id: 0, title: "Today's Rush", sub: rushDayName() || 'Endless waves' };
  }
  function renderHome() {
    renderRankCard($('home-rank'));
    const t = continueTarget(), level = t.id ? Depths.level(t.id) : null, art = level ? sceneSlice(level) : '';
    $('home-continue-tag').textContent = t.tag; $('home-continue-title').textContent = t.title; $('home-continue-sub').textContent = t.sub;
    $('home-continue-badge').textContent = t.id ? String(t.id) : '∞';
    const scene = $('home-continue-scene'); scene.hidden = !art; if (art && scene.getAttribute('src') !== art) scene.setAttribute('src', art);
    $('home-continue').dataset.kind = t.kind; if (level) $('home-continue').dataset.key = level.key; else delete $('home-continue').dataset.key;
    $('home-continue').setAttribute('aria-label', `${t.tag.replace('★★★', 'three stars')}: ${t.title}, ${t.sub}`);
    const day = rushDayName(), played = save.rush.runs || save.rush.best > 0, best = played ? `best wave ${save.rush.bestWave}` : 'how far can you go?';
    $('home-rush-sub').textContent = day ? `${day} · ${best}` : `Endless waves · ${best}`;
    $('home-rush').setAttribute('aria-label', `Today's Rush${day ? `, today's meadow: ${day}` : ''}. ${played ? `Best wave ${save.rush.bestWave}.` : 'Endless waves.'}`);
    const cleared = Depths.levels.filter(l => save.depths[l.id]?.stars).length, stars = Depths.levels.reduce((n, l) => n + (save.depths[l.id]?.stars || 0), 0);
    $('home-levels-sub').textContent = cleared ? `${cleared} of ${Depths.total} cleared · ${stars} ★` : 'Ten levels, each one deeper';
    renderGoals();
  }
  function playContinue() {
    BloomSound.wake();
    const t = continueTarget();
    if (t.kind === 'board') resumeBoard();
    else if (t.kind === 'kept') resumeRun(t.run);
    else if (t.kind === 'level') startDepth(t.id);
    else openRush();
  }
  // Players land on the Play home; the review links (?alllevels) are for checking levels, so they land on the map.
  const landingView = () => reviewAll ? 'levels' : 'home';
  function openHome() { if (preview) exitPreview(); closeDialogs(); setRoute('home'); }
  // Today's meadow on the Rush card and in How to play: the day's board has a small name, the same for everyone today.
  function renderRushDay() {
    const name = rushDayName();
    const card = $('levels-rush-day'), help = $('rush-help-day'), helpLine = help && help.closest ? help.closest('.rush-help-today') : null;
    if (card) { card.hidden = !name; card.textContent = name ? `Today's meadow: ${name}` : ''; }
    if (help && name) help.textContent = name;
    if (helpLine) helpLine.hidden = !name;
  }
  // The world path: a painted trail winds down the Levels map through each level's round window, a cream footpath with
  // stepping stones that shift from one level's colour to the next. Drawn as one SVG behind the cards, laid out from the
  // cards' real places when the map renders and when the screen changes size.
  const TRAIL_COLORS = { meadow: '#3ddc84', roots: '#e86a33', grotto: '#d63af9', crystal: '#2f5bff', lake: '#00b8a4', fossil: '#f4a259', ember: '#e63946', geode: '#8e44ff', briar: '#ff3d7f', core: '#5a2fd6' };
  let trailKey = '';
  function layoutTrail() {
    try {
      const map = $('depth-map'), holder = map.querySelector('.depth-trail-holder');
      if (!holder || !map.getBoundingClientRect) return;
      const box = map.getBoundingClientRect(); if (!(box.width > 0)) return;
      const nodes = [...map.querySelectorAll('.depth-node')].map(li => {
        const w = li.querySelector('.depth-window').getBoundingClientRect();
        return { x: w.left + w.width / 2 - box.left, y: w.top + w.height / 2 - box.top, color: TRAIL_COLORS[li.dataset.key] || '#3ddc84' };
      });
      if (nodes.length < 2) return;
      const key = `${Math.round(box.width)}|${Math.round(box.height)}|${nodes.map(n => `${Math.round(n.x)},${Math.round(n.y)}`).join(' ')}`;
      if (key === trailKey && holder.firstChild) return; trailKey = key;
      let d = `M${nodes[0].x.toFixed(1)} ${nodes[0].y.toFixed(1)}`;
      for (let i = 1; i < nodes.length; i++) {
        const a = nodes[i - 1], b = nodes[i], dy = (b.y - a.y) * .55;
        d += ` C${a.x.toFixed(1)} ${(a.y + dy).toFixed(1)} ${b.x.toFixed(1)} ${(b.y - dy).toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
      }
      const top = nodes[0].y, span = Math.max(1, nodes.at(-1).y - top);
      const stops = nodes.map(n => `<stop offset="${((n.y - top) / span).toFixed(3)}" stop-color="${n.color}"/>`).join('');
      holder.innerHTML = `<svg class="depth-trail" width="${box.width}" height="${box.height}" viewBox="0 0 ${box.width.toFixed(1)} ${box.height.toFixed(1)}" focusable="false">`
        + `<defs><linearGradient id="trail-tint" gradientUnits="userSpaceOnUse" x1="0" y1="${top.toFixed(1)}" x2="0" y2="${(top + span).toFixed(1)}">${stops}</linearGradient></defs>`
        + `<path d="${d}" class="trail-shade"/><path d="${d}" class="trail-path"/><path d="${d}" class="trail-edge" stroke="url(#trail-tint)"/><path d="${d}" class="trail-stones" stroke="url(#trail-tint)"/></svg>`;
    } catch (_) { /* no layout (tests): the cards stand alone */ }
  }
  if (typeof ResizeObserver === 'function') try { new ResizeObserver(() => { if (route === 'levels') layoutTrail(); }).observe($('depth-map')); } catch (_) { /* older browsers: laid out on each render */ }
  function renderLevels() {
    const list = Depths.levels, suggested = nextDepth();
    const cleared = list.filter(level => save.depths[level.id]?.stars).length, stars = list.reduce((n, level) => n + (save.depths[level.id]?.stars || 0), 0);
    $('levels-summary').textContent = reviewBosses ? 'Boss preview. Your progress here stays separate.' : reviewAll ? 'All levels preview. Your progress here stays separate.' : cleared ? `${cleared} of ${Depths.total} cleared · ${stars} ★` : 'Start at the top and dig down.';
    const resume = inProgress() && !isHall(), kept = resume ? null : keptRun();
    // The level with a run to pick up says so on its own card too (tapping it resumes): Resume in place of 'Play', or of
    // a cleared level's stars, since a tap there picks the run up instead of starting the level over.
    const going = resume && isDepth() && !isTaste() ? game.plan.id : kept ? kept.level : 0, goingWave = resume ? game.wave : kept ? kept.wave : 0;
    $('resume-btn').hidden = !resume && !kept;
    if (resume) {
      $('resume-title').textContent = isDepth() ? `Resume level ${game.plan.id}` : 'Resume Meadow Rush';
      $('resume-sub').textContent = isDepth() ? `${Depths.level(game.plan.id).name} · wave ${game.wave} of ${game.finalWave}` : `Wave ${game.wave} · ${fmt(game.score)} points`;
    } else if (kept) {
      // A run the phone closed reads the same as one left a moment ago.
      $('resume-title').textContent = `Resume level ${kept.level}`;
      $('resume-sub').textContent = `${Depths.level(kept.level).name} · wave ${kept.wave} of ${Depths.waveCount}`;
    }
    const owned = depthsOwned();
    $('depth-map').innerHTML = list.map(level => {
      const data = save.depths[level.id], open = depthOpen(level.id), paid = depthPaid(level.id), done = data?.stars || 0, next = open && !done && level.id === suggested;
      const taste = !paid && level.id === TASTE.level && tasteOpen(), fresh = (open || taste) && !done && level.id === freshDepth;
      // Only a card that can be tapped to play says Resume. A paid level whose kept run waits on the store's answer keeps
      // its lock and no pill (the Resume card above says it is checking); the free taste's card holding an owner's kept
      // run says Resume, since a tap there picks that run up instead of playing the taste.
      const resumes = (open || taste) && level.id === going;
      const state = taste ? `First ${TASTE.waves} waves free` : !paid ? level.id === TASTE.level ? `Clear level ${level.id - 1} to try it free` : `Part of levels ${Depths.free + 1} to ${Depths.total}` : !open ? `Clear level ${level.id - 1} to open` : done ? `${done} of 3 stars` : data?.wave ? `Best: wave ${data.wave} of ${Depths.waveCount}` : 'Ready to play';
      const art = sceneSlice(level), slots = open ? badgeSlots(level.id) : null, waves = !resumes && !reviewBosses && wavesOffered(level.id);
      return `<li class="depth-stop depth-node${waves ? ' has-waves' : ''}" data-key="${level.key}" data-side="${level.id % 2 ? 'left' : 'right'}"><button class="depth-card${open || taste ? '' : ' locked'}${paid ? '' : ' paid'}${taste ? ' taste' : ''}${done ? ' cleared' : ''}${next || taste ? ' next' : ''}${fresh ? ' fresh' : ''}" type="button" data-depth="${level.id}" aria-label="Level ${level.id}, ${escape(level.name)}. ${escape(level.twist)}. ${state}.${resumes ? ` Resume wave ${goingWave} of ${Depths.waveCount}.` : ''}${slots ? ` ${slots.label}` : ''}">`
        + `<span class="depth-window" aria-hidden="true">${art ? `<img class="depth-scene" src="${art}" alt="">` : ''}<span class="depth-badge">${level.id}</span>${fresh ? '<span class="depth-new">New!</span>' : ''}${slots ? slots.html : ''}${open || taste ? '' : '<span class="depth-lock"><i class="level-lock"></i></span>'}</span>`
        + `<span class="depth-foot" aria-hidden="true"><span class="depth-copy"><strong>${escape(level.name)}</strong><span>${escape(taste ? state : open || !paid ? data?.wave && !done ? state : level.twist : state)}</span></span>`
        + (resumes ? '<span class="depth-go">Resume</span>' : taste ? '<span class="depth-go">Try it</span>' : next ? '<span class="depth-go">Play</span>' : open ? `<span class="depth-stars">${starHTML(done)}</span>` : '') + '</span></button>'
        + (waves ? `<button class="depth-waves" type="button" data-waves="${level.id}" aria-label="Pick a wave for level ${level.id}. Reached wave ${reachedOf(level.id)}."><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17.5c2.7-2.2 5.3-2.2 8 0s5.3 2.2 8 0M4 12c2.7-2.2 5.3-2.2 8 0s5.3 2.2 8 0M4 6.5c2.7-2.2 5.3-2.2 8 0s5.3 2.2 8 0"/></svg><span>Waves</span></button>` : '') + '</li>'
        + (level.id === TASTE.level && !owned ? depthUnlockCard() : '');
    }).join('') + '<li class="depth-trail-holder" aria-hidden="true"></li>';
    layoutTrail();
    // The first time the map shows a newly opened level, it brings that card into view.
    const freshCard = freshDepth && !freshShown && route === 'levels' ? $('depth-map').querySelector?.('.depth-card.fresh') : null;
    if (freshCard) { freshShown = true; freshCard.scrollIntoView({ behavior: 'auto', block: 'center' }); }
    $('levels-rush-best').textContent = save.rush.runs || save.rush.best > 0 ? `Best wave ${save.rush.bestWave} · ${fmt(save.rush.best)} points` : 'Endless waves. How far can you go?';
    renderRushDay();
    // The Guardian Hall's card shows once a guardian is beaten, never before.
    const hall = hallShown(), counts = hallCounts();
    $('hall-btn').hidden = !hall;
    if (hall) {
      $('hall-entry-sub').textContent = counts.ribbons ? `${counts.ribbons} ${counts.ribbons === 1 ? 'ribbon' : 'ribbons'} won · rematch for more` : `Rematch ${counts.beaten === 1 ? 'your guardian' : `${counts.beaten} guardians`} for ribbons`;
      $('hall-btn').setAttribute('aria-label', `Guardian Hall. ${counts.beaten} of ${Depths.total} guardians beaten, ${counts.ribbons} ${counts.ribbons === 1 ? 'ribbon' : 'ribbons'}. Rematch them for ribbons.`);
    }
    renderMaster(); renderPowerShelf(); renderGoals();
  }
  // ---------- Level badges and Bloom Master ----------
  // A badge is a round medallion with its own glyph: a shield (Untouched guardian), two links (Chain 25) and a stair
  // (Clean climb). Won, it is coloured and inked; not yet, a pale dashed ring with a faint glyph. Code-drawn, sized by CSS.
  const BADGE_INK = { guardian: ['#ff9cb6', '#a3284f'], chain: ['#8fd3f2', '#1f5e7d'], climb: ['#a8dc8a', '#2f6a22'] };
  const BADGE_GLYPH = {
    guardian: '<path d="M12 5.6 17 7.4v3.8c0 3.2-2.2 5.5-5 6.5-2.8-1-5-3.3-5-6.5V7.4Z" fill="currentColor"/><path d="M12 14.6c-1.8-1.2-2.8-2.1-2.8-3.3 0-.9.7-1.5 1.5-1.5.6 0 1 .3 1.3.7.3-.4.7-.7 1.3-.7.8 0 1.5.6 1.5 1.5 0 1.2-1 2.1-2.8 3.3Z" fill="#fff"/>',
    chain: '<rect x="4.6" y="9.3" width="8.4" height="5.4" rx="2.7" fill="none" stroke="currentColor" stroke-width="2"/><rect x="11" y="9.3" width="8.4" height="5.4" rx="2.7" fill="none" stroke="currentColor" stroke-width="2"/>',
    climb: '<path d="M5.5 17.5h3.4v-3.2h3.2v-3.2h3.2V7.9h3.2" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><path d="M15.6 5.2h3v2.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  function badgeSVG(id, on) {
    const [fill, ink] = BADGE_INK[id] || BADGE_INK.chain;
    return on ? `<svg viewBox="0 0 24 24" aria-hidden="true" style="color:${ink}"><circle cx="12" cy="12" r="10.6" fill="${fill}" stroke="${ink}" stroke-width="1.8"/>${BADGE_GLYPH[id]}</svg>`
      : `<svg viewBox="0 0 24 24" aria-hidden="true" style="color:#bdb096"><circle cx="12" cy="12" r="10.2" fill="#f3ead6" stroke="#a89c85" stroke-width="1.6" stroke-dasharray="3 2.2"/>${BADGE_GLYPH[id].replace(/#fff/g, '#f3ead6')}</svg>`;
  }
  const badgeName = id => Depths.badges.list.find(b => b.id === id)?.name || '';
  // The three slots on a level card: which are won, for the card's picture and its label.
  function badgeSlots(id) {
    const have = badgeSave()[id] || [];
    return { html: `<span class="lvl-badges">${Depths.badges.ids.map(b => `<i class="lvl-badge${have.includes(b) ? ' on' : ''}" data-badge="${b}">${badgeSVG(b, have.includes(b))}</i>`).join('')}</span>`,
      label: have.length ? `Badges: ${have.length} of 3, ${have.map(badgeName).join(', ')}.` : 'Badges: 0 of 3.' };
  }
  const masterInfo = () => Depths.master(save.depths, badgeSave(), hallSave());
  // The Bloom Master card at the foot of the Levels map: shown once level 10 is cleared, or as a teaser from level 4.
  // With every star, badge and gold ribbon, a gold crown sits on the map's title.
  function renderMaster() {
    const m = masterInfo(), card = $('master-card');
    card.hidden = !(m.open || m.teaser);
    $('master-crown').hidden = !(m.open && m.complete);
    $('levels-view').classList.toggle('crowned', m.open && m.complete);
    if (card.hidden) return;
    card.classList.toggle('teaser', !m.open); card.classList.toggle('complete', m.open && m.complete);
    $('master-icon').innerHTML = $('master-crown').innerHTML;
    $('master-sub').textContent = !m.open ? 'Clear Level 10 to begin.' : m.complete ? 'You are a Bloom Master!' : 'Every star, every badge and every gold ribbon.';
    const rows = [['Stars', m.stars, m.starsMax, 'star'], ['Badges', m.badges, m.badgesMax, 'badge'], ['Gold ribbons', m.gold, m.goldMax, 'gold']];
    $('master-rows').innerHTML = rows.map(([name, n, max, kind]) => `<li class="master-row ${kind}${m.open && n >= max ? ' full' : ''}" aria-label="${name}: ${m.open ? `${n} of ${max}` : `all ${max}`}"><span class="master-name" aria-hidden="true">${name}</span><span class="master-bar" aria-hidden="true"><i style="width:${m.open ? Math.round(n / max * 100) : 0}%"></i></span><span class="master-count" aria-hidden="true">${m.open ? `${n}/${max}` : max}</span></li>`).join('');
  }
  // The near-miss track on a lost level's card (Depths.lossTrack): ten nodes, the guardian's last, with the run's
  // wave marked and a pin on the furthest wave ever reached on this level.
  function lossTrackHTML(t) {
    const nodes = t.nodes.map(n => `<li class="track-node ${n.state}${n.boss ? ' boss' : ''}${n.wave === t.best ? ' best' : ''}" style="--n:${n.wave - 1}">${n.boss ? '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 15.5 2.5 6l4.3 3.4L10 3.5l3.2 5.9L17.5 6l-1 9.5Z" fill="currentColor" stroke="#4a2e12" stroke-width="1.4" stroke-linejoin="round"/></svg>' : ''}${n.wave === t.best ? `<span class="track-pin">${t.newBest ? 'New best' : 'Best'}</span>` : ''}</li>`).join('');
    const note = t.bossLeft !== null ? `The guardian had just ${t.bossLeft}% left!` : t.newBest ? 'Your furthest yet!' : t.best > t.wave ? `Your best is wave ${t.best}.` : '';
    return `<ol class="track-nodes" aria-hidden="true">${nodes}</ol>${note ? `<p class="track-note">${note}</p>` : ''}`;
  }
  const lossTrackLabel = t => `Reached wave ${t.wave} of ${Depths.waveCount}.${t.bossLeft !== null ? ` The guardian had ${t.bossLeft}% of its health left.` : ''}${t.newBest ? ' Your furthest yet.' : t.best > t.wave ? ` Your best is wave ${t.best}.` : ''}`;
  // New badges on the result card: each line pops in (styles.css) with a chime; Animations off shows them at rest.
  function renderResultBadges(fresh) {
    const list = $('result-badges');
    list.hidden = !fresh.length;
    list.innerHTML = fresh.map((b, i) => `<li class="badge-earned" style="--i:${i}">${badgeSVG(b, true)}<span class="badge-line"><strong>Badge earned!</strong> ${escape(badgeName(b))}</span><span class="badge-seeds"><span class="purse-leaf" aria-hidden="true"></span>+${BloomGarden.badge.seeds}<span class="sr-only"> seeds</span></span></li>`).join('');
    if (fresh.length) BloomSound.play('badge', { n: fresh.length });
  }
  // ---------- Guardian Hall ----------
  // Ten cards in level order. A beaten guardian shows its portrait (the board drawing Who's who uses, a little larger),
  // its ribbon, best time and a Rematch button; one not yet beaten is a dark silhouette that says where to meet it.
  // A beaten guardian of a level whose unlock is not owned (a refund, or the store still answering) has no button: the
  // Hall never opens a paid level, and it shows no price or offer.
  const RIBBON_NAMES = { bronze: 'Bronze ribbon', silver: 'Silver ribbon', gold: 'Gold ribbon' };
  const ribbonName = tier => RIBBON_NAMES[tier] || 'No ribbon';
  const RIBBON_INK = { bronze: ['#f2b27a', '#cf7a3c', '#7c4318'], silver: ['#f4f8fb', '#b9c6d0', '#56656f'], gold: ['#ffe680', '#f6bb2e', '#93600a'] };
  // A rosette: two notched tails, a pleated disc, a center button with a star. Code-drawn, sized by CSS.
  function ribbonSVG(tier) {
    const [light, mid, dark] = RIBBON_INK[tier] || RIBBON_INK.bronze;
    const star = Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 2.7 : 6.2; return `${(24 + Math.cos(a) * r).toFixed(2)},${(21 + Math.sin(a) * r).toFixed(2)}`; }).join(' ');
    const pleats = Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2; return `${(24 + Math.cos(a) * 17.5).toFixed(2)},${(21 + Math.sin(a) * 17.5).toFixed(2)} ${(24 + Math.cos(a + Math.PI / 16) * 14.2).toFixed(2)},${(21 + Math.sin(a + Math.PI / 16) * 14.2).toFixed(2)}`; }).join(' ');
    return `<svg viewBox="0 0 48 58" aria-hidden="true"><path d="M15 31 9 55l7-4 4 6 6-24Z" fill="${mid}" stroke="${dark}" stroke-width="1.6" stroke-linejoin="round"/><path d="M33 31l6 24-7-4-4 6-6-24Z" fill="${mid}" stroke="${dark}" stroke-width="1.6" stroke-linejoin="round"/>`
      + `<polygon points="${pleats}" fill="${mid}" stroke="${dark}" stroke-width="1.6" stroke-linejoin="round"/><circle cx="24" cy="21" r="10.5" fill="${light}" stroke="${dark}" stroke-width="1.6"/><polygon points="${star}" fill="${dark}"/></svg>`;
  }
  const HALL_ART = 72, hallArt = new Map();
  let hallJobs = [];
  const hallEntry = id => GUIDE.find(entry => entry.kind === 'guardian' && entry.level === id) || null;
  function hallCounts() {
    const ids = Depths.levels.map(level => level.id);
    return { beaten: ids.filter(hallBeaten).length, ribbons: ids.filter(id => hallSave()[id]).length };
  }
  const hallGoing = () => inProgress() && isHall() ? game.plan.id : 0;
  function hallGoal(id) {
    const record = hallSave()[id], par = clock(Depths.hall.par[id], false);
    return !record ? 'Win it for bronze' : record.ribbon === 'bronze' ? 'Keep all 3 lives for silver' : record.ribbon === 'silver' ? `Gold: no lives lost, ${par} or less` : 'Top ribbon won!';
  }
  function renderHall() {
    const counts = hallCounts(), going = hallGoing();
    $('hall-summary').textContent = `${counts.beaten} of ${Depths.total} beaten · ${counts.ribbons} ${counts.ribbons === 1 ? 'ribbon' : 'ribbons'}`;
    $('hall-list').innerHTML = Depths.levels.map(level => {
      const id = level.id, where = `Level ${id} · ${level.name}`;
      if (!hallBeaten(id)) {
        return `<li class="hall-stop"><div class="hall-card locked" role="group" aria-label="${escape(`${where}. A guardian not met yet. Beat level ${id} to meet them.`)}">`
          + `<span class="hall-art" data-hall-art="${id}" data-dark="1" aria-hidden="true"></span>`
          + `<span class="hall-copy" aria-hidden="true"><span class="hall-level">${escape(where)}</span><strong class="hall-name">Not met yet</strong><span class="hall-note">Beat Level ${id} to meet them</span></span></div></li>`;
      }
      const boss = Depths.bosses[id - 1], record = hallSave()[id], open = hallOpen(id), resume = going === id;
      const ribbon = record ? `<span class="hall-ribbon" data-ribbon="${record.ribbon}">${ribbonSVG(record.ribbon)}</span>${ribbonName(record.ribbon)} · best ${clock(record.bestTime)}` : 'No ribbon yet';
      const closed = store && store.ready === false ? 'Checking your levels…' : `Opens with levels ${Depths.free + 1} to ${Depths.total}`;
      const said = `${boss.name}, guardian of level ${id}, ${level.name}. ${record ? `${ribbonName(record.ribbon)}, best time ${clock(record.bestTime)}.` : 'No ribbon yet.'} ${open ? hallGoal(id) + '.' : closed + '.'}`;
      return `<li class="hall-stop"><div class="hall-card${record ? ` won ${record.ribbon}` : ''}${open ? '' : ' closed'}" role="group" aria-label="${escape(said)}">`
        + `<span class="hall-art" data-hall-art="${id}" aria-hidden="true"></span>`
        + `<span class="hall-copy" aria-hidden="true"><span class="hall-level">${escape(where)}</span><strong class="hall-name">${escape(boss.name)}</strong><span class="hall-stats">${ribbon}</span><span class="hall-note">${escape(open ? hallGoal(id) : closed)}</span></span>`
        + (open ? `<button class="button-primary hall-go" type="button" data-hall="${id}" aria-label="${escape(`${resume ? 'Resume the rematch with' : 'Rematch'} ${boss.name}`)}">${resume ? 'Resume' : 'Rematch'}</button>` : '')
        + '</div></li>';
    }).join('');
    const list = $('hall-list');
    hallJobs = list.querySelectorAll ? [...list.querySelectorAll('[data-hall-art]')].map(slot => ({ id: Number(slot.dataset.hallArt), dark: slot.dataset.dark === '1', slot })) : [];
    hallStep();
  }
  // Portraits paint a few at a time (each is a small board drawing), and are kept.
  function hallStep() {
    const until = performance.now() + 6;
    while (hallJobs.length) {
      const job = hallJobs.shift(), key = `${job.id}${job.dark ? ':dark' : ''}`;
      if (!hallArt.has(key)) {
        let picture = null;
        try { picture = hallEntry(job.id) ? guidePicture(hallEntry(job.id), HALL_ART, 'hall-canvas', job.dark) : null; } catch (_) { picture = null; }
        hallArt.set(key, picture);
      }
      const picture = hallArt.get(key);
      if (picture && job.slot) job.slot.appendChild(picture);
      if (performance.now() >= until) break;
    }
  }
  function openHall() { if (preview) exitPreview(); closeDialogs(); setRoute('hall'); }
  function startHall(id) {
    if (!hallOpen(id)) return false;
    if (preview) exitPreview();
    startLevel({ id: 'rush', depth: id, name: Depths.level(id).name, hall: true, from: Depths.waveCount }, { theme: depthTheme(id) });
    return true;
  }
  // Powerups: four above Split in the levels and Meadow Rush, and a shelf on the Levels page.
  // Each one is drawn once by the board art and reused as a picture.
  const powerIcons = new Map();
  function powerIcon(id) {
    if (!powerIcons.has(id)) {
      let url = '';
      try {
        const icon = document.createElement('canvas'); icon.width = 132; icon.height = 132;
        BloomArt.drawPowerIcon(icon.getContext('2d'), id, 66, 68, 50, 0); url = icon.toDataURL('image/png');
      } catch (_) { /* the button keeps its label */ }
      powerIcons.set(id, url);
    }
    return powerIcons.get(id);
  }
  const TRAY = { 'power-left': ['sunburst', 'dandelion'], 'power-right': ['beeline', 'lullaby'] };
  let trayKey = '', chipGot = null;
  function powerChip(id) {
    const def = Powers.byId[id], n = powerCount(id), armed = game.armed === id, playing = id === 'lullaby' && game.lullaby > 0;
    // A powerup just caught from a gift bubble bounces in its slot, so the reward lands where it can be used.
    const got = chipGot && chipGot.id === id && performance.now() < chipGot.until ? ' got' : '';
    const label = `${def.name}, ${n} left. ${def.text}${armed ? ' Ready on your next shot.' : playing ? ' Playing now.' : ''}`;
    return `<button class="power-chip${armed ? ' armed' : playing ? ' active' : n ? '' : ' empty'}${got}" type="button" data-power="${id}" aria-label="${escape(label)}" aria-pressed="${armed || playing}">`
      + `<img src="${powerIcon(id)}" alt=""><span class="power-count" aria-hidden="true">${n}</span></button>`;
  }
  function renderTray() {
    if (!isRush() || preview) return;
    // Once the bounce has played the chip is rebuilt without it, so showing the board again does not replay it.
    if (chipGot && performance.now() >= chipGot.until) { chipGot = null; trayKey = ''; }
    const key = `${Powers.ids.map(powerCount).join()}|${game.armed}|${game.lullaby > 0}|${isTutorial()}`;
    if (key === trayKey) return;
    trayKey = key;
    for (const [group, ids] of Object.entries(TRAY)) $(group).innerHTML = ids.map(powerChip).join('');
  }
  // A shot powerup is only spent when the shot is fired; picking it again puts it back for free.
  function usePower(id) {
    const def = Powers.byId[id];
    if (!def || !isRush() || preview || game.over || countLeft > 0) return;
    BloomSound.wake();
    if (!gate(`power:${id}`)) { nudgeTutorial(); return; }
    if (def.shot && (game.armed === id || powerCount(id))) { if (game.arm(id)) { processEvents(); renderTray(); } return; }
    if (!powerCount(id)) { BloomSound.play('tap'); toast(`No ${def.name} left. Gift bubbles in the waves hold more.`); return; }
    if (!game.started) { BloomSound.play('tap'); toast('Fire your first seed, then use Lullaby.'); return; }
    if (game.lull()) { processEvents(); renderTray(); }
  }
  // The shelf says what each powerup does and how many you have. Once they are on sale in the app, each button
  // says exactly what it buys (one, five of that kind, or the bag with five of each) at the price the store
  // shows. Nothing is random, and nothing here appears during play.
  function renderPowerShelf() {
    const total = Powers.ids.reduce((n, id) => n + save.powers[id], 0);
    $('power-total').textContent = `${total} in your bag`;
    let selling = false;
    const buy = (product, label, aria, classes) => {
      const offer = offerFor(product);
      if (!offer.live || !offer.available) return '';
      selling = true;
      const room = powerFits(Powers.contents(product));
      return `<button class="${classes}" type="button" data-buy="${product}"${room ? '' : ' disabled'} aria-label="${escape(aria)}${offer.price ? ` for ${escape(offer.price)}` : ''}${room ? '' : '. Use some powerups to make room first.'}">${label}${offer.price ? ` · ${escape(offer.price)}` : ''}</button>`;
    };
    const tiles = Powers.list.map(def => {
      const five = Powers.packs.find(pack => pack.single === def.id);
      return `<div class="power-tile panel"><img src="${powerIcon(def.id)}" alt=""><strong>${escape(def.name)}</strong><p>${escape(def.text)}</p><span class="power-have">You have ${save.powers[def.id]}</span>`
        + buy(def.product, 'Get 1', `Buy one ${def.name}`, 'unlock-btn power-buy')
        + (five ? buy(five.product, 'Get 5', `Buy five ${def.name}`, 'button-secondary power-buy power-five') : '') + '</div>';
    }).join('');
    const bag = Powers.packs.find(pack => !pack.single), each = bag && bag.contents[Powers.ids[0]];
    const bagBuy = bag ? buy(bag.product, 'Get the bag', `Buy the ${bag.name}: ${each} of each powerup`, 'unlock-btn power-buy') : '';
    const bagTile = bagBuy ? `<div class="power-bag panel"><span class="power-bag-icons" aria-hidden="true">${Powers.ids.map(id => `<img src="${powerIcon(id)}" alt="">`).join('')}</span>`
      + `<span class="power-bag-copy"><strong>${escape(bag.name)}</strong><span>${each} of each, ${Object.values(bag.contents).reduce((n, c) => n + c, 0)} in all.</span></span>${bagBuy}</div>` : '';
    const live = Boolean(store && store.isLive()), mode = store?.mode || 'web';
    const note = selling ? mode === 'mock' ? 'Test mode: nothing is charged.' : 'Each button buys exactly what it says.' : live ? 'Not on sale yet.' : 'You can buy more in the Bloomshot app.';
    $('power-shelf').innerHTML = `${tiles}${bagTile}<p class="power-note">${escape(note)} Gift bubbles in the waves hold more, free.${selling ? ` Your bag holds ${Powers.max} of each.` : ''}</p>`;
  }
  const powerFits = contents => Boolean(contents && Object.keys(contents).every(id => save.powers[id] + contents[id] <= Powers.max));
  // The store hands every powerup purchase here. It keeps the grant waiting in its own ledger until this returns
  // true (the store itself finishes the payment straight away), so a crash before saving is offered again next
  // launch. A purchase that comes back again is recognized by its transaction id and adds nothing.
  // A pack arrives as the store's list of items ([{ power, count }]), a set of powerups (`powers`), or just its
  // product id; whichever it is, everything in it is added together.
  const itemSet = items => Array.isArray(items) && items.length > 1 ? items.reduce((all, it) => ({ ...all, [it && it.power]: it && it.count }), {}) : null;
  function grantPower(info) {
    // A review save must never acknowledge real paid items, and a pending backup can still replace this
    // page's in-memory save. In either case the store keeps the receipt owed for the authoritative save.
    if (native?.isNative && (STORAGE !== 'bloomshot.save.v1' || native.saveReady === false || native.reloading)) return false;
    const set = info && !info.power ? itemSet(info.items) || info.powers || (Powers.byProduct[info.productId] ? null : Powers.contents(info.productId)) : null;
    const power = info && (info.power || Powers.byProduct[info.productId]?.id);
    const result = Powers.grant(save.powers, save.powerReceipts, set ? { powers: set, transaction: info.transaction } : { power, count: info && info.count, transaction: info && info.transaction });
    if (!result.ok) return false;
    if (!result.repeat) { save.powers = result.counts; save.powerReceipts = result.receipts; }
    const kept = persist(); // also retries a grant previously applied in memory while storage was unavailable
    trayKey = ''; if (route === 'levels') renderPowerShelf();
    return kept;
  }
  if (store && typeof store.onConsumable === 'function') store.onConsumable(grantPower);
  // not-granted: the store saw a payment it could not match yet. It keeps it waiting and grants it on the next launch.
  const notBought = result => result.cancelled ? 'Purchase cancelled. Nothing was charged.' : result.reason === 'storage-unavailable' ? 'Saving is unavailable. Reopen Bloomshot before buying. Nothing was charged.' : ['not-granted', 'confirmation-pending'].includes(result.reason) ? 'Your purchase is being confirmed. Reopen Bloomshot or use Restore purchases before trying again.' : 'The store could not confirm your purchase. Check Restore purchases before trying again.';
  async function buyPower(button) {
    const id = button.dataset.buy, contents = Powers.contents(id), product = contents && productInfo(id);
    if (!contents || !store || store.busy || !product || !product.available) return;
    if (!powerFits(contents)) { toast('Use some powerups to make room first.'); renderPowerShelf(); return; }
    if (!persist()) { toast('Saving is unavailable. Reopen Bloomshot before buying. Nothing was charged.'); return; }
    const kinds = Object.keys(contents), count = kinds.reduce((n, kind) => n + contents[kind], 0), one = kinds.length === 1 ? Powers.byId[kinds[0]] : null;
    button.disabled = true; button.textContent = 'Opening the store…';
    const before = Powers.ids.map(kind => save.powers[kind]).join();
    let result;
    try { result = await store.purchase(id); } catch (_) { result = { ok: false }; }
    // A store that only reports the purchase (without handing it over first) still gets it counted, once.
    let kept = result.delivered !== false;
    if (result.ok && Powers.ids.map(kind => save.powers[kind]).join() === before) kept = grantPower({ productId: id, powers: contents, transaction: result.transaction });
    if (result.ok && kept) { BloomSound.wake(); BloomSound.play('gift'); toast(one ? `+${count} ${one.name}! You have ${save.powers[one.id]}.` : `+${count} powerups! ${contents[kinds[0]]} of each.`); }
    else if (result.ok) toast(powerFits(contents) ? 'Your purchase is waiting to save. Reopen Bloomshot to collect it.' : 'Your purchase is waiting. Use some powerups, then reopen Bloomshot to collect it.');
    else toast(result.pending ? `Your payment is waiting to clear. ${count === 1 ? `The ${one.name} arrives` : 'Your powerups arrive'} as soon as it does.` : notBought(result));
    renderPowerShelf();
  }
  // The unlock is described exactly: what it contains, the price the store reports, and that it is one payment.
  // It sits on the map between the free levels and the deeper ones, and nowhere interrupts play.
  function depthUnlockAction() {
    const offer = offerFor(Depths.product), range = `${Depths.free + 1} to ${Depths.total}`;
    let action;
    if (offer.live && offer.available) action = `<button class="button-primary unlock-btn" type="button" data-buy="${Depths.product}">Unlock levels ${range}${offer.price ? ` · ${escape(offer.price)}` : ''}</button>${bundleOffer()}<p class="unlock-fine">${offer.mode === 'mock' ? 'Test mode: nothing is charged.' : 'One payment. Restore it any time in Settings.'}</p>`;
    else if (offer.live) action = `<p class="unlock-fine">Not on sale yet. Levels 1 to ${Depths.free} are free to play now.</p>`;
    else action = `<p class="unlock-fine">Levels ${range} unlock in the Bloomshot app for iPhone, iPad and Android.</p>`;
    return action;
  }
  function depthUnlockCard() {
    const deeper = Depths.levels.filter(level => level.id > Depths.free), range = `${Depths.free + 1} to ${Depths.total}`, action = depthUnlockAction();
    const previews = deeper.map(level => `<figure class="depth-preview"><img src="${sceneSlice(level)}" alt=""><figcaption>${escape(level.name)}</figcaption></figure>`).join('');
    return `<li class="depth-stop depth-more depth-unlock" id="depth-unlock"><div class="depth-preview-grid" aria-label="Preview of the six deeper levels">${previews}</div><div class="depth-more-copy"><span class="card-tag gold">Levels ${range}</span><strong>${deeper.length} deeper levels</strong>`
      + `<p>From ${escape(deeper[0].name)} down to the ${escape(deeper.at(-1).name)}. Currents, turning shells, tunnels, geodes and briars, ten waves each. One-time purchase, no ads.</p>${action}</div></li>`;
  }
  function renderMeadow() {
    const data = BloomGarden.summary(save.garden), selected = data.plots.find(p => p.selected);
    $('garden-seeds').textContent = fmt(data.seeds);
    $('meadow-summary').textContent = data.complete ? 'Your meadow is complete!' : !data.totalStages && !data.builtDecor ? data.seeds >= 4 ? 'Pick a patch and plant your first seeds.' : 'Pick a patch. Rush earns the seeds.' : `${data.completedPlots === 6 ? 'Full bloom' : `${data.totalStages}/18 grown`} · ${data.builtDecor}/${data.totalDecor} built`;
    $('garden-seeds').nextElementSibling.textContent = data.seeds === 1 ? 'seed' : 'seeds';
    if (!$('plot-markers').children.length) $('plot-markers').innerHTML = data.plots.map(plot => {
      const point = BloomMeadow.plots.find(p => p.id === plot.id);
      return `<button class="plot-marker" data-plot="${plot.id}" style="left:${point.x / 420 * 100}%;top:${(point.labelY - 34) / 330 * 100}%"><span>${escape(plot.name)}</span></button>`;
    }).join('');
    for (const plot of data.plots) {
      const button = $('plot-markers').querySelector(`[data-plot="${plot.id}"]`);
      button.setAttribute('aria-pressed', String(plot.selected));
      button.setAttribute('aria-label', `${plot.name}, ${plot.stageName}, stage ${plot.stage} of 3`);
    }
    $('plot-name').textContent = selected.name;
    $('plot-stage').textContent = selected.stage ? `${selected.stageName} · ${selected.stage}/3` : 'Ready to plant';
    $('plot-message').textContent = selected.description;
    $('plant-btn').disabled = !selected.canPlant;
    $('plant-btn').textContent = selected.stage === 3 ? 'In full bloom' : `${selected.stage ? 'Grow' : 'Plant'} · ${selected.nextCost} seeds`;
    const waiting = styleGoal(data);
    $('meadow-styles-btn').hidden = !waiting;
    $('garden-earning-hint').textContent = waiting ? 'New seed styles wait in the Collection. Grow them with the seeds you earn.' : selected.stage === 3 ? data.completedPlots === 6 ? 'Every patch is in full bloom.' : 'Pick another patch to grow.' : !selected.canPlant ? `${selected.nextCost - data.seeds} more ${selected.nextCost - data.seeds === 1 ? 'seed' : 'seeds'} needed. Play a level to earn them.` : 'Earn seeds in levels, puzzles and the daily garden.';
    $('garden-btn').classList.toggle('has-seeds', canSpend(data));
    renderDecor(data); renderFriendSpots(data); renderHedges(data);
    meadowCanvas.dataset.seeds = data.seeds; meadowCanvas.dataset.stages = data.totalStages;
    meadowCanvas.dataset.selected = data.selectedId;
    meadowCanvas.setAttribute('aria-label', `Your meadow, ${data.totalStages} of 18 growth stages and ${data.builtDecor} of ${data.totalDecor} decorations. ${data.seeds} ${data.seeds === 1 ? 'seed' : 'seeds'} available. Choose a flower patch using the labeled buttons.`);
    meadowDirty = true;
  }
  // Six things to build with seeds. Each card shows the same art the meadow draws once it is built.
  const decorIcons = new Map();
  function decorIcon(id) {
    if (!decorIcons.has(id)) {
      const icon = document.createElement('canvas'); icon.width = 192; icon.height = 192;
      BloomMeadow.drawDecorIcon(icon.getContext('2d'), id, 192);
      decorIcons.set(id, icon.toDataURL('image/png'));
    }
    return decorIcons.get(id);
  }
  // Friends live on the map once their decoration is built; each has a tap target over it.
  function renderFriendSpots(data) {
    const spots = $('friend-spots');
    if (!spots.children.length) spots.innerHTML = data.decor.map(d => {
      const spot = BloomMeadow.friends.find(f => f.id === d.friend.id);
      return `<button class="friend-spot" type="button" data-friend="${d.friend.id}" style="left:${spot.x / 420 * 100}%;top:${spot.y / 330 * 100}%" aria-label="${escape(d.friend.name)} the ${d.friend.kind}. Say hi." hidden></button>`;
    }).join('');
    for (const d of data.decor) spots.querySelector(`[data-friend="${d.friend.id}"]`).hidden = !d.built;
  }
  function greetFriend(id) {
    if (!sayLines) return sayTogether(greetFriend, id); // the hello and a goal it finishes are read as one line
    const friend = BloomGarden.decor.map(d => d.friend).find(f => f.id === id), spot = BloomMeadow.friends.find(f => f.id === id);
    if (!friend || !spot) return;
    friendPokes[id] = performance.now(); meadowDirty = true;
    BloomSound.wake(); BloomSound.play('friend', { kind: friend.kind, x: spot.x }); haptic('tick');
    const bubble = $('friend-bubble');
    bubble.textContent = friend.says; bubble.style.left = `${spot.x / 420 * 100}%`; bubble.style.top = `${spot.y / 330 * 100}%`;
    bubble.hidden = false; bubble.classList.remove('pop');
    // Keep the bubble inside the map for friends near its edge; the tail still points at the friend.
    const mapWidth = bubble.parentElement.clientWidth, center = spot.x / 420 * mapWidth, half = bubble.offsetWidth / 2;
    const overLeft = 6 - (center - half), overRight = center + half - (mapWidth - 6);
    bubble.style.setProperty('--shift', `${Math.round(overLeft > 0 ? overLeft : overRight > 0 ? -overRight : 0)}px`);
    void bubble.offsetWidth; bubble.classList.add('pop');
    clearTimeout(bubbleTimer); bubbleTimer = setTimeout(() => { bubble.hidden = true; }, 1600);
    say(`${friend.name} says ${friend.says}`);
    // Saying hi counts for the meadow goal, so a meadow with nothing left to grow or build can still finish it.
    if (BloomGarden.summary(save.garden).decor.some(d => d.built && d.friend.id === id)) {
      const goals = trackGoals({ type: 'greet' });
      if (goals.paid) { persist(); toast(`${goalNews(goals)} +${goals.paid} seeds.`); }
    }
  }
  // Meadow friends in the Collection: met ones in color with a line about them, the rest as silhouettes.
  const friendIcons = new Map();
  function friendIcon(id, met) {
    const key = `${id}:${met}`;
    if (!friendIcons.has(key)) {
      const icon = document.createElement('canvas'); icon.width = 192; icon.height = 192;
      BloomMeadow.drawFriendIcon(icon.getContext('2d'), id, 192, met);
      friendIcons.set(key, icon.toDataURL('image/png'));
    }
    return friendIcons.get(key);
  }
  function renderFriends() {
    const data = BloomGarden.summary(save.garden);
    $('friend-count').textContent = `${data.builtDecor}/${data.totalDecor}`;
    $('friend-grid').innerHTML = data.decor.map(d => d.built
      ? `<button class="friend-card met" type="button" data-friend="${d.friend.id}" aria-label="${escape(d.friend.name)} the ${d.friend.kind}. ${escape(d.friend.about)} Say hi."><img class="friend-art" src="${friendIcon(d.friend.id, true)}" alt="" width="64" height="64"><strong>${escape(d.friend.name)}</strong><span class="friend-kind">${escape(d.friend.kind.charAt(0).toUpperCase() + d.friend.kind.slice(1))}</span><p>${escape(d.friend.about)}</p></button>`
      : `<article class="friend-card"><img class="friend-art" src="${friendIcon(d.friend.id, false)}" alt="" width="64" height="64"><strong>???</strong><p>Build the ${escape(lower(d.name))} to meet them.</p></article>`).join('');
  }
  function renderDecor(data) {
    $('decor-count').textContent = `${data.builtDecor}/${data.totalDecor} built`;
    const grid = $('decor-grid');
    if (!grid.children.length) grid.innerHTML = data.decor.map(d => `<button class="decor-card" type="button" data-decor="${d.id}"><img class="decor-art" src="${decorIcon(d.id)}" alt="" width="64" height="64"><strong>${escape(d.name)}</strong><span class="decor-price"></span></button>`).join('');
    for (const d of data.decor) {
      const card = grid.querySelector(`[data-decor="${d.id}"]`);
      card.classList.toggle('built', d.built); card.classList.toggle('ready', d.canBuild);
      if (d.built) card.setAttribute('aria-disabled', 'true'); else card.removeAttribute('aria-disabled');
      card.setAttribute('aria-label', `${d.name}. ${d.built ? 'Built.' : `${d.cost} seeds.`} ${d.description}`);
      card.querySelector('.decor-price').innerHTML = d.built ? 'Built!' : `<span class="purse-leaf" aria-hidden="true"></span>${d.cost}`;
    }
  }
  // The Hedge Garden: eight topiaries to trim once the meadow is complete. Each card shows the topiary (a silhouette
  // until trimmed); the lawn above shows a scruffy bush in each place until then.
  const hedgeIcons = new Map();
  function hedgeIcon(id, trimmed) {
    const key = `${id}:${trimmed}`;
    if (!hedgeIcons.has(key)) {
      const icon = document.createElement('canvas'); icon.width = 160; icon.height = 160;
      BloomMeadow.drawHedgeIcon(icon.getContext('2d'), id, 160, trimmed);
      hedgeIcons.set(key, icon.toDataURL('image/png'));
    }
    return hedgeIcons.get(key);
  }
  function renderHedges(data) {
    const open = data.hedgeOpen;
    $('hedge-panel').classList.toggle('locked', !open);
    $('hedge-lock').hidden = open;
    $('hedge-count').textContent = open ? `${data.trimmedHedges}/${data.totalHedges} trimmed` : 'Locked';
    const grid = $('hedge-grid');
    if (!grid.children.length) grid.innerHTML = data.hedges.map(h => `<button class="decor-card" type="button" data-hedge="${h.id}"><img class="decor-art" alt="" width="54" height="54"><strong>${escape(h.name)}</strong><span class="decor-price"></span></button>`).join('');
    for (const h of data.hedges) {
      const card = grid.querySelector(`[data-hedge="${h.id}"]`), art = card.querySelector('.decor-art'), src = hedgeIcon(h.id, h.trimmed);
      if (art.getAttribute('src') !== src) art.setAttribute('src', src);
      card.classList.toggle('built', h.trimmed); card.classList.toggle('trimmed', h.trimmed); card.classList.toggle('ready', h.canTrim);
      if (h.trimmed) card.setAttribute('aria-disabled', 'true'); else card.removeAttribute('aria-disabled');
      card.setAttribute('aria-label', `${h.name}. ${h.trimmed ? 'Trimmed.' : open ? `${h.cost} seeds.` : `${h.cost} seeds. Opens when your meadow is complete.`} ${h.description}`);
      card.querySelector('.decor-price').innerHTML = h.trimmed ? 'Trimmed!' : `<span class="purse-leaf" aria-hidden="true"></span>${h.cost}`;
    }
    const names = data.hedges.filter(h => h.trimmed).map(h => lower(h.name));
    hedgeCanvas.setAttribute('aria-label', !open ? 'The Hedge Garden, locked. Eight scruffy bushes wait for the shears. Finish your meadow to open it.'
      : names.length ? `The Hedge Garden: ${names.join(', ')}. ${data.trimmedHedges} of ${data.totalHedges} topiaries trimmed.` : 'The Hedge Garden: eight scruffy bushes wait for the shears.');
    hedgeCanvas.dataset.trimmed = data.trimmedHedges; hedgeCanvas.dataset.open = String(open);
    hedgeDirty = true;
  }
  function drawHedge(timestamp) {
    const progress = hedgeGrowth ? Math.min(1, (timestamp - hedgeGrowth.started) / 1100) : 1;
    BloomMeadow.drawHedges(hedgeCtx, { width: 420, height: 260, hedges: BloomGarden.normalize(save.garden).hedges, time: timestamp / 1000, motion: save.settings.motion,
      growth: hedgeGrowth && { id: hedgeGrowth.id, progress } });
    if (progress >= 1 || !save.settings.motion) hedgeGrowth = null;
    hedgeDirty = false; hedgeFrame = timestamp;
  }
  // Only redraw the lawn while some of it is on screen.
  function hedgeOnScreen() {
    const box = hedgeCanvas.getBoundingClientRect ? hedgeCanvas.getBoundingClientRect() : null;
    return !box || box.bottom > 0 && box.top < (window.innerHeight || 0);
  }
  function drawMeadow(timestamp) {
    const progress = growth ? Math.min(1, (timestamp - growth.started) / 950) : 1;
    const pokes = {};
    for (const [id, at] of Object.entries(friendPokes)) { const seconds = (timestamp - at) / 1000; if (seconds >= 0 && seconds < BloomMeadow.reactSeconds) pokes[id] = seconds; }
    BloomMeadow.draw(meadowCtx, { width: 420, height: 330, state: save.garden, selectedId: save.garden.selectedId, time: timestamp / 1000, motion: save.settings.motion, growth: growth && { ...growth, progress }, pokes });
    if (growth && save.settings.motion && progress < 1) {
      const spot = growth.decorId && BloomMeadow.decor.find(d => d.id === growth.decorId);
      const point = spot ? { x: spot.icon[0], y: spot.icon[1], accent: spot.accent } : BloomMeadow.plots.find(p => p.id === growth.plotId);
      meadowCtx.save(); meadowCtx.globalAlpha = Math.sin(progress * Math.PI) * .8;
      for (let i = 0; i < 28; i++) {
        const a = i * 2.39996, radius = 8 + progress * (24 + i % 5 * 8);
        const x = point.x + Math.cos(a) * radius, y = point.y + Math.sin(a) * radius * .65 - progress * 16;
        meadowCtx.fillStyle = i % 3 ? '#fff5a5' : point.accent;
        meadowCtx.beginPath(); meadowCtx.ellipse(x, y, i % 3 ? 1.4 : 3, i % 3 ? 1.4 : 1.5, a + progress, 0, Math.PI * 2); meadowCtx.fill();
      }
      meadowCtx.restore();
    }
    if (progress >= 1 || !save.settings.motion) growth = null;
    meadowDirty = false; meadowFrame = timestamp;
  }
  function showSeeds() {
    const data = BloomGarden.summary(save.garden);
    $('garden-seeds').textContent = fmt(data.seeds); $('garden-seeds').nextElementSibling.textContent = data.seeds === 1 ? 'seed' : 'seeds';
    $('garden-btn').classList.toggle('has-seeds', canSpend(data));
  }
  function awardSeeds(reward) {
    const result = BloomGarden.grant(save.garden, { ...reward, runId, completed: true });
    save.garden = result.state; runAward = result.awarded; runBouquet = result.bouquet;
    showSeeds();
  }
  // Today's three goals pay through the garden like any reward, each with its own receipt for the day.
  function trackGoals(event) {
    const today = localDate(), result = Goals.record(save.goals, today, event, goalContextFor(save)), list = result.state.ids.map(id => Goals.byId[id]);
    save.goals = result.state;
    let paid = 0;
    for (const slot of [...result.done, ...(result.bonus ? ['bonus'] : [])]) {
      const grant = BloomGarden.grant(save.garden, { mode: 'goal', completed: true, runId: `goal-${today}-${slot}`, day: today, slot });
      save.garden = grant.state; paid += grant.awarded;
    }
    if (paid) showSeeds();
    // Each goal done (and the all-three bonus) adds Bloom Rank XP too.
    gainXp(Rank.forGoals(result.done.length, result.bonus));
    renderGoals();
    return { paid, finished: result.done.map(slot => list[slot]), bonus: result.bonus, done: result.state.done.filter(Boolean).length };
  }
  // ---------- Bloom Rank ----------
  // Every finished game (and each of today's goals) adds XP (rank.js). The result card counts the run's XP up into the
  // rank bar, with a chime and a burst on a rank-up; set ranks unlock a seed trail or a pod skin, worn from the Style
  // panel. Earn-only: nothing here is sold, random or ever taken away. xpFrom is the XP before the run whose result is
  // showing (null when no run result is being shown, so XP earned elsewhere says its own rank-up in a toast).
  let xpFrom = null, xpNews = null;
  const rankXp = () => save.rank?.xp || 0;
  function gainXp(amount) {
    if (!(amount > 0) || preview) return null;
    const result = Rank.gain(save.rank, amount);
    save.rank = result.state;
    if (xpFrom === null && result.ranks.length) {
      const item = result.unlocked.at(-1);
      BloomSound.play('rankUp', { rank: result.ranks.at(-1) }); haptic('surge');
      toast(`Rank ${result.ranks.at(-1)}!${item ? ` ${item.name} unlocked.` : ''}`);
    }
    return result;
  }
  const lookName = entry => entry ? entry.name.replace(/ (trail|pod)$/, '') : '';
  // "120 XP to Rainbow trail", or once every unlock is earned, the XP to the next rank.
  function rankLine(xp) {
    const next = Rank.next(xp), at = Rank.at(xp);
    return next ? `${fmt(next.left)} XP to ${next.item.name}` : `${fmt(at.next - xp)} XP to rank ${at.rank + 1}`;
  }
  // What the board wears: the picked trail and pod skin (art.js draws them), kept as one object until the pick changes.
  let lookKey = null, look = null;
  function rankLook() {
    const r = save.rank, key = r ? `${r.trail}|${r.pod}` : '';
    if (key !== lookKey) { lookKey = key; look = r && (r.trail || r.pod) ? { trail: Rank.byId[r.trail] || null, pod: Rank.byId[r.pod] || null } : null; }
    return look;
  }
  // The Style panel's little pictures, drawn in code from the same colours the board uses. A trail is a comet with its
  // seed at the head; a pod is the cup seen from above with its skin's pattern. Plain is the classic coral comet and
  // the mint cup. tag keeps gradient ids apart when the same picture shows twice.
  const PLAIN_TRAIL = ['#ff7a6b', '#ffb4a8'], PLAIN_POD = ['#50d7bb', '#d6ffee', '#0e8f86'];
  function lookSVG(kind, entry, tag = 'a') {
    const id = `lk-${tag}-${kind}-${entry ? entry.id : 'plain'}`;
    if (kind === 'trail') {
      const colors = entry ? entry.colors : PLAIN_TRAIL, stops = colors.map((c, i) => `<stop offset="${(i / Math.max(1, colors.length - 1)).toFixed(2)}" stop-color="${c}"/>`).join('');
      const sparkle = entry && entry.look === 'sparkle' ? [[16, 31], [27, 21], [37, 22]].map(([x, y], i) => `<path d="M${x} ${y - 3.2}l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9Z" fill="${colors[2] || '#fff'}" opacity="${.95 - i * .15}"/>`).join('') : '';
      return `<svg viewBox="0 0 64 44" aria-hidden="true"><defs><linearGradient id="${id}" x1="0" y1="1" x2="1" y2="0">${stops}</linearGradient></defs>`
        + `<path d="M6 38C18 36 30 28 46 12" fill="none" stroke="url(#${id})" stroke-width="${entry ? 9 : 6}" stroke-linecap="round" opacity=".92"/>`
        + `<path d="M22 31C31 27 38 21 46 12" fill="none" stroke="#fffbe1" stroke-width="2.4" stroke-linecap="round" opacity=".85"/>${sparkle}`
        + `<circle cx="47" cy="11" r="6" fill="${colors[0]}" stroke="#2c4a3e" stroke-width="1.4"/><ellipse cx="47" cy="11" rx="2.6" ry="3.6" fill="#f6e4b0"/></svg>`;
    }
    const [rim, inner, ink] = entry ? entry.colors : PLAIN_POD, look = entry ? entry.look : '';
    let deco = '';
    if (look === 'spots') deco = [[24, 13], [39, 15], [27, 30], [40, 28], [32, 8]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.6" fill="${ink}"/>`).join('');
    if (look === 'petals') deco = Array.from({ length: 10 }, (_, i) => { const a = i * Math.PI / 5; return `<ellipse cx="${(32 + Math.cos(a) * 17.5).toFixed(1)}" cy="${(22 + Math.sin(a) * 17.5).toFixed(1)}" rx="4.4" ry="2.4" transform="rotate(${(a * 180 / Math.PI).toFixed(0)} ${(32 + Math.cos(a) * 17.5).toFixed(1)} ${(22 + Math.sin(a) * 17.5).toFixed(1)})" fill="${rim}" stroke="${ink}" stroke-width=".8"/>`; }).join('');
    if (look === 'seeds') deco = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4 + .3; return `<ellipse cx="${(32 + Math.cos(a) * 12.6).toFixed(1)}" cy="${(22 + Math.sin(a) * 12.6).toFixed(1)}" rx="1.1" ry="1.8" fill="${inner}"/>`; }).join('');
    if (look === 'ridges') deco = Array.from({ length: 9 }, (_, i) => { const a = Math.PI + i * Math.PI / 8; return `<path d="M32 22L${(32 + Math.cos(a) * 14).toFixed(1)} ${(22 + Math.sin(a) * 14).toFixed(1)}" stroke="${ink}" stroke-width="1" opacity=".55"/>`; }).join('');
    if (look === 'stars') deco = [[21, 16], [42, 13], [25, 30], [43, 30]].map(([x, y]) => `<path d="M${x} ${y - 2.8}l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z" fill="${ink}"/>`).join('');
    const ring = look === 'rainbow' ? entry.colors.map((c, i) => { const a0 = i * 2 * Math.PI / 5 - Math.PI / 2, a1 = a0 + 2 * Math.PI / 5;
      return `<path d="M32 22L${(32 + Math.cos(a0) * 15).toFixed(1)} ${(22 + Math.sin(a0) * 15).toFixed(1)}A15 15 0 0 1 ${(32 + Math.cos(a1) * 15).toFixed(1)} ${(22 + Math.sin(a1) * 15).toFixed(1)}Z" fill="${c}"/>`; }).join('') : `<circle cx="32" cy="22" r="15" fill="${rim}"/>`;
    const under = look === 'petals' ? deco : '', over = look === 'petals' ? '' : deco;
    return `<svg viewBox="0 0 64 44" aria-hidden="true">${under}${ring}<circle cx="32" cy="22" r="15" fill="none" stroke="#fff" stroke-width="1.6"/>`
      + `<circle cx="32" cy="22" r="10.5" fill="${look === 'rainbow' ? '#fffdf4' : inner}" stroke="${look === 'rainbow' ? '#ffffff' : ink}" stroke-width="1" stroke-opacity=".5"/>${over}`
      + `<ellipse cx="32" cy="22" rx="3.4" ry="4.6" fill="#f2dda0" stroke="#a98750" stroke-width=".8"/></svg>`;
  }
  function renderStyle(message = '') {
    const xp = rankXp(), at = Rank.at(xp), worn = save.rank || { trail: '', pod: '' };
    $('style-rank').textContent = message || `Rank ${at.rank} · ${rankLine(xp)}`;
    const option = (kind, entry) => {
      const id = entry ? entry.id : '', open = !entry || Rank.unlocked(xp, id), on = (worn[kind] || '') === id;
      const name = entry ? lookName(entry) : kind === 'trail' ? 'Classic' : 'Mint';
      return `<button class="style-option${on ? ' on' : ''}${open ? '' : ' locked'}" type="button" data-style-kind="${kind}" data-style="${id}" aria-pressed="${on}"${open ? '' : ' aria-disabled="true"'}`
        + ` aria-label="${escape(name)} ${kind === 'trail' ? 'trail' : 'pod'}. ${open ? on ? 'Wearing.' : 'Tap to wear.' : `Unlocks at rank ${entry.rank}.`}">`
        + `<span class="style-art" aria-hidden="true">${lookSVG(kind, entry, 'st')}${open ? '' : '<i class="level-lock style-lock"></i>'}</span>`
        + `<span class="style-name" aria-hidden="true">${escape(name)}</span><span class="style-tag" aria-hidden="true">${open ? on ? 'Wearing' : 'Wear' : `Rank ${entry.rank}`}</span></button>`;
    };
    $('style-trails').innerHTML = [null, ...Rank.trails].map(entry => option('trail', entry)).join('');
    $('style-pods').innerHTML = [null, ...Rank.pods].map(entry => option('pod', entry)).join('');
  }
  // The rank card (the Collection, and the Play home): the rank, its bar, the next unlock, and a way into Style.
  function renderRankCard(el) {
    if (!el) return;
    const xp = rankXp(), at = Rank.at(xp), pct = Math.round(at.into / at.need * 100), line = rankLine(xp);
    el.setAttribute('aria-label', `Bloom Rank ${at.rank}. ${line}. Opens Style, to pick your seed trail and pod.`);
    el.innerHTML = `<span class="rank-medal" aria-hidden="true">${at.rank}</span><span class="rank-card-copy" aria-hidden="true"><span class="rank-card-top"><strong>Rank ${at.rank}</strong>`
      + `<span class="rank-card-go">Style<svg viewBox="0 0 20 20" fill="none"><path d="m7.5 4.5 5.5 5.5-5.5 5.5" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg></span></span>`
      + `<span class="rank-bar" style="--fill:${pct}%"><i></i></span><span class="rank-card-next">${escape(line)}</span></span>`;
  }
  function openStyle() { BloomSound.wake(); BloomSound.play('tap'); renderStyle(); showDialog('style-dialog'); }
  function wearLook(kind, id) {
    const entry = Rank.byId[id] || null;
    if (entry && !Rank.unlocked(rankXp(), id)) return false;
    save.rank = Rank.pick(save.rank, kind, id); persist();
    BloomSound.play('tap'); haptic('tap');
    return true;
  }
  function styleTap(event) {
    const button = event.target.closest('[data-style-kind]'); if (!button) return;
    const kind = button.dataset.styleKind, id = button.dataset.style || '', entry = Rank.byId[id] || null;
    BloomSound.wake();
    if (!wearLook(kind, id)) {
      BloomSound.play('tap');
      const left = Math.max(0, Rank.total(entry.rank) - rankXp()), text = `${entry.name} unlocks at rank ${entry.rank}. ${fmt(left)} XP to go.`;
      renderStyle(text); say(text); return;
    }
    renderStyle(); say(`Wearing the ${entry ? entry.name : kind === 'trail' ? 'classic trail' : 'mint pod'}.`);
  }
  // The result card's rank block: the XP the run earned, counted up into the bar (Animations off: shown at rest).
  function renderRankMeter(xp) {
    const at = Rank.at(xp), pct = Math.round(at.into / at.need * 100);
    put($('result-rank-medal'), 'textContent', String(at.rank)); put($('result-rank-title'), 'textContent', `Rank ${at.rank}${xpNews?.reached === at.rank ? '!' : ''}`);
    put($('result-rank-next'), 'textContent', rankLine(xp));
    const bar = $('result-rank-bar'); putVar(bar, '--fill', `${pct}%`);
    bar.setAttribute('aria-valuenow', String(pct)); bar.setAttribute('aria-valuetext', `Rank ${at.rank}, ${fmt(at.into)} of ${fmt(at.need)} XP`);
  }
  function showRankNews() {
    const box = $('result-rank'), to = rankXp(), show = xpFrom !== null && !preview && to > xpFrom;
    box.hidden = !show; box.classList.remove('rank-up'); $('result-unlock').hidden = true;
    if (!show) { xpNews = null; return; }
    const from = xpFrom, before = Rank.at(from).rank, after = Rank.at(to).rank;
    xpNews = { from, to, fresh: Rank.unlocks.filter(entry => entry.rank > before && entry.rank <= after), up: after > before };
    $('result-xp').textContent = `+${fmt(to - from)} XP`;
    renderRankMeter(save.settings.motion ? from : to);
    if (!save.settings.motion && xpNews.up) rankUpMoment(after);
    // This run's XP is on the card now; XP earned after it (a goal done in the garden) says its own rank-up.
    xpFrom = null;
  }
  // A rank reached on the result card: the medal bursts, a chime plays, and anything it unlocks pops in with Wear it.
  function rankUpMoment(rank) {
    const box = $('result-rank');
    box.classList.remove('rank-up'); void box.offsetWidth; box.classList.add('rank-up');
    if (xpNews) xpNews.reached = rank;
    put($('result-rank-title'), 'textContent', `Rank ${rank}!`);
    BloomSound.play('rankUp', { rank }); haptic('surge');
    const fresh = (xpNews?.fresh || []).filter(entry => entry.rank <= rank), unlock = $('result-unlock');
    if (fresh.length) {
      const worn = save.rank || {};
      unlock.hidden = false;
      unlock.innerHTML = fresh.map(entry => `<div class="unlock-row"><span class="unlock-art" aria-hidden="true">${lookSVG(entry.kind, entry, 'rs')}</span><span class="unlock-words"><span class="card-tag green">Unlocked!</span><strong>${escape(entry.name)}</strong></span>`
        + `<button class="keepsake-wear" type="button" data-rank-wear="${entry.id}" data-rank-kind="${entry.kind}"${worn[entry.kind] === entry.id ? ' disabled' : ''}>${worn[entry.kind] === entry.id ? 'Wearing' : 'Wear it'}</button></div>`).join('');
    }
    say(`Rank ${rank}!${fresh.length ? ` ${fresh.map(entry => entry.name).join(' and ')} unlocked.` : ''}`);
  }
  const goalNews = goals => goals.bonus ? `All 3 goals done! +${BloomGarden.daily.goalBonus} bonus seeds.` : goals.finished.length > 1 ? `${goals.finished.length} goals done!` : `Goal done! ${goals.finished[0].text}.`;
  const starry = text => escape(text).replace(/★+/g, stars => `<span class="goal-stars">${stars}</span>`);
  function renderGoals() {
    // Today's goals are kept in the save once shown, so something unlocked later today never swaps one out.
    const today = localDate(), context = goalContextFor(save);
    save.goals = Goals.normalize(save.goals, today, context);
    const data = Goals.summary(save.goals, today, context), seeds = BloomGarden.daily.goalSeeds;
    $('goals-count').textContent = `${data.done}/3 done`;
    $('goals-list').innerHTML = data.goals.map(g => `<li><button class="goal${g.done ? ' done' : ''}" type="button" data-goal="${g.play}"${g.done ? ' aria-disabled="true"' : ''} aria-label="${escape(g.text)}. ${g.done ? 'Done.' : `${g.progress} of ${g.target}. Earns ${seeds} seeds.`}"><span class="goal-check" aria-hidden="true"></span><span class="goal-copy"><span class="goal-line"><span class="goal-text">${starry(g.text)}</span>${g.target > 1 && !g.done ? `<span class="goal-count">${g.progress}/${g.target}</span>` : ''}</span><span class="goal-bar" aria-hidden="true"><i style="width:${Math.round(g.progress / g.target * 100)}%"></i></span></span><span class="goal-reward" aria-hidden="true">${g.done ? 'Done!' : `<span class="purse-leaf"></span>+${seeds}`}</span></button></li>`).join('');
    $('goals-bonus').textContent = data.bonus ? 'All done! New goals tomorrow.' : `Finish all 3 for +${BloomGarden.daily.goalBonus} bonus seeds.`;
    renderToday(data);
  }
  // The same three goals as a slim strip at the top of the Levels map, each a ring that fills and a tap that goes to it.
  function renderToday(data) {
    const bonus = BloomGarden.daily.goalBonus;
    $('today-strip').setAttribute('aria-label', `Today's goals, ${data.done} of 3 done. ${data.bonus ? `All done, +${bonus} bonus seeds earned. New goals tomorrow.` : `Finish all 3 for +${bonus} bonus seeds.`}`);
    $('today-goals').innerHTML = data.goals.map(g => `<li><button class="today-goal${g.done ? ' done' : ''}" type="button" data-goal="${g.play}" style="--p:${Math.round(g.progress / g.target * 100)}"${g.done ? ' aria-disabled="true"' : ''} aria-label="${escape(g.text)}. ${g.done ? 'Done.' : `${g.progress} of ${g.target}.`}"><span class="today-ring" aria-hidden="true"></span><span class="today-name" aria-hidden="true">${starry(g.short)}</span></button></li>`).join('');
    $('today-bonus').classList.toggle('done', data.bonus);
    $('today-bonus').innerHTML = `<span class="${data.bonus ? 'today-tick' : 'purse-leaf'}"></span>+${bonus}`;
    renderWreath();
  }
  // ---------- Bloom wreath ----------
  // Each local day with a finished run (a level, Rush, a garden, the daily garden, a Moon trial or a Koi pool) adds a
  // flower; seven make a wreath and a new one starts. A missed day only pauses it, and nothing ever counts down.
  // Flowers 1 to 6 bring a few seeds (garden.js), the seventh a powerup (powers.js), each paid once (goals.js keeps
  // the last flower's date, so a clock set back adds nothing).
  const WREATH_COLORS = ['#ff8fb0', '#ffc83a', '#b8a0dc', '#f38f8d', '#7fd1b9', '#eaaf58', '#ff6f96'];
  // The wreath, drawn in code: a vine ring with a flower in each filled place and a small bud in each empty one.
  // fresh is the flower just added (it pops in); complete spins the finished wreath once.
  function wreathSVG(flowers, { fresh = 0, complete = false } = {}) {
    const size = Goals.wreath.size, spots = Array.from({ length: size }, (_, i) => {
      const a = -Math.PI / 2 + i * Math.PI * 2 / size, x = 20 + Math.cos(a) * 13, y = 20 + Math.sin(a) * 13;
      if (i >= flowers) return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.3" fill="#fff8e6" stroke="#9cbf8a" stroke-width="1.2"/>`;
      const petals = Array.from({ length: 5 }, (_, k) => { const b = k * Math.PI * 2 / 5 + a; return `<circle cx="${(x + Math.cos(b) * 2.6).toFixed(1)}" cy="${(y + Math.sin(b) * 2.6).toFixed(1)}" r="2.3"/>`; }).join('');
      return `<g class="wreath-flower${i + 1 === fresh ? ' fresh' : ''}" style="--i:${i};transform-origin:${x.toFixed(1)}px ${y.toFixed(1)}px" fill="${WREATH_COLORS[i]}" stroke="#7a4a3a" stroke-width=".5">${petals}<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6" fill="#fff3b0"/></g>`;
    }).join('');
    return `<svg class="wreath-art${complete ? ' complete' : ''}" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="13" fill="none" stroke="#5aa36f" stroke-width="2.6"/><circle cx="20" cy="20" r="13" fill="none" stroke="#8fd19a" stroke-width="1" stroke-dasharray="2 3"/>${spots}</svg>`;
  }
  const wreathSeeds = flower => BloomGarden.daily.wreathSeeds[flower - 1] || 0;
  function renderWreath() {
    const el = $('wreath'); if (!el) return;
    const w = Goals.wreath.summary(save.wreath, localDate()), size = w.size;
    const gift = w.next >= size ? 'a powerup' : `${wreathSeeds(w.next)} seeds`;
    el.setAttribute('aria-label', `Bloom wreath: ${w.flowers} of ${size} days. ${w.complete ? 'Wreath finished today! ' : ''}${w.today ? "Today's flower is in." : `Finish any game today to add a flower and ${gift}.`}${w.wreaths ? ` ${w.wreaths} ${w.wreaths === 1 ? 'wreath' : 'wreaths'} made.` : ''}`);
    el.innerHTML = `${wreathSVG(w.flowers)}<span class="wreath-copy" aria-hidden="true"><strong>Bloom wreath</strong><span class="wreath-count">${w.flowers}/${size}${w.wreaths ? ` · ${w.wreaths} made` : ''}</span></span>`
      + `<span class="wreath-next${w.today ? ' done' : ''}" aria-hidden="true">${w.today ? '<span class="today-tick"></span>Today' : w.next >= size ? 'Gift next' : `<span class="purse-leaf"></span>+${wreathSeeds(w.next)}`}</span>`;
  }
  // Adds today's flower at the end of a finished run, if today has none yet, and pays its gift. Returns the news for
  // the result card, or null.
  function bloomDay() {
    if (preview || isTutorial()) return null;
    const today = localDate(), mark = Goals.wreath.mark(save.wreath, today);
    if (!mark.added) return null;
    save.wreath = mark.state;
    const news = { day: mark.day, complete: mark.complete, seeds: 0, power: null, wreaths: mark.state.wreaths };
    if (mark.complete) {
      const power = Powers.ids[(mark.state.wreaths - 1) % Powers.ids.length];
      const result = Powers.grant(save.powers, save.powerReceipts, { power, count: 1, transaction: `wreath-${mark.state.wreaths}` });
      if (result.ok && !result.repeat) { save.powers = result.counts; save.powerReceipts = result.receipts; news.power = power; trayKey = ''; }
    } else {
      const grant = BloomGarden.grant(save.garden, { mode: 'wreath', completed: true, runId: `wreath-${today}`, day: today, flower: mark.day });
      save.garden = grant.state; news.seeds = grant.awarded; if (grant.awarded) showSeeds();
    }
    renderWreath();
    return news;
  }
  const wreathGift = news => news.complete ? news.power ? `+1 ${Powers.byId[news.power].name}` : 'Wreath done!' : `+${news.seeds} ${news.seeds === 1 ? 'seed' : 'seeds'}`;
  // The result card's wreath line: the flowers so far with today's popping in, and its gift. A seventh flower spins the
  // finished wreath. Showing it marks the gift as seen.
  function showWreathNews() {
    const el = $('result-wreath'), news = runWreath;
    el.hidden = !news; if (!news) return;
    const size = Goals.wreath.size;
    el.classList.toggle('complete', news.complete);
    el.innerHTML = `${wreathSVG(news.complete ? size : news.day, { fresh: news.day, complete: news.complete })}<span class="wreath-copy"><strong>${news.complete ? 'Wreath complete!' : `Bloom wreath · day ${news.day} of ${size}`}</strong><span>${news.complete ? `${news.wreaths} ${news.wreaths === 1 ? 'wreath' : 'wreaths'} made. A new one starts tomorrow.` : 'A flower for playing today.'}</span></span><span class="wreath-gift">${escape(wreathGift(news))}</span>`;
    if (news.complete) BloomSound.play('ribbon', { tier: 'gold' });
    if (save.wreath) { save.wreath.seen = save.wreath.last; persist(); }
  }
  // A flower whose gift was never shown (the app closed before the result card) is mentioned once when the app opens.
  function wreathOnOpen() {
    const w = save.wreath; if (!w || !w.last || w.seen === w.last) return;
    const done = w.flowers === 0 && w.wreaths > 0, day = done ? Goals.wreath.size : w.flowers;
    w.seen = w.last; persist();
    toast(done ? `Bloom wreath complete! +1 ${Powers.byId[Powers.ids[(w.wreaths - 1) % Powers.ids.length]].name}.` : `Bloom wreath: day ${day} of ${Goals.wreath.size}. +${wreathSeeds(day)} seeds.`);
  }
  function renderCollection() {
    renderRankCard($('collection-rank'));
    $('collection-grid').innerHTML = flowers.map(flower => {
      const has = earned(flower);
      return `<article class="flower-card ${has ? 'unlocked' : 'locked'}">${flowerGraphic(flower, !has)}<span class="flower-index">#${flowers.indexOf(flower) + 1}</span><h3>${has ? escape(flower.name) : '???'}</h3><p>${has ? escape(flower.description) : `Clear garden ${flower.unlockLevel} to find it.`}</p><span class="flower-status">${has ? 'Found!' : `Garden ${flower.unlockLevel}`}</span></article>`;
    }).join('');
    const summary = $('collection-summary'); if (summary) summary.textContent = `${flowers.filter(earned).length} of ${flowers.length} flowers found`;
    renderKeepsakes(); renderFriends();
  }
  // Garden Keepsakes shelf: every style can be previewed in motion before it is earned or bought.
  let keepsakePreview = null;
  const keepsakeIcons = new Map();
  function keepsakeGraphic(style) {
    if (!keepsakeIcons.has(style.id)) {
      const icon = document.createElement('canvas'); icon.width = 240; icon.height = 240;
      const brush = icon.getContext('2d'); brush.scale(4, 4);
      // A real seed mid-flight on a short arc, drawn by the same code as play.
      const trail = Array.from({ length: 16 }, (_, i) => { const u = i / 15; return { x: 6 + u * 34 + Math.sin(u * 3) * 3, y: 54 - u * 34 - Math.sin(u * Math.PI) * 6 }; });
      const ball = { x: 41, y: 20, r: 7.4, type: 'coral', trail };
      // The maple seed's whirling wing is caught trailing behind it, the way a samara reads at a glance.
      BloomArt.drawProjectile(brush, ball, 0, style.seed && style.seed.shape === 'samara' ? .18 : .6, false, false, style.seed ? style : null);
      keepsakeIcons.set(style.id, icon.toDataURL('image/png'));
    }
    return `<img class="keepsake-swatch" src="${keepsakeIcons.get(style.id)}" alt="" width="60" height="60">`;
  }
  function keepsakeStatus(style, open, worn) {
    if (worn) return 'Wearing';
    if (open) return 'Tap to wear';
    if (style.source === 'earned') return `Moon ${BloomMoon.levels.filter(level => save.moon[level.id]?.stars > 0).length}/${BloomMoon.levels.length}`;
    if (style.source === 'grown') return `<span class="purse-leaf" aria-hidden="true"></span>${style.cost}`;
    return 'Collection';
  }
  // A grown style's line under the preview: what it costs in earned seeds, and the green Grow button while it waits.
  function growAction(style) {
    const need = style.cost - save.garden.seeds;
    return { note: need > 0 ? `${need} more ${need === 1 ? 'seed' : 'seeds'} to grow it.` : 'Grown with seeds. Never sold.',
      button: `<button class="button-primary grow-btn" type="button" data-grow="${style.id}"${need > 0 ? ' disabled' : ''}>Grow · ${style.cost} seeds</button>` };
  }
  function keepsakeCard(style, context, worn, shown) {
    const open = Keepsakes.unlocked(style.id, context), wearing = style.id === worn.id;
    const where = wearing ? 'wearing now' : open ? 'unlocked' : style.source === 'earned' ? 'earned by clearing the Moon Garden' : style.source === 'grown' ? `grow it with ${style.cost} earned seeds` : 'part of the Keepsake Collection';
    return `<button class="keepsake-card${wearing ? ' worn' : ''}${open ? '' : ' locked'}${style.source === 'grown' ? ' grown' : ''}${!open && style.source === 'grown' && save.garden.seeds >= style.cost ? ' ready' : ''}" type="button" data-keepsake="${style.id}" aria-pressed="${style.id === shown.id}" aria-label="${escape(style.name)}, ${where}">${keepsakeGraphic(style)}<span class="keepsake-name">${escape(style.name)}</span><span class="keepsake-status">${keepsakeStatus(style, open, wearing)}</span></button>`;
  }
  function keepsakeOfferPanel() {
    if (collectionOwned()) return '';
    const offer = offerFor(Keepsakes.product);
    let action;
    if (offer.live && offer.available) action = `<button class="button-primary unlock-btn" type="button" data-buy="${Keepsakes.product}">Get all three${offer.price ? ` · ${escape(offer.price)}` : ''}</button>${bundleOffer()}<p class="unlock-fine">${offer.mode === 'mock' ? 'Test mode: nothing is charged.' : 'One payment. Restore it any time in Settings.'}</p>`;
    else if (offer.live) action = '<p class="unlock-fine">Not on sale yet. You can still preview every style.</p>';
    else action = '<p class="unlock-fine">Available in the Bloomshot app for iPhone, iPad and Android.</p>';
    return `<div class="unlock-panel keepsake-offer"><div class="unlock-copy"><span class="card-tag">Keepsake Collection</span><strong>Three seed styles</strong><p>Sakura Breeze, Firefly Night and Gilded Leaf. Each changes your seed, its trail and your blooms. Looks only: every shot flies the same.</p>${action}</div></div>`;
  }
  function renderKeepsakes() {
    if (!$('keepsake-grid')) return;
    const context = keepsakeContext(), worn = currentKeepsake();
    const shown = Keepsakes.byId[keepsakePreview] || worn;
    // Rebuilding the rows drops keyboard and screen-reader focus, so note which style held it to put it back.
    const active = document.activeElement, held = active && active.dataset ? active.dataset.grow || active.dataset.keepsake : null, onGrow = Boolean(held && active.dataset.grow);
    $('keepsake-grid').innerHTML = Keepsakes.styles.filter(style => style.source !== 'grown').map(style => keepsakeCard(style, context, worn, shown)).join('');
    // The grown styles sit in their own row, priced in earned seeds, apart from the paid Keepsake Collection.
    const grown = Keepsakes.styles.filter(style => style.source === 'grown'), have = grown.filter(style => Keepsakes.unlocked(style.id, context)).length;
    $('keepsake-grow').innerHTML = `<div class="grow-head"><h3>Grow with seeds</h3><span class="card-meta">${have}/${grown.length} grown</span></div>`
      + `<p class="grow-sub">Spend seeds you earn in play. Never sold.</p><div class="keepsake-grid grow-grid" role="group" aria-label="Seed styles to grow with seeds">${grown.map(style => keepsakeCard(style, context, worn, shown)).join('')}</div>`;
    const open = Keepsakes.unlocked(shown.id, context), grow = !open && shown.source === 'grown' ? growAction(shown) : null;
    const note = shown.id === worn.id ? 'On your seed now.' : open ? 'Yours to wear.' : shown.source === 'earned' ? `Earned, never sold. ${shown.requirement}` : grow ? grow.note : 'Preview. Part of the Keepsake Collection.';
    $('keepsake-caption').innerHTML = `<strong>${escape(shown.name)}</strong><p>${escape(shown.blurb)}</p><div class="keepsake-action">${grow ? grow.button : ''}<span class="keepsake-note">${escape(note)}</span></div>`;
    $('keepsake-offer').innerHTML = keepsakeOfferPanel();
    $('keepsake-canvas').setAttribute('aria-label', `Preview of the ${shown.name} seed style: a seed flies to a bud and blooms.`);
    // Back on the same card, or on the Grow button while it is still there; once grown, the style's card.
    if (held && Keepsakes.byId[held]) {
      const back = $('keepsake-shelf').querySelector(onGrow && !Keepsakes.unlocked(held, context) ? `[data-grow="${held}"]` : `[data-keepsake="${held}"]`);
      if (back && typeof back.focus === 'function') back.focus({ preventScroll: true });
    }
  }
  // Grows a seed style with earned seeds, once, and puts it on the seed straight away. It counts as growing something
  // for today's meadow goal.
  function growKeepsake(id) {
    const style = Keepsakes.byId[id]; if (!style || style.source !== 'grown') return;
    BloomSound.wake();
    const grown = BloomGarden.grow(save.garden, id);
    if (!grown.success) {
      BloomSound.play('tap');
      if (grown.reason === 'insufficient-seeds') { const need = grown.cost - save.garden.seeds; toast(`${need} more ${need === 1 ? 'seed' : 'seeds'} to grow ${style.name}.`); }
      return;
    }
    save.garden = grown.state; save.keepsake = id; keepsakePreview = id;
    const goals = trackGoals({ type: 'meadow' }); persist(); showSeeds();
    showcase.t = 0; showcase.dirty = true; renderKeepsakes();
    BloomSound.play('plant', { x: 210 }); haptic('surge');
    // The toast is not read out: the one announcement says it all, with the goal's seeds when it finished one.
    toast(goals.paid ? `${style.name} grown! Goal done, +${goals.paid} seeds.` : `${style.name} grown! It's on your seed now.`, false);
    say(`${style.name} grown and on your seed. ${goals.paid ? `Goal done, +${goals.paid} seeds. ` : ''}${save.garden.seeds} seeds left.`);
  }
  function chooseKeepsake(id) {
    const style = Keepsakes.byId[id]; if (!style) return;
    BloomSound.wake(); keepsakePreview = id; showcase.t = 0; showcase.dirty = true;
    if (keepsakeOpen(id) && save.keepsake !== id) {
      save.keepsake = id; persist(); BloomSound.play('tap');
      toast(`Wearing ${style.name}!`);
    }
    renderKeepsakes(); revealPreview();
  }
  // The preview and its caption (with a grown style's Grow button) sit above both rows of styles. A pick made with them
  // scrolled out of sight above brings them back, so the pick always shows; one below the fold is scrolled up to.
  function revealPreview() {
    const box = $('collection-view').getBoundingClientRect(), caption = $('keepsake-caption').getBoundingClientRect(), behavior = save.settings.motion ? 'smooth' : 'auto';
    if (caption.top < box.top) $('keepsake-stage').scrollIntoView({ behavior, block: 'start' });
    else if (caption.bottom > box.bottom) $('keepsake-caption').scrollIntoView({ behavior, block: 'end' });
  }
  // The shelf's moving preview: a seed arcs to a bud, blooms, and the loop repeats.
  const showcase = { t: 0, last: 0, particles: [], trail: [], bloomed: 0, style: '', dirty: true };
  // The scene is drawn 1.5x closer than the board so each style's trail and burst read clearly.
  const SHOW = { zoom: 1.5, loop: 3, launch: .3, flight: 1, from: { x: 46, y: 106 }, peak: { x: 112, y: 0 }, bud: { x: 214, y: 54, r: 17 } };
  const SHOW_BUD = { sakura: 'lilac', firefly: 'lilac', gilded: 'lilac', dewdrop: 'poppy', bramble: 'gold', maple: 'sky' };
  function showcasePoint(u) {
    const a = SHOW.from, c = SHOW.peak, b = SHOW.bud, v = 1 - u;
    return { x: v * v * a.x + 2 * v * u * c.x + u * u * b.x, y: v * v * a.y + 2 * v * u * c.y + u * u * b.y };
  }
  function drawShowcase(timestamp) {
    const surface = $('keepsake-canvas'); if (!surface) return;
    const motion = save.settings.motion, style = Keepsakes.byId[keepsakePreview] || currentKeepsake();
    if (style.id !== showcase.style) { showcase.style = style.id; showcase.t = 0; showcase.particles = []; showcase.dirty = true; }
    if (!motion && !showcase.dirty) return;
    const dt = showcase.last ? Math.min(.06, (timestamp - showcase.last) / 1000) : 0; showcase.last = timestamp;
    const s = showcase, time = timestamp / 1000;
    if (!motion) { s.t = SHOW.launch + SHOW.flight * .92; s.particles = []; }
    else { s.t += dt; if (s.t >= SHOW.loop) s.t = 0; }
    if (s.t < SHOW.launch) { s.trail = []; s.bloomed = 0; }
    const u = (s.t - SHOW.launch) / SHOW.flight, flying = u >= 0 && u < 1;
    if (flying) { const p = showcasePoint(u); s.trail.push(p); if (s.trail.length > 26) s.trail.shift(); }
    if (motion && u >= 1 && !s.bloomed) {
      // The shelf leans on the style's own particles so the difference between styles is easy to see.
      s.bloomed = s.t; burst({ ...SHOW.bud, type: SHOW_BUD[style.id] || 'coral' }, style.burst ? 16 : 40, s.particles, style);
      if (style.burst) for (const p of Keepsakes.burstExtras(style, SHOW.bud.x, SHOW.bud.y, 60)) { p.size *= 1.35; s.particles.push(p); }
    }
    s.particles = stepParticles(s.particles, dt, 4, 276, 122);
    const dpr = Math.min(devicePixelRatio || 1, 2.5), w = Math.round(420 * dpr), h = Math.round(190 * dpr);
    if (surface.width !== w || surface.height !== h) { surface.width = w; surface.height = h; }
    const brush = surface.getContext('2d'); brush.setTransform(dpr, 0, 0, dpr, 0, 0);
    brush.save(); brush.beginPath(); brush.rect(0, 0, 420, 190); brush.clip();
    brush.translate(-18, -392); BloomArt.drawGarden(brush, 456, 608, 'meadow', {}); brush.restore();
    brush.setTransform(dpr * SHOW.zoom, 0, 0, dpr * SHOW.zoom, 0, 0);
    // Launcher ring, then the bud (opening once struck), then the seed and its burst.
    brush.save(); brush.globalAlpha = .9; brush.fillStyle = 'rgba(214,255,238,.85)'; brush.strokeStyle = '#ffffff'; brush.lineWidth = 1.5;
    brush.beginPath(); brush.arc(SHOW.from.x, SHOW.from.y, 12, 0, Math.PI * 2); brush.fill(); brush.stroke(); brush.restore();
    const openness = s.bloomed ? Math.min(1, (s.t - s.bloomed) / .5) : 0;
    BloomArt.drawFlower(brush, SHOW.bud.x, SHOW.bud.y, SHOW.bud.r, SHOW_BUD[style.id] || 'coral', openness, time);
    if (!flying && (s.t < SHOW.launch || s.t > SHOW.loop - .6)) BloomArt.drawSeed(brush, SHOW.from.x, SHOW.from.y, 6.2, time, false, style.seed ? style : null);
    if (flying || !motion) {
      const head = showcasePoint(Math.min(1, Math.max(0, u)));
      BloomArt.drawProjectile(brush, { x: head.x, y: head.y, r: 6, type: 'coral', trail: s.trail }, 0, time, !motion, false, style.seed ? style : null);
    }
    for (const p of s.particles) BloomArt.drawParticle(brush, p, time, !motion);
    showcase.dirty = false;
  }
  const worldImages = new Map();
  // Each world card shows a slice of that world's own painted board, with a few of its flowers or koi in front.
  const WORLD_SLICE = { meadow: 232, moon: 238, koi: 96 };
  function worldArt(world) {
    if (!worldImages.has(world.id)) {
      const surface = document.createElement('canvas'); surface.width = 720; surface.height = 340;
      const brush = surface.getContext('2d'); brush.scale(2, 2);
      const moon = world.id === 'moon', koi = world.id === 'koi', theme = moon ? 'moon' : koi ? 'koi' : 'meadow', painter = window.BloomScenery;
      if (painter && painter.garden && painter.garden(theme)) {
        brush.save(); brush.scale(360 / 420, 360 / 420); brush.translate(0, -WORLD_SLICE[theme]); painter.paintGarden(brush, theme, false, false); brush.restore();
      } else {
        const sky = brush.createLinearGradient(0, 0, 360, 170);
        sky.addColorStop(0, moon ? '#292253' : koi ? '#8fefe4' : '#b6eef8'); sky.addColorStop(1, moon ? '#7056a2' : koi ? '#5dbecd' : '#e0f8d3');
        brush.fillStyle = sky; brush.fillRect(0, 0, 360, 170);
      }
      if (moon) BloomArt.drawMoon(brush, 300, 40, 22);
      if (koi) {
        if (BloomArt.koiFish) for (const [x, y, a, size, palette] of [[150, 104, -.35, 22, ['#f0552f', '#ffb48a']], [252, 64, 2.7, 18, ['#ffffff', '#ffe7c7']], [104, 150, .15, 15, ['#f7a21b', '#ffe3a1']]]) {
          brush.save(); brush.globalAlpha = .22; brush.fillStyle = '#0b5e63'; brush.beginPath(); brush.ellipse(x + 4, y + 6, size, size * .4, a, 0, Math.PI * 2); brush.fill(); brush.restore();
          BloomArt.koiFish(brush, x, y, a, .4, size, palette);
        }
      } else for (const [x, y, r, type] of moon ? [[166, 98, 21, 'lilac'], [318, 126, 19, 'coral']] : [[58, 100, 23, 'coral'], [312, 120, 21, 'gold']]) {
        brush.strokeStyle = moon ? '#5de0c7' : '#209f83'; brush.lineWidth = 3;
        brush.beginPath(); brush.moveTo(x + 8, 180); brush.quadraticCurveTo(x - 15, y + 45, x, y); brush.stroke();
        brush.save(); brush.translate(x, y + 43); brush.rotate(-.55);
        brush.fillStyle = moon ? '#45bdb6' : '#45c69a'; brush.beginPath(); brush.ellipse(-12, 0, 18, 6, 0, 0, Math.PI * 2); brush.fill(); brush.restore();
        BloomArt.drawFlower(brush, x, y, r, type, 1, 0);
      }
      worldImages.set(world.id, surface.toDataURL('image/png'));
    }
    return `<svg viewBox="0 0 360 170" aria-hidden="true"><image href="${worldImages.get(world.id)}" width="360" height="170"/></svg>`;
  }
  function chapterEyebrow(world) {
    const cleared = Object.values(save[world.id]).filter(p => p.stars > 0).length, total = chapters[world.id].levels.length;
    if (world.id === 'koi') return `${koiOwned() ? 'Unlocked' : `${BloomKoi.freeBoards} free`} · ${cleared}/${total}`;
    return `Free · ${cleared}/${total}`;
  }
  function renderWorlds() {
    $('worlds-grid').innerHTML = worlds.map(world => {
      const chapter = Boolean(chapters[world.id]);
      const tag = chapter ? chapterEyebrow(world) : world.available ? `Free · ${Object.values(save.progress).filter(p => p.stars > 0).length}/${levels.length}` : 'Coming soon';
      const action = chapter ? 'Enter' : world.available ? 'Play' : 'Peek';
      return `<button class="world-card ${world.id}" data-world="${world.id}"><span class="world-art">${worldArt(world)}</span><span class="world-card-body"><span class="card-tag ${world.id}">${tag}</span><span class="world-card-title">${escape(world.name)}</span><span class="world-card-desc">${escape(world.tagline)}</span><span class="world-card-action">${action}</span></span></button>`;
    }).join('');
  }
  // The unlock is described exactly: what it contains, the price the store reports, and that it is one purchase.
  function koiUnlockPanel() {
    if (koiOwned()) return '';
    const offer = offerFor(BloomKoi.product), paid = BloomKoi.levels.filter(level => !level.free).length;
    let action;
    if (offer.live && offer.available) action = `<button class="button-primary unlock-btn" type="button" data-buy="${BloomKoi.product}">Unlock all ${BloomKoi.levels.length} pools${offer.price ? ` · ${escape(offer.price)}` : ''}</button>${bundleOffer()}<p class="unlock-fine">${offer.mode === 'mock' ? 'Test mode: nothing is charged.' : 'One payment. Restore it any time in Settings.'}</p>`;
    else if (offer.live) action = `<p class="unlock-fine">Not on sale yet. Your free pools are open now.</p>`;
    else action = `<p class="unlock-fine">Pools ${BloomKoi.freeBoards + 1}–${BloomKoi.levels.length} unlock in the Bloomshot app for iPhone, iPad and Android.</p>`;
    return `<div class="unlock-panel" id="koi-unlock"><div class="unlock-copy"><span class="card-tag koi">Full Conservatory</span><strong>${paid} more pools</strong><p>Whirlpools, a waterfall, a reed maze and a moonlit finale. One-time purchase, no ads.</p>${action}</div></div>`;
  }
  function renderChapter(world) {
    const id = world.id, chapter = chapters[id], koi = id === 'koi', records = save[id];
    // While the pools can't be bought they look locked (grey), not gold and ready to tap.
    const offer = koi ? offerFor(BloomKoi.product) : null, unsold = Boolean(offer && !(offer.live && offer.available));
    const rows = chapter.levels.map((level, index) => {
      const paid = trialPaid(id, level), open = paid && trialCleared(id, index), stars = records[level.id]?.stars || 0;
      const state = !paid ? 'included with the full Koi Conservatory' : open ? `${stars} stars` : 'locked';
      const tag = koi && level.free && !koiOwned() ? '<small class="free-tag">Free</small>' : '';
      return `<button class="moon-trial${paid ? '' : unsold ? ' paid-lock not-sold' : ' paid-lock'}" data-trial="${level.id}" data-chapter="${id}" ${open || !paid ? '' : 'disabled'} aria-label="${koi ? 'Koi pool' : 'Moon trial'} ${index + 1}, ${escape(level.name)}, ${state}"><span class="moon-trial-number">${String(index + 1).padStart(2, '0')}</span><span class="moon-trial-name">${escape(level.name)}${tag}</span><span class="moon-trial-stars" aria-hidden="true">${!paid ? '❀' : open ? starHTML(stars) : '<i class="level-lock"></i>'}</span></button>`;
    }).join('');
    const intro = koi
      ? `<span class="card-tag koi">${koiOwned() ? `All ${chapter.levels.length} pools` : `${BloomKoi.freeBoards} free pools`}</span><h2>Koi Conservatory</h2><p>${escape(world.description)}</p><p class="moon-route-hint koi-hint">Your aim line bends with the water, so you see the curve before you shoot.</p>`
      : `<span class="card-tag moon">Free · ${chapter.levels.length} trials</span><h2>Moon Garden</h2><p>${escape(world.description)}</p><p class="moon-route-hint">Gates come in pairs. Your aim line shows where you pop out.</p><p class="keepsake-hint">${Keepsakes.moonCleared(save.moon, BloomMoon.levels) ? 'Moonlit seed earned! Wear it from your Collection.' : `Clear all ${chapter.levels.length} to earn the Moonlit seed.`}</p>`;
    $('world-detail').innerHTML = `<div class="world-preview-art">${worldArt(world)}</div>${intro}<div class="moon-trail${koi ? ' koi-trail' : ''}" role="group" aria-label="${koi ? 'Koi Conservatory pools' : 'Moon Garden trials'}">${rows}</div>${koi ? koiUnlockPanel() : ''}`;
    const openIndexes = chapter.levels.map((_, index) => index).filter(index => trialOpen(id, index));
    const fresh = openIndexes.find(index => !records[chapter.levels[index].id]?.stars);
    const next = chapter.levels[fresh ?? openIndexes.at(-1) ?? 0];
    $('world-preview-btn').textContent = `${fresh === undefined ? 'Replay' : 'Play'} ${next.name}`;
    $('world-preview-btn').dataset.trial = next.id;
  }
  function openWorld(id) {
    const world = worlds.find(w => w.id === id); if (!world) return;
    if (world.id === 'meadow') { startLevel(levels.find(l => l.id === save.lastLevel) || levels[0]); return; }
    currentWorld = world;
    if (chapters[world.id]) { renderChapter(world); showDialog('world-dialog'); return; }
    delete $('world-preview-btn').dataset.trial;
    $('world-detail').innerHTML = `<div class="world-preview-art">${worldArt(world)}</div><span class="card-tag gold">Coming soon</span><h2>${escape(world.name)}</h2><p>${escape(world.description)}</p><div class="world-mechanic"><strong>How it plays</strong><p>${escape(world.mechanic)}</p></div><p class="preview-note">Still being built. The preview shows its colors on a meadow board.</p>`;
    $('world-preview-btn').textContent = 'Play a preview';
    showDialog('world-dialog');
  }
  const PURCHASES = {
    [BloomKoi.product]: { thanks: 'Koi Conservatory unlocked! Six new pools.' },
    [Keepsakes.product]: { thanks: 'Keepsake Collection unlocked! Three new styles.' },
    [BUNDLE]: { thanks: () => `Complete Garden unlocked! Levels ${Depths.free + 1} to ${Depths.total}, Koi pools and Keepsake styles are yours.` },
    [Depths.product]: { thanks: () => `Levels ${Depths.free + 1} to ${Depths.total} unlocked! ${depthOpen(Depths.free + 1) ? `${Depths.level(Depths.free + 1).name} is open.` : `Clear level ${Depths.free} to head down.`}` }
  };
  async function buyProduct(button) {
    if (Powers.contents(button.dataset.buy)) { buyPower(button); return; }
    const id = button.dataset.buy, item = PURCHASES[id];
    const product = productInfo(id);
    if (!item || !store || store.busy || !product || product.owned || product.partial) return;
    button.disabled = true; button.textContent = 'Opening the store…';
    let result;
    try { result = await store.purchase(id); } catch (_) { result = { ok: false }; }
    if (result.ok) {
      BloomSound.wake(); BloomSound.play('won'); toast(typeof item.thanks === 'function' ? item.thanks() : item.thanks);
      // Buying while previewing a style puts that style on the seed straight away.
      if ((id === Keepsakes.product || id === BUNDLE) && keepsakePreview && keepsakeOpen(keepsakePreview)) { save.keepsake = keepsakePreview; persist(); }
    } else toast(result.pending ? 'Your payment is waiting to clear. It unlocks as soon as it does.' : notBought(result));
    refreshStoreViews();
  }
  function refreshStoreViews() {
    if (route === 'worlds') renderWorlds();
    if (route === 'collection') renderKeepsakes();
    if (route === 'home') { renderHome(); renderLevels(); }
    if (route === 'levels') renderLevels();
    if (route === 'hall') renderHall();
    if (currentWorld && chapters[currentWorld.id] && $('world-dialog').open) renderChapter(currentWorld);
    if (game && isTaste() && $('result-dialog').open) renderTasteOffer(game.status === 'won');
  }
  if (store) store.subscribe(refreshStoreViews);
  // The stage. A level opens on a ribbon between two leafy curtains, every wave tumbles in, a cleared wave's
  // blooms fly into the score as a harvest of light, and a big bloom drops in with its name and a health vine.
  // It is all presentation kept on the game object (game.stage, game.harvest and the buds' enter fields, which
  // art.js reads); hitboxes never move and the engine never waits for any of it.
  const STAGE = { plops: 8, plopGap: .04, introDelay: .2, harvest: 24, orbGap: .03, orbTime: .55 };
  const ORB_COLORS = { coral: '#ff5d94', gold: '#ffd148', lilac: '#a47dff', sky: '#45adff', poppy: '#ff7433' };
  // How far into its entry a bud first touches down: easeOutBack(1.4) crosses 1 at 1/2.4, easeOutBounce at 1/2.75.
  const TOUCHDOWN = { back: 1 / 2.4, bounce: 1 / 2.75 };
  const stage = { game: null, plops: [], plopAt: -1, plopIndex: 0, land: null, entering: [] };
  // Depth levels and endless Rush get the show; the tutorial and the calm boards never do.
  const staged = () => isRush() && !isTutorial() && !preview;
  const stageLevel = () => isDepth() ? game.plan.id : 0;
  function stageFrame(dt) {
    if (game !== stage.game) {
      stage.game = game; stage.plops = []; stage.plopAt = -1; stage.land = null; stage.entering = [];
      // A game picked up again (after a preview) already had its intro.
      if (staged() && !game.stage) { intro(); bossIntro(null); }
    }
    if (!game.stage) return;
    const held = holding();
    if (!held && game.harvest && game.harvest.length) stepHarvest(dt);
    if (game.stage.glow > 0) game.stage.glow = Math.max(0, game.stage.glow - dt * 2.6);
    // Each tumbling bud lands with a soft plop, at most eight a wave and never closer than 40 ms.
    const plop = stage.plops[0];
    if (plop && game.time >= plop.at && game.time - stage.plopAt >= STAGE.plopGap - 1e-6) {
      stage.plops.shift(); stage.plopAt = game.time; BloomSound.play('plop', { i: plop.i, x: plop.x });
    }
    if (stage.land && game.time >= stage.land.at) bossLand();
    // A tip popping up at the top (the first-run powerups note) goes first; the wave's tip waits for it.
    if (game.stage.tipAt != null && game.time >= game.stage.tipAt && $('toast').classList.contains('visible')) game.stage.tipAt = game.time + .3;
    else if (game.stage.tipAt != null && game.time >= game.stage.tipAt) {
      game.stage.tipAt = null;
      if (!game.over && game.waveHint && !game.bossWave) game.floaters.push({ kind: 'title', size: 'small', x: 210, y: 32, life: 3.2, maxLife: 3.2, text: `Wave ${game.wave} of ${game.finalWave}`, label: game.waveHint });
    }
    const vine = game.stage.vine;
    if (vine) {
      const hp = vine.bud.bloomed ? 0 : Math.max(0, vine.bud.hp);
      // Each lost leaf falls off the vine; a lighter stretch of stem shows the damage, then shrinks in .4 s.
      if (hp < vine.hp) {
        // The vine shows at most 20 leaves; a leaf falls once the health it holds is all gone.
        const n = Math.min(20, Math.max(1, vine.max)), per = vine.max / n;
        for (let i = n - 1; i >= 0; i--) if (i * per >= hp - 1e-9 && i * per < vine.hp - 1e-9) vine.fallen.push({ i, at: game.time, spin: i % 2 ? 1 : -1 });
        vine.hp = hp; vine.lagHold = .1; vine.lagSpeed = (vine.lag - hp) / .4;
      }
      if (vine.lagHold > 0) vine.lagHold -= dt;
      else if (vine.lag > vine.hp) vine.lag = Math.max(vine.hp, vine.lag - vine.lagSpeed * dt);
      if (vine.fallen.length && game.time - vine.fallen[0].at > 1) vine.fallen = vine.fallen.filter(leaf => game.time - leaf.at <= 1);
    }
    // Once a bud has landed its enter fields go, so a later respawn (a regrown briar, a boss climbing back) pops in as before.
    if (stage.entering.length && game.time > stage.entering[0].doneAt) {
      stage.entering = stage.entering.filter(item => {
        if (game.time <= item.doneAt) return true;
        if (item.bud.enterAt === item.at) { delete item.bud.enterAt; delete item.bud.enterDrop; delete item.bud.enterDur; delete item.bud.enterBounce; }
        return false;
      });
    }
  }
  // The opening: 'Level 4' and the level's name on a ribbon, the curtains part, and the first wave tumbles in.
  // The warm-up: while the intro plays, every sprite the level can need is painted a few ms at a time (art.js prewarm).
  let warm = null;
  function warmPlan() {
    const flowers = new Map(), foes = new Map(), callouts = [], add = bud => {
      // A foe paints its own sprites ahead (foe-art.js warm); it still blooms as a flower of its color.
      if (bud && bud.foe) foes.set(`${bud.foe}:${bud.r || 11}:${bud.type}`, [bud.foe, bud.r || 11, bud.type]);
      if (bud && bud.type && !bud.boss && !bud.geode && !bud.gift && !(bud.r > 16)) flowers.set(`${bud.type}:${bud.r || 11}`, { type: bud.type, r: bud.r || 11 });
    };
    let boss = null, gems = false;
    if (isDepth()) {
      for (let w = 1; w <= game.finalWave; w++) {
        const spec = Depths.wave(game.plan.id, w), all = [...spec.buds, ...(spec.drops || []).flatMap(drop => drop.buds)];
        for (const bud of all) { if (bud.boss) boss = { type: bud.type, r: bud.r, max: bud.hp, name: bud.name, bossKind: bud.bossKind }; else add(bud); if (bud.geode) gems = true; }
        if (w >= game.wave && w < game.finalWave) callouts.push({ kind: 'title', size: 'small', text: `Wave ${w} of ${game.finalWave}`, label: spec.hint || '' });
      }
      // A geode cracks into small gems of the first three colors.
      if (gems) for (const type of ['gold', 'coral', 'lilac']) add({ type, r: 9 });
      // A guardian's kit brings foes into its fight; they paint ahead with the level's own.
      const kitFoes = { root: ['rolypoly'], puff: ['fibcap', 'inkdrop'], lotus: ['jelly', 'glowdrop', 'glowworm'] }[boss && boss.bossKind] || [];
      for (const name of kitFoes) { const e = window.BloomFoes && BloomFoes.FOES[name]; if (e) add({ foe: name, r: e.r, type: e.type || 'lilac' }); }
      const name = boss && boss.name || '';
      callouts.push({ kind: 'title', text: clearTitle(), label: name ? `${name} bloomed!` : game.plan.name });
      if (boss) callouts.push({ kind: 'title', boss: true, text: name || 'Big bloom', label: bossOpeningTip(boss) });
    } else {
      for (const bud of game.buds) add(bud);
      for (let w = game.wave + 1; w <= game.wave + 4; w++) callouts.push({ kind: 'title', size: 'small', text: `Wave ${w}`, label: `×${Math.min(2, 1 + (w - 1) * .1).toFixed(1)}` });
    }
    const tricks = (window.BloomRush && BloomRush.TRICKS) || {};
    for (const [kind, def] of Object.entries(tricks)) callouts.push({ kind: 'trick', trick: kind, text: def.name, label: '' });
    for (const text of ['2 lives left', '1 life left', 'Out of lives']) callouts.push({ kind: 'life', text });
    return { flowers: [...flowers.values()].slice(0, 12), foes: [...foes.values()].slice(0, 16), board: game.buds.filter(bud => !bud.boss && !bud.gift), boss, callouts, keepsake: currentKeepsake() };
  }
  function warmUp() {
    warm = null;
    if (typeof BloomArt.prewarm !== 'function' || !staged()) return;
    try { warm = BloomArt.prewarm(warmPlan()); } catch (error) { warm = null; }
  }
  function intro() {
    const depth = isDepth() ? Depths.level(game.plan.id) : null;
    // A run picked up after the phone closed the app (resumeRun) is already under way, so it opens like any resume:
    // the board shows at once with no curtain, title or tumble, the count plays over it, and the first tap after the
    // count fires. The wave's own ribbon names where it picks up (a guardian's wave lands with its name card instead).
    if (game.resumed) {
      game.stage = { introAt: game.time - 1, glow: 0, tipAt: null };
      warmUp();
      if (depth && !game.bossWave) game.floaters.push({ kind: 'title', size: 'small', x: 210, y: 32, life: game.waveHint ? 2.6 : .9, maxLife: game.waveHint ? 2.6 : .9, text: `Wave ${game.wave} of ${game.finalWave}`, label: game.waveHint || '' });
      return;
    }
    // The first wave never fires a 'wave' event, so its tip follows the level's title ribbon from here (stageFrame).
    game.stage = { introAt: game.time, glow: 0, tipAt: depth && game.waveHint ? game.time + 1 : null };
    warmUp();
    game.floaters.push({ kind: 'title', intro: true, x: 210, y: 210, life: 1.2, maxLife: 1.2, text: depth ? `Level ${depth.id}` : 'Rush', label: depth ? depth.name : game.endless ? `today: ${game.endless.name}` : 'how long can you last?' });
    BloomSound.play('intro', { level: stageLevel(), boss: false });
    tumble(STAGE.introDelay);
  }
  // A new wave's buds drop in from just above, left to right, all within .35 s. Only the drawing moves.
  function tumble(delay = 0) {
    if (!save.settings.motion) return;
    const list = game.buds.filter(bud => !bud.bloomed && !bud.boss && !bud.gift).sort((a, b) => a.x - b.x), n = list.length;
    if (!n) return;
    const gap = Math.min(.035, .35 / n), every = Math.max(Math.ceil(n / STAGE.plops), Math.ceil(STAGE.plopGap / gap - 1e-6));
    stage.plops = []; stage.plopAt = -1;
    list.forEach((bud, i) => {
      bud.enterAt = game.time + delay + i * gap; bud.enterDrop = 48; bud.enterDur = .4; delete bud.enterBounce;
      if (i % every === 0 && stage.plops.length < STAGE.plops) stage.plops.push({ at: bud.enterAt + bud.enterDur * TOUCHDOWN.back, i: stage.plops.length, x: bud.x });
      stage.entering.push({ bud, at: bud.enterAt, doneAt: bud.enterAt + bud.enterDur + .1 });
    });
    stage.entering.sort((a, b) => a.doneAt - b.doneAt);
  }
  // Spent flowers fade away on the falling board (art.js), so light only comes from flowers still in full bloom.
  const spent = bud => typeof BloomArt.spentFlower === 'function' && BloomArt.spentFlower(game, bud);
  // A cleared wave cashes in: up to 24 of its blooms still in flower, latest first, fly into the score as orbs of light.
  function startHarvest() {
    const blooms = game.buds.filter(bud => bud.bloomed && !bud.gift && !spent(bud)).sort((a, b) => b.bloomAt - a.bloomAt).slice(0, STAGE.harvest);
    if (!blooms.length) return;
    if (!save.settings.motion) { BloomSound.play('pluck', { i: 0, n: 1 }); return; }
    aimHarvest();
    if (!game.stage) game.stage = { glow: 0 };
    const n = blooms.length, orbs = blooms.map((bud, i) => ({ x: bud.x, y: bud.y, bud, color: ORB_COLORS[bud.type] || ORB_COLORS.gold, delay: i * STAGE.orbGap, dur: STAGE.orbTime, t: 0, i, n }));
    game.harvest = (game.harvest || []).concat(orbs);
  }
  // Orbs fly on real time, so a slow-motion finale or a hit-stop never strands them mid-air.
  function stepHarvest(dt) {
    let kept = 0;
    for (const orb of game.harvest) {
      orb.t += dt;
      // Spent flowers keep drifting down (fast in a late Rush wave), so an orb sits on its flower until it lifts off.
      if (orb.t < orb.delay && orb.bud) { orb.x = orb.bud.x; orb.y = orb.bud.y; }
      if (orb.t < orb.delay + orb.dur) { game.harvest[kept++] = orb; continue; }
      game.stage.glow = Math.min(1, (game.stage.glow || 0) + .35);
      const pluck = orb.i < 12 || (orb.i - 12) % 3 === 0, data = { i: orb.i, n: orb.n };
      const landed = () => { bumpScore(true); if (pluck && route === 'game') BloomSound.play('pluck', data); };
      if (!harvestSpark(orb, landed)) landed();
    }
    game.harvest.length = kept;
  }
  // The board ends at its top edge, but the score sits above it: an orb that leaves the board there carries on as a
  // spark on the page (a pooled element the compositor moves), lands on the score readout, and the score pulses gold
  // with its pluck. Without element animation (or a layout to measure) the orb lands at the edge, as before.
  const sparks = [];
  let harvestExit = { x: 392, y: -6 };
  function harvestSpark(orb, done) {
    if (!canvas.getBoundingClientRect || !document.body || typeof document.body.appendChild !== 'function') return false;
    let spark = sparks.find(item => !item.busy);
    if (!spark) {
      if (sparks.length >= 10) return false;
      const el = document.createElement('div');
      if (typeof el.animate !== 'function') return false;
      el.className = 'harvest-spark'; el.setAttribute('aria-hidden', 'true'); document.body.appendChild(el);
      spark = { el, busy: false }; sparks.push(spark);
    }
    const board = canvas.getBoundingClientRect(), score = $('score-value').getBoundingClientRect();
    if (!(board.width > 40) || !(score.width > 0)) return false;
    const x0 = board.left + harvestExit.x / 420 * board.width, y0 = board.top + harvestExit.y / 560 * board.height;
    const x1 = score.left + score.width * (.35 + (orb.i % 4) * .1), y1 = score.top + score.height * .55;
    spark.busy = true; spark.el.style.setProperty('--spark', orb.color || '#ffd148');
    const flight = spark.el.animate([
      { transform: `translate(${x0}px, ${y0}px) scale(.9)`, opacity: 1 },
      { transform: `translate(${(x0 + x1) / 2 + (orb.i % 3 - 1) * 10}px, ${(y0 + y1) / 2}px) scale(.8)`, opacity: 1, offset: .5 },
      { transform: `translate(${x1}px, ${y1}px) scale(.45)`, opacity: .85 }
    ], { duration: 240, easing: 'cubic-bezier(.45,0,.85,.55)' });
    const finish = () => { if (!spark.busy) return; spark.busy = false; done(); };
    flight.onfinish = finish; flight.oncancel = finish;
    return true;
  }
  function bossOpeningTip(boss) {
    // Short enough for the name ribbon; the wave hint explains the full encounter below the board.
    const tips = { sunny: 'Pop the bubble first', root: 'Bank around the roots', puff: 'Pop a nearby puffcap', crystal: 'Find the beating heart',
      lotus: 'Aim for the lantern', fossil: 'Open both turning locks', ember: 'Send seeds through a tunnel', geode: 'Break a plate, aim through',
      briar: 'Clear a patch, cut its vine', core: 'Dim the stars, open the core' };
    return tips[boss.bossKind] || `${Math.max(1, boss.maxHp || boss.max || boss.hp || 1)} bloom rings`;
  }
  // A big bloom drops in from high above, lands with a thud, and its name card and health vine come up.
  function bossIntro(event) {
    const boss = game.buds.find(bud => bud.boss && !bud.bloomed);
    if (!boss) return;
    const name = (event && event.bossName) || boss.name || 'Big bloom', max = Math.max(1, boss.maxHp || boss.hp || 1);
    if (!game.stage) game.stage = { glow: 0 };
    game.stage.vine = { bud: boss, name, max, tiers: (game.bossState && game.bossState.tierAt) || [], hp: Math.max(0, boss.hp), lag: Math.max(0, boss.hp), lagHold: 0, lagSpeed: 0, shakeAt: -100, shownAt: null, fallen: [] };
    BloomSound.play('intro', { level: stageLevel(), boss: true });
    // The card sits clear of the boss (which lands near y 100), so the player can aim at it while the card is up.
    const card = { kind: 'title', boss: true, text: name, label: bossOpeningTip(boss), x: 210, y: 178, life: 1.6, maxLife: 1.6 };
    if (!save.settings.motion) { stage.land = { bud: boss, card, at: -Infinity }; bossLand(); return; }
    boss.enterAt = game.time + .15; boss.enterDrop = 140; boss.enterDur = .8; boss.enterBounce = true;
    stage.land = { bud: boss, card, at: boss.enterAt + boss.enterDur * TOUCHDOWN.bounce };
    stage.entering.push({ bud: boss, at: boss.enterAt, doneAt: boss.enterAt + boss.enterDur + .1 });
    stage.entering.sort((a, b) => a.doneAt - b.doneAt);
  }
  function bossLand() {
    const { bud, card } = stage.land; stage.land = null;
    BloomSound.play('bossLand', { x: bud.x }); jolt(.3, 0, .2); haptic('tap');
    game.floaters = game.floaters.filter(item => !(item.kind === 'title' && item.size === 'small') && item.kind !== 'trick');
    headline(card);
    if (game.stage.vine && game.stage.vine.bud === bud) { game.stage.vine.shownAt = game.time; game.stage.vine.cardUntil = game.time + (card.life || 1.6); }
    if (!save.settings.motion) return;
    // A puff of dust where it touches down.
    const r = bud.r || 24;
    game.particles.push({ x: bud.x, y: bud.y + r * .6, vx: 0, vy: 0, life: .5, maxLife: .5, kind: 'ring', color: '#fff4cf', size: r * .9, grow: 46, gravity: 0, drag: 0 });
    for (let i = 0; i < 10; i++) {
      const side = i % 2 ? 1 : -1, speed = 70 + (i * 37 % 60), life = .5 + (i % 3) * .12;
      game.particles.push({ x: bud.x + side * r * .5, y: bud.y + r * .7, vx: side * speed, vy: -25 - (i % 4) * 12, life, maxLife: life, kind: 'pollen', color: '#fff1c8', size: 1.6 + (i % 3) * .7, rotation: 0, spin: 0, drag: 3, gravity: 60 });
    }
  }
  function bossCrack() { if (game.stage && game.stage.vine) game.stage.vine.shakeAt = game.time; }
  // Entering a current: a soft ripple and a few droplets thrown along the flow.
  function ripple(event) {
    if (!save.settings.motion) return;
    game.particles.push({ x: event.x, y: event.y, vx: 0, vy: 0, life: .7, maxLife: .7, kind: 'ring', color: '#bdf3ea', size: 6, grow: 34, gravity: 0, drag: 0 });
    for (let i = 0; i < 7; i++) {
      const a = (event.angle || 0) + (Math.random() - .5) * 1.1, speed = 40 + Math.random() * 70, life = .45 + Math.random() * .4;
      game.particles.push({ x: event.x, y: event.y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life, maxLife: life, kind: 'pollen', color: i % 2 ? '#e9fffb' : '#7fd8cb', size: 1.2 + Math.random() * 1.6, rotation: a, spin: 0, drag: 2.2, gravity: 0 });
    }
  }
  // ring: false where the flower art already draws its own bloom rings for this bud.
  // The level's own pop colour (scenery.js PALETTES) lights the sparks and motes of every burst, so a bloom in Ember
  // Hollows throws gold and one in Crystal Caves throws hot pink, while the petals keep the flower's colour.
  let popTheme = '', popColor = '#fff7be';
  function levelPop() {
    if (popTheme !== theme) { popTheme = theme; const p = window.BloomScenery && BloomScenery.palette ? BloomScenery.palette(theme) : null; popColor = p ? p.pop : '#fff7be'; }
    return popColor;
  }
  function burst(bud, count = 24, into = game.particles, style = currentKeepsake(), ring = true) {
    if (!save.settings.motion) return;
    const pop = levelPop();
    // A phone that cannot keep up gets lighter bursts (feel.js governor tiers).
    count = Math.max(4, Math.round(count * [1, .6, .35][game?.quality || 0]));
    const colors = { coral: '#ff5d94', gold: '#ffd148', lilac: '#a47dff', sky: '#45adff', poppy: '#ff7433' };
    // A boss bursts from the side the seed struck, so its face stays readable through the hit-stop instead of
    // vanishing under a glare of sparks frozen on its middle.
    const rim = bud.boss && Number.isFinite(bud.impactAngle) ? (bud.r || 24) * .9 : 0;
    const ox = bud.x - Math.cos(bud.impactAngle || 0) * rim, oy = bud.y - Math.sin(bud.impactAngle || 0) * rim;
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + Math.random() * .3, speed = 60 + Math.random() * 150, life = .7 + Math.random() * 1.3;
      const kind = i % 5 === 0 ? 'spark' : i % 3 === 0 ? 'pollen' : 'petal';
      into.push({ x: ox, y: oy, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 40, life, maxLife: life, color: kind === 'spark' ? pop : colors[bud.type] || colors.coral, size: kind === 'pollen' ? 1.2 + Math.random() * 2 : 2.5 + Math.random() * 4, kind, rotation: a, spin: (Math.random() - .5) * 9, drag: kind === 'petal' ? 1.1 : .7, gravity: kind === 'petal' ? 90 : 35, flutter: kind === 'petal' ? 18 + Math.random() * 30 : 0, phase: Math.random() * 6.28 });
    }
    // A colored shockwave ring and a couple of drifting glow motes per burst.
    const tint = colors[bud.type] || colors.coral;
    if (ring) into.push({ x: bud.x, y: bud.y, vx: 0, vy: 0, life: .55, maxLife: .55, kind: 'ring', color: tint, size: (bud.r || 12) * .8, grow: 30 + Math.min(40, count), gravity: 0, drag: 0 });
    for (let i = 0; i < (bud.boss ? 0 : ring ? 3 : 1); i++) {
      const a = Math.random() * Math.PI * 2, life = 1 + Math.random() * .8;
      into.push({ x: bud.x, y: bud.y, vx: Math.cos(a) * 30, vy: Math.sin(a) * 30 - 25, life, maxLife: life, kind: 'glow', color: i % 2 ? pop : tint, size: 2.5 + Math.random() * 2, gravity: -12, drag: .9 });
    }
    // The worn keepsake adds its own signature particles on top of the flower's petals.
    if (style.burst) for (const extra of Keepsakes.burstExtras(style, bud.x, bud.y, count)) into.push(extra);
  }
  // Each flower colour throws its own shape on a bloom: gold stars, coral hearts, sky drops, lilac crystals and poppy
  // blossoms, in two bright tints. The chain step scales it: more shapes, a wider ring in the flower's colour from 5 in
  // a row, and a short burst of light rays at 5, 10, 20 and every 10 after. Skipped with Animations off; lighter
  // when the frame governor steps down.
  const BURST_TINTS = { coral: ['#ff4f8b', '#ffa3c6'], gold: ['#ffc81f', '#fff07a'], lilac: ['#9a6bff', '#d6c2ff'], sky: ['#2fa2ff', '#a3e0ff'], poppy: ['#ff6a1f', '#ffb661'] };
  const BURST_SHAPES = { coral: 'heart', gold: 'star', lilac: 'gem', sky: 'drop', poppy: 'blossom5' };
  function chainBurst(bud, combo) {
    if (!save.settings.motion || !bud) return;
    const type = BURST_TINTS[bud.type] ? bud.type : 'coral', tints = BURST_TINTS[type], tier = game?.quality || 0;
    const count = Math.round(Math.min(12, 3 + combo * .45) * [1, .6, .3][tier]), r = bud.r || 12;
    for (let i = 0; i < count; i++) {
      const a = i / Math.max(1, count) * Math.PI * 2 + Math.random() * .5, speed = 70 + Math.random() * 90 + Math.min(80, combo * 4), life = .65 + Math.random() * .5;
      game.particles.push({ x: bud.x + Math.cos(a) * r * .5, y: bud.y + Math.sin(a) * r * .5, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 50, life, maxLife: life,
        kind: 'shape', shape: BURST_SHAPES[type], color: tints[i % 2], size: 3.2 + Math.random() * 2.2 + Math.min(2, combo * .06), rotation: a, spin: (Math.random() - .5) * 6, drag: 1.6, gravity: 110 });
    }
    if (combo >= 5) game.particles.push({ x: bud.x, y: bud.y, vx: 0, vy: 0, life: .5, maxLife: .5, kind: 'ring', chain: true, color: tints[0], size: r, grow: 26 + Math.min(70, combo * 2.2), gravity: 0, drag: 0 });
    if (tier < 2 && (combo === 5 || combo === 10 || combo === 20 || (combo > 20 && combo % 10 === 0)))
      game.particles.push({ x: bud.x, y: bud.y, vx: 0, vy: 0, life: .42, maxLife: .42, kind: 'streak', color: tints[1], size: r, grow: 40 + Math.min(60, combo * 2), rays: combo >= 20 ? 12 : combo >= 10 ? 10 : 8, rotation: Math.random() * Math.PI, gravity: 0, drag: 0 });
  }
  // A flower that feeds the pod sends a little seed of light down to the slot it filled. The tray already shows the
  // true count; this only shows where it came from, so it is skipped with motion off and kept to a few at a time.
  function podSpark(event) {
    if (!save.settings.motion || !Number.isFinite(event.x) || !Number.isFinite(event.y)) return;
    if (game.particles.filter(p => p.kind === 'podSpark').length >= 8) return;
    const to = BloomArt.podSlot(event.slot);
    game.particles.push({ x: event.x, y: event.y, vx: 0, vy: 0, rotation: 0, spin: 0, gravity: 0, drag: 0, life: .25, maxLife: .25, kind: 'podSpark',
      from: { x: event.x, y: event.y }, to, type: game.nextType });
  }
  function stepParticles(list, dt, left, right, floor) {
    for (const p of list) {
      p.life -= dt; p.vx *= Math.exp(-(p.drag || 1) * dt); p.vy *= Math.exp(-(p.drag || 1) * dt);
      p.vy += (p.gravity ?? 70) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rotation += (p.spin || 0) * dt;
      if (p.flutter) { p.phase += dt * 5; p.x += Math.sin(p.phase) * p.flutter * dt; p.vy = Math.min(p.vy, 70); }
      if (p.x < left || p.x > right) { p.x = clamp(p.x, left, right); p.vx *= -.35; }
      if (p.y > floor) { p.y = floor; p.vy *= -.25; p.vx *= .8; }
    }
    return list.filter(p => p.life > 0).slice(-600);
  }
  // Game feel: trauma-based screen shake, brief hit-stop on big moments and a
  // soft screen flash. All three are skipped when reduced motion is on.
  let trauma = 0, freeze = 0, flash = 0, lastBump = 0, kick = 0;
  const PRAISE = ['Lovely!', 'Blooming!', 'Gorgeous!', 'Dazzling!', 'Magnificent!', 'Legendary!', 'Spectacular!', 'Unstoppable!', 'Mythical!'];
  const POP_COLORS = { coral: '#e8366f', gold: '#e59a12', lilac: '#7b52e6', sky: '#1f7fe0', poppy: '#e24a14' };
  // One headline at a time. Stage titles outrank banners, which outrank chain praise: a new headline replaces any of
  // its own rank or lower, and one that ranks below what is showing is dropped, never stacked. A lost life has its own
  // place low on the board; it is never dropped, and it quiets the praise.
  // A guardian's mood ribbon ranks with the wave banners: 'Wave clear!' and a mood change replace each other, and a
  // stage title (the guardian's name card, the finale) is never covered by one.
  const HEADLINE = { title: 3, wave: 2, mood: 2, combo: 1 };
  // The opening title only names the level, so anything that happens over it takes its place.
  const rankOf = item => item.rank || (item.kind === 'title' && item.size === 'small' ? 0 : item.intro ? 2 : HEADLINE[item.kind] || 0);
  function headline(item) {
    if (item.kind === 'life') { game.floaters = game.floaters.filter(f => f.kind !== 'life' && f.kind !== 'combo'); game.floaters.push(item); return true; }
    // A mood change under the name card says itself in the small callout now, so its ribbon is not held to show late.
    if (!item.boss && bossCardUp()) { if (item.kind !== 'combo' && item.kind !== 'mood') holdPopup({ item }); return false; }
    const rank = rankOf(item);
    if (game.floaters.some(f => rankOf(f) > rank && f.life > .25)) return false;
    game.floaters = game.floaters.filter(f => !(rankOf(f) > 0 && rankOf(f) <= rank));
    game.floaters.push(item);
    return true;
  }
  // New best: the moment a Rush run or a level replay passes the saved best, the score turns gold for the rest of the
  // run. A small "New best!" ribbon and a soft chime follow once nothing bigger shows (a title, a wave ribbon, a
  // guardian dropping in and its name card, the finale), and the ribbon steps aside if one arrives. A first run has
  // no best to beat.
  function bestWatch() {
    if (!game.bestBar) return;
    if (!game.bestState && game.score > game.bestBar) game.bestState = 1;
    const other = game.floaters.some(f => f.kind === 'title' && !f.best && f.life > 0);
    if (other && game.floaters.some(f => f.best)) game.floaters = game.floaters.filter(f => !f.best);
    if (game.bestState !== 1) return;
    if (game.over) { game.bestState = 2; return; } // the result card tells it from here
    // A guardian still dropping in has no card up yet, but its landing will clear the top edge for its own name.
    if (other || (stage.land && stage.game === game) || finaleHeld() || (feel && feel.out.busy)) return;
    game.bestState = 2;
    game.floaters.push({ kind: 'title', size: 'small', best: true, x: 210, y: 32, life: 1.8, maxLife: 1.8, text: 'New best!' });
    BloomSound.play('newBest', {}); say('New best score!');
  }
  // A score pop waits a quarter second above the flower, so the crack and unfurl read first. A seed's chain (or
  // blooms right next to each other) add up in one pop instead of a stack.
  function scorePop(event, golden) {
    // While a guardian's health vine is up, pops start under it, so its name is never covered.
    const guard = Boolean(game.stage && game.stage.vine), bud = event.bud, r = bud.r || 14, x = clamp(bud.x, 40, 380), y = Math.max(guard ? 78 : 30, bud.y - r - 22);
    const color = golden ? POP_COLORS.gold : POP_COLORS[bud.type] || POP_COLORS.coral, size = Math.min(24, 14 + (event.mult || 1) * 2);
    const same = game.floaters.find(f => f.kind === 'pop' && f.maxLife - f.life < .6 &&
      ((event.seed != null && f.seed === event.seed) || (Math.abs(f.x - x) < 58 && Math.abs(f.y - y) < 50)));
    if (same) {
      same.total += event.gain; same.text = `+${same.total}`; same.size = Math.max(same.size, size); same.golden = same.golden || golden;
      same.bumpAt = same.maxLife - same.life;
      return;
    }
    game.floaters.push({ x, y, text: `+${event.gain}`, total: event.gain, seed: event.seed, life: 1.25, maxLife: 1.25, wait: .25, kind: 'pop', color, size, golden, fly: true, guard });
  }
  // Trick stamps land in the lane beside the pod, under the danger line, so they never cover a flower still to be
  // shot. One at a time and at most one every two seconds (a grand slam always shows); the score, the sound and the
  // announcement still count every trick.
  function trickStamp(event) {
    if (finaleHeld()) return;
    if (event.kind !== 'slam' && game.time - (game.stampAt ?? -Infinity) < 2) return;
    game.stampAt = game.time;
    game.floaters = game.floaters.filter(f => f.kind !== 'trick');
    game.floaters.push({ kind: 'trick', trick: event.kind, text: event.name, label: `+${event.bonus}`, x: 104, y: 503, lane: true, life: 1.3, maxLife: 1.3 });
  }
  function jolt(amount, stop = 0, glow = 0) {
    if (!save.settings.motion) return;
    trauma = Math.min(1, trauma + amount); flash = Math.max(flash, glow);
    // Hit-stops share one budget (feel.js): at most .09 s each and .09 s in any second, so cascades never stutter.
    // While the finale's slow motion holds, other hits never freeze it (a stutter mid-glide) or spend the impact's stop.
    if (stop > 0 && !(feel && feel.out.phase === 'finale')) freeze = Math.max(freeze, hitStop ? hitStop.request(stop, performance.now() / 1000) : stop);
  }
  // A harvest landing makes the score glow gold as it bounces.
  function bumpScore(gold = false) {
    const now = performance.now(); if (now - lastBump < 90) return; lastBump = now;
    const el = $('score-value'); el.classList.remove('bump'); el.classList.toggle('gold', gold); void el.offsetWidth; el.classList.add('bump');
  }
  // Camera, time and the shot (feel.js). The flower that ends a level goes into slow motion with a drumroll while
  // the camera leans in; the hit freezes for a blink and a gold wave flares across the garden before the result.
  // Losses read clearly (wilted ghosts on the line, a heart that breaks, a red flash) and aiming clicks like a dial.
  // All of it is presentation kept on the game object, most of it is skipped with Animations off, and without
  // BloomFeel the game plays exactly as before.
  const Feel = window.BloomFeel || null, SKIP_GRACE = 1.5;
  const feel = Feel ? Feel.create({ motion: save.settings.motion }) : null;
  // The governor measures the work each frame costs (the step and the draw, in ms), not how often frames come, so a
  // phone capped at 30 Hz by a battery saver keeps the full finale; a slow phone that later runs warm and smooth for
  // eight seconds gets its effects back. Warming is included; the governor's sustained threshold absorbs isolated
  // first paints. Paused frames are not counted.
  const hitStop = Feel ? Feel.createHitStop() : null, governor = Feel ? Feel.createGovernor({ slow: 11, slower: 15, recover: 8 }) : null;
  const danger = { redFlash: 0, mintFlash: 0, lastLife: false };
  let redFlash = 0, mintFlash = 0, feelGame = null, beatAt = 0, aimNotch = null, aimTickAt = -1, aimBuzzAt = -1, aimTarget = null;
  const feelState = () => game.feel || (game.feel = { finaleWave: 0, sweeping: false, dipWave: 0, impactWave: 0, armed: false, at: 0,
    impact: null, sweep: null, sounds: null, sounded: 0, noteAt: 0, sweepWave: 0, sweepEnd: 0, waiting: false, wonFor: 0 });
  // The final beat: a level's last wave, or every fifth wave of endless Rush. Never the tutorial or the calm boards.
  const finaleWave = () => isRush() && !isTutorial() && !preview && (isDepth() ? game.wave === game.finalWave : game.wave % 5 === 0);
  // The flower whose bloom ends the wave: the boss on its last ring (blooming it ends the wave even with
  // reinforcements still to come), otherwise the only open flower left (one hit must bloom it, and a geode would only
  // crack into gems), or the crown of the last cluster when its bloom carries the rest. Otherwise nothing is final
  // while reinforcements are still to come.
  const oneHit = bud => (bud.hp || 1) <= 1 && !bud.geode;
  function finaleTarget() {
    if (game.over) return null;
    let count = 0, boss = null, a = null, b = null, c = null;
    for (const bud of game.buds) {
      if (bud.bloomed || bud.gift) continue;
      count++; if (bud.boss) boss = bud;
      if (count === 1) a = bud; else if (count === 2) b = bud; else if (count === 3) c = bud;
    }
    if (boss) return (boss.hp || 1) <= 1 ? boss : null;
    // Nothing is final while a vent still has jellies to send.
    if ((game.drops && game.drops.length) || (game.foeWave && window.BloomFoes && window.BloomFoes.holding(game)) || !count || count > 3) return null;
    if (count === 1) return oneHit(a) ? a : null;
    // A crown blooms up to two of its own cluster: the last cluster's crown ends the wave if every flower in it opens on one hit.
    const crown = [a, b, c].find(bud => bud && bud.relay);
    return crown && [a, b, c].every(bud => !bud || (bud.group === crown.group && oneHit(bud))) ? crown : null;
  }
  // Mirrors rush.js: a cup turns away shots from below, a shell everything but its turning gap.
  function guardedHit(bud, hit, ball) {
    if (bud.bossKind && game.bossState && window.BloomBosses) {
      const state = game.bossState;
      // A visible phase change may close the target before contact. Wait for the real impact then.
      if (state.warning && state.warning.until <= game.time + hit.t) return true;
      if (state.modeUntil > state.age && state.modeUntil <= state.age + hit.t) return true;
      // The first lock click earns access to the second lock; it does not damage the Queen.
      if (state.kind === 'fossil' && state.lockStage === 0 && !ball.power) return true;
      return !window.BloomBosses.canHit(game, bud, { ...hit, time: hit.t }, ball);
    }
    if (bud.foe && window.BloomFoes && window.BloomFoes.guard(game, bud, { ...hit, time: hit.t }, ball)) return true; // a foe's guard (a crystal turning a seed of another color away) is no finale either
    if (bud.shield && hit.ny > .28) return true;
    if (!bud.shell) return false;
    return !window.BloomRush.shellOpen(bud, hit.nx, hit.ny, hit.t);
  }
  // Does this bloom end the wave? A boss blooms the rest of its wave (and calls off its reinforcements); anything
  // else must leave nothing open that is not already on its way to blooming.
  function endsWave(bud) {
    if (bud.boss) return true;
    if (game.drops && game.drops.length) return false;
    const queued = game.pending.length ? new Set(game.pending.map(item => item.id)) : null;
    return !game.buds.some(other => !other.bloomed && !other.gift && !other.inert && !(queued && queued.has(other.id) && oneHit(other)));
  }
  // The final flower's own motion (a boss sways 40 px/s or more), measured frame to frame in game time so the
  // prediction leads it; a jump (a boss climbing back up) counts as standing still. Until a new target has been
  // seen move once (a frame or two) there is no prediction, so a guess never starts a drumroll for a miss.
  const feelLead = { vx: 0, vy: 0 };
  let leadBud = null, leadX = 0, leadY = 0, leadT = 0, leadReady = false;
  function trackLead(bud) {
    const dt = game.time - leadT;
    if (bud !== leadBud || dt < 0 || dt > .25) { leadReady = false; leadBud = bud; leadX = bud.x; leadY = bud.y; leadT = game.time; return null; }
    if (dt > 1e-6) {
      const vx = (bud.x - leadX) / dt, vy = (bud.y - leadY) / dt, jump = Math.hypot(vx, vy) > 400;
      feelLead.vx = jump ? 0 : vx; feelLead.vy = jump ? 0 : vy; leadX = bud.x; leadY = bud.y; leadT = game.time; leadReady = true;
    }
    return leadReady ? feelLead : null;
  }
  // Up to five seeds in flight are checked a fifth of a second ahead, and only while a final flower is waiting.
  function finaleWatch() {
    if (!isRush() || isTutorial() || preview || game.over || !game.balls) return;
    const f = feelState(), final = finaleWave();
    if (final ? f.finaleWave === game.wave || f.impactWave === game.wave : f.dipWave === game.wave) return;
    const target = finaleTarget();
    if (!target) return;
    const lead = trackLead(target);
    if (!lead) return;
    for (let i = 0; i < Math.min(5, game.balls.length); i++) {
      const hit = Feel.predictHit(BloomEngine, game, game.balls[i], target, .2, lead);
      if (!hit || guardedHit(target, hit, game.balls[i])) continue;
      if (!final) { f.dipWave = game.wave; feel.request('dip', hit); return; }
      if (f.buildWave !== game.wave) { f.buildWave = game.wave; f.builds = 0; }
      if (f.builds >= 3) return;
      f.finaleWave = game.wave; f.sweeping = false;
      if (!feel.request('finale', hit)) return;
      f.armed = true; f.at = game.time; f.builds++;
      BloomSound.play('roll', { dur: .9 });
      if (typeof BloomSound.muffle === 'function') BloomSound.muffle(.75, .5);
      return;
    }
  }
  // Presentation that waits a beat in real time (so a hit-stop or the slow motion never stretches it), and is dropped
  // if the game changes first.
  const later = [];
  function after(seconds, fn) { later.push({ at: performance.now() / 1000 + seconds, game, fn }); }
  function runLater() {
    if (!later.length) return;
    const now = performance.now() / 1000;
    for (let i = later.length - 1; i >= 0; i--) {
      const item = later[i];
      if (item.game !== game) later.splice(i, 1);
      else if (now >= item.at) { later.splice(i, 1); item.fn(); }
    }
  }
  // The final flower blooms: a frozen blink, a warm light on the flower (never a white-out), a gold double ring and
  // the finale chord. The burst waits a beat, so the flower's own crack and unfurl are the first thing seen.
  function finaleImpact(event, bud) {
    const f = feelState(), r = bud.r || 13;
    f.impactWave = game.wave; f.impact = { x: bud.x, y: bud.y, type: bud.type, r }; f.armed = false;
    event.finale = true;
    BloomSound.play('finale', { x: bud.x, type: bud.type });
    haptic('surge');
    if (!save.settings.motion) return;
    // A predicted finale is already framed on the hit. One a chain or a cascade finished gets a short lean-in and
    // slow-down of its own about the bloom, so the end is never flat. The impact ends the slow-motion hold first;
    // its frozen blink is a priority stop, so the crack that left a boss on its last ring never cuts it short.
    feel.request('impact', feel.out.zoom > 1.001 ? null : { x: bud.x, y: bud.y, cold: true });
    jolt(.4, 0, 0);
    freeze = Math.max(freeze, hitStop.request(.09, performance.now() / 1000, true));
    // Glow motes left by the hits before this one would pile up white over the flower's face through the held frames.
    game.particles = game.particles.filter(p => !(p.kind === 'glow' && Math.hypot(p.x - bud.x, p.y - bud.y) < r * 1.3));
    game.particles.push({ x: bud.x, y: bud.y, vx: 0, vy: 0, rotation: 0, life: .6, maxLife: .6, kind: 'ring', color: '#ffd148', size: r * 1.2, grow: 170, gravity: 0, drag: 0 });
    after(.12, () => {
      // The warm light swells once the frozen blink is over, so the flower's squeezed face reads in the held frames.
      game.particles.push({ x: bud.x, y: bud.y, vx: 0, vy: 0, rotation: 0, life: .55, maxLife: .55, kind: 'light', color: '#ffd148', size: r * 2.2, grow: r * 3.2, gravity: 0, drag: 0 });
      // Tier 2 still gets 16 pieces (burst() scales by the tier, so ask for the count that lands there).
      burst(bud, (game.quality || 0) === 2 ? 16 / .35 : 26, game.particles, currentKeepsake(), false);
      game.particles.push({ x: bud.x, y: bud.y, vx: 0, vy: 0, rotation: 0, life: .9, maxLife: .9, kind: 'ring', color: '#ffd148', size: r * 1.2, grow: 280, gravity: 0, drag: 0 });
    });
  }
  // After the final impact the garden belongs to the finale: no score pops, stamps, praise or banners on top of it.
  const finaleHeld = () => Boolean(game.feel && game.feel.impactWave === game.wave && game.feel.impact) && isRush() && !isTutorial();
  function feelEvent(event) {
    const f = feelState(), type = event.type, bud = event.bud;
    if (type === 'bloom' && bud) {
      if (f.impactWave !== game.wave && finaleWave() && endsWave(bud)) { finaleImpact(event, bud); return; }
      if (bud.relay && !event.chain) jolt(0, .025);
    } else if (type === 'boss' || type === 'cleared' || type === 'won') {
      if (f.impactWave === game.wave && f.impact) event.finale = true;
      if (type === 'boss') f.bossName = event.name || (bud && bud.name) || '';
      if (type === 'won') f.wonReal = performance.now() / 1000;
      if (type === 'boss') { if (!event.finale && feel) feel.request('punch', bud); }
      else if (event.finale && (type === 'won' || !isDepth())) startSweep();
    } else if (type === 'puff') jolt(0, .04);
    // A guardian hit: a small shake (.12 trauma) on top of the same .05 s hit-stop it always had, no longer freeze.
    else if (type === 'crack' && bud && bud.boss) jolt(.12, .05);
    else if (type === 'superBloom') { if (feel) feel.request('punch'); }
    else if (type === 'trick') {
      if (event.kind === 'hat' || event.kind === 'slam') jolt(0, .04);
      if (event.kind === 'slam' && feel) feel.request('punch', Number.isFinite(event.x) ? event : null);
      // A close call saved at the line: a mint ring at the flower and a cool edge glow.
      if (event.kind === 'close' && save.settings.motion) {
        mintFlash = 1;
        if (Number.isFinite(event.x)) game.particles.push({ x: event.x, y: event.y, vx: 0, vy: 0, rotation: 0, life: .5, maxLife: .5, kind: 'ring', color: '#78f0c8', size: 10, grow: 46, gravity: 0, drag: 0 });
      }
    }
  }
  // After the final bloom a gold light runs out from the impact: each flower still in bloom flares in turn (the flower
  // art draws it from bud.flareAt), up to ten notes climb, blossoms fall, and a level gets its title ribbon. A won
  // level's light also brings back the flowers that faded during play, so the whole garden fills the celebration.
  // Praise goes where it hides the fewest flowers still to shoot: its usual place near the top, where each wave
  // lands, or a lower band ('Wave clear!' uses 290) while new flowers are still up there.
  function praiseY() {
    const open = game.buds.filter(bud => !bud.bloomed && !bud.gift && !bud.hidden && Math.abs(bud.x - 210) < 150);
    const covers = y => open.filter(bud => Math.abs(bud.y - y) < 46).length;
    return [92, 290, 200].reduce((best, y) => covers(y) < covers(best) ? y : best, 92);
  }
  function startSweep() {
    const f = feelState(), origin = f.impact;
    if (!origin || f.sweepWave === game.wave) return;
    f.sweepWave = game.wave;
    if (isDepth()) {
      game.floaters = game.floaters.filter(item => !['wave', 'mood', 'combo', 'bonus', 'title', 'trick', 'pop', 'life'].includes(item.kind));
      // The ribbon sits clear of the flower that ended the level and stays up until the result card comes. It takes the
      // far half of the board, at the first height that also leaves the petal and any rocks uncovered.
      const bossName = f.bossName && f.impactWave === game.wave ? f.bossName : '';
      const half = 33, reach = (origin.r || 12) * 1.3, far = origin.y < 260 ? 330 : 150;
      const free = y => Math.abs(y - origin.y) > half + reach
        && game.bumpers.every(b => Math.abs(y - b.y) > half + Math.abs(Math.sin(b.angle || 0)) * (b.length || 0) / 2 + 4);
      const y = (origin.y < 260 ? [330, 290, 412, 250] : [150, 90, 210]).find(free) ?? far;
      game.floaters.push({ kind: 'title', text: clearTitle(), label: bossName ? `${bossName} bloomed!` : game.plan.name,
        x: 210, y, life: 3.4, maxLife: 3.4 });
    }
    if (!save.settings.motion || !feel) return;
    const rush = !isDepth(), back = game.status === 'won';
    const list = game.buds.filter(bud => bud.bloomed && !bud.gift && (back || !spent(bud))).map(bud => ({ bud, d: Math.hypot(bud.x - origin.x, bud.y - origin.y) })).sort((a, b) => a.d - b.d);
    for (const item of list) {
      item.bud.flareAt = game.time + .08 + (rush ? Math.min(.6, item.d / 900) : item.d / 650);
      if (back) item.bud.backAt = item.bud.flareAt;
    }
    const n = Math.min(10, list.length);
    f.sounds = Array.from({ length: n }, (_, k) => list[Math.floor(k * list.length / n)].bud); f.sounded = 0; f.noteAt = -Infinity;
    f.sweep = list.map(item => item.bud);
    f.sweepEnd = (list.length ? list.at(-1).bud.flareAt : game.time) + .35;
    f.sweeping = true; f.waiting = game.status === 'won'; f.wonFor = 0;
    if ((game.quality || 0) >= 2) return;
    const colors = ['#ffd6e4', '#ffe9a8', '#e6dcff', '#cfeaff', '#ffd2bd', '#ffffff'];
    for (let i = 0; i < 40; i++) {
      const life = 2.3 + Math.random() * .7, spin = (Math.random() - .5) * 5;
      game.particles.push({ x: 30 + (i + Math.random()) / 40 * 360, y: -10 - Math.random() * 120, vx: (Math.random() - .5) * 40, vy: 120 + Math.random() * 90,
        life, maxLife: life, kind: 'blossom', color: colors[i % colors.length], size: 3.4 + Math.random() * 2.6, rotation: Math.random() * 6.28, spin, drag: .25, gravity: 50 });
    }
  }
  // A breach leaves wilted ghosts of the lost flowers on the line (drawn by art.js from game.wilts).
  function addWilts(event) {
    if (event.boss) return;
    const lost = Array.isArray(event.buds) && event.buds.length ? event.buds : [{ x: event.x, y: event.y, type: 'coral', r: 11 }];
    const now = game.time, wilts = (game.wilts || []).filter(w => now - w.at < 1.2);
    for (const bud of lost.slice(0, 8)) if (Number.isFinite(bud.x)) wilts.push({ x: bud.x, y: game.dangerY, type: bud.type || 'coral', r: bud.r || 11, at: now });
    game.wilts = wilts.slice(-8);
  }
  const livesNote = () => ({ kind: 'life', text: game.lives > 1 ? `${game.lives} lives left` : game.lives === 1 ? '1 life left' : 'Out of lives', x: 210, y: 380, life: 1.1, maxLife: 1.1 });
  // Called every frame with real time: the camera, the governor, the finale watch, the sweep's notes and the result wait.
  function feelStep(dt) {
    if (!game) return;
    const paused = holding();
    if (feelGame !== game) { feelGame = game; redFlash = 0; mintFlash = 0; aimTarget = null; if (feel) feel.reset(); }
    redFlash = Math.max(0, redFlash - dt / .35); mintFlash = Math.max(0, mintFlash - dt / .25);
    danger.redFlash = redFlash; danger.mintFlash = mintFlash; danger.lastLife = isRush() && game.lives === 1 && !game.over;
    if (!feel) return;
    feel.setMotion(save.settings.motion);
    if (paused) return;
    runLater();
    feel.step(dt);
    const f = game.feel, motion = save.settings.motion;
    if (motion) finaleWatch();
    if (f && f.armed && game.time - f.at > .6) {
      // The seed missed after all: the roll stops cleanly and a later shot may build again.
      f.armed = false; feel.request('release'); BloomSound.play('rollCut', {});
      if (f.impactWave !== game.wave) f.finaleWave = 0;
    }
    if (f && f.sweeping) {
      // Flowers the same distance out (a boss wave's formation is mirrored) flare together, but their notes still
      // climb one at a time, at least 60 ms apart, instead of landing as one chord.
      if (f.sounded < f.sounds.length && game.time >= f.sounds[f.sounded].flareAt && game.time >= f.noteAt + .06) {
        BloomSound.play('sweep', { i: f.sounded, n: f.sounds.length, type: f.sounds[f.sounded].type }); f.sounded++; f.noteAt = game.time;
      }
      if ((game.time >= f.sweepEnd && f.sounded >= f.sounds.length) || f.sweepWave !== game.wave) f.sweeping = false;
    }
    if (f && f.waiting && !resultShown) {
      f.wonFor += dt;
      if (!motion || f.wonFor > 4) { f.waiting = false; f.sweeping = false; resultAt = Math.min(resultAt, game.time + (motion ? 0 : .4)); }
      else if (!f.sweeping && !feel.out.busy) { f.waiting = false; resultAt = game.time + 1.25; }
    }
    // On the last life the heart beats while a flower hangs close over the line (a sound, so Animations off keeps it).
    if (danger.lastLife && game.started) {
      let low = -Infinity;
      for (const bud of game.buds) if (!bud.bloomed && !bud.gift && !bud.inert && !bud.hidden) low = Math.max(low, bud.y + (bud.r || 11));
      const now = performance.now() / 1000;
      if (low >= game.dangerY - 90 && now - beatAt >= .83) { beatAt = now; BloomSound.play('heartbeat', {}); }
    }
  }
  // The aim clicks like a dial, one notch every 2.5 degrees; locking onto a crowned flower, a boss or a gift clicks twice.
  function aimFeel() {
    const notch = Math.round(angle / (Math.PI / 72)), now = performance.now();
    if (notch !== aimNotch) {
      aimNotch = notch;
      if (now - aimTickAt >= 45) { aimTickAt = now; BloomSound.play('aimTick', { notch }); }
      if (notch % 2 === 0 && now - aimBuzzAt >= 90) { aimBuzzAt = now; haptic('tick'); }
    }
    aimLock();
  }
  function aimLock() {
    const target = (game.aim && game.aim.target) || null;
    if (target === aimTarget) return;
    aimTarget = target;
    if (target && (target.relay || target.boss || target.gift)) { BloomSound.play('aimLock', { type: target.type }); haptic('tick'); }
  }
  // The level campaign's new pieces (foes.js). Each foe event is `family:act`; its look lives in FOE_FX below, and a
  // pop, fizzle or guard without one gets a small shared effect. The first time a run shows a foe family, the hint line
  // says what it does once (the wave's own hint may already have), so even a checkpoint start teaches it before it
  // costs a seed.
  const FOE_FX = Object.create(null), FOE_COLORS = { coral: '#ff5d94', gold: '#ffd148', lilac: '#a47dff', sky: '#45adff', poppy: '#ff7433' };
  // Who's who records first contact (save.met) at the same moments: a level or wave starting (a guardian's wave is its
  // intro), a drop, a foe arriving and a gift bubble floating in. Whatever is on the board then counts as met: hidden
  // pieces wait until they show (a guardian counts with its fight). Only the levels record it: Meadow Rush, the
  // tutorial and previews record nothing. A run's end also counts what its progress shows, as the next load would.
  function meet(ids) {
    if (!isDepth() || isTutorial() || preview) return;
    let added = false;
    for (const id of ids) if (GUIDE_IDS.has(id) && !save.met.includes(id)) { save.met.push(id); added = true; }
    if (!added) return;
    save.met = GUIDE.filter(entry => save.met.includes(entry.id)).map(entry => entry.id);
    persist();
  }
  function meetBoard() {
    if (!isDepth() || isTutorial() || preview) return;
    const found = new Set(), family = window.BloomFoes ? BloomFoes.familyOf : null;
    for (const bud of game.buds) {
      if (bud.bloomed) continue;
      // A guardian is met with its fight, whatever shape it opens in: Crystal Heart hides her own bud and comes on as
      // three hearts (boss parts), and Rootknot burrows. Any piece of the fight carries its kind.
      if (bud.bossKind) { found.add(`boss-${bud.bossKind}`); continue; }
      if (bud.hidden || bud.visible === false || bud.bossPart || bud.boss) continue;
      if (bud.gift) { found.add('gift'); continue; }
      if (bud.foe) { if (family) found.add(family(bud.foe)); continue; }
      if (bud.puff) found.add('puffcap');
      if (bud.geode || bud.gem) found.add('geode');
      if (bud.shell) found.add('shell');
      if (bud.shield) found.add('cup');
      if (bud.briar) found.add('briar');
      if (bud.relay) found.add('crown');
      if ((Number(bud.maxHp) || 1) > 1 && !bud.geode) found.add('rings');
    }
    if (game.bumpers.some(bumper => bumper.kind === 'rock' && !bumper.kitDrawn && !bumper.bossWall && !bumper.bossMirror)) found.add('rock');
    if (game.currents && game.currents.length) found.add('current');
    if (game.gates && game.gates.length) found.add('tunnel');
    meet(found);
  }
  function meetFoes(shown = '') {
    meetBoard();
    if (!game.foeWave || !game.foeHint) return;
    const seen = game.foesSeen || (game.foesSeen = new Set());
    if (shown) seen.add(shown);
    for (const bud of game.buds) {
      if (!bud.foe || bud.bloomed || bud.hidden) continue;
      // A family's hint (a molehill's is the mole's) is said once a run.
      const hint = game.foeHint(bud.foe);
      if (!hint || seen.has(hint)) continue;
      // The level view hides #game-hint (styles.css keeps the bottom edge for the pod), so the hint is a toast.
      seen.add(hint); popup(hint); return hint;
    }
    return '';
  }
  // Small shared pieces for the effects: a ring, a few motes of dust, a quick sparkle.
  // Rings for the long-chain milestones (75, 100, 125): step 1, 2 or 3, each one wider and longer-lived.
  const MILESTONE_RINGS = ['#ffd65a', '#ff8fb8', '#b49cff'];
  function milestoneRings(bud, step) {
    const x = bud && Number.isFinite(bud.x) ? bud.x : 210, y = bud && Number.isFinite(bud.y) ? bud.y : 240;
    for (let i = 0; i < step + 1; i++) foeRing(x, y, i ? MILESTONE_RINGS[(step + i - 1) % 3] : '#fff7be', 12 + i * 6, 46 + step * 28 + i * 18, .5 + step * .1 + i * .08);
  }
  function foeRing(x, y, color, size = 10, grow = 24, life = .4) {
    if (save.settings.motion) game.particles.push({ x, y, vx: 0, vy: 0, life, maxLife: life, kind: 'ring', color, size, grow, gravity: 0, drag: 0 });
  }
  function foeDust(x, y, count = 4, color = '#d8c9a8', spread = 50) {
    if (!save.settings.motion) return;
    count = Math.max(1, Math.round(count * [1, .6, .35][game?.quality || 0]));
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2, v = spread * (.4 + Math.random() * .6), life = .3 + Math.random() * .25;
      game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 12, life, maxLife: life, kind: 'pollen', color, size: 1.4 + Math.random() * 1.6, gravity: -8, drag: 3 });
    }
  }
  function foeEvent(event) {
    const kind = String(event.kind || ''), at = kind.indexOf(':'), name = kind.slice(0, at), act = kind.slice(at + 1);
    if (act === 'spawn' || act === 'land') meetFoes();
    const fx = FOE_FX[name] && FOE_FX[name][act];
    if (fx) { fx(event); return; }
    const bud = event.bud || {}, spot = { x: event.x ?? bud.x ?? 210, y: event.y ?? bud.y ?? 200, type: bud.type || 'lilac', r: bud.r || 10 };
    if (act === 'pop') { burst(spot, 12, game.particles, currentKeepsake(), false); foeRing(spot.x, spot.y, FOE_COLORS[spot.type] || FOE_COLORS.lilac, spot.r, 26, .4); haptic('tick'); }
    else if (act === 'fizzle') foeDust(spot.x, spot.y, 5, '#ffffff', 30);
    else if (act === 'guard') { foeRing(spot.x, spot.y, FOE_COLORS[event.color || spot.type] || '#ffffff', 6, 14, .3); haptic('tick'); }
  }
  // -----------------------------------------------------------------------------------------------------------------
  // The foe effects. Each lives in its own block: FOE_FX.<family> = { <act>(event) { ... } }.
  // -----------------------------------------------------------------------------------------------------------------

  // ── Rolypoly (Level 2, `rolypoly`) ──
  // A puff as it curls, dust where it bumps, a lilac squash ring on every pin, and a cheer when it takes all four.
  FOE_FX.rolypoly = {
    curl(e) { foeRing(e.x, e.y, '#b9a8d6', 8, 12, .25); haptic('tick'); },
    roll(e) { foeDust(e.x - (e.dx || 0) * 10, e.y - (e.dy || 0) * 10, 4); },
    bump(e) { foeDust(e.x - (e.nx || 0) * 12, e.y - (e.ny || 0) * 12, 3); },
    bowl(e) {
      foeRing(e.x, e.y, '#a47dff', 9, 20 + 4 * (e.k || 1), .35); foeDust(e.x, e.y, 3, '#e4dcf2', 70); haptic('tick');
      if (e.k >= 4 && save.settings.motion) game.floaters.push({ kind: 'trick', trick: 'strike', text: 'Strike!', label: '', x: clamp(e.x, 60, 360), y: Math.max(40, e.y - 34), life: 1, maxLife: 1 });
    },
    end(e) { foeRing(e.x, e.y, '#ffffff', 10, 16, .3); }
  };

  // ── Peekaboo Mole (Level 2, `mole`) ──
  // Crumbs of dirt jump off the rumbling hill with each thump, a spray of dirt and a small coral ring when he pops out,
  // a little puff as he ducks, and for a bonk a beat of hit-stop, a shake and the "Bonk!" stamp above his hill (the art
  // squashes him and circles three stars round his head). A seed bouncing off a hill kicks up dirt.
  const MOLE_DIRT = ['#b9875a', '#9a6a43', '#d2a676'];
  function moleDirt(x, y, count, speed) {
    if (!save.settings.motion) return;
    count = Math.max(1, Math.round(count * [1, .6, .35][game?.quality || 0]));
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - .5) * 1.9, v = speed * (.55 + Math.random() * .45), life = .38 + Math.random() * .22;
      game.particles.push({ x: x + (Math.random() - .5) * 10, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, maxLife: life, kind: 'crumb',
        color: MOLE_DIRT[i % MOLE_DIRT.length], size: 1.5 + Math.random() * 1.2, rotation: a, spin: (Math.random() - .5) * 12, gravity: 300, drag: 1.2 });
    }
  }
  FOE_FX.mole = {
    rumble(e) { moleDirt(e.x, e.y - 12, 2, 55); },
    // His events are at his center, 13 px above his hill and 6.5 px above the hole he peeks from.
    pop(e) { moleDirt(e.x, e.y + 3, 6, 95); foeRing(e.x, e.y + 1, FOE_COLORS.coral, 7, 10, .25); haptic('tick'); },
    duck(e) { moleDirt(e.x, e.y + 5, 2, 40); },
    bonk(e) {
      jolt(.12, .06); haptic('warn');
      // His bloom's glow mote would wash out his dazed face through the hit-stop; the art's stars and squash are the show.
      game.particles = game.particles.filter(p => !(p.kind === 'glow' && Math.hypot(p.x - e.x, p.y - e.y) < 16));
      game.floaters.push({ kind: 'trick', trick: 'bonk', text: 'Bonk!', label: '', x: clamp(e.x, 60, 360), y: Math.max(40, e.y - 45), life: 1, maxLife: 1 });
    }
  };
  FOE_FX.molehill = {
    guard(e) { moleDirt(e.x, e.y, 3, 50); foeRing(e.x, e.y, '#b9875a', 5, 12, .25); haptic('tick'); }
  };

  // ── Fibcap (Level 3, `fibcap`) ──
  // The sneeze itself (wind-up, CHOO, gust ring, confetti, wind streaks, "Achoo!") is drawn by foe-art.js from the
  // sneeze's own record, so it waits through a Lullaby with the push. Here: a nudge when the seed lands on the fibcap,
  // and a shake and a buzz on the CHOO (the gust event). A quiet pop is a harmless puff of lilac and white, not a bloom.
  // The fibcap look keeps drawing after the last fibcap is gone (game.foeLooks), so its sneeze always finishes.
  FOE_FX.fibcap = {
    sneeze(e) {
      const looks = game.foeLooks || (game.foeLooks = []);
      if (!looks.includes('fibcap')) looks.push('fibcap');
      haptic('tick');
    },
    gust(e) { jolt(.12, 0, 0); haptic('warn'); },
    pop(e) { foeDust(e.x, e.y, 6, '#b58be0', 46); foeDust(e.x, e.y, 3, '#fff7ff', 30); foeRing(e.x, e.y, '#d6bdf3', 8, 16, .3); }
  };

  // ── Drippy Inkcap (Level 3, `inkcap`) ──
  // A drip teaches the inkcap the first time one is seen (Mother Morel's ink rain included) with a tiny ink ring where
  // the drop lets go. A gulp is a cartoon slurp: a pale ring sucks in to the drop, then foe-art.js splats a six-lobed blot
  // there (game.inkBlots). A drop a power pops bursts into a few specks of ink.
  FOE_FX.inkcap = {
    drip(e) { meetFoes(); foeRing(e.x, e.y - 2, '#5b4a73', 3, 7, .22); },
    gulp(e) {
      const blots = (game.inkBlots || []).filter(blot => game.time - blot.at < .6);
      blots.push({ x: e.x, y: e.y, at: game.time, turn: (e.x * 7 + e.y * 3) % 6.283 });
      game.inkBlots = blots;
      const looks = game.foeLooks || (game.foeLooks = []);
      if (!looks.includes('inkdrop')) looks.push('inkdrop');
      foeRing(e.x, e.y, '#e9dcff', 14, -12, .14); haptic('tick');
    }
  };
  FOE_FX.inkdrop = {
    pop(e) { foeRing(e.x, e.y, '#2f2a6b', 5, 16, .3); foeDust(e.x, e.y, 5, '#2f2a6b', 60); },
    fizzle(e) { foeRing(e.x, e.y, '#5b4a73', 4, 9, .25); }
  };

  // ── Chroma Crystal (Level 4, `chroma`) ──
  // A seed of the wrong color: three rings of the crystal's own color ripple out and it shivers (the art reads
  // bud.refusedAt, a presentation stamp), a little tick. The right color: a beat of hit-stop, a spray of glass sparks
  // in its color and "Perfect match!" stamped over it (the art cracks it open and flings its shards).
  // A stamp over the action ("Perfect match!", "Catch!"), also read out for screen readers.
  function l4Stamp(x, y, text, trick, label = '', life = 1.1) {
    game.floaters.push({ kind: 'trick', trick, text, label, x: clamp(x, 60, 360), y: clamp(y - 38, 40, 420), life, maxLife: life });
    say(text);
  }
  FOE_FX.chroma = {
    guard(e) {
      const bud = e.bud || e, color = FOE_COLORS[e.color || bud.type] || '#ffffff';
      if (e.bud) e.bud.refusedAt = game.time;
      for (let k = 0; k < 3; k++) foeRing(bud.x, bud.y, color, 12, 18 - 2 * k, .35 - .07 * k);
      haptic('tick');
    },
    match(e) {
      const type = e.color || e.bud && e.bud.type, color = FOE_COLORS[type] || FOE_COLORS.sky, light = { gold: '#fff3a8', coral: '#ffc2d4', lilac: '#e2d3ff', sky: '#c6e9ff', poppy: '#ffd0a8' }[type] || '#ffffff';
      jolt(.12, .07, .14); haptic('tick');
      if (save.settings.motion) {
        foeRing(e.x, e.y, color, 10, 34, .45); foeRing(e.x, e.y, '#ffffff', 8, 22, .3);
        const n = Math.max(4, Math.round(10 * [1, .6, .35][game.quality || 0]));
        for (let i = 0; i < n; i++) {
          const a = i / n * Math.PI * 2 + .3, v = 90 + (i % 3) * 30, life = .45 + (i % 2) * .15;
          game.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life, maxLife: life, kind: i % 2 ? 'spark' : 'star', color: i % 2 ? light : color, size: 2.6, rotation: a, spin: 3, drag: 2.4, gravity: 40, phase: i });
        }
      }
      l4Stamp(e.x, e.y, 'Perfect match!', 'slam');
    }
  };

  // ── Echo Bat (Level 4, `bat`) ──
  // It wakes with a soft pulse, puffs a little dust as it launches, and a startled bat bursts off its perch in a puff
  // of lilac fluff. An aimed catch mid-air: hit-stop, a ring of gold stars and "Catch!" with the bonus on its tag.
  FOE_FX.bat = {
    ping(e) { foeRing(e.x, e.y - 3, '#c9b8ee', 9, 12, .3); },
    swoop(e) { foeDust(e.x, e.y + 8, 3, '#e6f7ff', 40); },
    startle(e) { foeDust(e.x, e.y, 6, '#c9b8ee', 70); foeRing(e.x, e.y, '#8f7ac2', 10, 16, .25); haptic('tick'); },
    catch(e) {
      jolt(.16, .08, .16); haptic('surge');
      if (save.settings.motion) {
        foeRing(e.x, e.y, '#ffd148', 11, 36, .45); foeRing(e.x, e.y, '#ffffff', 9, 24, .3);
        const n = Math.max(3, Math.round(7 * [1, .6, .35][game.quality || 0]));
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + (i - (n - 1) / 2) * .55, v = 110 + (i % 2) * 40;
          game.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: .7, maxLife: .7, kind: 'star', color: i % 2 ? '#fff7be' : '#ffd148', size: 3, rotation: a, spin: 4, drag: 2, gravity: 60, phase: i });
        }
      }
      l4Stamp(e.x, e.y, 'Catch!', 'rebound', e.bonus ? `+${e.bonus}` : '');
    }
  };

  // ── Moon Jelly (Level 5, `jelly`) ──
  // Bubbles as one leaves its vent; a slick little splash when a seed slides off a thrusting jelly; and when one
  // bursts at the top of the lake, a ring, a few stars and a slow shower of soft gold and moon-blue light drifting down
  // over the glowdrops it left.
  // Motes of soft light that start on a small ring (so they never pile into one white blot) and drift out and down.
  function foeGlow(x, y, count, colors, { spread = 30, fall = 30, life = 1.1, size = 2.2, ring = 10 } = {}) {
    if (!save.settings.motion) return;
    count = Math.max(2, Math.round(count * [1, .6, .35][game?.quality || 0]));
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + Math.random() * .5, v = spread * (.5 + Math.random() * .5), l = life * (.7 + Math.random() * .5);
      game.particles.push({ x: x + Math.cos(a) * ring, y: y + Math.sin(a) * ring * .7, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .5 + fall * (.4 + Math.random() * .6), life: l, maxLife: l, kind: 'glow',
        color: colors[i % colors.length], size: size * (.75 + Math.random() * .5), gravity: 18, drag: 1.1 });
    }
  }
  FOE_FX.jelly = {
    spawn(e) {
      foeRing(e.x, e.y, '#8ed2ff', 8, 18, .45);
      if (save.settings.motion) for (let i = 0; i < 4; i++) {
        const life = .5 + i * .08;
        game.particles.push({ x: e.x + (i - 1.5) * 5, y: e.y - 4, vx: (i - 1.5) * 6, vy: -46 - i * 9, life, maxLife: life, kind: 'pollen', color: '#bfe8ff', size: 1.4 + (i % 2) * .6, gravity: -10, drag: 2 });
      }
    },
    guard(e) {
      const bud = e.bud || e;
      foeRing(bud.x, bud.y, '#bfe8ff', 7, 12, .28); foeDust(e.x, e.y, 3, '#e6f6ff', 55); haptic('tick');
    },
    burst(e) {
      foeRing(e.x, e.y, '#8ed2ff', 10, 30, .5); foeRing(e.x, e.y, '#fff4aa', 6, 18, .35);
      if (save.settings.motion) for (let i = 0; i < 6; i++) {
        const a = i / 6 * Math.PI * 2 + .3, life = .55 + (i % 3) * .1;
        game.particles.push({ x: e.x + Math.cos(a) * 6, y: e.y + Math.sin(a) * 6, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70 - 10, life, maxLife: life, kind: 'star', color: i % 2 ? '#fff4aa' : '#ffffff', size: 2.4, rotation: a, spin: 0, gravity: 30, drag: 2.4, phase: i });
      }
      foeGlow(e.x, e.y, 12, ['#ffd65a', '#bfe8ff', '#fff4aa'], { spread: 70, fall: 30, life: 1.4, ring: 12 });
    }
  };

  // ── Glowworm (Level 5, `glowworm`) ──
  // A head hit freezes for a blink and rings out gold as the light runs down the body (the art pops a little glow on
  // each bead as it blooms, in time with the chime); the whole worm at once is "All aglow!". A snapped body flicks
  // teal dust and the new head lights up. A guardian's worm arrives with a ring of light.
  FOE_FX.glowworm = {
    ripple(e) {
      jolt(.08, .06, .16); haptic('surge');
      foeRing(e.x, e.y, '#ffd65a', 10, 28, .45); foeGlow(e.x, e.y, 6, ['#ffd65a', '#fff4aa'], { spread: 40, fall: 6, life: .8 });
      if (Number(e.n) >= 4 && save.settings.motion) game.floaters.push({ kind: 'trick', trick: 'glow', text: 'All aglow!', label: '', x: clamp(e.x, 70, 350), y: Math.max(44, e.y - 64), life: 1, maxLife: 1 });
    },
    split(e) {
      foeRing(e.x, e.y, '#6fd3c4', 7, 16, .3); foeDust(e.x, e.y, 4, '#b9fff0', 45); haptic('tick');
      const head = e.head; if (head) foeRing(head.x, head.y, '#ffd65a', 6, 14, .35);
    },
    spawn(e) { const bud = e.bud || e; foeRing(bud.x, bud.y, '#ffd65a', 9, 24, .5); foeGlow(bud.x, bud.y, 6, ['#ffd65a', '#6fd3c4'], { spread: 30, fall: 4, life: .8 }); },
    puff(e) { foeDust(e.x, e.y, 4, '#b9fff0', 35); }
  };

  // ── Amberkeeper (Level 6, `amberkeeper`) ──
  // Honey motes gather at his tail and a gold ring blooms round each bud he threads; the seal pops an amber ring inside
  // a white one with a tiny settle; a seed clinks off a bead with a pale tick; a flinch shakes loose a puff and "Eep!".
  // Breaking him throws amber shards and, when he held any bud, "Freed!" with a beat of hit-stop (each bead shatters with
  // its own shards). A power's crack throws shards with a white ring; a melt drips honey; an egg hatches in eggshell.
  const AMBER_FX = { gold: '#ffc23d', pale: '#fff3c4', shard: ['#ffb21e', '#ffd36b', '#e08a12'] };
  function amberShards(x, y, count, speed) {
    if (!save.settings.motion) return;
    count = Math.max(1, Math.round(count * [1, .6, .35][game?.quality || 0]));
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + Math.random() * .6, v = speed * (.55 + Math.random() * .45), life = .45 + Math.random() * .2;
      game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30, life, maxLife: life, kind: 'crumb', color: AMBER_FX.shard[i % 3],
        size: 1.6 + Math.random() * 1.4, rotation: a, spin: (Math.random() - .5) * 14, gravity: 260, drag: 1.4 });
    }
  }
  FOE_FX.amberkeeper = {
    tell(e) { for (const t of e.targets || []) foeRing(t.x, t.y, AMBER_FX.gold, t.r + 2, 10, .45); foeDust(e.x, e.y - 8, 4, AMBER_FX.pale, 30); haptic('tick'); },
    seal(e) { for (const b of e.beads || []) { foeRing(b.x, b.y, AMBER_FX.gold, b.r, 16, .35); foeRing(b.x, b.y, '#ffffff', b.r * .6, 10, .25); } jolt(.05); haptic('tick'); },
    flinch(e) { foeRing(e.x, e.y, '#ffffff', 8, 16, .25); foeDust(e.x, e.y, 4, AMBER_FX.pale, 40); bossCallout(e.x, e.y, 'Eep!', .7); haptic('tick'); },
    break(e) {
      amberShards(e.x, e.y, 8, 90); foeRing(e.x, e.y, AMBER_FX.gold, 10, 30, .4);
      if (e.freed > 0) { foeRing(e.x, e.y, '#fff7be', 14, 46, .5); bossCallout(e.x, e.y, 'Freed!', 1); jolt(.12, .05, .15); haptic('surge'); } else { jolt(.06); haptic('tick'); }
    },
    // meetFoes (app.js:1694) teaches his hint here too, for a run that starts at the W10 checkpoint and never met him.
    hatch(e) { meetFoes(); amberShards(e.x, e.y, 10, 110); foeRing(e.x, e.y, AMBER_FX.gold, 8, 26, .4); foeDust(e.x, e.y + 6, 4, '#d8c9a8', 40); haptic('warn'); }
  };
  // A seed caught inside a bead as it seals can rattle (several clinks in two ticks, 6 Risk 4): one ring and one tick a .1 s.
  let amberClinkAt = -1;
  FOE_FX.amber = {
    clink(e) { if (game.time - amberClinkAt < .1 && game.time >= amberClinkAt) return; amberClinkAt = game.time; foeRing(e.x, e.y, AMBER_FX.pale, 6, 12, .2); haptic('tick'); },
    crack(e) { amberShards(e.x, e.y, 8, 80); foeRing(e.x, e.y, '#ffffff', 8, 20, .3); jolt(.06, .03, .08); haptic('tick'); },
    shatter(e) { amberShards(e.x, e.y, 6, 70); foeRing(e.x, e.y, AMBER_FX.gold, 8, 18, .3); },
    melt(e) { foeDust(e.x, e.y + 6, 4, '#ffcf6b', 24); }
  };

  // ── Whizzbang (Level 7, `whizzbang`) ──
  // A spark and a tick as the fuse catches; a puff of smoke and a ring at the launch; a poppy ring on every flower it
  // pins; a gold ring through a tunnel; and the bang: a burst of poppy and gold, two rings, a beat of hit-stop, and
  // "Whoosh-bang!" when it takes four or more.
  FOE_FX.whizzbang = {
    light(e) { foeRing(e.x, e.y - 14, '#ffd148', 3, 10, .25); foeDust(e.x, e.y - 14, 3, '#fff2b1', 30); haptic('tick'); },
    launch(e) { foeDust(e.x, e.y + 12, 6, '#ffc27a', 70); foeRing(e.x, e.y + 10, '#fff6ce', 8, 22, .3); jolt(.04); },
    pin(e) { foeRing(e.x, e.y, '#ff7433', 5, 14, .22); },
    tunnel(e) { foeRing(e.x, e.y, '#ffd148', 8, 20, .3); },
    bang(e) {
      burst({ x: e.x, y: e.y, type: 'poppy', r: 16 }, 18, game.particles, currentKeepsake(), false);
      burst({ x: e.x, y: e.y, type: 'gold', r: 12 }, 12, game.particles, currentKeepsake(), false);
      foeRing(e.x, e.y, '#ffd148', 12, 40, .45); foeRing(e.x, e.y, '#ffffff', 8, 26, .3); jolt(.12, .05, .15); haptic('surge');
      // Rockets bang high, so a bang near the top puts its word under the burst, clear of the wave banner.
      if ((e.n || 0) >= 4 && save.settings.motion) game.floaters.push({ kind: 'trick', trick: 'whizz', text: 'Whoosh-bang!', label: '', x: clamp(e.x, 60, 360), y: e.y < 110 ? e.y + 44 : e.y - 30, life: 1, maxLife: 1 });
    }
  };

  // ── Lodestone (Level 8, `lodestone`) ──
  // A seed taken by the field gets a faint sky ring where it bends; the moss throws green tufts, the iron a few gold
  // sparks off a grey clink ring; the open is a burst with a hit-stop beat, each tugged gem streaking in along a line
  // of sparks, and "Magnet curl!" or "Magnet!" stamped over it.
  const LODE_FX = { sky: '#45adff', pale: '#c6e9ff', moss: '#8fc46a', tuft: '#c9f0a8', iron: '#7c8696', spark: '#ffd148' };
  function lodeStreak(from, to, color) {
    if (!save.settings.motion) return;
    const n = Math.max(2, Math.round(5 * [1, .6, .35][game.quality || 0]));
    for (let i = 0; i < n; i++) {
      const k = i / n, life = .22 + .04 * i;
      game.particles.push({ x: from.x + (to.x - from.x) * k * .3, y: from.y + (to.y - from.y) * k * .3, vx: (to.x - from.x) / life, vy: (to.y - from.y) / life, life, maxLife: life, kind: 'spark', color, size: 2.2, rotation: 0, spin: 0, gravity: 0, drag: 0 });
    }
  }
  FOE_FX.lodestone = {
    pull(e) { foeRing(e.x, e.y, LODE_FX.pale, 3, 9, .22); },
    moss(e) { foeDust(e.x, e.y, 5, LODE_FX.moss, 45); foeRing(e.x, e.y, LODE_FX.tuft, 5, 14, .25); if (e.curl) foeRing(e.x, e.y, LODE_FX.sky, 7, 20, .3); haptic('tick'); },
    guard(e) { foeRing(e.x, e.y, LODE_FX.iron, 4, 12, .22); foeDust(e.x, e.y, 3, LODE_FX.spark, 40); haptic('tick'); },
    open(e) {
      burst({ x: e.x, y: e.y, type: 'sky', r: 14 }, 14, game.particles, currentKeepsake(), false);
      foeRing(e.x, e.y, LODE_FX.sky, 10, 34, .4); foeRing(e.x, e.y, '#ffffff', 8, 22, .3); jolt(.1, .04, .12); haptic('tick');
      for (const g of e.gems || []) lodeStreak(g, e, LODE_FX.pale);
      const n = (e.gems || []).length;
      if (!(e.curl || n >= 2)) return;
      // The sky stamp's arch reads as a horseshoe magnet here (drawn like the Chroma stamp, l4Stamp).
      l4Stamp(e.x, e.y, e.curl ? 'Magnet curl!' : 'Magnet!', 'tunnel', n >= 2 ? `+${n} gems` : '');
    }
  };

  // ── Sweetheart Roses (Level 9, `sweetheart`) ──
  // A blush puffs a pink ring round its sweetheart (hit that one next) and a few pink motes off the shy one; a pout
  // sighs out a little grey puff. A kiss bursts coral petals between the two in a pink-and-white ring, with a beat of
  // hit-stop and "Sweethearts!" (or "Cupid shot!" with a gold ring for one seed that did both) over the pair.
  const SWEET_TOP = 70; // a callout centred above this would sit under the health vine and name across the top
  FOE_FX.sweetheart = {
    blush(e) { foeRing(e.mx, e.my, '#ff6f9e', 12, 18, .35); foeDust(e.x, e.y, 3, '#ffc1d6', 24); haptic('tick'); },
    pout(e) { foeDust(e.x, e.y - 12, 3, '#d9d2dc', 16); },
    kiss(e) {
      burst({ x: e.x, y: e.y, type: 'coral', r: 14 }, e.cupid ? 22 : 16, game.particles, currentKeepsake(), false);
      foeRing(e.x, e.y, '#ff6f9e', 10, 36, .45); foeRing(e.x, e.y, '#ffffff', 6, 22, .3); if (e.cupid) foeRing(e.x, e.y, '#ffd148', 8, 48, .5);
      jolt(e.cupid ? .14 : .1, .04, .15); haptic('surge');
      // A pair near the top (Thornmother's, at y 70) gets its callout below it, clear of the guardian's health vine.
      game.floaters.push({ kind: 'trick', trick: 'sweet', text: e.cupid ? 'Cupid shot!' : 'Sweethearts!', label: e.gain ? `+${e.gain}` : '', x: clamp(e.x, 60, 360), y: e.y - 34 < SWEET_TOP ? e.y + 40 : e.y - 34, life: 1.1, maxLife: 1.1 });
    }
  };

  // ── Wishing Stars (Level 10, `wishstar`) ──
  // Each note: a gold ring on the star and a sparkle drawn along the line from the star before it. The wish: a beat of
  // hit-stop, the "Wish!" stamp, a ring of white and gold, and motes along the shooting star's hops. A star out of turn
  // gets a small white ring and the hint naming the star that is next.
  const WISH_GOLD = ['#ffd65a', '#fff4aa', '#ffffff'];
  FOE_FX.wishstar = {
    ring(e) {
      // The fourth bell of an unbroken chord is the wish (same tick): its surge is the one buzz.
      foeRing(e.x, e.y, '#ffd65a', 8, 18 + 3 * (e.pip || 1), .4); if (!(e.pip === 4 && e.rings === 4)) haptic('tick');
      if (e.fromX != null && save.settings.motion) for (let k = 1; k <= 3; k++) foeGlow(e.fromX + (e.x - e.fromX) * k / 4, e.fromY + (e.y - e.fromY) * k / 4, 1, WISH_GOLD, { spread: 8, fall: 4, life: .5 });
    },
    wish(e) {
      jolt(.12, .07, .2); haptic('surge'); foeRing(e.x, e.y, '#ffffff', 10, 34, .5); foeRing(e.x, e.y, '#ffd65a', 8, 24, .4);
      for (const p of e.path || []) foeGlow(p.x, p.y, 3, WISH_GOLD, { spread: 20, fall: 6, life: .6 });
      if (e.bud) { e.bud.wishPath = e.path || []; e.bud.wishAt = game.time; } // art only: the shooting star's streak (foe-art.js); the rules never read it
      // The star medallion (art.js STAMPS.slam) under the word, with Animations off too (drawn still): it is the wish's reward.
      game.floaters.push({ kind: 'trick', trick: 'slam', text: 'Wish!', label: '', x: clamp(e.x, 70, 350), y: Math.max(44, e.y - 54), life: 1.1, maxLife: 1.1 });
    },
    guard(e) {
      foeRing(e.x, e.y, '#ffffff', 6, 14, .3); haptic('tick');
      if (e.bud) e.bud.nopeAt = game.time; // art only: the star's "not yet" shake (foe-art.js); the rules never read it
      // The star to name is worked out again when the tip shows (it may have bloomed while the tip waited).
      const next = () => { const star = game.buds.filter(b => b.foe === 'wishstar' && b.wish === e.bud?.wish && !b.bloomed && (!e.bud || b.pip < e.bud.pip)).sort((a, b) => a.pip - b.pip)[0]; return star ? `Star ${star.pip} first!` : ''; };
      const now = next(); if (now) levelTip(now, { again: 8, key: 'wishstar', due: next });
    }
  };

  // -----------------------------------------------------------------------------------------------------------------
  // The guardians' moves. A `bossAbility` event (move, act) gets BOSS_FX.<kind>['move:act'] or BOSS_FX.<kind>[act]; a mood
  // change gets the shared Phase Bloom below. Each kit's effects live in its own block.
  // -----------------------------------------------------------------------------------------------------------------
  const BOSS_FX = Object.create(null);
  // A short word over the action ("Shut!", "Snap!"), drawn like a trick callout.
  function bossCallout(x, y, text, life = 1) {
    if (!text) return;
    // The floor of 70 keeps the word below the guardian's name and health vine, which are drawn over it (as L9's SWEET_TOP).
    game.floaters.push({ kind: 'trick', trick: 'boss', text, label: '', x: clamp(x ?? 210, 60, 360), y: clamp((y ?? 200) - 34, 70, 420), life, maxLife: life });
  }
  function bossFx(event) {
    const fx = BOSS_FX[event.kind], own = fx && (fx[`${event.move}:${event.act}`] || fx[event.act]);
    if (own) own(event);
  }
  // Phase Bloom: a beat of hit-stop, a ring of the guardian's petals, its new mood called out, and the vine's knot opening.
  function phaseBloom(event) {
    const boss = game.bossState && game.bossState.boss, x = event.x ?? boss?.x ?? 210, y = event.y ?? boss?.y ?? 160, type = boss?.type || 'gold';
    jolt(.18, .09, .25); haptic('surge');
    if (save.settings.motion) {
      const r = (boss?.r || 26) + 10, color = FOE_COLORS[type] || FOE_COLORS.gold;
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        game.particles.push({ x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: Math.cos(a) * 70, vy: Math.sin(a) * 70 - 20, life: .9, maxLife: .9, kind: 'petal', color, size: 4.5, rotation: a, spin: i % 2 ? 4 : -4, drag: 1.4, gravity: 40, flutter: 20, phase: i });
      }
      foeRing(x, y, color, r * .7, 46, .5); foeRing(x, y, '#fff7be', r * .5, 30, .35);
    }
    game.floaters = game.floaters.filter(f => f.kind !== 'trick');
    // The new mood gets a ribbon in the guardian's colours with its emblem; if a title is up, the old small callout.
    const text = event.mood ? event.name ? `${event.name} is ${event.mood}!` : `${event.mood}!` : '';
    if (text && !headline({ kind: 'mood', text, bossKind: event.kind || game.bossState?.kind || '', x: 210, y: moodY(y, boss?.r), life: 1.9, maxLife: 1.9 })) bossCallout(x, y - 20, `${event.mood}!`, 1.3);
    const vine = game.stage && game.stage.vine;
    if (vine) { vine.knotAt = vine.knotAt || []; vine.knotAt[(event.stage || 1) - 1] = game.time; }
    // A kit that changes what reaches its guardian (Ember Rose's tunnels and rings) says so as the new mood starts: one
    // announcement carries both, and the rule pops up (bossHint is the hint the fight started with, set in startLevel and
    // on each wave).
    const rule = game.waveHint && game.waveHint !== game.bossHint ? game.waveHint : '';
    if (event.name && event.mood) say(`${event.name} is ${event.mood.toLowerCase()}!${rule ? ` ${rule}` : ''}`);
    if (rule) { game.bossHint = rule; levelTip(rule, { again: Infinity, speak: !(event.name && event.mood) }); }
  }
  // The mood ribbon sits below the guardian, at the height that hides the fewest flowers still to shoot and the petal.
  function moodY(bossY, r) {
    const top = (Number(bossY) || 120) + (Number(r) || 26) + 46;
    const open = game.buds.filter(bud => !bud.bloomed && !bud.gift && !bud.hidden && !bud.boss);
    // A rock counts double. The petal you turn is never covered: the ribbon (44 tall) is opaque and stays up in live
    // play, so a height within 50 of a petal is used only when every height is.
    const solid = (game.bumpers || []).filter(b => !b.bossMirror), petals = solid.filter(b => b.kind !== 'rock');
    const covers = y => open.filter(bud => Math.abs(bud.y - y) < 40).length + 2 * solid.filter(b => b.kind === 'rock' && Math.abs(b.y - y) < 46).length;
    const below = [200, 250, 300, 350].filter(y => y >= top), clear = below.filter(y => !petals.some(b => Math.abs(b.y - y) < 50));
    const spots = clear.length ? clear : below;
    return (spots.length ? spots : [Math.min(380, top)]).reduce((best, y) => covers(y) < covers(best) ? y : best);
  }
  // A special hit on a guardian says what made it special.
  const CRIT_TEXT = { roll: 'Bowled over!', mirror: 'Mirror shot!', moon: 'Moon shot!' };

  // ── Old Sunny (Level 1, `sunny`) ──
  // A warm ring as each sun portal pops open (Sleepy's art-only ones too), a puff of pollen as one spits, "Shut!" with a
  // gold burst and a blink of hit-stop when one is shot shut, "Pop!" with a sky-blue burst when the snooze Z is popped,
  // and when it lands, a sleepy ring at the launcher and the hint that the aim guide is napping.
  BOSS_FX.sunny = {
    'sprouts:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'sprout')) foeRing(t.x, t.y - 34, '#ffd65a', 8, 20, .35); },
    'yawn:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'portal')) foeRing(t.x, t.y, '#ffd65a', 8, 24, .4); haptic('tick'); },
    'yawn:spit'(e) { foeRing(e.x, e.y + 16, '#fff4aa', 6, 16, .3); foeDust(e.x, e.y + 18, 5, '#ffe9a0', 40); },
    'yawn:shut'(e) {
      burst({ x: e.x, y: e.y, type: 'gold', r: 16 }, 16, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, '#ff9f43', 10, 30, .4);
      bossCallout(e.x, e.y, 'Shut!', 1); jolt(.1, .04, .12); haptic('tick');
    },
    'snooze:start'(e) { const t = (e.targets || []).find(t => t.role === 'z'); if (t) foeRing(t.x, t.y, '#9fd6ff', 6, 18, .35); },
    'snooze:zpop'(e) {
      burst({ x: e.x, y: e.y, type: 'sky', r: 13 }, 18, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, '#9fd6ff', 10, 34, .45);
      // The jolt wakes him: his nap bubble pops where it floats.
      if (e.bubble) { burst({ x: e.bubble.x, y: e.bubble.y, type: 'sky', r: 18 }, 12, game.particles, currentKeepsake(), false); foeRing(e.bubble.x, e.bubble.y, '#ffffff', 16, 30, .35); }
      bossCallout(e.x, e.y, 'Pop!', 1); jolt(.14, .06, .2); haptic('surge');
    },
    'snooze:nap'(e) {
      foeRing(e.x, e.y, '#9fd6ff', 12, 26, .6); foeDust(e.x, e.y, 4, '#eaf7ff', 30); haptic('warn');
      // Only while the guide still naps (a tip put back behind another toast may come after the nap).
      const nap = "Old Sunny's snooze made your aim guide nap!";
      levelTip(nap, { again: 0, due: () => (game.aimNapUntil || 0) > game.time ? nap : '' });
    }
  };

  // ── Rootknot (Level 2, `root`) ──
  // Dirt sprays out of the hole a rolypoly is tossed from and puffs up where it lands; the carousel's knot rings as it
  // grabs; a fling throws a ring of dust; a snap is the payoff, a crack of wood chips with a beat of hit-stop and "Snap!";
  // the snare bursts up out of the soil and crumbles away.
  const ROOT_DIRT = '#8a6544', ROOT_DUST = '#c9ad82', ROOT_BARK = '#7a5537';
  BOSS_FX.root = {
    toss(e) { foeDust(e.x, e.y, 6, ROOT_DIRT, 70); foeRing(e.x, e.y, ROOT_DIRT, 6, 14, .25); haptic('tick'); },
    land(e) { foeDust(e.x, e.y + 10, 5, ROOT_DUST, 55); foeRing(e.x, e.y + 8, ROOT_DUST, 9, 20, .32); jolt(.05); haptic('tick'); },
    'carousel:start'(e) {
      const knot = (e.targets || []).find(t => t.role === 'knot') || e;
      foeRing(knot.x, knot.y, ROOT_BARK, 10, 34, .45); foeDust(knot.x, knot.y, 4, ROOT_DIRT, 40); haptic('warn');
    },
    // His own seedlings, when the board has no clump to take: a puff of soil under each as it pops up.
    'carousel:sprout'(e) { for (const m of e.marks || []) { foeDust(m.x, m.y + 6, 4, ROOT_DIRT, 50); foeRing(m.x, m.y, ROOT_DUST, 6, 18, .3); } haptic('tick'); },
    fling(e) { foeRing(e.x, e.y, ROOT_DUST, 16, 56, .4); foeDust(e.x, e.y, 6, ROOT_DUST, 90); jolt(.1); haptic('warn'); },
    snap(e) {
      bossCallout(e.x, e.y, 'Snap!', 1.1); say('Snap!');
      foeDust(e.x, e.y, 10, ROOT_BARK, 120); foeRing(e.x, e.y, '#fff6ce', 10, 40, .35); foeRing(e.x, e.y, ROOT_BARK, 8, 28, .3);
      jolt(.16, .07, .22); haptic('surge');
    },
    'snare:start'(e) {
      const t = (e.targets || []).find(t => t.role === 'snare'); if (!t) return;
      for (const k of [-1, 0, 1]) foeDust(t.x + k * 26, t.y - k * 18 * (t.x < 210 ? 1 : -1), 4, ROOT_DIRT, 50);
      jolt(.12, .04, .1); haptic('warn');
    },
    wither(e) { foeDust(e.x, e.y, 7, '#9a6a43', 40); }
  };

  // ── Mother Morel (Level 3, `puff`) ──
  // A lilac ring where each dancing partner will appear, a puff of spores as she tosses the fakeout caps and a ring
  // where each lands (cream for the real one, lilac for the fibs), lilac poofs as the paint dries into fibcaps, and a
  // navy splash under each ink cloud with a little shake as the rain opens. A waltz pop is called "Waltz pop!".
  CRIT_TEXT.waltz = 'Waltz pop!';
  BOSS_FX.puff = {
    'waltz:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'waltz')) { foeRing(t.x, t.y, '#cbbfff', 8, 22, .4); foeDust(t.x, t.y, 4, '#f4ecff', 40); } haptic('tick'); },
    'fibwaltz:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'waltz')) foeRing(t.x, t.y, '#cbbfff', 8, 22, .4); haptic('tick'); },
    'fakeout:start'(e) { foeDust(e.x, e.y - 30, 6, '#f4ecff', 50); foeRing(e.x, e.y - 30, '#d6bdf3', 6, 18, .3); },
    'fakeout:land'(e) {
      for (const m of e.marks || []) { foeRing(m.x, m.y, m.real ? '#fff0cf' : '#b58be0', 6, 16, .3); foeDust(m.x, m.y + 8, 3, m.real ? '#e8d2b0' : '#d6bdf3', 36); }
      haptic('tick');
    },
    'fibwaltz:paint'(e) {
      const s = game.bossState;
      for (const p of (s && s.parts || []).filter(p => p.bossPart === 'fibwaltz' && !p.bloomed)) { foeRing(p.x, p.y, '#b58be0', 10, 16, .35); foeDust(p.x, p.y, 4, '#fff7ff', 40); }
      haptic('tick');
    },
    'ink:ink'(e) {
      const boss = game.bossState && game.bossState.boss, y = (boss ? boss.y + boss.r : e.y + 25) - 2;
      for (const x of e.lanes || []) { foeRing(x, y, '#5b4a73', 8, 18, .35); foeDust(x, y, 3, '#2f2a6b', 36); }
      jolt(.08, 0, 0); haptic('warn');
    }
  };

  // ── Crystal Heart (Level 4, `crystal`) ──
  // A fake shatters into tumbling, glinting glass (clear, ice and pink) inside a white flash ring; re-forming, a few
  // twinkles fly in. The mirrors arrive in an icy ring each and glint when a seed banks
  // off one; a mirror shot adds a white flash ring and prism stars in every flower's color under the "Mirror shot!"
  // callout. The hues ring the heart in the wanted color, and the hint line names it (again after a wrong seed).
  const CRYSTAL_GLASS = ['#ffffff', '#9fb4e0', '#ffd3ec', '#e6ecf8', '#cfe0ff'], CRYSTAL_ICE = ['#eef8ff', '#cfe8ff', '#ffffff'];
  function crystalGlass(x, y, count, speed, colors = CRYSTAL_GLASS, lift = 50) {
    if (!save.settings.motion) return;
    count = Math.max(3, Math.round(count * [1, .6, .35][game?.quality || 0]));
    for (let i = 0; i < count; i++) {
      const a = i / count * Math.PI * 2 + Math.random() * .4, v = speed * (.55 + Math.random() * .6), life = .55 + Math.random() * .35;
      game.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - lift, life, maxLife: life, kind: i % 3 === 2 ? 'star' : 'flake',
        color: colors[i % colors.length], size: 2.4 + Math.random() * 1.8, rotation: a, spin: (Math.random() - .5) * 14, drag: 1.2, gravity: 260, phase: i });
    }
  }
  // The wanted color, from the hues' start event (its `hue` target) or the guardian's state.
  function crystalHue(event) {
    // The hue target names it (an event's own `type` is always the engine's event name, never a color).
    const t = event && Array.isArray(event.targets) && event.targets.find(item => item && item.role === 'hue');
    const type = (t && t.type) || (game.bossState && game.bossState.kind === 'crystal' && game.bossState.hue);
    return FOE_COLORS[type] ? type : null;
  }
  BOSS_FX.crystal = {
    'heart:fake'(e) {
      crystalGlass(e.x, e.y, 12, 150);
      foeRing(e.x, e.y, '#ffffff', 8, 30, .28); foeRing(e.x, e.y, '#cfe0ff', 12, 26, .45);
      jolt(.05, .03, .08); haptic('tick');
    },
    'heart:reform'(e) {
      foeRing(e.x, e.y, '#ffffff', 20, -12, .3);
      if (save.settings.motion) for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 + .3;
        game.particles.push({ x: e.x + Math.cos(a) * 30, y: e.y + Math.sin(a) * 30, vx: -Math.cos(a) * 95, vy: -Math.sin(a) * 95, life: .3, maxLife: .3, kind: 'star', color: '#ffffff', size: 2.6, rotation: a, spin: 0, drag: 0, gravity: 0, phase: i });
      }
    },
    'mirrors:mirror'() {
      for (const m of game.bumpers.filter(b => b.bossMirror)) { foeRing(m.x, m.y, '#cfe8ff', 10, 36, .5); foeRing(m.x, m.y, '#ffffff', 6, 22, .3); crystalGlass(m.x, m.y, 6, 80, CRYSTAL_ICE, 20); }
      haptic('tick');
    },
    'mirrors:bank'(e) { foeRing(e.x, e.y, '#ffffff', 8, 24, .25); crystalGlass(e.x, e.y, 4, 70, CRYSTAL_ICE, 10); },
    'mirrors:shot'(e) {
      foeRing(e.x, e.y, '#ffffff', 16, 46, .4);
      if (save.settings.motion) {
        const prism = Object.values(FOE_COLORS);
        for (let i = 0; i < 10; i++) {
          const a = i / 10 * Math.PI * 2, life = .6 + (i % 3) * .1;
          game.particles.push({ x: e.x, y: e.y, vx: Math.cos(a) * 150, vy: Math.sin(a) * 150 - 30, life, maxLife: life, kind: 'star', color: prism[i % prism.length], size: 3.2, rotation: a, spin: 3, drag: 2.4, gravity: 40, phase: i });
        }
      }
    },
    'hues:start'(e) {
      const type = crystalHue(e), heart = game.bossState && game.bossState.parts.find(p => p.bossPart === 'heart' && p.real);
      if (!type) return;
      if (heart) { foeRing(heart.x, heart.y, FOE_COLORS[type], heart.r + 4, 30, .5); foeRing(heart.x, heart.y, '#ffffff', heart.r, 18, .3); burst({ x: heart.x, y: heart.y, type, r: heart.r }, 14, game.particles, currentKeepsake(), false); }
      // Shares the turned-away tip's key, so a wrong-colour glance right after says nothing twice.
      levelTip(BOSS_FX.crystal.tip(), { again: 0, key: 'guard:crystal', due: () => BOSS_FX.crystal.tip() }); haptic('tick');
    },
    // The hint line while the hues are up (also after a seed of the wrong color glances off).
    tip() { const type = crystalHue(null); return type ? `Crystal Heart wants ${type} seeds!` : ''; }
  };

  // ── Lantern Lily (Level 5, `lotus`) ──
  // The moons arrive in rings of cream light with a few motes drifting off the high one; a Moon shot (its callout and
  // jolt come with the critical) showers moonbeam stars down over her; the moons wane in a soft ring. Pads open in
  // green ripples, every jelly leaves in a lilac ring and a few rising bubbles, and a pad shot shut is "Shut!" with a
  // splash of petals and a blink of hit-stop. The worm leaves in a ring of lantern gold; its head hit sends the light
  // home ("Lantern home!", a gold ring and a beat of hit-stop), a puffed-away worm leaves a little mint dust. The tide
  // rises with spray all along the new line, a warning buzz and the hint to clear the lowest buds, and recedes in drips.
  const LILY_FX = { moon: '#fff6ce', rim: '#e8d58a', pad: '#9be3a0', bud: '#cbbfff', lamp: '#ffd65a', mint: '#b9fff0', water: '#bfe3ff' };
  function lilyBubbles(x, y, count) {
    if (!save.settings.motion) return;
    count = Math.max(1, Math.round(count * [1, .6, .35][game?.quality || 0]));
    for (let i = 0; i < count; i++) {
      const life = .55 + i * .07;
      game.particles.push({ x: x + (i - (count - 1) / 2) * 6, y, vx: (i - (count - 1) / 2) * 5, vy: -40 - i * 8, life, maxLife: life, kind: 'pollen', color: LILY_FX.water, size: 1.4 + (i % 2) * .7, gravity: -10, drag: 2 });
    }
  }
  BOSS_FX.lotus = {
    'reflect:start'(e) {
      for (const t of (e.targets || []).filter(t => t.role === 'moonIn' || t.role === 'moonOut')) { foeRing(t.x, t.y, LILY_FX.moon, 12, 30, .5); foeRing(t.x, t.y, LILY_FX.rim, 8, 18, .35); }
      const high = (e.targets || []).find(t => t.role === 'moonOut'); if (high) foeGlow(high.x, high.y, 6, [LILY_FX.moon, '#ffffff'], { spread: 30, fall: 14, life: 1.1, ring: 16 });
      haptic('tick');
    },
    'reflect:shot'(e) {
      foeRing(e.x, e.y, '#ffffff', 14, 40, .4); foeRing(e.x, e.y, LILY_FX.moon, 10, 28, .5);
      if (save.settings.motion) for (let i = 0; i < 9; i++) {
        const a = Math.PI * (.15 + .7 * i / 8), life = .7 + (i % 3) * .1;
        game.particles.push({ x: e.x, y: e.y - 10, vx: Math.cos(a) * 110, vy: Math.sin(a) * 60 - 70, life, maxLife: life, kind: 'star', color: i % 2 ? LILY_FX.moon : '#ffffff', size: 2.8, rotation: a, spin: 3, drag: 2, gravity: 160, phase: i });
      }
    },
    'reflect:wane'() { for (const m of game.gates.filter(g => g.bossMoon)) foeRing(m.x, m.y, LILY_FX.moon, m.r, -8, .4); },
    'jellies:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'pad')) { foeRing(t.x, t.y, LILY_FX.pad, 10, 26, .45); foeRing(t.x, t.y + 4, LILY_FX.water, 14, 22, .55); } haptic('tick'); },
    'jellies:release'(e) { foeRing(e.x, e.y - 8, LILY_FX.bud, 6, 18, .35); lilyBubbles(e.x, e.y - 12, 3); },
    'jellies:shut'(e) {
      burst({ x: e.x, y: e.y, type: 'lilac', r: 14 }, 14, game.particles, currentKeepsake(), false);
      foeRing(e.x, e.y, LILY_FX.pad, 10, 30, .4); foeRing(e.x, e.y + 4, LILY_FX.water, 16, 26, .5);
      bossCallout(e.x, e.y, 'Shut!', 1); jolt(.1, .04, .12); haptic('tick');
    },
    'worm:start'(e) {
      const t = (e.targets || []).find(t => t.role === 'worm');
      if (t && t.from) foeRing(t.from.x, t.from.y, LILY_FX.lamp, 6, 18, .35);
      if (t) foeGlow(t.x, t.y, 6, [LILY_FX.lamp, '#fff4aa'], { spread: 30, fall: 4, life: .8 });
      haptic('tick');
    },
    'worm:home'(e) {
      foeRing(e.x, e.y, LILY_FX.lamp, 10, 34, .45); foeGlow(e.x, e.y, 8, [LILY_FX.lamp, '#fff4aa', '#ffffff'], { spread: 50, fall: 10, life: .9 });
      bossCallout(e.x, e.y, 'Lantern home!', 1.1); jolt(.14, .06, .2); haptic('surge');
    },
    'worm:puffback'(e) { foeDust(e.x, e.y, 6, LILY_FX.mint, 40); foeRing(e.x, e.y, LILY_FX.mint, 8, 18, .4); haptic('tick'); },
    'tide:rise'(e) {
      for (let x = 50; x <= 370; x += 64) foeDust(x, e.y, 2, LILY_FX.water, 40);
      jolt(.06); haptic('warn');
      const tide = 'The tide is up! Clear your lowest buds.';
      levelTip(tide, { again: 0, due: () => game.bossState?.tide && game.dangerY < 448 ? tide : '' });
    },
    'tide:recede'(e) { for (let x = 82; x <= 340; x += 86) foeDust(x, e.y, 2, LILY_FX.water, 25); }
  };


  // ── Ammonite Queen (Level 6, `fossil`) ──
  // Pearl-white rings where each pearl will land and a puff of pearl dust from her lips as the volley flies; a lilac ring
  // and a dust kiss where each lands; a catch bursts lilac with "Pearl catch!" and a beat of hit-stop. Petrify rings each
  // bud in sandstone, then thunks every slab in with a cloud of dust and a little shake; a seed banking off a slab clacks
  // white; a Fossil bank (called out by CRIT_TEXT) throws gold stone sparks from her shell; slabs crumble as they thaw.
  // The egg gets an amber ring where it will land (the hatch is the keeper's own effect).
  CRIT_TEXT.fossil = 'Fossil bank!';
  const FOSSIL_FX = { pearl: '#f4eeff', lilac: '#cbb6f2', stone: '#cbbd9f', dark: '#8d775f', gold: '#ffd148' };
  BOSS_FX.fossil = {
    'pearls:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'pearl')) foeRing(t.x, t.y, FOSSIL_FX.pearl, 6, 18, .4); foeDust(e.x, e.y + 20, 5, '#ffffff', 40); haptic('tick'); },
    'pearls:land'(e) { for (const m of e.marks || []) { foeRing(m.x, m.y, FOSSIL_FX.lilac, 8, 20, .3); foeDust(m.x, m.y + 6, 3, '#f4ecff', 36); } haptic('tick'); },
    'pearls:catch'(e) {
      burst({ x: e.x, y: e.y, type: 'lilac', r: 12 }, 16, game.particles, currentKeepsake(), false);
      foeRing(e.x, e.y, '#ffffff', 8, 30, .35); foeRing(e.x, e.y, FOSSIL_FX.lilac, 10, 40, .45);
      bossCallout(e.x, e.y, 'Pearl catch!', 1.1); jolt(.12, .05, .18); haptic('surge');
    },
    // The stone lands on this same tick and carries the move's one buzz.
    'petrify:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'stone')) foeRing(t.x, t.y, FOSSIL_FX.stone, t.r, 8, .5); },
    'petrify:stone'() {
      for (const m of game.bumpers.filter(m => m.bossStone)) { foeDust(m.x, m.y, 6, FOSSIL_FX.stone, 60); foeRing(m.x, m.y, FOSSIL_FX.dark, 10, 22, .3); }
      jolt(.1, .04, .1); haptic('warn');
    },
    'petrify:clack'(e) { foeRing(e.x, e.y, '#ffffff', 5, 12, .2); foeDust(e.x, e.y, 2, FOSSIL_FX.stone, 40); },
    'petrify:bank'(e) { foeDust(e.x, e.y, 8, '#fff2cb', 90); foeRing(e.x, e.y, FOSSIL_FX.gold, 12, 40, .45); },
    'petrify:thaw'(e) { for (const m of e.marks || []) { foeDust(m.x, m.y, 5, FOSSIL_FX.stone, 45); foeRing(m.x, m.y, '#ffffff', m.r, 10, .3); } },
    'hatch:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'egg')) foeRing(t.x, t.y, '#ffc23d', 8, 20, .4); haptic('tick'); }
  };

  // ── Ember Rose (Level 7, `ember`) ──
  // A puff of embers as she dives; rings of flame where her fire rings open and a poppy burst with a gold ring where
  // she bursts out of the far one; a ring per castanet click, then the STOMP: two shock rings, dust, a heavy hit-stop and
  // "Stomp!"; a ring and sparks where each barrage whizzbang will sprout; "Catch!" with a gold burst for a caught
  // cinder, and ash where a missed one lands. Crits name the shot: a ring shot, an Olé, a whizz-bang.
  CRIT_TEXT.ring = 'Ring shot!'; CRIT_TEXT.ole = 'Olé!'; CRIT_TEXT.whizz = 'Whizz-bang!';
  const EMBER_FIRE = '#ff9652', EMBER_GOLD = '#fff2b1', EMBER_ASH = '#5b3b35';
  BOSS_FX.ember = {
    'ember:start'(e) { foeDust(e.x, e.y, 6, '#ffc27a', 70); haptic('tick'); },
    'rings:start'(e) { for (const t of (e.targets || []).filter(t => /^ring/.test(t.role))) { foeRing(t.x, t.y, EMBER_FIRE, 10, 30, .45); foeDust(t.x, t.y, 5, '#ffc27a', 60); } jolt(.08); haptic('warn'); },
    'rings:land'(e) { burst({ x: e.x, y: e.y, type: 'poppy', r: 18 }, 14, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, EMBER_GOLD, 14, 40, .4); jolt(.06); haptic('tick'); },
    'stomp:click'(e) { foeRing(e.x, e.y + 30, EMBER_GOLD, 4, 12 + 4 * (e.n || 1), .22); haptic('tick'); },
    'stomp:stomp'(e) {
      foeRing(e.x, e.y + 24, EMBER_FIRE, 18, 150, .55); foeRing(e.x, e.y + 24, EMBER_GOLD, 12, 90, .4); foeDust(e.x, e.y + 30, 8, '#ffc27a', 120);
      jolt(.2, .08, .25); haptic('surge'); bossCallout(e.x, e.y, 'Stomp!', .8);
    },
    'barrage:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'whizz')) { foeRing(t.x, t.y, '#ff7433', 8, 22, .35); foeDust(t.x, t.y, 4, '#ffd148', 50); } haptic('warn'); },
    'cinder:catch'(e) { burst({ x: e.x, y: e.y, type: 'gold', r: 9 }, 10, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, '#ffd148', 6, 22, .3); bossCallout(e.x, e.y, 'Catch!', .8); haptic('tick'); },
    'cinder:coal'(e) { foeDust(e.x, e.y, 6, EMBER_ASH, 50); foeRing(e.x, e.y, EMBER_FIRE, 6, 18, .3); },
    // A seed turned away at Blazing (through a level tunnel) says what does reach her.
    tip() { const s = game.bossState; return s && s.kind === 'ember' && s.tier >= 2 ? 'Too hot for tunnels! Shoot through her fire rings.' : ''; }
  };

  // ── Geode King (Level 8, `geode`) ──
  // Mine dust and amethyst. Fool's gold crumbles into brassy flakes with a "Fool's gold!" and a grey ring where the
  // plate clunks back on; a caught gem bursts in its own color ("Nice catch!"); a burr lands in a puff of dirt and
  // springs off ("Knocked off!"); the Magnet Heart rings out in sky and amethyst with a hit-stop, gems streak into him,
  // and it lets go with a soft inward ring. Crits say "Magnet shot!".
  CRIT_TEXT.magnet = 'Magnet shot!';
  const GEODE_FX = { gold: '#d9a93a', brass: '#8d764f', amethyst: '#c799ed', crust: '#cbbecf', dirt: '#8c6a47', sky: '#9fd3ff' };
  const geodePlateAt = id => game.buds.find(b => b.id === id);
  BOSS_FX.geode = {
    'pyrite:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'toss')) foeRing(t.x, t.y, t.pyrite ? GEODE_FX.gold : GEODE_FX.amethyst, 6, 16, .35); foeDust(e.x, e.y, 5, GEODE_FX.crust, 50); haptic('tick'); },
    'pyrite:land'(e) { foeDust(e.x, e.y, 5, GEODE_FX.amethyst, 40); },
    'pyrite:fool'(e) {
      foeDust(e.x, e.y, 8, GEODE_FX.gold, 60); foeRing(e.x, e.y, GEODE_FX.brass, 6, 18, .3); bossCallout(e.x, e.y, "Fool's gold!", .9); haptic('warn');
      const plate = e.plate && geodePlateAt(e.plate); if (plate) { foeRing(plate.x, plate.y, GEODE_FX.crust, 8, 20, .35); foeDust(plate.x, plate.y, 4, GEODE_FX.crust, 30); }
    },
    'pyrite:crumble'(e) { foeDust(e.x, e.y, 5, GEODE_FX.gold, 40); },
    'pyrite:fade'(e) { foeDust(e.x, e.y, 4, '#fff2b1', 25); },
    'lob:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'shoulder')) foeRing(t.x, t.y, '#ffffff', 10, 22, .4); jolt(.06); haptic('warn'); },
    'lob:catch'(e) { burst({ x: e.x, y: e.y, type: 'gold', r: 12 }, 14, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, '#ffd148', 8, 26, .35); bossCallout(e.x, e.y, 'Nice catch!', .9); jolt(.1, .05, .12); haptic('tick'); },
    'lob:land'(e) { foeDust(e.x, e.y, 8, GEODE_FX.dirt, 70); foeRing(e.x, e.y, '#5b4a3a', 10, 28, .35); jolt(.1); haptic('warn'); },
    'lob:knock'(e) { foeDust(e.x, e.y, 6, '#c9b5a3', 80); foeRing(e.x, e.y, '#ffffff', 8, 24, .3); bossCallout(e.x, e.y, 'Knocked off!', .8); haptic('tick'); },
    'magnet:start'(e) { foeRing(e.x, e.y, GEODE_FX.sky, 30, 100, .6); foeRing(e.x, e.y, GEODE_FX.amethyst, 20, 70, .45); jolt(.16, .06, .2); haptic('surge'); },
    'magnet:pull'(e) { for (const m of e.marks || []) lodeStreak(m, e, GEODE_FX.amethyst); },
    'magnet:shot'(e) { burst({ x: e.x, y: e.y, type: 'lilac', r: 18 }, 14, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, '#ffffff', 10, 30, .35); },
    'magnet:end'(e) { foeRing(e.x, e.y, GEODE_FX.sky, 24, 12, .35); foeDust(e.x, e.y, 4, GEODE_FX.sky, 30); },
    tip() { const s = game.bossState; return s && s.kind === 'geode' && s.magnet ? 'Magnet heart! Shoot when the needle finds a gap.' : ''; }
  };

  // ── Thornmother (Level 9, `briar`) ──
  // Leafy rings and dust where her vines hook the marked flowers, pink pops where her own rosebuds sprout, "Snip!" with
  // a spray of leaves when a docked flower is shot off its vine, a sap-cream ring when she drinks. Sweetheart Vines ring
  // the two rose spots; a kiss on her pair bursts coral petals round her with a big pink ring, hit-stop and
  // "Lovestruck!". The lasso kicks up dust where it uncoils; untied, a coral burst and "Untied!"; arriving, it cracks up
  // out of the soil in brown dust. A seed turned away by a plain knot says to shoot the bow ("Heart shot!" is the crit).
  CRIT_TEXT.heart = 'Heart shot!';
  const THORN_PINK = '#ea65b4', THORN_LEAF = '#83ac57', THORN_SAP = '#ffe4bb';
  BOSS_FX.briar = {
    'reel:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'reel')) { foeRing(t.x, t.y, THORN_LEAF, t.r + 2, 16, .35); foeDust(t.x, t.y, 3, '#cfe3a8', 30); } jolt(.06); haptic('warn'); },
    'reel:sprout'(e) { for (const m of e.marks || []) { foeRing(m.x, m.y, THORN_PINK, 6, 16, .3); foeDust(m.x, m.y, 3, '#ffc5e0', 26); } },
    'reel:snip'(e) { foeRing(e.x, e.y, THORN_LEAF, 6, 20, .3); foeDust(e.x, e.y, 5, '#a2c77c', 50); bossCallout(e.x, e.y, 'Snip!', .7); haptic('tick'); },
    'reel:drink'(e) { foeRing(e.x, e.y, THORN_SAP, 10, 26, .35); },
    'reel:drop'(e) { foeDust(e.x, e.y, 4, '#a2c77c', 40); },
    'sweet:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'rose')) foeRing(t.x, t.y, THORN_PINK, 8, 18, .35); haptic('warn'); },
    'sweet:kiss'(e) {
      burst({ x: e.x, y: e.y, type: 'coral', r: 20 }, 20, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, THORN_PINK, 20, 60, .6); foeRing(e.x, e.y, '#ffffff', 14, 40, .4);
      jolt(.16, .06, .2); haptic('surge'); bossCallout(e.x, Math.max(e.y, 104), 'Lovestruck!', 1.2); // never under her health vine
    },
    'sweet:cut'(e) { foeDust(e.x, e.y, 4, '#a2c77c', 40); },
    'lasso:start'(e) { const t = (e.targets || []).find(t => t.role === 'lasso'); if (t) { foeDust(t.sx, t.sy, 6, '#a2c77c', 60); foeRing(t.sx, t.sy, THORN_LEAF, 10, 24, .35); } jolt(.08); haptic('warn'); },
    'lasso:untie'(e) { burst({ x: e.x, y: e.y, type: 'coral', r: 12 }, 12, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, '#ffffff', 8, 26, .35); bossCallout(e.x, e.y, 'Untied!', .9); haptic('tick'); },
    'lasso:wrap'(e) { foeDust(e.x, e.y, 8, '#8a6a4a', 70); foeRing(e.x, e.y, THORN_LEAF, 16, 40, .45); jolt(.12, .04, .1); haptic('warn'); },
    'lasso:wither'(e) { foeDust(e.x, e.y, 4, '#b9a77f', 30); },
    tip(e) { return e && e.bud && e.bud.bossPart === 'lasso' && !e.bud.bow ? 'Shoot the pink bow! Plain knots turn seeds away.' : ''; }
  };

  // ── The Starseed (Level 10, `core`) ──
  // Star-gold everywhere. A lent star arrives in a gold ring where its tell marked; shot, it pops in a gold burst with a
  // bright callout of the old trick ("Shut!", "Calm!", "Untied!", "Got it!"); flying home it leaves a thin trail of motes
  // to the star it relights. The dome wakes with five rings round her, each in-turn star breaks in a ring sized by its
  // number, and the fifth fires the "Shooting star!" callout with a white flash and a beat of hit-stop. Comets streak
  // with a mote or two; a catch is "Comet!" with a ring along its line; a fallen star lands in a dull thud of dust. Out of
  // turn, the hint names the dome star that is next.
  const STAR_FX = { gold: '#ffd65a', pale: '#fff4aa', white: '#ffffff', glass: '#bfe3ff', thorn: '#9a6a43' };
  Object.assign(CRIT_TEXT, { rocket: 'Rocket!', glass: 'Found it!', gem: 'Nice catch!', shooting: 'Shooting star!' });
  const STAR_SAY = { swirl: 'Calm!', portal: 'Shut!', pearl: 'Shut!', lasso: 'Untied!' };
  function starLentStart(e) {
    for (const t of (e.targets || []).filter(t => ['portal', 'waltz', 'rocket', 'glass', 'gem', 'knot', 'swirl'].includes(t.role) && (t.real !== false)))
      foeRing(t.x, t.y, STAR_FX.gold, 8, 22, .4);
    haptic('tick');
  }
  BOSS_FX.core = {
    // A turned-away seed: the dome star that is next, or which piece is the real one.
    tip(e) {
      const b = e.bud || {}, s = game.bossState, next = s && s.dome && s.dome.next;
      if (b.pip && next) return `Star ${next} first!`;
      return b.bossPart === 'glass' ? 'That one is glass. Find the gold one!' : b.bossPart === 'gem' ? 'Catch the gold gem, not the pink ones!'
        : b.bossPart === 'thorn' ? 'Thorns! Shoot the knot between them.' : '';
    },
    'swirl:start': starLentStart, 'portal:start': starLentStart, 'waltz:start': starLentStart, 'glass:start': starLentStart,
    'pearl:start': starLentStart, 'rocket:start': starLentStart, 'gem:start': starLentStart, 'lasso:start': starLentStart,
    answer(e) {
      burst({ x: e.x, y: e.y, type: 'gold', r: 14 }, 16, game.particles, currentKeepsake(), false); foeRing(e.x, e.y, STAR_FX.pale, 10, 30, .4);
      if (STAR_SAY[e.move]) bossCallout(e.x, e.y, STAR_SAY[e.move], 1); jolt(.1, .04, .12); haptic('tick');
    },
    home(e) { foeGlow(e.x, e.y, 4, [STAR_FX.gold, STAR_FX.pale], { spread: 18, fall: -4, life: .6 }); foeRing(e.x, e.y, STAR_FX.gold, 6, 16, .35); },
    'portal:spit'(e) { foeRing(e.x, e.y, STAR_FX.pale, 6, 16, .3); foeDust(e.x, e.y + 4, 4, '#ffe9a0', 40); },
    'pearl:spit'(e) { foeRing(e.x, e.y, '#e9ddff', 6, 16, .3); },
    'rocket:burst'(e) { burst({ x: e.x, y: e.y, type: 'poppy', r: 12 }, 14, game.particles, currentKeepsake(), false); jolt(.08, .03, .1); haptic('warn'); },
    'gem:land'(e) { foeDust(e.x, e.y, 6, '#d8c9a8', 50); foeRing(e.x, e.y, '#e8a4b8', 10, 22, .4); jolt(.06); haptic('warn'); },
    'lasso:arch'(e) { for (const k of [-1, 0, 1]) foeDust(e.x + k * 24, e.y, 3, STAR_FX.thorn, 45); jolt(.1, .04, .1); haptic('warn'); },
    // Each star wakes where it is now (they circle her: the tell's marks are a second and more old).
    'dome:start'(e) { for (const t of (e.targets || []).filter(t => t.role === 'satellite')) { const p = game.buds.find(b => b.id === t.id) || t; foeRing(p.x, p.y, STAR_FX.gold, 7, 18, .4); } haptic('tick'); },
    'dome:ring'(e) { foeRing(e.x, e.y, STAR_FX.gold, 8, 16 + 4 * (e.n || 1), .4); foeGlow(e.x, e.y, 2, [STAR_FX.gold, STAR_FX.white], { spread: 14, fall: 4, life: .5 }); },
    'dome:shoot'(e) { foeRing(e.x, e.y, STAR_FX.white, 12, 40, .5); jolt(.18, .08, .25); haptic('surge'); },
    'starfall:streak'(e) { foeGlow(e.x, e.y, 2, [STAR_FX.pale, STAR_FX.white], { spread: 10, fall: 10, life: .5 }); },
    'starfall:catch'(e) { burst({ x: e.x, y: e.y, type: 'gold', r: 12 }, 14, game.particles, currentKeepsake(), false); bossCallout(e.x, e.y, 'Comet!', 1); jolt(.12, .05, .15); haptic('surge'); },
    'starfall:land'(e) { foeDust(e.x, e.y, 6, '#d8c9a8', 40); foeRing(e.x, e.y, STAR_FX.gold, 10, 20, .35); haptic('warn'); },
    'supernova:start'(e) { foeRing(e.x, e.y, STAR_FX.white, 20, 70, .7); foeRing(e.x, e.y, STAR_FX.gold, 16, 50, .6); jolt(.2, .1, .3); haptic('surge'); }
  };

  function processEvents() {
    if (!sayLines) { sayTogether(processEvents); return; } // a frame's events are read as one announcement
    for (const event of game.drainEvents()) {
      if (isTutorial()) tutorial.observe(event);
      if (feel && !isTutorial()) feelEvent(event);
      // A level's wave chords climb through the whole level, so its sound needs to know how many waves there are.
      if ((event.type === 'wave' || event.type === 'cleared') && isDepth() && Number.isFinite(game.finalWave)) event.finalWave = game.finalWave;
      BloomSound.play(event.type === 'shield' && event.bud?.bossKind ? 'bossGuard' : event.type, event);
      if (event.type === 'launch') {
        // A kept tap launches a tick later with its own aim, so the recoil follows the shot, not the pointer.
        kick = 1; game.recoilAt = game.time; game.recoilAngle = event.angle ?? angle;
        firstShot();
        if (event.pod === 0 && isRush() && !(game.superBloom > 0) && !isTutorial() && !preview && !save.podMet) { save.podMet = true; persist(); popup('Your pod holds 4 seeds. Quick hits grow new ones!'); }
      }
      else if (event.type === 'dry') { if (!(game.time - game.dryTickAt < .25)) { game.dryTickAt = game.time; haptic('tick'); } }
      // A kept tap that could not fire in time says why, the same way a dropped tap does.
      else if (event.type === 'dropped') { if (!aiming) $('game-hint').textContent = event.reason === 'cap' ? AIM_HINTS[2] : event.reason === 'dry' ? 'Out of seeds! Aim for quick hits to refill.' : 'Almost ready…'; }
      else if (event.type === 'podRefund') podSpark(event);
      else if (event.type === 'bounce' && event.caught) {
        teach('petal', 'The petal caught your seed! Tap Turn petal to tilt it.');
        // The petal saved a falling seed: a bright little ring and a pop of sparks so the save reads.
        burst({ x: event.x, y: event.y, type: 'gold', r: 6 }, 10);
        if (save.settings.motion) game.particles.push({ x: event.x, y: event.y, vx: 0, vy: 0, life: .45, maxLife: .45, kind: 'ring', color: '#9ff0c8', size: 6, grow: 26, gravity: 0, drag: 0 });
        haptic('tick');
      }
      else if (event.type === 'bloom') {
        const combo = event.combo || 1, golden = Boolean(event.super), milestone = CHAIN_MILESTONES.indexOf(combo), held = finaleHeld();
        // The flower's own crack, shards and unfurl are the show: a few petals around it, no shock ring over it (the
        // flower art draws its own), and after the finale's impact only a whisper as the cascade opens.
        burst(event.bud, held ? 5 : golden ? 8 : Math.min(14, 8 + Math.floor(combo / 2)), game.particles, currentKeepsake(), false);
        if (!held) chainBurst(event.bud, combo);
        // The first color link anyone sees is named once, as it happens.
        if (event.linkStep) teach('color', 'Touching flowers of one color bloom together. Aim for big patches!');
        // A colour link lands with a ring in its flower's colour that widens a little more at every step of the cascade.
        if (event.linkStep && !held && save.settings.motion && (game.quality || 0) < 2) {
          const tint = BURST_TINTS[event.bud.type] || BURST_TINTS.coral;
          game.particles.push({ x: event.bud.x, y: event.bud.y, vx: 0, vy: 0, life: .38, maxLife: .38, kind: 'ring', chain: true, color: tint[0], size: event.bud.r || 13, grow: 16 + Math.min(30, event.linkStep * 5), gravity: 0, drag: 0 });
        }
        if (save.settings.motion && event.gain && !held && !(isTutorial() && tutorial.quiet())) scorePop(event, golden);
        // From 5 in a row each chain step lands with a blink of hit-stop (30 to 50 ms, inside feel.js's shared budget of
        // .09 s a second). The stop holds the whole board for that blink, the same as a dropped frame: no game timer
        // runs faster or slower, so play and the practice bots' measurements are untouched.
        if (!held) jolt(.08 + Math.min(.2, combo * .015), milestone >= 0 ? .055 : combo >= 5 ? .03 + Math.min(.02, (combo - 5) * .002) : 0, milestone >= 0 ? .4 : 0);
        bumpScore();
        if (milestone >= 0 && !held) {
          BloomSound.play('shimmer', event);
          game.floaters = game.floaters.filter(item => item.kind !== 'combo');
          // Long chains earn a bigger word at each milestone, each in a new flower's color.
          const tier = milestone;
          headline({ x: 210, y: praiseY(), text: PRAISE[tier], label: `${event.combo} in a row`, tier, life: 1.05, maxLife: 1.05, kind: 'combo' });
          // Past 50 the chain is rare: each later milestone opens wider rings around the flower than the one before.
          if (tier >= 6) milestoneRings(event.bud, tier - 5);
        }
        if (event.combo % 3 === 1) haptic('tick');
        $('game-hint').textContent = game.bossWarning?.text || (isKoi() ? 'Ride it!' : isMoon() ? 'Nice path!' : isRush() ? isDepth() ? game.splitReady ? 'Split is ready!' : depthHint() : game.superBloom > 0 || game.splitReady ? rushHint() : 'Crowns bloom the buds they touch.' : game.guideCharge > 0 ? 'Drag to steer!' : 'Keep the chain going!');
      } else if (event.type === 'gate') {
        burst({ x: event.entry.x, y: event.entry.y, type: 'lilac' }, 12);
        burst({ x: event.exit.x, y: event.exit.y, type: 'gold' }, 16);
        // In a level the wave's tip stays up; the burst at both holes already shows where the shot went.
        if (!isDepth()) $('game-hint').textContent = 'Through the gate!';
      } else if (event.type === 'current') {
        ripple(event);
        if (!isDepth()) $('game-hint').textContent = 'Caught the current!';
      } else if (event.type === 'split') {
        burst(game.ball || game.launcher, 25);
        game.floaters = game.floaters.filter(item => item.kind !== 'bonus');
        game.floaters.push({ x: 210, y: 418, text: '+2', life: 1.05, maxLife: 1.05, kind: 'bonus' });
        $('game-hint').textContent = 'Split! Hit flowers to charge the next one.';
      } else if (event.type === 'cleared') {
        // A wave cleared without a flower crossing the line counts for the "Win a wave without losing a life" goal.
        if (!event.breaches) game.cleanWaves = (game.cleanWaves || 0) + 1;
        // Clearing a wave is the big beat of a run: a golden shower, a banner with the next tempo, a rising chord,
        // and the wave's blooms flying into the score (a finale's sweep takes the harvest's place).
        // A finale clear has had its own light and sweep; a plain one gets the golden shower.
        if (!event.finale) { burst({ x: 210, y: 230, type: 'gold', r: 18 }, 30); burst({ x: 120, y: 170, type: 'coral' }, 20); burst({ x: 300, y: 170, type: 'lilac' }, 20); jolt(.32, .07, .5); }
        game.floaters = game.floaters.filter(item => !['wave', 'mood', 'combo', 'bonus', 'pop', 'trick'].includes(item.kind));
        // The next wave's number arrives on its own ribbon, so the clear only names what is special about it.
        const next = isDepth() ? Depths.wave(game.plan.id, event.wave + 1) : null, nextBoss = next && next.boss ? next.buds.find(bud => bud.boss) : null;
        const visit = !isDepth() && game.endless ? game.endless.visit(event.wave + 1) : null;
        const label = next ? next.boss ? `${(nextBoss && nextBoss.name) || 'Big bloom'} next!` : '' : visit ? visit.kind === 'guardian' ? `${Depths.bosses[visit.level - 1].name} visits next!` : `visitors from ${visit.levelName} next!` : `next ×${event.next.toFixed(1)}`;
        headline({ x: 210, y: event.finale ? 330 : 290, text: 'Wave clear!', label, life: event.finale ? 1.6 : 1, maxLife: event.finale ? 1.6 : 1, kind: 'wave' });
        haptic('surge');
        if (!event.finale && staged()) startHarvest();
      } else if (event.type === 'wave') {
        if (event.wave >= 2) teach('petal', 'Seeds that fall bounce off the petal. Tap Turn petal to tilt it.');
        const bossName = event.boss ? event.bossName || (game.buds.find(bud => bud.boss) || {}).name || '' : '';
        if (isDepth()) {
          const met = meetFoes(event.hint || ''); // a foe's first-contact hint rides in the one wave announcement
          game.bossHint = event.boss ? event.hint || '' : ''; // what phaseBloom compares a kit's new rule with
          $('game-hint').textContent = event.hint || `Wave ${game.wave} of ${game.finalWave}.`;
          say(`Wave ${game.wave} of ${game.finalWave}. ${bossName ? `${bossName}! ` : ''}${event.hint || ''} ${met ? `${met} ` : ''}${game.lives} ${game.lives === 1 ? 'life' : 'lives'} left.`);
          game.waveSpent = {}; keepRun();
        } else {
          meetBoard();
          const visit = game.visit;
          $('game-hint').textContent = visit ? visit.kind === 'guardian' ? `${visit.name} visits from ${visit.levelName}! ${event.hint || ''}`.trim() : `Visitors from ${visit.levelName}!` : `Wave ${game.wave}! Faster flowers, ×${game.tempo.toFixed(1)} points.`;
          say(`Wave ${game.wave}. ${visit ? visit.kind === 'guardian' ? `${visit.name} visits from ${visit.levelName}! ` : `Visitors from ${visit.levelName}! ` : ''}Tempo times ${game.tempo.toFixed(1)}. ${game.lives} lives left.`);
          if (staged()) rushMilestone();
        }
        // The new buds tumble in; a boss wave drops its big bloom with a name card, any other wave shows its number.
        if (staged()) {
          // A new wave's ribbon (or boss card) replaces the last wave's, and a first-wave tip still waiting is dropped.
          game.floaters = game.floaters.filter(item => !(item.kind === 'title' && item.size === 'small'));
          if (game.stage) game.stage.tipAt = null;
          tumble();
          if (event.boss) bossIntro(event);
          // The wave's number rides the top edge, above where the new buds land. In the levels it carries the wave's
          // tip (what is new on this wave) and stays long enough to read; Rush shows its tempo and fades quickly.
          else {
            const tip = isDepth() ? event.hint || '' : '';
            game.floaters.push({ kind: 'title', size: 'small', x: 210, y: 32, life: tip ? 2.6 : .9, maxLife: tip ? 2.6 : .9, text: isDepth() ? `Wave ${game.wave} of ${game.finalWave}` : `Wave ${game.wave}`, label: isDepth() ? tip : game.visit ? `visitors from ${game.visit.levelName}` : `×${game.tempo.toFixed(1)}` });
          }
        }
      } else if (event.type === 'foe') {
        foeEvent(event);
      } else if (event.type === 'bossAbility') {
        bossFx(event);
      } else if (event.type === 'bossStage') {
        phaseBloom(event);
      } else if (event.type === 'bossCritical') {
        const bud = event.bud || {};
        if (CRIT_TEXT[event.via]) { bossCallout(bud.x, bud.y, CRIT_TEXT[event.via], 1.1); jolt(.16, .06, .2); haptic('surge'); }
      } else if (event.type === 'bossWarning') {
        $('game-hint').textContent = event.flowerText || event.text;
        say(`${event.name}: ${event.text}${event.flowerText ? ` ${event.flowerText}` : ''}`);
        haptic('warn');
      } else if (event.type === 'bossBurn') {
        // A tiny ember puff makes a consumed seed readable without obscuring the warning or target.
        burst({ x: event.x, y: event.y, type: 'coral', r: 4 }, 5, game.particles, currentKeepsake(), false);
        if (game.time - (game.burnBuzzAt ?? -100) >= .2) { game.burnBuzzAt = game.time; haptic('tick'); }
      } else if (event.type === 'puff') {
        burst(event.bud, 34); jolt(.14, 0, .25);
        // A ring of spores shows exactly how far the puff reaches.
        if (save.settings.motion) game.particles.push({ x: event.bud.x, y: event.bud.y, vx: 0, vy: 0, life: .5, maxLife: .5, kind: 'ring', color: '#c99cf5', size: event.bud.r || 12, grow: Math.max(0, ((window.BloomRush && BloomRush.PUFF_REACH) || 74) - (event.bud.r || 12)), gravity: 0, drag: 0 });
        $('game-hint').textContent = event.count ? `Puff! ${event.count} ${event.count === 1 ? 'flower' : 'flowers'} caught the spores.` : 'Puff!';
      } else if (event.type === 'shield') {
        burst({ x: event.x, y: event.y, type: 'gold', r: 6 }, 6); haptic('tick');
        // A kit may name its own tip for a turned-away seed (Crystal Heart's wanted color, in her block above).
        if (event.bud?.bossKind) {
          // A seed turned away while a move is being warned about, or while the guardian changes mood, is no lesson: the
          // board already says what is happening, so the warning keeps the hint bar and nothing pops up. Otherwise the
          // kit's own tip (or the opening one) pops up, once in 20 s for each guardian.
          const kind = event.bud.bossKind, tip = BOSS_FX[kind]?.tip?.(event) || bossOpeningTip(event.bud);
          const fits = () => !game.bossWarning?.text && !bossHeld() && Boolean(game.bossState?.boss && !game.bossState.boss.bloomed);
          if (!fits()) $('game-hint').textContent = game.bossWarning?.text || tip;
          else levelTip(tip, { again: 20, key: `guard:${kind}`, due: () => fits() ? BOSS_FX[kind]?.tip?.(event) || bossOpeningTip(event.bud) : '' });
        } else if (event.shell && !game.shellSeen) {
          game.shellSeen = true; const tip = 'Shells only open on one side. Wait for the gap.';
          if (waveTeaches(/shell/i)) $('game-hint').textContent = tip; else levelTip(tip, { again: Infinity });
        } else if (!event.shell && !game.shieldSeen) {
          game.shieldSeen = true; const tip = 'Cups block shots from below. Hit them from the side.';
          if (waveTeaches(/cup/i)) $('game-hint').textContent = tip; else levelTip(tip, { again: Infinity });
          if (powerCount('beeline') > 0) teach('beeline', 'Or tap Bee Line: its seed flies straight through cups.');
        }
      } else if (event.type === 'geode') {
        burst(event.bud, 30); burst({ x: event.bud.x, y: event.bud.y, type: 'lilac', r: 10 }, 18); jolt(.16, .04, .2);
        if (!game.geodeSeen) {
          game.geodeSeen = true; const tip = `${event.count} gems! Bloom them before they fall.`;
          if (waveTeaches(/geode|gem/i)) $('game-hint').textContent = tip; else levelTip(tip, { again: Infinity, key: 'geode' });
        }
      } else if (event.type === 'regrow') {
        burst({ x: event.x, y: event.y, type: 'coral', r: 8 }, 14); haptic('tick');
        { const tip = 'The briars grew back! Bloom the whole patch fast.'; if (waveTeaches(/briar|grow/i)) $('game-hint').textContent = tip; else levelTip(tip, { again: Infinity }); }
      } else if (event.type === 'boss') {
        const name = event.name || (event.bud && event.bud.name) || '';
        if (isHall() && game.hallTime === null) game.hallTime = hallSeconds();
        game.floaters = game.floaters.filter(item => !['wave', 'mood', 'combo', 'bonus', 'pop', 'trick'].includes(item.kind));
        // On the level's last beat the finale owns the moment and the title ribbon names the boss; otherwise a banner.
        if (!event.finale) {
          burst(event.bud, 40, game.particles, currentKeepsake(), false); burst({ x: 110, y: 200, type: 'gold' }, 24); burst({ x: 310, y: 200, type: 'lilac' }, 24);
          jolt(.5, .12, .4);
          headline({ x: 210, y: event.bud && event.bud.y < 260 ? 330 : 160, text: name ? `${name} bloomed!` : 'Big bloom!', label: 'everything blooms', life: 1.2, maxLife: 1.2, kind: 'wave', rank: 3 });
        }
        haptic('surge');
        $('game-hint').textContent = 'Big bloom! The whole garden opens.';
        say(name ? `${name} bloomed. The whole wave blooms.` : 'Big bloom. The whole wave blooms.');
      } else if (event.type === 'arm') {
        $('game-hint').textContent = event.power ? Powers.byId[event.power].tip : isDepth() ? depthHint() : 'Keep the flowers above the line.';
        if (event.power) teach(event.power, `${Powers.byId[event.power].name}: ${Powers.byId[event.power].text.replace(/;.*$/, '.')} Now fire!`);
        haptic('tick'); trayKey = '';
      } else if (event.type === 'power') {
        const def = Powers.byId[event.power];
        // The tutorial's powerups are its own; it never spends the player's.
        // A level run keeps the powerups spent on this wave in its checkpoint, written in the same save as the spend, so a
        // wave played again after the phone closed the app gets them back.
        if (isTutorial()) tutorial.spend(event.power);
        else if (isHall() && game.hallLoan[event.power] > 0) game.hallLoan[event.power]--;
        else {
          const spent = Powers.spend(save.powers, event.power);
          save.powers = spent.counts;
          if (spent.ok && keepsRun()) { game.waveSpent = { ...game.waveSpent, [event.power]: ((game.waveSpent || {})[event.power] || 0) + 1 }; keepRun(); } else persist();
        }
        trayKey = '';
        if (event.power === 'lullaby') {
          game.floaters = game.floaters.filter(item => item.kind !== 'bonus');
          headline({ x: 210, y: 250, text: 'Lullaby', label: 'the flowers doze for 6 seconds', life: 1.3, maxLife: 1.3, kind: 'wave', live: 'lullaby' });
          $('game-hint').textContent = def.tip; haptic('surge');
        } else { burst({ x: event.x, y: event.y - 10, type: 'gold', r: 8 }, 14); haptic('tick'); }
        say(isTutorial() ? `${def.name} used.` : `${def.name} used. ${powerCount(event.power)} left.`);
      } else if (event.type === 'sunburst') {
        burst({ x: event.x, y: event.y, type: 'gold', r: 22 }, 70); burst({ x: event.x, y: event.y, type: 'coral', r: 14 }, 24);
        if (save.settings.motion) game.particles.push({ x: event.x, y: event.y, vx: 0, vy: 0, life: .6, maxLife: .6, kind: 'ring', color: '#ffc94a', size: 10, grow: 90, gravity: 0, drag: 0 });
        jolt(.4, .1, .8); haptic('surge');
        $('game-hint').textContent = event.count > 1 ? `Sunburst! ${event.count} flowers caught the light.` : 'Sunburst!';
      } else if (event.type === 'bee') {
        burst({ x: event.x, y: event.y, type: 'gold', r: 6 }, 8);
      } else if (event.type === 'giftAppear') {
        meet(['gift']);
        $('game-hint').textContent = `A gift bubble! Shoot it to keep the ${Powers.byId[event.power].name}.`;
        // The bubble floats in at the top among score pops, so it announces itself: two gold rings and a note up top.
        if (save.settings.motion) for (const slow of [0, .3]) game.particles.push({ x: event.x, y: event.y, vx: 0, vy: 0, life: .7 + slow, maxLife: .7 + slow, kind: 'ring', color: '#ffd148', size: 16, grow: 26 + slow * 50, gravity: 0, drag: 0 });
        if (!isTutorial()) popup(`Gift bubble! Shoot it for a free ${Powers.byId[event.power].name}.`); else say($('game-hint').textContent);
        keepRun(); // a level picked up again later does not offer this wave's gift twice
      } else if (event.type === 'gift') {
        const def = Powers.byId[event.power];
        if (isHall()) game.hallLoan[event.power] = (game.hallLoan[event.power] || 0) + 1;
        else { save.powers = Powers.add(save.powers, event.power, 1); persist(); }
        trayKey = '';
        if (save.settings.motion) chipGot = { id: event.power, until: performance.now() + 450 };
        burst({ x: event.x, y: event.y, type: 'gold', r: 12 }, 30); burst({ x: event.x, y: event.y, type: 'lilac', r: 8 }, 14); jolt(.18, .04, .4); haptic('surge');
        game.floaters = game.floaters.filter(item => item.kind !== 'bonus');
        headline({ x: 210, y: 250, text: `+1 ${def.name}`, label: 'a free gift!', life: 1.2, maxLife: 1.2, kind: 'wave' });
        $('game-hint').textContent = isHall() ? `You caught a ${def.name} for this rematch!` : `You caught a ${def.name}! You have ${save.powers[event.power]}.`;
        say($('game-hint').textContent);
      } else if (event.type === 'giftGone') {
        $('game-hint').textContent = 'The gift bubble floated away.';
      } else if (event.type === 'drop') {
        $('game-hint').textContent = 'More flowers dropping in!';
        meetFoes();
      } else if (event.type === 'life') {
        jolt(.45, .06, 0); addWilts(event); game.heartBreak = { index: event.index ?? game.lives, at: game.time }; redFlash = 1; headline(livesNote());
        $('game-hint').textContent = !game.lives ? 'The flowers reached the line.' : event.boss ? `The big bloom touched the line and climbed back up! ${game.lives} ${game.lives === 1 ? 'life' : 'lives'} left.` : `Flowers crossed the line! ${game.lives} ${game.lives === 1 ? 'life' : 'lives'} left.`;
        haptic('warn');
        say($('game-hint').textContent);
        keepRun(); // closing the app never gives a lost life back
      } else if (event.type === 'burst') {
        burst(event.bud, 45); game.floaters = game.floaters.filter(item => item.kind !== 'bonus');
        game.floaters.push({ x: 210, y: 418, text: '+2', life: 1.05, maxLife: 1.05, kind: 'bonus' });
      } else if (event.type === 'fever') {
        jolt(.35, .08, 1);
        haptic('surge');
      } else if (event.type === 'sunPetal') {
        if (event.petal % 2 === 0) haptic('tick');
      } else if (event.type === 'superBloom') {
        jolt(.35, .06, .35); haptic('surge');
        // The first Super Bloom of a session explains itself mid-board; after that the gold sky, the turning sun and
        // the banner at the top say it without covering the flowers.
        if (!superSeen) headline({ x: 210, y: 250, text: 'Super Bloom!', label: 'seeds fly through flowers', life: 1.3, maxLife: 1.3, kind: 'wave', live: 'superBloom' });
        $('fever-banner').classList.toggle('soon', superSeen);
        $('game-hint').textContent = superSeen ? 'Super Bloom! Double points.' : 'Super Bloom! Seeds fly through flowers.';
        say(superSeen ? 'Super Bloom. Double points.' : 'Super Bloom. Seeds fly through flowers for double points.');
        superSeen = true;
      } else if (event.type === 'superBloomEnd') {
        $('game-hint').textContent = isDepth() ? depthHint() : 'Keep the flowers above the line.';
      } else if (event.type === 'mult') {
        haptic('tick');
      } else if (event.type === 'chainEnd') {
        if (event.chain >= 8 && !finaleHeld()) {
          headline({ x: 210, y: praiseY(), text: `${event.chain} in a row!`, life: 1.05, maxLife: 1.05, kind: 'combo' });
          say(`${event.chain} in a row!`);
        }
      } else if (event.type === 'trick') {
        trickStamp(event);
        haptic('tap'); bumpScore(); say(event.name);
      } else if (event.type === 'crack') {
        burst(event.bud, 12); jolt(.05); if (event.bud && event.bud.boss) bossCrack();
      } else if (event.type === 'ready') {
        if (!isRush()) { shotTrail.push(game.bloomedCount - trailTotal); trailTotal = game.bloomedCount; }
        $('game-hint').textContent = isChapter() ? `${game.shotsLeft} ${game.shotsLeft === 1 ? 'seed' : 'seeds'} left. ${game.level.hint || (isKoi() ? 'Watch where the water goes.' : 'Check the gate exit first.')}` : event.blooms ? 'Turn a petal or line up your next shot.' : 'Missed! Try turning a petal.';
        say(`${game.bloomedCount} of ${game.buds.length} bloomed. ${game.shotsLeft} ${isChapter() ? 'seeds' : 'shots'} left.`);
      } else if (event.type === 'won' || event.type === 'lost') {
        // The XP before this run, so the result card can count up what it earned (Bloom Rank; nothing for a preview).
        if (!preview && !isTutorial()) xpFrom = rankXp();
        if (!isRush() && game.bloomedCount > trailTotal) { shotTrail.push(game.bloomedCount - trailTotal); trailTotal = game.bloomedCount; }
        if (event.type === 'won') {
          // The last wave of a level, won without losing a life, is a clean wave too.
          if (isDepth() && !game.waveBreaches) game.cleanWaves = (game.cleanWaves || 0) + 1;
          // Flowers that faded during play come back for the result: the sweep brings each back as its light arrives
          // (bud.backAt); with no light (Animations off, or no final bloom) they all come back now.
          if (isRush()) for (const bud of game.buds) if (bud.bloomed && !bud.gift && typeof bud.backAt !== 'number') bud.backAt = game.time;
          // A finale win already had its impact; a plain one gets the confetti. Either way the hint says so.
          if (!event.finale) { burst({ x: 110, y: 210, type: 'coral' }, 70); burst({ x: 310, y: 210, type: 'gold' }, 70); burst({ x: 210, y: 150, type: 'lilac' }, 60); jolt(.45, .14, .6); }
          $('game-hint').textContent = isTaste() ? 'Nice run!' : isHall() ? 'Rematch won!' : isDepth() ? 'Level clear!' : 'Cleared!';
        }
        // A lost run's card comes sooner (0.8 s), so trying again is one quick tap away; a win keeps its moment.
        resultAt = event.finale && save.settings.motion && feel ? Infinity : game.time + (save.settings.motion ? event.type === 'lost' && isRush() ? .8 : 1.45 : .4); resultShown = false;
        if (isHall()) {
          // A Guardian Hall rematch records its ribbon and best time, and nothing else: no seeds, goals, stars or best.
          const id = game.plan.id, won = event.type === 'won', before = hallSave()[id] || null;
          const seconds = Depths.hall.tenths(game.hallTime ?? hallSeconds());
          const recorded = Depths.hall.record(hallSave(), id, { won, livesLost: 3 - game.lives, seconds });
          // A ribbon counts for today's "Earn a Hall ribbon" goal, the one goal a rematch can move.
          if (won) { save.hall = recorded.hall; if (recorded.ribbon) runGoals = trackGoals({ type: 'hall', ribbon: recorded.ribbon }); }
          // A rematch pays Bloom Rank XP, won or lost, and never seeds.
          gainXp(Rank.forRun({ kind: 'hall', won })); persist();
          hallNews = { won, seconds, ribbon: recorded.ribbon, newRibbon: recorded.newRibbon, newBest: recorded.newBest, before };
          hudKey = '';
          const name = Depths.bosses[id - 1].name;
          $('game-hint').textContent = won ? `${name} bloomed!` : 'Out of lives. Try a new angle.';
          say(won ? `${name} bloomed in ${clock(seconds)}. ${ribbonName(recorded.ribbon)}.` : `Out of lives. ${name} stays awake.`);
          continue;
        }
        if (isTaste()) {
          // A taste records no progress and earns no stars; its blooms pay seeds like any finished level run.
          const id = game.plan.id, won = event.type === 'won';
          awardSeeds({ mode: 'depths', levelId: id, stars: 0, blooms: game.bloomedCount, wave: game.wave });
          runGoals = trackGoals({ type: 'rush', level: true, won: false, blooms: game.bloomedCount, wave: game.wave, chain: game.bestCombo, clean: game.cleanWaves || 0 }); runAward += runGoals.paid;
          runWreath = bloomDay();
          gainXp(Rank.forRun({ kind: 'taste', won, waves: game.wave }));
          persist(); hudKey = '';
          $('game-hint').textContent = won ? `That was the first ${TASTE.waves} waves!` : 'Out of lives. Try a new angle.';
          say(won ? `You played the first ${TASTE.waves} waves of level ${id}. ${game.score} points.` : `Out of lives on wave ${game.wave} of ${game.finalWave}. ${game.bloomedCount} blooms.`);
          continue;
        }
        if (isDepth()) {
          const id = game.plan.id, won = event.type === 'won', previousStars = save.depths[id]?.stars || 0, previousBest = save.depths[id]?.best || 0, previousWave = save.depths[id]?.wave || 0;
          // The lost card's track: how far the run got, the furthest before it, and the guardian's health if it was reached.
          const guardian = game.bossReached && game.bossState?.boss;
          lossNews = won ? null : Depths.lossTrack({ wave: game.wave, bestWave: previousWave, bossHp: guardian ? guardian.hp : 0, bossMax: guardian ? guardian.maxHp : 0 });
          if (!won && game.bossReached && !game.bossLossRecorded) {
            save.bossLosses[id] = Math.min(Number.MAX_SAFE_INTEGER, (save.bossLosses[id] || 0) + 1);
            game.bossLossRecorded = true;
          }
          const kept = Math.min(Depths.starCap(game.startWave || 1), game.lives);
          const recorded = Depths.record(save.depths, id, { won, lives: kept, score: game.score, wave: game.wave });
          save.depths = recorded.progress;
          save.met = guideMet(save.met, save.depths); // what this run reached counts now, as it will on the next load
          depthNews = { firstClear: recorded.firstClear, newStars: recorded.newStars, opened: recorded.firstClear && Depths.level(id + 1) && depthOpen(id + 1) ? id + 1 : null,
            best: previousBest > 0 && game.score > previousBest, previousBest };
          // A replay that beats the level's best score gets the record chime, like a new best in endless Rush.
          if (depthNews.best) BloomSound.play('record', {});
          if (depthNews.opened) { freshDepth = depthNews.opened; freshShown = false; }
          else if (recorded.firstClear && id + 1 === TASTE.level && tasteOpen()) { freshDepth = TASTE.level; freshShown = false; }
          awardSeeds({ mode: 'depths', levelId: id, stars: won ? game.stars : 0, previousStars, blooms: game.bloomedCount, wave: game.wave - (game.startWave || 1) + 1 });
          // Badges: a new one is kept for good and pays its seeds once, ever (the garden keeps its own receipt).
          const badges = Depths.badges.record(badgeSave(), id, { won, startWave: game.startWave || 1, bossBreaches: game.waveBreaches || 0, chain: game.bestCombo || 0 });
          if (badges.fresh.length) {
            save.badges = badges.badges;
            for (const badge of badges.fresh) {
              const grant = BloomGarden.grant(save.garden, { mode: 'badge', levelId: id, badge, completed: true, runId: `badge-${id}-${badge}` });
              save.garden = grant.state; runAward += grant.awarded;
            }
            showSeeds();
          }
          badgeNews = badges.fresh;
          runGoals = trackGoals({ type: 'rush', level: true, won, stars: won ? game.stars : 0, blooms: game.bloomedCount, wave: game.wave - (game.startWave || 1) + 1, chain: game.bestCombo, clean: game.cleanWaves || 0 }); runAward += runGoals.paid;
          runWreath = bloomDay();
          gainXp(Rank.forRun({ kind: 'level', won, stars: won ? kept : 0, waves: game.wave - (game.startWave || 1) + 1 }));
          dropRun(false); persist(); hudKey = '';
          $('game-hint').textContent = won ? 'Level clear!' : 'Out of lives. Try a new angle.';
          say(won ? `Level ${id} clear. ${game.stars} stars. ${game.score} points.` : `Out of lives on wave ${game.wave} of ${game.finalWave}. ${game.bloomedCount} blooms.`);
          continue;
        }
        if (isRush()) {
          // The best kept when the page hid mid-run is this run's own, so the record is the one from before the run.
          const before = game.rushBefore ?? save.rush.best;
          rushRecordBroken = game.score > before;
          if (rushRecordBroken && before > 0) BloomSound.play('record', {});
          save.rush.best = Math.max(save.rush.best, game.score);
          save.rush.bestWave = Math.max(save.rush.bestWave, game.wave);
          save.rush.blooms += game.bloomedCount; save.rush.runs++;
          awardSeeds({ mode: 'rush', blooms: game.bloomedCount, wave: game.wave });
          runGoals = trackGoals({ type: 'rush', blooms: game.bloomedCount, wave: game.wave, chain: game.bestCombo, clean: game.cleanWaves || 0 }); runAward += runGoals.paid;
          runWreath = bloomDay();
          gainXp(Rank.forRun({ kind: 'rush', wave: game.wave }));
          persist(); hudKey = '';
          $('game-hint').textContent = 'Run over. Your best is saved.';
          say(`Run complete. Wave ${game.wave}, ${game.bloomedCount} blooms, ${game.score} points.`);
          continue;
        }
        if (!preview) {
          const data = record() || { best: 0, stars: 0, attempts: 0 };
          const previousStars = data.stars, moonWasCleared = Keepsakes.moonCleared(save.moon, BloomMoon.levels);
          data.best = Math.max(data.best, game.score); data.stars = Math.max(data.stars, game.stars); data.attempts++;
          if (isChapter()) save[game.level.worldId][game.level.id] = data;
          else if (typeof game.level.id === 'number') save.progress[game.level.id] = data;
          else {
            save.daily[game.level.id] = data;
            const keys = Object.keys(save.daily).sort(); while (keys.length > 14) delete save.daily[keys.shift()];
          }
          if (event.type === 'won' && previousStars === 0) newFlower = flowers.find(flower => flower.unlockLevel === game.level.id) || null;
          if (event.type === 'won' && typeof game.level.id === 'number') awardSeeds({ mode: 'campaign', levelId: game.level.id, stars: game.stars, previousStars });
          if (event.type === 'won' && isChapter()) awardSeeds({ mode: game.level.worldId, levelId: game.level.id, stars: game.stars, previousStars });
          if (event.type === 'won' && isDaily()) awardSeeds({ mode: 'daily', levelId: game.level.id, stars: game.stars, previousStars });
          // Clearing the last Moon trial earns the Moonlit seed style, once, and the result says so.
          if (isMoon() && !moonWasCleared && Keepsakes.moonCleared(save.moon, BloomMoon.levels)) newKeepsake = Keepsakes.byId.moonlit;
          if (event.type === 'won') { runGoals = trackGoals({ type: 'clear', mode: isDaily() ? 'daily' : isChapter() ? game.level.worldId : 'campaign', stars: game.stars }); runAward += runGoals.paid; }
          runWreath = bloomDay();
          gainXp(Rank.forRun({ kind: 'puzzle', won: event.type === 'won', stars: game.stars }));
          persist();
        }
        $('game-hint').textContent = event.type === 'won' ? 'Cleared!' : 'Try a new angle.';
        say(event.type === 'won' ? `Cleared. ${game.stars} stars. ${game.score} points.` : `${game.bloomedCount} of ${game.buds.length} bloomed. Try a new angle.`);
      }
    }
  }
  // Long chains are praised at these lengths, one PRAISE word each. The first Super Bloom of a session explains itself.
  const CHAIN_MILESTONES = [8, 16, 24, 32, 40, 50, 75, 100, 125];
  let superSeen = false;
  // A level run lost at wave 6 or later can start again from wave 6, free and as often as the player likes.
  // Stars from those runs stop at two, and the card says so.
  // Once the guardian of a level has beaten the player (save.bossLosses), any later loss on that level offers "Try the
  // boss" in place of the wave-6 checkpoint: the guardian's wave alone with three fresh lives, free, for one star at most.
  const BOSS_RETRY_AFTER = 1;
  const bossRetryOffered = won => isDepth() && !isTaste() && !isHall() && !won && (save.bossLosses[game.plan.id] || 0) >= BOSS_RETRY_AFTER;
  const fromCheckpoint = () => isDepth() && (game.startWave || 1) > 1;
  if ($('checkpoint-btn')) $('checkpoint-btn').addEventListener('click', () => { if (isDepth() && !isTaste() && bossRetryOffered(false)) startDepth(game.plan.id, false, 10); });
  if ($('waves-btn')) $('waves-btn').addEventListener('click', () => { if (isDepth() && !isTaste() && !isHall()) openWaves(game.plan.id); });
  $('waves-grid').addEventListener('click', event => { const chip = event.target.closest('[data-wave]'); if (chip && !chip.disabled) pickWave(Number(chip.dataset.wave)); });
  $('close-waves').addEventListener('click', () => closeDialog('waves-dialog'));
  // A chain of one is not worth a mention.
  // Each stat keeps its words together (non-breaking spaces), so a line only wraps at a dot.
  const chainNote = () => game.bestCombo > 1 ? ` · best\u00a0chain\u00a0${game.bestCombo}` : '';
  // The result card's stars pop in one at a time (styles.css), each with a chime.
  const resultStars = n => [0, 1, 2].map(i => `<span class="${i < n ? 'on' : 'off'}" style="--i:${i}">★</span>`).join('');
  // A win ends with a shower of petals over the result card, and every result counts its score up. It all runs
  // off the main frame loop and is skipped when Animations is off. The petals sit in a popover so they can fall
  // over the card; a browser without popovers just skips them.
  const Petals = window.BloomPetals || null, petalLayer = $('petal-layer');
  let party = null;
  function celebrate(won) {
    endParty();
    if (!save.settings.motion) return;
    party = { at: null, last: null, score: game.score, stars: $('result-stars').hidden ? 0 : game.stars, chimed: 0, ticks: 0, shower: null, dpr: 1 };
    // A Guardian Hall result counts its time up instead of a score; a lost rematch shows its best time as it is.
    if (isHall()) { party.hall = true; party.score = won && hallNews ? hallNews.seconds : 0; }
    // The run's XP counts up into the rank bar once the stars have landed (a rank-up bursts as the bar passes it).
    if (xpNews) party.xp = { from: xpNews.from, to: xpNews.to, shown: xpNews.from, delay: .8 + party.stars * .17, span: 1.1, done: false };
    if (!won || !Petals || !petalLayer || typeof petalLayer.showPopover !== 'function') return;
    try {
      const dpr = Math.min(2, window.devicePixelRatio || 1), width = innerWidth, height = innerHeight, banner = $('result-eyebrow').getBoundingClientRect();
      petalLayer.width = Math.round(width * dpr); petalLayer.height = Math.round(height * dpr);
      petalLayer.showPopover();
      party.shower = Petals.create(width, height, { x: banner.left + banner.width / 2, y: banner.top + banner.height / 2 }); party.dpr = dpr; party.vw = width; party.vh = height;
      petalHole();
    } catch (_) { party.shower = null; }
  }
  // The petals frame the card and never fall over its words: the layer leaves a hole where the card sits (kept in step
  // while the card settles in).
  let holeKey = '';
  function petalHole() {
    const card = $('result-dialog').getBoundingClientRect(), m = 6;
    if (!(card.width > 0)) return;
    const key = [card.left, card.top, card.right, card.bottom].map(Math.round).join(' ');
    if (key === holeKey) return; holeKey = key;
    petalLayer.style.clipPath = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${Math.round(card.left - m)} ${Math.round(card.top - m)}H${Math.round(card.right + m)}V${Math.round(card.bottom + m)}H${Math.round(card.left - m)}Z")`;
  }
  function endParty() {
    // The card closed before the XP finished counting up: a rank it reached still gets its moment, as a toast.
    if (party?.xp && !party.xp.done && xpNews && party.xp.to === xpNews.to) {
      const shown = Rank.at(party.xp.shown).rank, reached = Rank.at(xpNews.to).rank;
      party.xp.done = true;
      if (reached > shown) {
        const item = xpNews.fresh.filter(entry => entry.rank > shown).at(-1);
        BloomSound.play('rankUp', { rank: reached }); toast(`Rank ${reached}!${item ? ` ${item.name} unlocked.` : ''}`);
      }
    }
    if (party?.shower) { try { petalLayer.hidePopover(); petalLayer.style.clipPath = ''; holeKey = ''; } catch (_) {} }
    party = null;
  }
  // The soundtrack follows the screen about ten times a second, and at once when the screen changes: the groove (a
  // level's own, or home for the menus and endless Rush), how hot the chain runs, how near the flowers are to the
  // line, and whether play is paused, over or hidden. sound.js turns that into layers; this only describes the board.
  let musicAt = -Infinity, musicKey = '', cueWatch = null;
  function musicFrame(timestamp, force = false) {
    const music = BloomSound.music;
    if (!music || typeof music.frame !== 'function') return;
    const onGame = route === 'game' && Boolean(game);
    if (onGame) watchCues(); else cueWatch = null;
    const groove = !onGame ? 'home' : isTutorial() ? 'meadow' : isDepth() ? Depths.level(game.plan.id)?.key || 'home' : 'home';
    const paused = holding(), result = $('result-dialog').open;
    const over = onGame && Boolean(game.over ?? (game.status === 'won' || game.status === 'lost'));
    const key = `${route}|${groove}|${paused}|${result}|${over}|${document.hidden}`;
    if (!force && key === musicKey && timestamp - musicAt < 100) return;
    musicKey = key; musicAt = timestamp;
    const state = { route: onGame ? 'game' : route, groove, paused, result, over, hidden: document.hidden, heat: 0, threat: 0, superBloom: false, boss: false };
    if (onGame) {
      state.superBloom = (Number(game.superBloom ?? game.feverTime) || 0) > 0;
      state.heat = Math.max((game.combo || 0) / 12, state.superBloom ? 1 : 0) + ((game.balls || []).length >= 2 ? .15 : 0);
      if (isRush() && !isTutorial()) {
        let lowest = -Infinity;
        for (const bud of game.buds) if (!bud.bloomed && !bud.inert && !bud.hidden && bud.y > lowest) lowest = bud.y;
        state.threat = (Number.isFinite(lowest) ? clamp((lowest - (game.dangerY - 120)) / 120, 0, 1) : 0) + (game.lives === 1 ? .3 : 0);
      }
      state.boss = Boolean(game.bossWave);
      state.wave = Number(game.wave) || 1; // the music's B section arrives from wave 5
      state.bossSoon = !state.boss && isDepth() && !isTaste() && game.wave >= (game.finalWave || 10) - 2;
    }
    music.frame(state);
  }
  // Small cues the board never sends as events: Split charged (once per charge), the lullaby's last three seconds
  // and its wake-up, and a briar patch counting down its last two seconds before it grows back.
  function watchCues() {
    if (!isRush()) { cueWatch = null; return; }
    if (!cueWatch || cueWatch.game !== game) cueWatch = { game, split: Boolean(game.splitReady), told: Boolean(game.splitReady), lullaby: Number(game.lullaby) || 0, briar: new Map() };
    const watch = cueWatch, split = Boolean(game.splitReady), lullaby = Number(game.lullaby) || 0;
    if (split && !watch.split && !watch.told) { BloomSound.play('splitReady', {}); watch.told = true; }
    if ((game.splitCharge || 0) < 1) watch.told = false;
    watch.split = split;
    if (lullaby < watch.lullaby) {
      const mark = [1, 2, 3].find(n => watch.lullaby > n && lullaby <= n && lullaby > 0);
      if (mark) BloomSound.play('lullabyTick', { left: mark });
      else if (lullaby <= 0 && !game.over) BloomSound.play('lullabyWake', {});
    }
    watch.lullaby = lullaby;
    if (!(game.briarTimers instanceof Map)) return;
    for (const [group, at] of game.briarTimers) {
      const left = at - game.time;
      if (!(left > 0 && left < 2)) continue;
      const slot = Math.ceil(left * 2) / 2;
      if (watch.briar.has(group) && watch.briar.get(group) <= slot) continue;
      watch.briar.set(group, slot);
      let x = 0, count = 0;
      for (const bud of game.buds) if (bud.group === group) { x += bud.x; count++; }
      BloomSound.play('briarTick', { left: slot, x: count ? x / count : 210 });
    }
    for (const group of watch.briar.keys()) if (!game.briarTimers.has(group)) watch.briar.delete(group);
  }
  // First-need tips the board shows rather than sends: Split charged, and flowers near the line while a Lullaby waits.
  function teachFrame() {
    if (route !== 'game' || !game || !isRush() || isTutorial() || preview || !game.started || game.over) return;
    if (!save.taught.includes('split') && game.splitReady) teach('split', 'Split is charged! Fire, then tap Split while the seed flies: one seed becomes three.');
    if (!save.taught.includes('lullaby') && powerCount('lullaby') > 0 && !(game.lullaby > 0)
      && game.buds.some(bud => !bud.bloomed && !bud.gift && bud.y >= game.dangerY - 70)) teach('lullaby', 'Flowers near the line! Tap Lullaby and they stop falling for 6 seconds.');
  }
  function partyFrame(timestamp) {
    if (!party) return;
    if (!$('result-dialog').open) { endParty(); return; }
    if (party.at === null) party.at = party.last = timestamp;
    const t = (timestamp - party.at) / 1000, k = clamp((t - .2) / .9, 0, 1);
    if (!party.hall) $('result-score').textContent = fmt(party.score * (1 - Math.pow(1 - k, 3)));
    else if (party.score > 0) $('result-score').textContent = clock(party.score * (1 - Math.pow(1 - k, 3)));
    // The count-up ticks along: thirteen small rising notes, one every 70 ms, and never a backlog after a stall.
    if (party.score > 0 && party.ticks < 13 && t >= .2 + party.ticks * .07) { const due = Math.min(12, Math.floor((t - .2) / .07)); party.ticks = due + 1; BloomSound.play('tally', { i: due, n: 13 }); }
    while (party.chimed < party.stars && t >= .4 + party.chimed * .17) BloomSound.play('star', { index: party.chimed++ });
    if (party.shower) {
      const dt = Math.min(.05, (timestamp - party.last) / 1000), alive = Petals.step(party.shower, dt), layer = petalLayer.getContext('2d');
      party.last = timestamp;
      layer.setTransform(party.dpr, 0, 0, party.dpr, 0, 0); layer.clearRect(0, 0, party.shower.width, party.shower.height);
      // The hole follows the card as it settles, measured every 120 ms rather than forcing a layout every frame.
      Petals.draw(layer, party.shower); if (!(timestamp - (party.holeAt || 0) < 120)) { party.holeAt = timestamp; petalHole(); }
      if (!alive) { try { petalLayer.hidePopover(); } catch (_) {} party.shower = null; }
    }
    if (party.xp && !party.xp.done) {
      const x = party.xp, kx = clamp((t - x.delay) / x.span, 0, 1), value = Math.round(x.from + (x.to - x.from) * (1 - Math.pow(1 - kx, 3)));
      if (value !== x.shown) { const before = Rank.at(x.shown).rank, now = Rank.at(value).rank; x.shown = value; renderRankMeter(value); if (now > before) rankUpMoment(now); }
      if (kx >= 1) x.done = true;
    }
    if (k >= 1 && !party.shower && party.chimed >= party.stars && (!party.xp || party.xp.done)) party = null;
  }
  function showResult() {
    resultShown = true; const won = game.status === 'won', scoreLabel = $('result-dialog').querySelector('.score-label');
    scoreLabel.textContent = 'Score'; scoreLabel.classList.remove('best');
    $('next-btn').classList.add('button-primary'); $('next-btn').classList.remove('button-secondary');
    $('result-offer').hidden = true; $('share-btn').hidden = !canShare(won);
    $('garden-reward').hidden = preview || runAward <= 0;
    $('reward-seeds').textContent = `+${runAward} ${runAward === 1 ? 'seed' : 'seeds'}`;
    $('reward-goal').textContent = nextGoal();
    const toStyles = Boolean(savingFor(BloomGarden.summary(save.garden))?.style);
    $('grow-garden-btn').dataset.to = toStyles ? 'collection' : 'garden';
    $('grow-garden-btn').innerHTML = `${toStyles ? 'Collection' : 'Garden'} <span aria-hidden="true">›</span>`;
    const news = !preview && runGoals && (runGoals.finished.length || runGoals.bonus);
    $('result-goals').hidden = !news;
    $('result-track').hidden = true; $('result-badges').hidden = true; $('result-badges').innerHTML = '';
    if (news) $('result-goals').innerHTML = `<span class="goal-check" aria-hidden="true"></span><span>${starry(goalNews(runGoals))}</span>${runGoals.done < 3 ? `<span class="goal-today">${runGoals.done}/3 today</span>` : ''}`;
    showWreathNews(); showRankNews();
    $('result-stars').hidden = isRush() && !(isDepth() && won);
    $('result-dialog').classList.toggle('lost', isDepth() ? !won : isRush() ? !rushRecordBroken : !won);
    $('result-garden-btn').textContent = isRush() ? 'All levels' : isChapter() ? isKoi() ? 'All pools' : 'All trials' : 'Back to the meadow';
    $('result-garden-btn').hidden = false; $('result-dialog').classList.remove('hall-result');
    $('next-btn').removeAttribute('aria-label');
    if (isHall()) { showHallResult(won); return; }
    if (isTaste()) { showTasteResult(won); return; }
    if (isDepth()) {
      const id = game.plan.id, next = Depths.level(id + 1), nextOpen = Boolean(next && depthOpen(id + 1)), nextPaid = Boolean(next && depthPaid(id + 1));
      const taste = Boolean(won && next && !nextPaid && next.id === TASTE.level && tasteOpen());
      $('result-eyebrow').textContent = won ? `Level ${id} clear!` : 'Out of lives';
      $('result-title').textContent = won ? ['Cleared!', 'Cleared!', 'Great!', 'Perfect!'][game.stars] : `Wave ${game.wave} of ${game.finalWave}`;
      const bossRetry = bossRetryOffered(won), restarted = fromCheckpoint(), waves = wavesOffered(id) && !isTaste();
      $('result-message').textContent = won && restarted
        ? `Cleared from wave ${game.startWave}!${depthNews?.opened ? ` Level ${id + 1} is open.` : ''} Start at wave 1 for ★★★.`
        : won
        ? depthNews?.opened ? `Level ${id + 1}, ${next.name}, is open!` : !next ? `${game.bloomedCount} blooms. Now go for badges, and gold ribbons in the Guardian Hall!` : taste ? `Try the first ${TASTE.waves} waves of level ${next.id}, ${next.name}, free!` : !nextPaid ? `${next.name} and the levels below it come with a one-time unlock.` : game.stars < 3 ? `${game.bloomedCount} blooms. Keep all 3 lives for ★★★.` : `${game.bloomedCount} blooms${chainNote()}`
        : bossRetry ? `${game.bloomedCount} blooms.${game.wave >= game.finalWave - 2 ? ' So close!' : ''} Try the boss with three fresh lives, free. A boss-only run can earn one star.`
        : waves && game.wave >= 2 ? `${game.bloomedCount} blooms.${game.wave >= game.finalWave - 2 ? ' So close!' : ''} Pick a wave to start from any wave you reached.`
        : `${game.bloomedCount} blooms. ${game.wave >= game.finalWave - 2 ? 'So close!' : 'Try a new angle.'}`;
      $('result-stars').innerHTML = resultStars(game.stars); $('result-stars').setAttribute('aria-label', `${game.stars} of 3 stars`);
      if (!won && lossNews) { $('result-track').hidden = false; $('result-track').innerHTML = lossTrackHTML(lossNews); $('result-track').setAttribute('aria-label', lossTrackLabel(lossNews)); }
      renderResultBadges(badgeNews);
      $('result-score').textContent = fmt(game.score);
      // On a replay the score is measured against the level's best: 'New best!' when it beats it, else the best to beat.
      if (depthNews?.best) { scoreLabel.textContent = 'New best!'; scoreLabel.classList.add('best'); }
      else if (depthNews?.previousBest > 0) scoreLabel.textContent = `Score · best ${fmt(depthNews.previousBest)}`;
      $('reward-flower').hidden = true;
      $('next-btn').hidden = !won || !(nextOpen || next && !nextPaid); $('next-btn').textContent = nextPaid ? 'Next level' : taste ? 'Try it free' : `See levels ${Depths.free + 1} to ${Depths.total}`;
      // One more go: a clear leads straight on to the next level, named for screen readers.
      if (nextPaid && next) $('next-btn').setAttribute('aria-label', `Next level: level ${id + 1}, ${next.name}`);
      // Pointing at the unlock is a quiet button under Replay, never the big one. The free taste is play, so it can be.
      $('next-btn').classList.toggle('button-primary', nextPaid || taste); $('next-btn').classList.toggle('button-secondary', !nextPaid && !taste);
      $('retry-btn').textContent = won ? 'Replay' : 'Try again'; $('retry-btn').classList.toggle('primary', !won || !nextOpen && !taste);
      // After a guardian loss, Try the boss leads and starting over from wave 1 is the quiet choice. Pick a wave sits
      // beside them once a wave past the first is reached.
      const restart = $('checkpoint-btn'), offered = bossRetry && Boolean(restart);
      if (restart) { restart.hidden = !offered; restart.textContent = 'Try the boss'; restart.classList.toggle('primary', offered); }
      if ($('waves-btn')) $('waves-btn').hidden = !waves;
      if (offered) { $('retry-btn').textContent = 'Start over'; $('retry-btn').classList.remove('primary'); }
      showDialog('result-dialog'); if (offered && restart.focus) restart.focus({ focusVisible: false }); celebrate(won); return;
    }
    if (isRush()) {
      $('result-eyebrow').textContent = rushRecordBroken ? 'New best!' : 'Run over';
      $('result-title').textContent = `Wave ${game.wave}`;
      $('result-message').textContent = `${game.bloomedCount}\u00a0blooms${chainNote()} · tempo\u00a0×${game.tempo.toFixed(1)}${game.tricks > 0 ? ` · ${game.tricks}\u00a0${game.tricks === 1 ? 'trick' : 'tricks'}` : ''}`;
      $('result-score').textContent = fmt(game.score);
      $('reward-flower').hidden = true; $('next-btn').hidden = true;
      $('retry-btn').textContent = 'Play again'; $('retry-btn').classList.add('primary');
      showDialog('result-dialog'); celebrate(rushRecordBroken); return;
    }
    $('result-eyebrow').textContent = preview ? 'Preview' : !won ? 'Out of seeds' : isDaily() ? 'Daily clear!' : isKoi() ? 'Pool clear!' : isMoon() ? 'Trial clear!' : 'Garden clear!';
    $('result-title').textContent = won ? ['Cleared!', 'Cleared!', 'Great!', 'Perfect!'][game.stars] : game.bloomedCount >= game.buds.length * .6 ? 'So close!' : 'Not this time!';
    const three = isChapter() && game.stars < 3 ? ` ★★★ in ${game.level.par} shots.` : '';
    $('result-message').textContent = won ? game.shotsLeft === 2 ? `All ${game.buds.length} flowers in one shot!` : `${game.buds.length} flowers${chainNote()}` : `${game.bloomedCount} of ${game.buds.length} bloomed. Drag mid-flight to steer!`;
    if (isMoon()) $('result-message').textContent = won ? `${game.shotNumber} ${game.shotNumber === 1 ? 'seed' : 'seeds'} · ${game.gatePasses} ${game.gatePasses === 1 ? 'gate' : 'gates'}.${three}` : `${game.bloomedCount} of ${game.buds.length} flowers. Check the gate exit and try again.`;
    if (isKoi()) $('result-message').textContent = won ? `${game.shotNumber} ${game.shotNumber === 1 ? 'seed' : 'seeds'} · ${game.currentRides} ${game.currentRides === 1 ? 'current' : 'currents'}.${three}` : `${game.bloomedCount} of ${game.buds.length} flowers. Watch where the water turns.`;
    $('result-score').textContent = fmt(game.score);
    $('result-stars').innerHTML = resultStars(game.stars); $('result-stars').setAttribute('aria-label', `${game.stars} of 3 stars`);
    $('reward-flower').hidden = !newFlower && !newKeepsake && !runBouquet;
    $('reward-flower').setAttribute('aria-hidden', String(!newKeepsake));
    if (newKeepsake) $('reward-flower').innerHTML = `${keepsakeGraphic(newKeepsake)}<div><span class="card-tag moon">New seed style!</span><strong>${escape(newKeepsake.name)}</strong><button class="keepsake-wear" type="button" data-wear="${newKeepsake.id}"${save.keepsake === newKeepsake.id ? ' disabled' : ''}>${save.keepsake === newKeepsake.id ? 'Wearing' : 'Wear it'}</button></div>`;
    else if (newFlower) $('reward-flower').innerHTML = `${flowerGraphic(newFlower)}<div><span class="card-tag green">New flower!</span><strong>${escape(newFlower.name)}</strong></div>`;
    else if (runBouquet) $('reward-flower').innerHTML = `${bouquetGraphic()}<div><span class="card-tag gold">Weekly bouquet!</span><strong>+${runBouquet.seeds} bonus seeds</strong><span class="reward-note">${BloomGarden.daily.bouquetGoal} daily gardens this week</span></div>`;
    const next = isChapter() ? nextTrial(game.level) : typeof game.level.id === 'number' ? levels.find(l => l.id === game.level.id + 1) : null;
    $('next-btn').hidden = !won;
    $('next-btn').textContent = preview ? 'Back to Worlds' : isKoi() ? !next ? 'All pools' : trialPaid('koi', next) ? 'Next pool' : 'See all pools' : isMoon() ? next ? 'Next trial' : 'All trials' : next ? 'Next garden' : 'My meadow';
    $('retry-btn').textContent = won ? 'Replay' : 'Try again';
    $('retry-btn').classList.toggle('primary', !won);
    showDialog('result-dialog'); celebrate(won);
  }
  // The end of a Guardian Hall rematch: the time and the ribbon it earned (a new or better one pops in with its own
  // chime; Animations off shows it still), or, lost, another go. Rematch and Hall are the only ways on.
  function showHallResult(won) {
    const id = game.plan.id, boss = Depths.bosses[id - 1], news = hallNews || { seconds: hallSeconds(), ribbon: '', newRibbon: false, newBest: false, before: null };
    const record = hallSave()[id], held = record ? record.ribbon : '', par = Depths.hall.par[id], scoreLabel = $('result-dialog').querySelector('.score-label');
    $('result-dialog').classList.add('hall-result');
    $('result-eyebrow').textContent = won ? 'Guardian bloomed!' : 'Out of lives';
    $('result-title').textContent = won ? boss.name : 'Not this time';
    $('result-stars').hidden = true; $('garden-reward').hidden = true; $('share-btn').hidden = true;
    // A rematch moves only the "Earn a Hall ribbon" goal; when it finishes, the card says so like any other.
    $('result-goals').hidden = !(runGoals && (runGoals.finished.length || runGoals.bonus));
    $('result-message').textContent = won
      // The goal on offer is the next ribbon up from the one now held, not from this win's.
      ? news.ribbon === 'gold' ? `No lives lost, in ${clock(par, false)} or less. Wonderful!` : held === 'gold' ? 'You hold the gold ribbon. Race your best time!'
        : held === 'silver' ? news.ribbon === 'silver' ? `No lives lost! Win in ${clock(par, false)} or less for gold.` : `Gold: no lives lost, in ${clock(par, false)} or less.` : 'Keep all 3 lives for silver.'
      : `${boss.name} is still awake. Try a new angle.`;
    scoreLabel.textContent = won ? news.newBest ? 'New best time!' : record && record.bestTime < news.seconds ? `Time · best ${clock(record.bestTime)}` : 'Time' : 'Best time';
    scoreLabel.classList.toggle('best', Boolean(won && news.newBest));
    $('result-score').textContent = won ? clock(news.seconds) : record ? clock(record.bestTime) : '—';
    const reward = $('reward-flower');
    reward.hidden = !won;
    if (won) {
      const tier = news.ribbon, fresh = news.newRibbon;
      reward.innerHTML = `<span class="hall-rosette${fresh ? ' fresh' : ''}" data-ribbon="${tier}">${ribbonSVG(tier)}</span><div><span class="card-tag ${fresh ? 'green' : 'sky'}">${fresh ? 'New ribbon!' : 'Ribbon earned'}</span><strong>${ribbonName(tier)}</strong>${record && !fresh && Depths.hall.rank(record.ribbon) > Depths.hall.rank(tier) ? `<span class="reward-note">You hold the ${ribbonName(record.ribbon).toLowerCase()}</span>` : ''}</div>`;
      reward.setAttribute('aria-hidden', 'false');
      if (fresh) BloomSound.play('ribbon', { tier });
    }
    $('next-btn').hidden = !won; $('next-btn').textContent = 'Hall';
    $('next-btn').classList.toggle('button-primary', true); $('next-btn').classList.toggle('button-secondary', false);
    $('checkpoint-btn').hidden = true; if ($('waves-btn')) $('waves-btn').hidden = true;
    $('retry-btn').textContent = 'Rematch'; $('retry-btn').classList.toggle('primary', !won);
    $('result-garden-btn').hidden = won; $('result-garden-btn').textContent = 'Hall';
    showDialog('result-dialog'); celebrate(won);
    if (!won && $('retry-btn').focus) $('retry-btn').focus({ focusVisible: false });
  }
  // The end of a free taste. Played through, the card says what the unlock adds and offers it; a run that ends
  // early only gets another try, never an offer.
  function showTasteResult(won) {
    const level = Depths.level(game.plan.id);
    $('result-eyebrow').textContent = won ? 'Free taste done!' : 'Out of lives';
    $('result-title').textContent = won ? 'Nice!' : `Wave ${game.wave} of ${game.finalWave}`;
    $('result-message').textContent = won
      ? `Waves ${TASTE.waves + 1} to ${Depths.waveCount} of ${level.name}, and the ${Depths.total - level.id} levels below it, come with the one-time unlock.`
      : `${game.bloomedCount} blooms. The first ${TASTE.waves} waves of ${level.name} are free to try.`;
    $('result-stars').hidden = true;
    $('result-score').textContent = fmt(game.score);
    $('reward-flower').hidden = true;
    renderTasteOffer(won);
    $('retry-btn').textContent = won ? 'Play again' : 'Try again'; $('retry-btn').classList.toggle('primary', !won);
    showDialog('result-dialog'); celebrate(won);
  }
  // Bought from the card, the offer gives way to the full level.
  function renderTasteOffer(won) {
    const owned = depthsOwned(), level = Depths.level(game.plan.id);
    $('result-offer').hidden = !won || owned;
    $('result-offer').innerHTML = won && !owned ? `<span class="card-tag gold">Levels ${Depths.free + 1} to ${Depths.total}</span>${depthUnlockAction()}` : '';
    $('next-btn').hidden = !(won && owned && depthOpen(level.id)); $('next-btn').textContent = `Play ${level.name}`;
  }
  // Sharing: a short note with no spoilers and the link to the free web game. On a phone the share sheet opens;
  // elsewhere the note is copied, ready to paste. The daily garden shares a tiny picture of each shot, like a
  // word-game grid: a leaf for a miss, then a sprout, a tulip or a bouquet as more of the garden bloomed.
  // Configure the bridge's public link only after the site or store listing is live. A private
  // playtest must not copy a dead Pages URL or an owner-only link to a player's friends.
  const SHARE_URL = native?.links?.web || '';
  const DAILY_FIRST = Date.UTC(2026, 9, 1);
  function canShare(won) {
    if (!(native?.link || SHARE_URL)) return false;
    if (preview) return false;
    if (isTaste()) return false;
    if (isHall()) return false;
    if (isDepth() || isDaily()) return won;
    return isRush() && rushRecordBroken;
  }
  function shareNote() {
    const stars = n => `${'⭐'.repeat(n)} ${n}/3`;
    if (isDaily()) {
      const day = Math.round((Date.parse(`${game.level.id.slice(6)}T00:00:00Z`) - DAILY_FIRST) / 864e5) + 1, total = game.buds.length || 1;
      const shots = shotTrail.map(n => !n ? '🍂' : n / total < .25 ? '🌱' : n / total < .5 ? '🌷' : '💐').join('');
      return `Bloomshot daily garden #${day}\n${stars(game.stars)}\n${shots}`;
    }
    if (isDepth()) { const level = Depths.level(game.plan.id); return `Bloomshot · Level ${level.id}, ${level.name} 🌸\n${stars(game.stars)} · ${fmt(game.score)} points`; }
    return `Bloomshot · Meadow Rush 🌼\nNew best: wave ${game.wave} · ${fmt(game.score)} points`;
  }
  // The app's share helper picks the phone's sheet, the browser's, or the clipboard, and the link (the Play Store
  // page from the Android app). Without it, the browser's own sheet or the clipboard is used here.
  async function shareResult() {
    const url = native?.link || SHARE_URL, text = shareNote(), payload = { title: 'Bloomshot', text, url };
    if (!url) return;
    BloomSound.wake(); BloomSound.play('tap');
    if (native && typeof native.share === 'function') {
      let result;
      try { result = await native.share(payload); } catch (_) { result = { ok: false }; }
      if (result && result.cancelled) return;
      if (!result || !result.ok) toast('Sharing is not available here.');
      else if (result.via === 'copied') toast('Copied! Paste it in a chat.');
      return;
    }
    try { if (navigator.share) { await navigator.share(payload); return; } }
    catch (error) { if (error && error.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text}\n${url}`); toast('Copied! Paste it in a chat.'); }
    catch (_) { toast('Sharing is not available here.'); }
  }
  function rotateNearest(point) {
    if (!sayLines) return sayTogether(rotateNearest, point);
    if (!gate('rotate')) return false;
    const near = game.bumpers.find(b => b.kind !== 'rock' && Math.hypot(b.x - point.x, b.y - point.y) <= b.length / 2 + 14);
    if (!near) return false;
    // In Rush and the levels the petal's swing and the button's countdown already show the turn, so it is only announced.
    if (game.rotate(near.id)) { BloomSound.wake(); processEvents(); if (isRush()) say('Petal turned.'); else toast('Petal turned!'); }
    else if (isRush()) toast('Wait a moment to turn it again.');
    else if (game.status === 'aiming') toast(isChapter() ? 'One turn per seed.' : 'One turn per shot.');
    return true;
  }
  function coordinates(event) {
    const rect = canvas.getBoundingClientRect();
    const point = { x: clamp((event.clientX - rect.left) / rect.width * 420, 0, 420), y: clamp((event.clientY - rect.top) / rect.height * 560, 0, 560) };
    // While the finale camera leans in, a touch lands where the board is drawn, not where it would be unzoomed.
    return feel && feel.out.zoom > 1.001 ? Feel.toBoard(point, feel.out) : point;
  }
  function aimAt(point, deferTrace = false) {
    const dx = point.x - game.launcher.x, dy = Math.min(-35, point.y - game.launcher.y);
    angle = clamp(Math.atan2(dy, dx), -Math.PI + .16, -.16);
    pointer = point;
    // A touch screen can report several moves between paints. Keep the latest angle immediately, then
    // trace it once with the moving flowers in the next frame. Release always fires that latest angle.
    if (!deferTrace) { game.aim = game.trace(Math.cos(angle) * 400, Math.sin(angle) * 400); aimFeel(); }
  }
  // While a finger aims in Rush, the hint follows the pod: an empty one says to keep aiming (the line is hollow), a seed
  // in the cup says let go.
  const AIM_HINTS = ['Let go to fire.', 'Seed coming… keep aiming.', 'Max 5 seeds. Wait for one to land.'];
  const podEmpty = () => isRush() && game.pod < 1 && !(game.superBloom > 0);
  const aimHint = () => !isRush() ? AIM_HINTS[0] : game.balls.length >= 5 ? AIM_HINTS[2] : podEmpty() ? AIM_HINTS[1] : AIM_HINTS[0];
  const HELD = (window.BloomRush && BloomRush.HELD) || .2, REMEMBER = 4000, REMEMBER_CONE = .17;
  function launch(byKey) {
    if (!gate('fire')) { pointer = null; aiming = false; game.aim = []; remembered = null; nudgeTutorial(); return; }
    // How long the finger aimed: a held aim let go just before its seed regrows is kept for that seed. A quick tap that
    // sends a remembered aim counts as that aim, and so does a key press: the arrow keys aimed it on purpose.
    const held = remembered ? Infinity : byKey ? HELD : pressAt ? (performance.now() - pressAt) / 1000 : 0, shot = angle;
    const fired = game.fire(Math.cos(angle), Math.sin(angle), held);
    pointer = null; aiming = false; pressAt = 0; pressPoint = null;
    if (fired) {
      // A shot kept for its seed keeps its line on the board until it flies; the engine clears it at launch.
      remembered = null; if (!game.kept) game.aim = [];
      processEvents(); $('game-hint').textContent = isKoi() ? 'Let the water take it.' : isMoon() ? 'Let it fly.' : isRush() ? isDepth() ? depthHint() : rushHint() : 'Now drag to steer!';
      return;
    }
    // A quick tap while a kept shot waits for its seed changes nothing: its line comes back and the hint says so,
    // instead of wiping the line and claiming the pod is out of seeds just before that shot flies.
    if (game.kept) {
      remembered = null; game.aim = game.trace(game.kept.dx * 400, game.kept.dy * 400);
      if (isRush() && !game.over) { $('game-hint').textContent = 'Seed coming… your shot fires when it\u2019s in.'; processEvents(); }
      return;
    }
    // An aimed shot let go too early stays on the board, hollow until its seed is in, so one quick tap then sends it.
    remembered = held >= HELD && podEmpty() && !game.over && !isTutorial() ? { angle: shot, until: performance.now() + REMEMBER } : null;
    if (!remembered) game.aim = [];
    if (isRush() && !game.over) {
      // A dropped tap always says why: too many seeds in the air, an empty pod, or a blink too soon.
      $('game-hint').textContent = game.balls.length >= 5 ? AIM_HINTS[2] : remembered ? 'Too soon! Tap to fire when the seed is in.' : podEmpty() ? 'Out of seeds! Aim for quick hits to refill.' : 'Almost ready…';
      processEvents();
    }
  }
  // The endless run's hint follows what is happening, so it never contradicts the board.
  const rushHint = () => game.superBloom > 0 ? 'Super Bloom! Double points.' : game.splitReady ? 'Split is ready! Tap it mid-flight.' : 'Six direct hits charge your split.';
  function cancelInteraction() {
    const id = activePointer; activePointer = null;
    aiming = false; guiding = false; pointer = null; pressAt = 0; pressPoint = null; remembered = null;
    // A shot already kept for its seed keeps its line: the engine still fires it.
    if (game) { game.guide(null); if (!game.kept) game.aim = []; }
    if (id !== null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
  }
  // While the opening curtain (.6 s, art.js drawCurtain) still covers the board a tap or key fires nothing, so a
  // quick double tap on Play or Try again never sends a seed the player could not see. Animations off has no curtain.
  const curtainUp = () => Boolean(save.settings.motion && game && game.stage && game.time - game.stage.introAt < .6);
  canvas.addEventListener('pointerdown', event => {
    // A tap during the finale's gold sweep skips straight to the result, but only from a second after the win: a
    // player still hammering shots at the last flower never skips the moment they earned.
    if (game && game.status === 'won' && game.feel && game.feel.wonReal && !resultShown) {
      if (performance.now() / 1000 - (game.feel.wonReal || 0) < SKIP_GRACE) return;
      game.feel.sweeping = false; game.feel.waiting = false; if (feel) feel.reset(); resultAt = game.time; return;
    }
    if (route !== 'game' || activePointer !== null || !event.isPrimary || !['aiming', 'flying'].includes(game.status) || narrowLandscape.matches || countLeft > 0) return;
    if (curtainUp()) return;
    if (isChapter() && game.status === 'flying') return;
    if (isTutorial() && !tutorial.allows('fire') && !tutorial.allows('rotate')) { nudgeTutorial(); return; }
    event.preventDefault(); BloomSound.wake(); canvas.focus({ preventScroll: true });
    const point = coordinates(event);
    if (!isRush() && game.status === 'flying') { guiding = true; pointer = point; activePointer = event.pointerId; canvas.setPointerCapture(event.pointerId); game.guide(point); return; }
    // In Rush and the levels a touch on the board always aims; only Turn petal (or R) turns the petal there, so aiming
    // past it in a hurry never turns it by accident. The calm puzzle boards still turn it with a tap.
    if (!isRush() && rotateNearest(point)) return;
    if (point.y > game.launcher.y + 24) { toast('Aim above the seed, then let go.'); return; }
    aiming = true; activePointer = event.pointerId; canvas.setPointerCapture(event.pointerId);
    pressAt = performance.now(); pressPoint = point;
    // A remembered aim stays put for a quick tap on or near its line, until the finger moves or holds; a tap anywhere
    // else aims there instead, so a seed never flies somewhere the player did not touch.
    const toward = Math.atan2(Math.min(-35, point.y - game.launcher.y), point.x - game.launcher.x);
    if (remembered && isRush() && Math.abs(toward - remembered.angle) < REMEMBER_CONE) { angle = remembered.angle; game.aim = game.trace(Math.cos(angle) * 400, Math.sin(angle) * 400); }
    else { remembered = null; aimAt(point); }
    $('game-hint').textContent = aimHint();
  });
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== activePointer) return;
    if (guiding && game.status === 'flying') { pointer = coordinates(event); game.guide(pointer); return; }
    if (!aiming || !(isRush() || game.status === 'aiming')) return;
    const at = coordinates(event);
    if (remembered && pressPoint && Math.hypot(at.x - pressPoint.x, at.y - pressPoint.y) < 14) return;
    remembered = null; aimAt(at, isRush());
  });
  canvas.addEventListener('pointerup', event => {
    if (event.pointerId !== activePointer) return;
    activePointer = null;
    if (guiding) { guiding = false; pointer = null; game.guide(null); return; }
    if (!aiming) return;
    const rect = canvas.getBoundingClientRect();
    const outside = event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom;
    if (outside) { aiming = false; pointer = null; pressAt = 0; pressPoint = null; remembered = null; game.aim = []; return; }
    launch();
  });
  canvas.addEventListener('pointercancel', event => { if (event.pointerId === activePointer) cancelInteraction(); });
  canvas.addEventListener('lostpointercapture', event => { if (event.pointerId === activePointer) cancelInteraction(); });
  canvas.addEventListener('keydown', event => {
    if (route !== 'game' || holding()) return;
    if (!isRush() && !isChapter() && game.status === 'flying' && event.key.startsWith('Arrow')) {
      event.preventDefault();
      const target = game.guideTarget || { x: 210, y: 230 };
      game.guide({ x: target.x + (event.key === 'ArrowLeft' ? -60 : event.key === 'ArrowRight' ? 60 : 0), y: target.y + (event.key === 'ArrowUp' ? -60 : event.key === 'ArrowDown' ? 60 : 0) });
      return;
    }
    if (game.status !== 'aiming' && !(isRush() && game.status === 'flying')) return;
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', ' ', 'Enter', 'r', 'R', 's', 'S'].includes(event.key)) event.preventDefault();
    BloomSound.wake();
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') angle -= Math.PI / 60;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') angle += Math.PI / 60;
    angle = clamp(angle, -Math.PI + .16, -.16);
    if (event.key === ' ' || event.key === 'Enter') { if (!event.repeat && !curtainUp()) launch(true); }
    else if (isRush() && event.key.toLowerCase() === 's') { if (!gate('split')) nudgeTutorial(); else if (game.split()) processEvents(); }
    else if (event.key.toLowerCase() === 'r') { if (game.bumpers[0]) rotateNearest(game.bumpers[0]); }
    else if (isRush() && /^[1-4]$/.test(event.key)) usePower(Powers.ids[Number(event.key) - 1]);
    else game.aim = game.trace(Math.cos(angle) * 400, Math.sin(angle) * 400);
  });
  canvas.addEventListener('keyup', event => { if (event.key.startsWith('Arrow') && game.status === 'flying') game.guide(null); });
  canvas.addEventListener('blur', cancelInteraction);
  window.addEventListener('blur', cancelInteraction);
  const rotateButton = document.createElement('button'); rotateButton.id = 'rotate-btn'; rotateButton.type = 'button'; rotateButton.className = 'turn-petal-btn'; rotateButton.textContent = 'Turn petal';
  $('restart-btn').parentElement.insertBefore(rotateButton, $('restart-btn'));
  rotateButton.addEventListener('click', () => { if (countLeft > 0) return; if (!gate('rotate')) nudgeTutorial(); else if (game.bumpers[0]) rotateNearest(game.bumpers[0]); });
  function openRush() { if (preview) exitPreview(); if (isRush() && !isDepth() && !game.over) { closeDialogs(); resumeBoard(); } else startLevel({ id: 'rush', name: 'Meadow Rush' }); }
  function openLevels() { if (preview) exitPreview(); closeDialogs(); setRoute('levels'); }
  function showUnlock() { const card = $('depth-unlock'); if (card) card.scrollIntoView({ behavior: save.settings.motion ? 'smooth' : 'auto', block: 'center' }); }
  function startDepth(id, taste, from, resume) { if (id === freshDepth) freshDepth = 0; if (preview) exitPreview(); startLevel({ id: 'rush', depth: id, name: Depths.level(id).name, taste: Boolean(taste), from: taste ? 1 : from || (reviewBosses ? 10 : 1), resume: taste ? null : resume || null }, { theme: depthTheme(id) }); }
  function replay() { if (isHall()) startHall(game.plan.id); else if (isDepth()) startDepth(game.plan.id, isTaste()); else startLevel(game.level, { preview, theme }); }
  // Restart sits next to Split, so a run with progress asks for a second tap within two seconds. Starting an endless
  // run over keeps its best score and wave (it pays nothing: only a finished run earns seeds and counts).
  let restartArmed = null;
  function armRestart(on) {
    restartArmed = on ? performance.now() : null;
    const button = $('restart-btn'), label = button.querySelector ? button.querySelector('span') : null;
    button.classList.toggle('armed', on);
    // The 'Tap again' tip sits over the end of the hint line, so the hint steps back while it shows.
    if (document.body && document.body.dataset) document.body.dataset.restart = on ? 'armed' : '';
    if (label) label.textContent = on ? 'Tap again' : 'Restart';
    button.setAttribute('aria-label', on ? 'Tap again to restart' : 'Restart this game');
  }
  const runProgress = () => isRush() && !isTutorial() && !preview && !game.over && (game.score > 0 || game.wave > (game.startWave || 1));
  function restartTap() {
    if (runProgress() && restartArmed === null) { armRestart(true); haptic('tap'); say('Tap Restart again to start over.'); return; }
    restartNow();
  }
  function restartNow() {
    if (restartArmed !== null) armRestart(false);
    // Starting a kept level run over lets it go at once, so the map never offers the run that was given up. Restarting
    // another board still waiting for its first seed leaves the kept run alone.
    keepRushBest(); if (keepsRun()) dropRun(); replay();
  }
  // An endless run set aside (started over, or the page hidden, since the phone may then close the app) keeps the best
  // score and wave it has passed. The result at the end of the run still compares with the best from before it.
  function keepRushBest() {
    if (!runProgress() || isDepth() || !(game.score > save.rush.best || game.wave > save.rush.bestWave)) return;
    if (game.rushBefore === undefined) game.rushBefore = save.rush.best;
    save.rush.best = Math.max(save.rush.best, game.score); save.rush.bestWave = Math.max(save.rush.bestWave, game.wave); persist();
  }
  // Pause: the round button in the header, or on its own when the phone hides the game. Only a run still being played
  // pauses: never the tutorial, a preview, a won or lost board, or over a result card. Resume counts 3, 2, 1 over the
  // dimmed board (a short 'Ready…' with Animations off) before anything moves; Restart on the card needs no second tap.
  const COUNT = { step: .6, numbers: 3, still: 1.2 };
  const countSpan = () => save.settings.motion ? COUNT.step * COUNT.numbers : COUNT.still;
  const pausable = () => route === 'game' && isRush() && !isTutorial() && !preview && !game.over && !resultShown && !$('result-dialog').open;
  const boardLine = () => isHall() ? `Guardian Hall · ${Depths.bosses[game.plan.id - 1].name}` : isDepth() ? `Level ${game.plan.id} · wave ${game.wave} of ${game.finalWave}` : `Meadow Rush · wave ${game.wave} · ${fmt(game.score)} points`;
  // A run picked up from the map says where it is, the way each wave start does, before the count.
  const livesLeft = () => `${game.lives} ${game.lives === 1 ? 'life' : 'lives'} left.`, whereLine = () => `${boardLine()}. ${livesLeft()}`;
  function pauseGame(auto = false) {
    // Coming back from another app with nothing yet moving (no seed fired) needs no card.
    if (!pausable() || (auto && !game.started)) return false;
    countLeft = 0; renderCount(); cancelInteraction();
    // Settings or How to play give way to the Paused card; their changes are already saved.
    for (const id of dialogs) if (id !== 'pause-dialog' && id !== 'result-dialog') closeDialog(id);
    $('pause-where').textContent = boardLine();
    $('pause-guide').hidden = !isDepth(); // Who's who is the levels' guide
    if (!$('pause-dialog').open) { showDialog('pause-dialog'); if (!auto) { BloomSound.wake(); BloomSound.play('tap'); } }
    say(`Paused. ${boardLine()}.`);
    return true;
  }
  function startCount(lead = '') {
    if (route !== 'game' || !inProgress() || isTutorial()) return;
    countLeft = countSpan(); countShown = ''; renderCount(); cancelInteraction();
    // Callouts frozen behind the pause ("Wave clear!", a trick stamp, praise, score pops) are stale by now and would sit
    // half hidden round the count, so they go, as at a wave's clear; ribbons and name cards stay. So does the Super Bloom
    // or Lullaby explainer while its effect still runs (`live`): the first Super Bloom's is never shown again.
    game.floaters = game.floaters.filter(item => item.live ? game[item.live] > 0 : !['wave', 'mood', 'combo', 'bonus', 'pop', 'trick'].includes(item.kind));
    say(`${lead}${save.settings.motion ? 'Get ready. 3, 2, 1.' : 'Get ready.'}`);
  }
  function renderCount() {
    const box = $('resume-count'), on = countLeft > 0 && route === 'game';
    put(box, 'hidden', !on);
    if (!on) { countShown = ''; return; }
    const text = save.settings.motion ? String(Math.min(COUNT.numbers, Math.ceil(countLeft / COUNT.step - 1e-9))) : 'Ready…';
    if (text === countShown) return;
    countShown = text; put($('resume-number'), 'textContent', text); putData(box, 'mode', save.settings.motion ? 'count' : 'ready');
    // Each number pops in on its own (two names, so the same animation plays again), with a soft tick.
    if (save.settings.motion) { putData(box, 'tick', box.dataset.tick === 'a' ? 'b' : 'a'); BloomSound.play('tap'); }
  }
  // Picking a run up from the map counts in too, so a waiting board never starts the instant it shows.
  function resumeBoard() { setRoute('game'); startCount(`${whereLine()} `); }
  $('pause-btn').addEventListener('click', () => pauseGame(false));
  $('pause-resume').addEventListener('click', () => { BloomSound.wake(); closeDialog('pause-dialog'); startCount(); });
  $('pause-restart').addEventListener('click', () => { BloomSound.wake(); closeDialog('pause-dialog'); restartNow(); });
  $('pause-levels').addEventListener('click', () => { BloomSound.wake(); closeDialog('pause-dialog'); leaveBoard(); });
  $('pause-settings').addEventListener('click', () => { updateSettings(); showDialog('settings-dialog'); });
  // Sound and How to play moved off the slim game HUD onto the Paused card; How to play stacks over it like Settings.
  $('pause-sound').addEventListener('click', () => { save.settings.sound = !save.settings.sound; BloomSound.wake(); updateSettings(); persist(); if (save.settings.sound) BloomSound.play('tap'); say(save.settings.sound ? 'Sound on' : 'Sound off'); });
  $('pause-help').addEventListener('click', () => { BloomSound.wake(); BloomSound.play('tap'); $('help-btn').click(); });
  // Who's who from the Paused card: How to play opens on just the guide (the other sections are hidden and the
  // title says Who's who), at this level's group. It stacks over the Paused card, so closing it (the x, which stays
  // at the top while the guide scrolls, Escape or a tap outside) leaves the run paused on the card.
  $('pause-guide').addEventListener('click', () => {
    BloomSound.wake(); BloomSound.play('tap');
    for (const id of ['levels-help', 'rush-help', 'campaign-help', 'moon-help', 'koi-help']) $(id).open = false;
    $('help-dialog').dataset.only = 'guide'; $('help-title').textContent = "Who's who";
    $('guide-help').open = true;
    $('tutorial-replay').hidden = true; showDialog('help-dialog');
    guideCount(); guideShown();
  });
  // Escape or a tap outside the card also resumes, through the same count. The close event arrives a moment late, so a
  // card that has opened again by then (the phone hid once more) stays a plain pause.
  $('pause-dialog').addEventListener('close', () => { if (countLeft <= 0 && !$('pause-dialog').open) startCount(); });
  // Help, Settings or the privacy page opened mid-run hold the board without the Paused card; closing the last of them
  // counts back in too. The check waits a microtask, so a card that gives way to another (privacy back to Settings,
  // Settings to the Paused card) is not taken for the last one closing.
  // The frame loop catches the same moment first (the close event can come a frame late, after play has moved).
  for (const id of ['help-dialog', 'settings-dialog', 'privacy-dialog']) $(id).addEventListener('close', () => Promise.resolve().then(cardsClosed));
  function cardsClosed() { if (dialogs.some(id => $(id).open)) return; cardsUp = false; if (countLeft <= 0) startCount(); }
  // The tutorial plays on the Sunny Meadow board. Finishing it (or skipping) marks it seen; the first time through
  // it leads straight into level 1, and it can be played again from How to play.
  function startTutorial() { if (preview) exitPreview(); startLevel({ id: 'rush', name: 'How to play', tutorial: true }, { theme: depthTheme(1) }); }
  function endTutorial(play) {
    if (!tutorial) return;
    tutorial.finish(); tutorial = null; tutorialKey = ''; document.body.dataset.tutorial = ''; document.body.dataset.tutorialPhase = ''; $('tutorial').hidden = true;
    // The powerups, Split and the petal are taught later, in play, so the one-time powerups tip still comes.
    const first = !save.tutorial; save.tutorial = true; persist();
    if (play) { startDepth(1); return; }
    startLevel({ id: 'rush', name: 'Meadow Rush' }, { behind: true }); setRoute(landingView());
    if (first) toast('You can play the tutorial again from the ? button.');
  }
  function nudgeTutorial() { if (!isTutorial()) return; BloomSound.play('tap'); $('tutorial').dataset.nudge = String(++tutorialNudges % 2); }
  // The card, the spotlight on the control it names, and a ghost finger showing the drag for a shot.
  function tutorialRect(target) {
    if (target === 'board') return canvas.getBoundingClientRect();
    // The petal is lit where it sits on the board, with room for its turn ring.
    if (target === 'petal') {
      const petal = game.bumpers.find(b => b.id === 'petal'); if (!petal) return null;
      const board = canvas.getBoundingClientRect(), sx = board.width / 420, sy = board.height / 560, r = (petal.length * .62 + 8) * sx;
      return { left: board.left + petal.x * sx - r, top: board.top + petal.y * sy - r, width: r * 2, height: r * 2 };
    }
    const el = target.startsWith('power:') ? $(Object.keys(TRAY).find(group => TRAY[group].includes(target.slice(6)))).querySelector(`[data-power="${target.slice(6)}"]`) : $(target);
    return el ? el.getBoundingClientRect() : null;
  }
  function renderTutorial() {
    const box = $('tutorial');
    if (!isTutorial() || route !== 'game') { box.hidden = true; return; }
    const v = tutorial.view(), done = v.phase === 'finale' || v.phase === 'end';
    box.hidden = false;
    const key = `${v.phase}|${v.number}|${v.title}|${v.text}|${v.target}`;
    if (key !== tutorialKey) {
      const fresh = v.phase === 'prompt' && !tutorialKey.startsWith(`prompt|${v.number}|${v.title}|${v.text}|`);
      tutorialKey = key;
      $('tutorial-step').textContent = done ? 'All done' : `${v.number} of ${v.total}`;
      $('tutorial-title').textContent = v.title; $('tutorial-text').textContent = v.text;
      $('tutorial-go').hidden = v.phase !== 'end'; $('tutorial-skip').hidden = done;
      $('tutorial-go').textContent = save.depths[1]?.stars ? 'Back to the levels' : 'Play level 1';
      box.dataset.phase = v.phase; document.body.dataset.tutorialPhase = v.phase;
      // Every taught control sits below the card, including the bottom power row. The last card moves to the bottom,
      // where the controls have stepped aside, so the closing burst at the top stays in view and its button is in reach.
      box.dataset.place = done ? 'low' : 'high';
      $('tutorial-dim').hidden = $('tutorial-spot').hidden = !v.target; $('tutorial-spot-2').hidden = !v.also;
      $('tutorial-finger').hidden = !v.finger || !save.settings.motion;
      if (fresh) { say(`${v.title}. ${v.text}`); if (tutorial.index > 0 || tutorial.prompt > 0) BloomSound.play('tap'); }
      if (v.phase === 'show') BloomSound.play('shimmer', { combo: 5 });
    }
    if (!v.target) return;
    // Everything dims except a hole around each thing the card names, and each gets its own ring.
    [[v.target, 'tutorial-spot', 'tutorial-hole-1'], [v.also, 'tutorial-spot-2', 'tutorial-hole-2']].forEach(([target, ring, hole]) => {
      const rect = target && tutorialRect(target);
      if (!rect) { $(hole).setAttribute('width', 0); $(hole).setAttribute('height', 0); return; }
      const pad = target === 'board' || target.startsWith('power:') ? 4 : target === 'petal' ? 0 : 8;
      const left = rect.left - pad, top = rect.top - pad, width = rect.width + pad * 2, height = rect.height + pad * 2;
      const shape = target === 'board' ? 'board' : 'round', spot = $(ring).style;
      $(ring).dataset.shape = shape;
      spot.left = `${left}px`; spot.top = `${top}px`; spot.width = `${width}px`; spot.height = `${height}px`;
      for (const [name, value] of Object.entries({ x: left, y: top, width, height, rx: shape === 'board' ? 22 : Math.min(width, height) / 2 })) $(hole).setAttribute(name, value);
    });
    if (v.finger) {
      const board = canvas.getBoundingClientRect(), sx = board.width / 420, sy = board.height / 560, finger = $('tutorial-finger').style;
      finger.left = `${board.left + Tutorial.launcher.x * sx}px`; finger.top = `${board.top + (Tutorial.launcher.y - 26) * sy}px`;
      finger.setProperty('--dx', `${(v.finger[0] - Tutorial.launcher.x) * sx}px`); finger.setProperty('--dy', `${(v.finger[1] - Tutorial.launcher.y + 26) * sy}px`);
    }
  }
  $('rush-btn').addEventListener('click', openHome);
  $('home-continue').addEventListener('click', playContinue);
  $('home-rush').addEventListener('click', () => { BloomSound.wake(); openRush(); });
  $('home-levels').addEventListener('click', () => { BloomSound.wake(); BloomSound.play('tap'); openLevels(); });
  $('home-rank').addEventListener('click', openStyle);
  $('levels-rush-btn').addEventListener('click', openRush);
  $('hall-btn').addEventListener('click', () => { BloomSound.wake(); BloomSound.play('tap'); openHall(); });
  $('hall-back').addEventListener('click', () => { BloomSound.wake(); BloomSound.play('tap'); setRoute('levels'); });
  $('hall-list').addEventListener('click', event => {
    const button = event.target.closest('[data-hall]'); if (!button) return;
    const id = Number(button.dataset.hall); BloomSound.wake();
    if (!hallOpen(id)) { BloomSound.play('tap'); renderHall(); return; }
    if (hallGoing() === id) resumeBoard(); else startHall(id);
  });
  // After a relaunch this card is often the first tap, so it wakes the sound for the count-in and the level.
  $('resume-btn').addEventListener('click', () => { BloomSound.wake(); if (inProgress() && !isHall()) { resumeBoard(); return; } const kept = keptRun(); if (kept) resumeRun(kept); else renderLevels(); });
  $('depth-map').addEventListener('click', event => {
    const buy = event.target.closest('[data-buy]'); if (buy) { buyProduct(buy); return; }
    const pick = event.target.closest('[data-waves]'); if (pick) { openWaves(Number(pick.dataset.waves)); return; }
    const card = event.target.closest('[data-depth]'); if (!card) return;
    const id = Number(card.dataset.depth), level = Depths.level(id); if (!level) return;
    BloomSound.wake();
    // A level run the phone closed is picked up from its level's card. While a paid level's run waits on the store's
    // answer, the tap says it is checking (resumeRun), never that the level is for sale, and never starts the taste,
    // whose first seed would let the owner's run go.
    const held = inProgress() && !isHall() ? null : keptRun();
    if (held && held.level === id) { resumeRun(held); return; }
    if (!depthPaid(id) && id === TASTE.level && tasteOpen()) { if (inProgress() && isTaste()) resumeBoard(); else startDepth(id, true); return; }
    // A deeper level scrolls to the unlock card, which says the rest (a toast would sit on top of it).
    if (!depthPaid(id)) { BloomSound.play('tap'); if (id === TASTE.level) toast(`Clear level ${id - 1} to try ${level.name} free.`); else say(`${level.name} is part of levels ${Depths.free + 1} to ${Depths.total}.`); showUnlock(); return; }
    if (!depthOpen(id)) { BloomSound.play('tap'); toast(`Clear level ${id - 1} to open ${level.name}.`); return; }
    // Tapping the level already being played picks it up where it was.
    if (inProgress() && isDepth() && !isHall() && game.plan.id === id) resumeBoard(); else startDepth(id);
  });
  $('garden-rush-btn').addEventListener('click', openRush);
  for (const group of Object.keys(TRAY)) $(group).addEventListener('click', event => { const chip = event.target.closest('[data-power]'); if (chip) usePower(chip.dataset.power); });
  $('power-shelf').addEventListener('click', event => { const button = event.target.closest('[data-buy]'); if (button) buyPower(button); });
  $('split-btn').addEventListener('click', () => { if (countLeft > 0) return; BloomSound.wake(); if (!gate('split')) nudgeTutorial(); else if (game.split()) processEvents(); });
  $('restart-btn').addEventListener('click', restartTap);
  // A Moon trial or Koi pool goes back to its own list of trials; everything else to the levels or the meadow.
  function leaveBoard() { if (isHall()) setRoute('hall'); else if (isChapter()) { const world = game.level.worldId; setRoute('worlds'); openWorld(world); } else setRoute(isRush() ? 'levels' : 'garden'); }
  $('back-btn').addEventListener('click', () => { if (preview) exitPreview(); else leaveBoard(); });
  $('garden-btn').addEventListener('click', () => { if (preview) exitPreview(); setRoute('garden'); });
  // From a finished meadow or a seed reward, the Collection opens on the seed style the copy just named, flying in the
  // preview with its Grow button in view, so the next tap grows it.
  function showSeedStyles() {
    setRoute('collection');
    const next = styleGoal(BloomGarden.summary(save.garden));
    if (next) { keepsakePreview = next.id; showcase.t = 0; showcase.dirty = true; renderKeepsakes(); }
    revealPreview();
  }
  $('grow-garden-btn').addEventListener('click', () => { closeDialogs(); if ($('grow-garden-btn').dataset.to === 'collection') showSeedStyles(); else setRoute('garden'); });
  $('meadow-styles-btn').addEventListener('click', showSeedStyles);
  $('plot-markers').addEventListener('click', event => {
    const button = event.target.closest('[data-plot]'); if (!button) return;
    save.garden = BloomGarden.select(save.garden, button.dataset.plot); persist(); renderMeadow();
    BloomSound.wake(); BloomSound.play('tap');
  });
  // A planting that also finishes today's goal says both in one announcement (sayTogether).
  $('plant-btn').addEventListener('click', saidTogether(() => {
    const id = save.garden.selectedId, fromStage = save.garden.levels[id];
    const planted = BloomGarden.plant(save.garden, id); if (!planted.success) return;
    save.garden = planted.state;
    const goals = trackGoals({ type: 'meadow' }); persist(); renderMeadow();
    growth = { plotId: id, fromStage, started: performance.now() };
    BloomSound.wake(); BloomSound.play('plant', { x: BloomMeadow.plots.find(p => p.id === id).x });
    haptic('tap');
    // As growing and building do: the planting first, then the goal it finished (the toast is not read out on its own).
    const news = goals.paid ? `${goalNews(goals)} +${goals.paid} seeds.` : '';
    if (news) toast(news, false);
    say(`${BloomGarden.plots.find(p => p.id === id).name} ${fromStage ? 'grew' : 'planted'}. ${news ? `${news} ` : ''}${save.garden.seeds} seeds left.`);
  }));
  $('friend-spots').addEventListener('click', event => {
    const spot = event.target.closest('[data-friend]'); if (spot) greetFriend(spot.dataset.friend);
  });
  $('friend-grid').addEventListener('click', event => {
    const card = event.target.closest('[data-friend]'); if (!card) return;
    const friend = BloomGarden.decor.map(d => d.friend).find(f => f.id === card.dataset.friend); if (!friend) return;
    BloomSound.wake(); BloomSound.play('friend', { kind: friend.kind }); haptic('tick');
    card.classList.remove('wiggle'); void card.offsetWidth; card.classList.add('wiggle');
    toast(`${friend.name}: ${friend.says}`);
  });
  $('decor-grid').addEventListener('click', event => {
    const card = event.target.closest('[data-decor]'); if (!card) return;
    const id = card.dataset.decor, piece = BloomGarden.decor.find(d => d.id === id); if (!piece) return;
    BloomSound.wake();
    const built = BloomGarden.build(save.garden, id);
    if (!built.success) {
      BloomSound.play('tap');
      if (built.reason === 'insufficient-seeds') { const need = built.cost - save.garden.seeds; toast(`${need} more ${need === 1 ? 'seed' : 'seeds'} for the ${lower(piece.name)}.`); }
      return;
    }
    save.garden = built.state;
    const goals = trackGoals({ type: 'meadow' }); persist(); renderMeadow();
    growth = { decorId: id, started: performance.now() };
    const spot = BloomMeadow.decor.find(d => d.id === id);
    BloomSound.play('plant', { x: spot.x }); haptic('surge');
    toast(goals.paid ? `${piece.name} built! Goal done, +${goals.paid} seeds.` : `${piece.name} built!`, false);
    say(`${piece.name} built. ${goals.paid ? `Goal done, +${goals.paid} seeds. ` : ''}${save.garden.seeds} seeds left.`);
    const map = meadowCanvas.getBoundingClientRect();
    if (map.top < 0 || map.bottom > window.innerHeight) meadowCanvas.scrollIntoView({ behavior: save.settings.motion ? 'smooth' : 'auto', block: 'center' });
  });
  $('hedge-grid').addEventListener('click', event => {
    const card = event.target.closest('[data-hedge]'); if (!card) return;
    const id = card.dataset.hedge, item = BloomGarden.hedges.find(h => h.id === id); if (!item) return;
    BloomSound.wake();
    const trimmed = BloomGarden.trim(save.garden, id);
    if (!trimmed.success) {
      BloomSound.play('tap');
      if (trimmed.reason === 'locked') toast('Finish your meadow to open the Hedge Garden.');
      else if (trimmed.reason === 'insufficient-seeds') { const need = trimmed.cost - save.garden.seeds; toast(`${need} more ${need === 1 ? 'seed' : 'seeds'} for the ${lower(item.name)}.`); }
      return;
    }
    save.garden = trimmed.state;
    const goals = trackGoals({ type: 'meadow' }); persist(); renderMeadow();
    hedgeGrowth = { id, started: performance.now() };
    const spot = BloomMeadow.hedgeSpots.find(h => h.id === id);
    BloomSound.play('hedge', { x: spot ? spot.x : 210 }); haptic('surge');
    const left = save.garden.seeds, all = BloomGarden.normalize(save.garden).hedges.length === BloomGarden.hedges.length;
    toast(`${item.name} trimmed!${all ? ' The Hedge Garden is complete!' : ''}${goals.paid ? ` Goal done, +${goals.paid} seeds.` : ''}`, false);
    say(`${item.name} trimmed.${all ? ' The Hedge Garden is complete!' : ''} ${goals.paid ? `Goal done, +${goals.paid} seeds. ` : ''}${left} seeds left.`);
    const map = hedgeCanvas.getBoundingClientRect();
    if (map.top < 0 || map.bottom > window.innerHeight) hedgeCanvas.scrollIntoView({ behavior: save.settings.motion ? 'smooth' : 'auto', block: 'center' });
  });
  // A goal goes where it is played, from the goal list in the meadow and from the Today strip on the Levels map.
  function goGoal(event) {
    const button = event.target.closest('[data-goal]'); if (!button || button.getAttribute('aria-disabled') === 'true') return;
    BloomSound.wake(); BloomSound.play('tap');
    const play = button.dataset.goal, scroll = { behavior: save.settings.motion ? 'smooth' : 'auto', block: 'center' };
    if (play === 'hall') openHall();
    else if ((play === 'rush' || play === 'levels') && route === 'levels') {
      // Already on the map: bring up the level to play next, or Meadow Rush once every level is cleared.
      const next = $('depth-map').querySelector?.('.depth-card.next') || (play === 'levels' ? $('depth-map').querySelector?.('.depth-card') : null) || $('levels-rush-btn');
      next.scrollIntoView(scroll); next.focus?.({ preventScroll: true });
    } else if (play === 'rush' || play === 'levels') {
      // From the Play home: the map opens with the level to play next brought up.
      openLevels();
      const next = $('depth-map').querySelector?.('.depth-card.next') || (play === 'levels' ? $('depth-map').querySelector?.('.depth-card') : null) || $('levels-rush-btn');
      next.scrollIntoView(scroll);
    }
    else if (play === 'daily') startLevel(BloomLevels.dailyLevel(localDate()));
    else if (play === 'puzzles') openWorld('meadow');
    else if (play === 'moon' || play === 'koi') openWorld(play);
    else if (play === 'meadow') {
      if (route !== 'garden') { if (preview) exitPreview(); closeDialogs(); setRoute('garden'); }
      meadowCanvas.scrollIntoView(scroll);
    }
  }
  $('goals-list').addEventListener('click', goGoal);
  $('today-goals').addEventListener('click', goGoal);
  $('collection-btn').addEventListener('click', () => { if (preview) exitPreview(); setRoute('collection'); });
  $('keepsake-shelf').addEventListener('click', event => {
    const buy = event.target.closest('[data-buy]'); if (buy) { buyProduct(buy); return; }
    const grow = event.target.closest('[data-grow]'); if (grow) { growKeepsake(grow.dataset.grow); return; }
    const card = event.target.closest('[data-keepsake]'); if (card) chooseKeepsake(card.dataset.keepsake);
  });
  $('worlds-btn').addEventListener('click', () => { if (preview) exitPreview(); else setRoute('worlds'); });
  $('level-grid').addEventListener('click', event => { const button = event.target.closest('[data-level]'); if (button && unlocked(Number(button.dataset.level))) startLevel(levels.find(l => l.id === Number(button.dataset.level))); });
  $('worlds-grid').addEventListener('click', event => { const button = event.target.closest('[data-world]'); if (button) openWorld(button.dataset.world); });
  $('world-detail').addEventListener('click', event => {
    const buy = event.target.closest('[data-buy]'); if (buy) { buyProduct(buy); return; }
    const button = event.target.closest('[data-trial]'); if (!button || !chapters[button.dataset.chapter]) return;
    const world = button.dataset.chapter, list = chapters[world].levels, index = list.findIndex(level => level.id === button.dataset.trial);
    if (index < 0) return;
    if (!trialPaid(world, list[index])) { toast('This pool is part of the full Koi Conservatory.'); return; }
    if (trialOpen(world, index)) startLevel(list[index]);
  });
  $('reward-flower').addEventListener('click', event => {
    const wear = event.target.closest('[data-wear]'); if (!wear || !keepsakeOpen(wear.dataset.wear)) return;
    save.keepsake = wear.dataset.wear; persist(); BloomSound.wake(); BloomSound.play('tap');
    wear.disabled = true; wear.textContent = 'Wearing'; toast(`Wearing ${Keepsakes.byId[save.keepsake].name}!`);
  });
  $('result-unlock').addEventListener('click', event => {
    const wear = event.target.closest('[data-rank-wear]'); if (!wear) return;
    BloomSound.wake();
    if (!wearLook(wear.dataset.rankKind, wear.dataset.rankWear)) return;
    for (const button of $('result-unlock').querySelectorAll?.(`[data-rank-kind="${wear.dataset.rankKind}"]`) || []) { button.disabled = false; button.textContent = 'Wear it'; }
    wear.disabled = true; wear.textContent = 'Wearing'; toast(`Wearing the ${Rank.byId[wear.dataset.rankWear].name}!`);
  });
  $('collection-rank').addEventListener('click', openStyle);
  $('style-dialog').addEventListener('close', () => { if (route === 'collection') renderRankCard($('collection-rank')); if (route === 'home') renderHome(); });
  $('style-trails').addEventListener('click', styleTap);
  $('style-pods').addEventListener('click', styleTap);
  $('close-style').addEventListener('click', () => closeDialog('style-dialog'));
  $('daily-btn').addEventListener('click', () => startLevel(BloomLevels.dailyLevel(localDate())));
  $('retry-btn').addEventListener('click', replay);
  $('share-btn').addEventListener('click', shareResult);
  $('result-offer').addEventListener('click', event => { const buy = event.target.closest('[data-buy]'); if (buy) buyProduct(buy); });
  $('result-garden-btn').addEventListener('click', () => { closeDialogs(); if (preview) exitPreview(); else leaveBoard(); });
  $('next-btn').addEventListener('click', () => {
    closeDialogs(); if (preview) { exitPreview(); return; }
    if (isHall()) { setRoute('hall'); return; }
    if (isDepth()) {
      const id = isTaste() ? game.plan.id : game.plan.id + 1;
      if (Depths.level(id) && depthOpen(id)) startDepth(id);
      else if (id === TASTE.level && tasteOpen()) startDepth(id, true);
      else { setRoute('levels'); if (Depths.level(id) && !depthPaid(id)) showUnlock(); }
      return;
    }
    const next = isChapter() ? nextTrial(game.level) : levels.find(l => l.id === game.level.id + 1);
    if (isChapter() && (!next || !trialPaid(game.level.worldId, next))) { const world = game.level.worldId; setRoute('worlds'); openWorld(world); }
    else if (next) startLevel(next); else setRoute('garden');
  });
  function exitPreview() {
    closeDialogs();
    if (returnSession) {
      const session = returnSession; returnSession = null;
      game = session.game; theme = session.theme; preview = false; angle = session.angle;
      displayScore = session.displayScore; resultAt = session.resultAt; resultShown = session.resultShown; newFlower = session.newFlower; newKeepsake = session.newKeepsake; rushRecordBroken = session.rushRecordBroken;
      runId = session.runId; runAward = session.runAward; runBouquet = session.runBouquet; runGoals = session.runGoals; runWreath = session.runWreath;
      aiming = false; guiding = false; pointer = null; remembered = null; pressPoint = null; game.aim = []; accumulator = 0; lastFrame = 0; hudKey = '';
      document.body.dataset.theme = theme; document.body.dataset.mode = isRush() ? 'rush' : 'campaign';
      document.body.dataset.world = isChapter() ? game.level.worldId : 'meadow';
      $('split-btn').hidden = !isRush();
      $('level-label').textContent = session.label; $('level-name').textContent = session.name; $('game-hint').textContent = session.hint;
      canvas.setAttribute('aria-label', session.aria); updateHud();
    } else startLevel(levels[save.lastLevel - 1] || levels[0]);
    setRoute('worlds');
  }
  $('world-preview-btn').addEventListener('click', () => {
    if (!currentWorld) return;
    if (chapters[currentWorld.id]) { const level = chapters[currentWorld.id].levels.find(item => item.id === $('world-preview-btn').dataset.trial); if (level) startLevel(level); return; }
    if (!preview) returnSession = { game, theme, angle, displayScore, resultAt, resultShown, newFlower, newKeepsake, rushRecordBroken, runId, runAward, runBouquet, runGoals, runWreath, label: $('level-label').textContent, name: $('level-name').textContent, hint: $('game-hint').textContent, aria: canvas.getAttribute('aria-label') };
    startLevel(levels[0], { preview: true, theme: currentWorld.theme || currentWorld.id });
  });
  function updateSettings() {
    BloomSound.setEnabled(save.settings.sound);
    // Music has no default in the save: a missing value means on, so older saves keep their exact settings.
    if (typeof BloomSound.setMusic === 'function') BloomSound.setMusic(save.settings.sound && save.settings.music !== false);
    $('toggle-sound').checked = save.settings.sound; $('toggle-haptics').checked = save.settings.haptics; $('toggle-motion').checked = save.settings.motion;
    $('toggle-music').checked = save.settings.music !== false;
    $('graphics-quality').value = save.settings.graphics;
    $('toggle-frame-rate').checked = save.settings.frameRate;
    $('sound-btn').setAttribute('aria-pressed', String(save.settings.sound)); $('sound-btn').setAttribute('aria-label', save.settings.sound ? 'Mute sound' : 'Enable sound');
    $('sound-btn').classList.toggle('muted', !save.settings.sound);
    $('pause-sound').setAttribute('aria-pressed', String(save.settings.sound)); $('pause-sound-label').textContent = save.settings.sound ? 'Sound on' : 'Sound off';
    document.body.classList.toggle('reduce-motion', !save.settings.motion);
    putData(document.body, 'graphics', save.settings.graphics);
    meadowDirty = true;
    $('settings-storage').textContent = nativeSavePending() ? "Your phone's save is still being checked. Reopen Bloomshot if it doesn't finish." : storageAvailable ? 'Saved on this device. No account needed.' : "This browser won't save, so progress lasts for this visit only.";
  }
  $('settings-btn').addEventListener('click', () => { updateSettings(); showDialog('settings-dialog'); });
  $('privacy-btn').addEventListener('click', () => { closeDialog('settings-dialog'); showDialog('privacy-dialog'); });
  $('close-privacy').addEventListener('click', () => { closeDialog('privacy-dialog'); updateSettings(); showDialog('settings-dialog'); });
  // How to play opens at the section for what is on screen: the board being played, or else the tab the player is on.
  // The ? button always shows every section, from the top.
  function helpWhole() { delete $('help-dialog').dataset.only; $('help-title').textContent = 'How to play'; }
  $('help-dialog').addEventListener('close', helpWhole);
  $('help-btn').addEventListener('click', () => {
    const play = route === 'game';
    helpWhole(); $('help-dialog').scrollTop = 0;
    $('levels-help').open = play ? isDepth() : route === 'home' || route === 'levels' || route === 'hall' || route === 'collection';
    $('rush-help').open = play && isRush() && !isDepth();
    $('campaign-help').open = play ? !isRush() && !isChapter() : route === 'garden';
    $('moon-help').open = play ? isMoon() : route === 'worlds';
    $('koi-help').open = play ? isKoi() : route === 'worlds';
    // Who's who stays open from the last visit only beside Levels; anywhere else it would push that screen's help far down.
    $('guide-help').open = $('guide-help').open && $('levels-help').open;
    $('tutorial-replay').hidden = isTutorial(); showDialog('help-dialog');
    guideCount(); if ($('guide-help').open) guideShown();
  });
  // ── Who's who ──
  // The list is built the first time the section opens and again only when what has been met changes. A met entry
  // (every entry on the review link) shows its picture, name and line; any other is a "?" card that only says which
  // level to meet it in. Each picture is the board's own drawing (BloomArt.draw) of a sandbox board holding just that
  // piece, made from its level's real wave: one still frame at most 2x the CSS size, painted a few at a time from
  // frame() while the section is open, then kept.
  const GUIDE_ART = 64, guideArt = new Map(), guideSlots = new Map();
  let guideKey = null, guideJobs = [];
  const guideMetIds = () => reviewAll ? GUIDE.map(entry => entry.id) : save.met;
  function guideCount() { $('guide-count').textContent = `${guideMetIds().length} of ${GUIDE.length} met`; }
  function guideNode(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }
  function renderGuide() {
    guideCount();
    const met = new Set(guideMetIds()), key = GUIDE.map(entry => met.has(entry.id) ? 1 : 0).join('');
    if (key !== guideKey) {
      guideKey = key; guideSlots.clear();
      const list = $('guide-list');
      list.textContent = '';
      for (const level of Depths.levels) {
        const entries = GUIDE.filter(entry => entry.level === level.id);
        if (!entries.length) continue;
        const group = guideNode('section', 'guide-level'), heading = guideNode('h3', 'guide-level-name'), items = guideNode('ul', 'guide-grid');
        group.dataset.level = String(level.id);
        heading.appendChild(guideNode('span', 'sr-only', 'Level '));
        heading.appendChild(document.createTextNode(`${level.id} · ${level.name}`));
        group.appendChild(heading); group.appendChild(items);
        for (const entry of entries) {
          const known = met.has(entry.id), item = guideNode('li', `guide-entry${known ? '' : ' unmet'}${entry.kind === 'guardian' ? ' guardian' : ''}`);
          item.dataset.guide = entry.id;
          const art = guideNode('span', known ? 'guide-art' : 'guide-art guide-unknown', known ? null : '?'), text = guideNode('span', 'guide-text');
          art.setAttribute('aria-hidden', 'true');
          if (entry.kind === 'guardian') text.appendChild(guideNode('span', 'guide-tag', 'Guardian'));
          // A piece a plain seed can't just shoot says so: it needs timing, an angle, the right color or an order.
          else if (known && entry.trick) text.appendChild(guideNode('span', 'guide-tag trick', 'Tricky'));
          if (known) {
            text.appendChild(guideNode('strong', 'guide-name', entry.name));
            text.appendChild(guideNode('span', 'guide-does', entry.does));
            const beat = guideNode('span', 'guide-beat');
            beat.appendChild(guideNode('span', 'guide-how', entry.kind === 'guardian' ? 'Watch for' : 'Beat it'));
            beat.appendChild(document.createTextNode(' '));
            beat.appendChild(guideNode('span', 'guide-line', entry.line));
            text.appendChild(beat);
          }
          else text.appendChild(guideNode('span', 'guide-line', `Meet it in Level ${entry.level}`));
          item.appendChild(art); item.appendChild(text); items.appendChild(item);
          if (!known) continue;
          guideSlots.set(entry.id, art);
          if (guideArt.get(entry.id)) art.appendChild(guideArt.get(entry.id));
        }
        list.appendChild(group);
      }
    }
    guideJobs = GUIDE.filter(entry => met.has(entry.id) && !guideArt.has(entry.id)).map(entry => entry.id);
  }
  // Opened during a level, the guide starts at that level's group (the question is "what is this thing here?").
  function guideShown() {
    renderGuide();
    if (route !== 'game' || !isDepth() || isTutorial()) return;
    const group = [...$('guide-list').children].find(node => node.dataset.level === String(game.plan.id));
    if (group && group.scrollIntoView) group.scrollIntoView({ block: 'start' });
  }
  $('guide-help').addEventListener('toggle', () => { if ($('guide-help').open) guideShown(); });
  // At least one picture a frame, and more while the frame has 6 ms to spare; nothing while the section is shut.
  function guideStep() {
    if (!$('help-dialog').open || !$('guide-help').open) return;
    const until = performance.now() + 6;
    do {
      const entry = GUIDE.find(item => item.id === guideJobs[0]);
      guideJobs.shift();
      if (!entry || guideArt.has(entry.id)) continue;
      let picture = null;
      try { picture = guidePicture(entry); } catch (error) { picture = null; } // no picture beats a wrong one
      guideArt.set(entry.id, picture);
      const slot = guideSlots.get(entry.id);
      if (slot && picture) slot.appendChild(picture);
    } while (guideJobs.length && performance.now() < until);
  }
  function guidePicture(entry, size = GUIDE_ART, className = 'guide-canvas', silhouette = false) {
    const scene = guideScene(entry);
    if (!scene) return null;
    const dpr = Math.min(2, window.devicePixelRatio || 1), px = Math.round(size * dpr), canvas = document.createElement('canvas');
    canvas.width = px; canvas.height = px; canvas.className = className; canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const [x0, y0, x1, y1] = scene.box, k = Math.min(size / (x1 - x0), size / (y1 - y0), scene.zoom * size / GUIDE_ART), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, half = size / 2 / k;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, px / 2 - dpr * k * cx, px / 2 - dpr * k * cy);
    // Only the piece: the launcher, the line and the HUD the board also draws lie outside this square.
    ctx.beginPath(); ctx.rect(cx - half, cy - half, half * 2, half * 2); ctx.clip();
    if (scene.under && !silhouette) {
      const water = ctx.createRadialGradient(cx, cy, 0, cx, cy, half * 1.42);
      water.addColorStop(0, scene.under[0]); water.addColorStop(1, scene.under[1]);
      ctx.fillStyle = water; ctx.fillRect(cx - half, cy - half, half * 2, half * 2);
    }
    BloomArt.draw(ctx, scene.game, scene.game.time, { theme: depthTheme(entry.level), backdrop: false, reducedMotion: true, showAim: false });
    // A guardian not yet met in the Guardian Hall is its own shape in one dark ink, with nothing of its colors.
    if (silhouette) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-in'; ctx.fillStyle = '#5b4a3e'; ctx.fillRect(0, 0, px, px); ctx.globalCompositeOperation = 'source-over'; }
    return canvas;
  }
  // A one-wave sandbox board of the entry's level with only its piece on it (a classic piece taken from the wave it
  // debuts in, a foe built as depths.js builds it, a guardian from its level's last wave), and the square to show.
  function guideScene(entry) {
    if (!window.BloomRush || typeof BloomArt.draw !== 'function') return null;
    const base = Depths.wave(entry.level, entry.wave);
    const spec = { ...base, buds: [], drops: [], bumpers: [], currents: [], gates: [], vents: [], hint: '' };
    const group = test => { const first = base.buds.find(test); return first ? base.buds.filter(bud => bud.group === first.group) : []; };
    const at = (x, y) => ({ x, y, baseX: x, startY: y });
    let zoom = 1.6, pose = null, poseStep = 1 / 60;
    if (entry.kind === 'guardian') { spec.buds = base.buds.filter(bud => bud.boss); zoom = 1.1; }
    else if (entry.kind === 'foe') {
      if (!window.BloomFoes) return null;
      spec.buds = BloomFoes.make(entry.id, [entry.id, 210, 220, entry.opts || {}], 'guide', 0, entry.level, entry.wave);
      // The mole waits under a hill: his picture is the moment he pops up.
      if (entry.id === 'mole') pose = game => game.buds.some(bud => bud.foe === 'mole' && !bud.hidden);
      // A glowworm laid out straight is a thin line across the frame: its picture is the worm curled round its first
      // turn, heading back with its beads trailing round the bend. Its track is closed-form, so long steps land it
      // exactly where short ones would, in a third of the time.
      if (entry.id === 'glowworm') {
        poseStep = 1 / 20;
        pose = game => game.buds.some(head => head.foe === 'glowworm' && head.head && Math.cos(head.heading) < -.99
          && game.buds.every(bud => bud.foe !== 'glowworm' || bud.head || bud.x > head.x + 6));
      }
    }
    else if (entry.take === 'relay') spec.buds = group(bud => bud.relay);
    else if (entry.take === 'rings') spec.buds = base.buds.filter(bud => bud.maxHp > 1 && !bud.foe).slice(0, 1);
    // A cup's and a shell's bunch without its crowned bud, which has a picture of its own (Crowned flower).
    else if (entry.take === 'cup') spec.buds = group(bud => bud.shield).filter(bud => bud.shield && !bud.relay).slice(0, 3);
    else if (entry.take === 'puff') spec.buds = base.buds.filter(bud => bud.puff).slice(0, 1);
    else if (entry.take === 'shell') spec.buds = group(bud => bud.shell).filter(bud => bud.shell && !bud.relay).slice(0, 3);
    else if (entry.take === 'geode') spec.buds = base.buds.filter(bud => bud.geode).slice(0, 1);
    else if (entry.take === 'briar') spec.buds = group(bud => bud.briar);
    else if (entry.take === 'gift') spec.buds = [{ id: 'guide-gift', group: 'guide-gift', ...at(210, 220), r: 14, type: 'gold', gift: 'sunburst', relay: false, hp: 1, maxHp: 1, fall: 0, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100 }];
    else if (entry.take === 'rock') spec.bumpers = base.bumpers.filter(bumper => bumper.kind === 'rock').slice(0, 1);
    else if (entry.take === 'current') spec.currents = base.currents.slice(0, 1);
    // A tunnel pair as the levels draw it: a hole facing the launcher and its exit with the way shots come out.
    else if (entry.take === 'tunnel') spec.gates = [{ id: 'guide-in', pair: 'guide-out', x: 182, y: 226, r: 17, angle: Math.atan2(226 - 498, 182 - 210) },
      { id: 'guide-out', pair: 'guide-in', x: 240, y: 206, r: 17, angle: -Math.PI / 3 }];
    if (!spec.buds.length && !spec.bumpers.length && !spec.currents.length && !spec.gates.length) return null;
    const game = new BloomRush.RushGame({ plan: { id: entry.level, name: Depths.level(entry.level).name, waves: 1, wave: () => spec } });
    game.particles = []; game.floaters = [];
    const shown = bud => !bud.hidden && bud.visible !== false && !bud.bloomed, on = game.buds.filter(shown);
    // Gathered: each piece on show keeps entry.gather of its distance from their middle (a guardian's plates or stars
    // round her, a group of foes; the hidden mole pops up from his gathered hill).
    if (entry.gather && on.length) {
      const mx = on.reduce((sum, bud) => sum + bud.x, 0) / on.length, my = on.reduce((sum, bud) => sum + bud.y, 0) / on.length;
      for (const bud of on) {
        const dx = (mx - bud.x) * (1 - entry.gather), dy = (my - bud.y) * (1 - entry.gather);
        bud.x += dx; bud.y += dy;
        if (Number.isFinite(bud.baseX)) bud.baseX += dx;
        if (Number.isFinite(bud.startY)) bud.startY += dy;
      }
    }
    if (pose) { game.started = true; for (let i = 0; i < 720 && !pose(game); i++) game.step(poseStep); }
    // The square around what is on the board, with a little air.
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y, r) => { x0 = Math.min(x0, x - r); y0 = Math.min(y0, y - r); x1 = Math.max(x1, x + r); y1 = Math.max(y1, y + r); };
    // Room for what is drawn around a piece: a guardian's leaves, a foe's stem or cap, a ringed bud's rings and pips.
    for (const bud of game.buds) {
      if (!shown(bud)) continue;
      const r = Number(bud.r) || 11;
      add(bud.x, bud.y, bud.boss ? r * 1.6 + 6 : bud.foe ? r * 1.45 + 8 : bud.maxHp > 1 && !bud.geode ? r + 14 : r + 6);
    }
    for (const bumper of game.bumpers) if (bumper.kind === 'rock') { const h = (Number(bumper.length) || 40) / 2 + 6; add(bumper.x - Math.cos(bumper.angle) * h, bumper.y - Math.sin(bumper.angle) * h, 12); add(bumper.x + Math.cos(bumper.angle) * h, bumper.y + Math.sin(bumper.angle) * h, 12); }
    // A current is wider than any square: its picture is the upstream end, the band's rounded tip and its arrows.
    for (const lane of game.currents || []) {
      const L = Number(lane.length) || 120, W = Number(lane.width) || 40, angle = Number(lane.angle) || 0, side = Math.min(L + 16, W * 2.6), along = side / 2 - L / 2 - 8;
      add(lane.x + Math.cos(angle) * along, lane.y + Math.sin(angle) * along, side / 2);
    }
    for (const gate of game.gates || []) add(gate.x, gate.y, (Number(gate.r) || 17) + 9);
    if (!(x1 > x0 && y1 > y0)) return null;
    const side = Math.max(x1 - x0, y1 - y0) * (entry.crop || 1), mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
    return { game, zoom, under: entry.under || null, box: [mx - side / 2, my - side / 2, mx + side / 2, my + side / 2] };
  }
  $('tutorial-replay').addEventListener('click', () => { closeDialogs(); BloomSound.wake(); startTutorial(); });
  $('tutorial-skip').addEventListener('click', () => { BloomSound.wake(); endTutorial(false); });
  $('tutorial-go').addEventListener('click', () => { BloomSound.wake(); endTutorial(!save.depths[1]?.stars); });
  for (const key of ['sound', 'haptics', 'motion', 'music']) $(`toggle-${key}`).addEventListener('change', event => { save.settings[key] = event.target.checked; BloomSound.wake(); updateSettings(); persist(); });
  $('graphics-quality').addEventListener('change', event => {
    if (!Object.hasOwn(GRAPHICS, event.target.value)) return;
    save.settings.graphics = event.target.value;
    game.quality = Math.max(graphics().effects, governor ? governor.tier : 0);
    updateSettings(); resize(); if (frameMeter) frameMeter.reset(); persist();
  });
  $('toggle-frame-rate').addEventListener('change', event => {
    save.settings.frameRate = event.target.checked; meterAt = 0; updateSettings(); persist();
  });
  $('sound-btn').addEventListener('click', () => { save.settings.sound = !save.settings.sound; BloomSound.wake(); updateSettings(); persist(); toast(save.settings.sound ? 'Sound on' : 'Sound off'); });
  for (const key of ['settings', 'help', 'world']) $(`close-${key}`).addEventListener('click', () => closeDialog(`${key}-dialog`));
  dialogs.forEach(id => $(id).addEventListener('click', event => { if (event.target === $(id)) { const r = $(id).getBoundingClientRect(); if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeDialog(id); } }));
  function resize() {
    resizePending = false;
    // The board's backing store matches the device pixels it is shown at (a small phone shows it well under 420 css
    // px wide, so the scale comes first and the 2.5 cap after it): one board pixel per screen pixel, never more.
    const shown = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null, cssWidth = shown && shown.width > 40 ? shown.width : 420;
    const dpr = clamp((devicePixelRatio || 1) * Math.min(1, cssWidth / 420), 1, graphics().board);
    const width = Math.round(420 * dpr), height = Math.round(560 * dpr);
    const nextFullScene = Boolean(sceneCanvas && sceneCtx && typeof innerWidth === 'number' && route === 'game');
    const rect = nextFullScene ? sceneCanvas.getBoundingClientRect() : null, sceneDpr = Math.min(devicePixelRatio || 1, graphics().scene);
    const sw = rect ? rect.width : 0, sh = rect ? rect.height : 0;
    const key = [route, theme, game.mode, dpr, cssWidth, shown?.height, shown?.left, shown?.top, sw, sh, sceneDpr,
      typeof innerWidth === 'number' ? innerWidth : 0, typeof innerHeight === 'number' ? innerHeight : 0].join('|');
    if (key === resizeKey) return;
    resizeKey = key; cancelInteraction();
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    fullScene = nextFullScene;
    if (fullScene) {
      if (sw > 0 && sh > 0) {
        const nextSceneKey = [sw, sh, sceneDpr, theme, game.mode, shown?.left, shown?.top, shown?.width].join('|');
        if (sceneKey !== nextSceneKey) {
          sceneKey = nextSceneKey;
          const sceneWidth = Math.round(sw * sceneDpr), sceneHeight = Math.round(sh * sceneDpr);
          if (sceneCanvas.width !== sceneWidth) sceneCanvas.width = sceneWidth;
          if (sceneCanvas.height !== sceneHeight) sceneCanvas.height = sceneHeight;
          if (lifeCanvas && lifeCtx) {
            const resized = lifeCanvas.width !== sceneWidth || lifeCanvas.height !== sceneHeight;
            if (lifeCanvas.width !== sceneWidth) lifeCanvas.width = sceneWidth;
            if (lifeCanvas.height !== sceneHeight) lifeCanvas.height = sceneHeight;
            lifeCtx.setTransform(sceneDpr, 0, 0, sceneDpr, 0, 0);
            if (lifePainted && !resized) lifeCtx.clearRect(0, 0, lifeWidth, lifeHeight);
            lifeWidth = sw; lifeHeight = sh; lifeFrame = 0; lifePainted = false;
            put(lifeCanvas.style, 'visibility', 'hidden');
          }
          sceneCtx.setTransform(sceneDpr, 0, 0, sceneDpr, 0, 0);
          const cover = Math.max(sw / 420, sh / 560);
          sceneCtx.translate((sw - 420 * cover) / 2, (sh - 560 * cover) / 2);
          BloomArt.drawGarden(sceneCtx, 420 * cover, 560 * cover, theme, { mode: game.mode, frame: false });
          // The level boards step the scene down behind the play area (walls to the danger line) so the pieces pop.
          if (game.mode === 'rush' && shown && shown.width > 40 && window.BloomScenery && BloomScenery.calm) {
            const bx = shown.left - rect.left, by = shown.top - rect.top, u = shown.width / 420;
            sceneCtx.setTransform(sceneDpr, 0, 0, sceneDpr, 0, 0);
            BloomScenery.calm(sceneCtx, bx + 22 * u, by + 10 * u, 376 * u, 440 * u, theme);
          }
        }
      }
    }
    aimHarvest();
    // The petal shower was laid out for the old screen; a rotation ends it rather than stretching it.
    if (party && party.shower && (narrowLandscape.matches || party.vw !== innerWidth || party.vh !== innerHeight)) endParty();
    if (meadowCanvas.width !== width) meadowCanvas.width = width;
    if (meadowCanvas.height !== Math.round(330 * dpr)) meadowCanvas.height = Math.round(330 * dpr);
    meadowCtx.setTransform(dpr, 0, 0, dpr, 0, 0); meadowDirty = true;
    if (hedgeCanvas.width !== width) hedgeCanvas.width = width;
    if (hedgeCanvas.height !== Math.round(260 * dpr)) hedgeCanvas.height = Math.round(260 * dpr);
    hedgeCtx.setTransform(dpr, 0, 0, dpr, 0, 0); hedgeDirty = true;
  }
  // The harvest orbs fly to the score readout: its middle, mapped into board space (above the board, so y < 0).
  function aimHarvest() {
    toastRoom();
    if (typeof BloomArt.setHarvestTarget !== 'function' || !canvas.getBoundingClientRect) return;
    const board = canvas.getBoundingClientRect(), score = $('score-value').getBoundingClientRect ? $('score-value').getBoundingClientRect() : null;
    if (!board || !(board.width > 40) || !score || !(score.width > 0)) return;
    const exit = BloomArt.setHarvestTarget((score.left + score.width / 2 - board.left) / board.width * 420, (score.top + score.height / 2 - board.top) / board.height * 560);
    if (exit && Number.isFinite(exit.x) && Number.isFinite(exit.y)) harvestExit = exit;
  }
  // Safari can emit several resize events while its toolbar moves. Size once at the next paint; route changes
  // still resize immediately, before the first frame of their new scene.
  window.addEventListener('resize', () => { resizePending = true; });
  // A call, the home button or a locked phone hides the game: the Paused card is waiting when it comes back, so no
  // flower moves before the player is ready. Losing focus alone (a notification pulled down) never pauses.
  // The phone may close the app while it is hidden, so a beaten guardian's win, the level run's checkpoint and an endless
  // run's best are kept first.
  // native.js flushes its copy for the phone's preferences on hide before this runs, so this save is flushed too.
  function keepProgress() { settleWin(); keepRun(); keepRushBest(); if (native && typeof native.flush === 'function') native.flush(); }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { keepProgress(); pauseGame(true); }
    lastFrame = 0; accumulator = 0; if (frameMeter) frameMeter.sample(0, 0, false); cancelInteraction(); musicFrame(performance.now(), true);
  });
  window.addEventListener('pagehide', () => { keepProgress(); pauseGame(true); });
  // Turning a phone sideways mid-run pauses it like going to another app, so turning it upright again shows the Paused
  // card and its count, never play that is already moving. The note only says the game is paused when one is.
  function orientationNote() { put($('orientation-paused'), 'textContent', route === 'game' && inProgress() ? 'Your game is paused.' : 'Turn your phone upright to play.'); }
  function onOrientation(event) { if (event.matches && inProgress()) pauseGame(true); orientationNote(); }
  if (typeof narrowLandscape.addEventListener === 'function') narrowLandscape.addEventListener('change', onOrientation);
  else if (typeof narrowLandscape.addListener === 'function') narrowLandscape.addListener(onOrientation); // older Safari
  orientationNote();
  function frame(timestamp) {
    if (!sayLines) return sayTogether(frame, timestamp); // what one frame says is read as one announcement
    requestAnimationFrame(frame);
    const workFrom = performance.now();
    if (resizePending) resize();
    if (guideJobs.length) guideStep();
    if (hallJobs.length && route === 'hall') hallStep();
    if (restartArmed !== null && (performance.now() - restartArmed > 2000 || route !== 'game')) armRestart(false);
    partyFrame(timestamp);
    musicFrame(timestamp); teachFrame();
    if (!document.hidden && route === 'collection') drawShowcase(timestamp);
    if (!document.hidden && route === 'garden' && (meadowDirty || save.settings.motion && timestamp - meadowFrame >= 1000 / 30)) drawMeadow(timestamp);
    if (!document.hidden && route === 'garden' && (hedgeDirty || hedgeGrowth || save.settings.motion && timestamp - hedgeFrame >= 1000 / 15 && hedgeOnScreen())) drawHedge(timestamp);
    if (document.hidden || route !== 'game') {
      if (frameMeter) frameMeter.sample(timestamp, 0, false);
      put($('frame-rate-meter'), 'hidden', true); lastFrame = timestamp; return;
    }
    const dt = Math.min(lastFrame ? (timestamp - lastFrame) / 1000 : 0, .06); lastFrame = timestamp;
    game.quality = Math.max(graphics().effects, governor ? governor.tier : 0);
    const cardsNow = dialogs.some(id => $(id).open);
    if (cardsUp && !cardsNow) cardsClosed();
    cardsUp = cardsNow;
    // The count after a pause runs only while nothing else holds the board (a card on top, a sideways phone).
    if (countLeft > 0 && !narrowLandscape.matches && !dialogs.some(id => $(id).open)) { countLeft = Math.max(0, countLeft - dt); renderCount(); }
    feelStep(dt);
    const paused = holding();
    // In the tutorial the whole board (seeds, flowers, petals and sparkles) runs at the speed its card sets.
    if (!paused && isTutorial()) tutorial.tick(game, dt);
    const gdt = (isTutorial() ? dt * tutorial.scale : dt) * (feel && !isTutorial() ? feel.out.scale : 1);
    if (!paused && freeze > 0) { freeze -= dt; }
    else if (!paused) {
      accumulator += gdt;
      while (accumulator >= 1 / 120) { game.step(1 / 120); accumulator -= 1 / 120; }
      processEvents(); releasePopups(); bestWatch();
      // From 8 in a row the seeds run hot: in the calm boards a rainbow, in Rush and the levels a flame trail in the
      // chain's heat colour (ball.heat 0..1), which the combo meter wears too.
      for (const ball of game.balls || []) { ball.hot = !isRush() && (game.combo || 0) >= 8; ball.chainHot = isRush() && (game.combo || 0) >= 8; ball.heat = ball.chainHot ? Math.min(1, ((game.combo || 0) - 8) / 32) : 0; }
      game.particles = stepParticles(game.particles, gdt, 24, 396, 530);
      // Words age in real time in the tutorial, so a 'Lovely!' does not hang for 13 s while a card waits at 8% speed.
      const fdt = isTutorial() ? dt : gdt;
      // Words drift up as they fade; the wave ribbon holds still at the top edge so its tip never slides off the board.
      // A guardian's mood ribbon holds its place too, so it reads as a banner, not a word drifting off.
      for (const p of game.floaters) { p.life -= fdt; if (!(p.kind === 'title' && p.size === 'small') && p.kind !== 'mood') p.y -= fdt * 12; }
      // A flying score pop that reaches the readout makes it bounce.
      if (game.floaters.some(p => p.fly && p.life <= 0)) bumpScore();
      game.floaters = game.floaters.filter(p => p.life > 0).slice(-16);
      if (!resultShown && game.time >= resultAt && !(feel && feel.out.busy)) showResult();
    }
    displayScore += (game.score - displayScore) * Math.min(1, dt * 10);
    if (Math.abs(game.score - displayScore) < 1) displayScore = game.score;
    stageFrame(dt);
    updateHud(); renderTutorial(); pulseTime += dt;
    if (fullScene && lifeCtx && typeof BloomArt.drawSceneLife === 'function') {
      if (save.settings.motion && !paused && timestamp - lifeFrame >= 1000 / 30) {
        lifeFrame = timestamp;
        lifePainted = BloomArt.drawSceneLife(lifeCtx, lifeWidth, lifeHeight, theme, pulseTime, false, lifePainted);
      } else if (!save.settings.motion && lifePainted) {
        BloomArt.drawSceneLife(lifeCtx, lifeWidth, lifeHeight, theme, pulseTime, true, lifePainted); lifePainted = false;
      }
      put(lifeCanvas.style, 'visibility', lifePainted ? 'visible' : 'hidden');
    }
    if (remembered) {
      // Holding still re-aims where the finger is, the same as moving it; left alone, a remembered aim fades after a while.
      const now = performance.now();
      if (aiming && pressPoint && now - pressAt >= HELD * 1000) { remembered = null; aimAt(pressPoint, true); }
      else if (!aiming && (game.over || now > remembered.until)) { remembered = null; if (!game.kept) game.aim = []; }
    }
    if (isRush() && (aiming || game.aim.length)) { game.aim = game.trace(Math.cos(angle) * 400, Math.sin(angle) * 400); aimFeel(); }
    trauma = Math.max(0, trauma - dt * 1.7); flash = Math.max(0, flash - dt * 3.2); kick = Math.max(0, kick - dt * 5);
    // While the camera is zoomed in, the shake is divided by the zoom so the leaned-in frame stays steady.
    const t2 = trauma * trauma / (feel ? feel.out.zoom : 1), nt = timestamp / 1000;
    let shake = t2 > .001 ? { x: Math.sin(nt * 47.3) * Math.cos(nt * 13.1) * 9 * t2, y: Math.sin(nt * 39.7 + 1.3) * 9 * t2, r: Math.sin(nt * 29.1) * .018 * t2 } : null;
    // A shot nudges the camera up to 1.6 px along the shot for a blink (Animations on only), so firing has weight.
    const recoil = save.settings.motion && kick > .3 && Number.isFinite(game.recoilAngle) ? 1.6 * Math.pow((kick - .3) / .7, 2) : 0;
    if (recoil) shake = { x: (shake ? shake.x : 0) + Math.cos(game.recoilAngle) * recoil, y: (shake ? shake.y : 0) + Math.sin(game.recoilAngle) * recoil, r: shake ? shake.r : 0 };
    const worn = currentKeepsake(), view = feel && !isTutorial() ? feel.out : null;
    if (fullScene) ctx.clearRect(0, 0, 420, 560);
    BloomArt.draw(ctx, game, game.time, { theme, backdrop: !fullScene, reducedMotion: !save.settings.motion, keepsake: worn.seed ? worn : null, cosmetic: rankLook(), pointer, shake, flash, kick, showAim: isRush() ? aiming || game.aim.length > 0 : game.status === 'aiming', selectedBumper: game.over ? null : isRush() ? game.rotateCooldown <= 0 ? game.bumpers[0]?.id : null : game.status === 'aiming' && !game.rotationUsed ? game.bumpers[0]?.id : null,
      camera: view && view.zoom > 1.001 ? view : null, vignette: view ? view.vignette : 0, quality: game.quality || 0, interpolation: clamp(accumulator * 120, 0, 1), danger, realTime: nt });
    // Warm-up a frame at a time until everything the level can need is painted (and rasterized on the board's own
    // context, so the first bloom that uses a sprite does not pay for it). Keep roughly half a 60 Hz frame for
    // the browser's raster/compositing work. Lower presets also limit warming instead of spending their savings
    // immediately on more preparation. A busy frame owes no warm-up work.
    const warmBudget = Math.min(graphics().warm, 8 - (performance.now() - workFrom));
    if (warm && !paused && warmBudget > 0 && warm.step(warmBudget, ctx)) warm = null;
    const cpuMs = performance.now() - workFrom;
    if (governor) game.quality = Math.max(graphics().effects, !paused && dt > 0 ? governor.sample(cpuMs / 1000, dt) : governor.tier);
    if (frameMeter) {
      frameMeter.sample(timestamp, cpuMs, !paused);
      const visible = save.settings.frameRate;
      put($('frame-rate-meter'), 'hidden', !visible);
      if (visible && timestamp - meterAt >= 1000) {
        meterAt = timestamp;
        const sample = frameMeter.snapshot();
        put($('frame-rate-meter'), 'textContent', sample.samples ? `${Math.round(sample.measuredFps)} FPS` : 'Measuring…');
      }
    }
  }
  updateSettings(); persist(); renderMeadow(); renderDaily();
  // The game opens on the level map; an endless Rush board waits behind it until a level is picked.
  const initial = { id: 'rush', name: 'Meadow Rush' };
  // A returning player lands on the Play home (the map is one tap away); a new one goes into the tutorial below. The map is
  // drawn once here too, so its first tap shows it at once.
  startLevel(initial, { behind: true }); renderLevels(); setRoute(landingView()); resize(); requestAnimationFrame(frame);
  // A brand-new player starts with the tutorial; it leads into level 1.
  if (!save.tutorial) startTutorial();
  else wreathOnOpen();
  // A read-only snapshot aids local QA without adding a way to grant progress.
  Object.defineProperty(window, 'bloomshotState', { get: () => ({ ...game.snapshot(), route, theme, preview, reviewAll, reviewBosses, hallRun: isHall(), hallTime: isHall() ? hallSeconds() : null, hall: save.hall || null, earnedFlowers: flowers.filter(earned).map(f => f.id), storageAvailable }), configurable: false });
  // Local frame diagnostics contain timings only, and never send or save a performance report.
  Object.defineProperty(window, 'bloomshotPerformance', { get: () => ({ ...(frameMeter ? frameMeter.snapshot() : {}), graphics: save.settings.graphics, effectTier: game.quality || 0, boardPixelRatio: canvas.width / 420 }), configurable: false });
})();
