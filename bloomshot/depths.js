(function (root, factory) {
  'use strict';
  var node = typeof module === 'object' && module.exports;
  var depths = factory(node ? require('./bosses.js') : root.BloomBosses, node ? require('./foes.js') : root.BloomFoes);
  if (typeof module === 'object' && module.exports) module.exports = depths;
  else root.BloomDepths = depths;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Bosses, Foes) {
  'use strict';
  if (!Bosses) throw new Error('Load bosses.js before depths.js.');

  // The level campaign: ten levels of ten waves, heading underground one layer per level. Levels 1 to 4
  // are free. Every wave is authored: its layout, its pace and the one or two things that make it tricky.
  var TOTAL = 10, WAVES = 10, FREE = 4;
  // A level can start again from wave 1 or any wave already reached (the wave picker). A clear from wave 1 can earn three
  // stars, from waves 2 to 5 two, and from this wave on one (the same as Try the boss).
  var CHECKPOINT = 6;
  var LEFT = 34, RIGHT = 386, PUFF_REACH = 74, LAUNCHER = { x: 210, y: 498 };
  // Levels 5 to 10 unlock together with one purchase; the store owns the price and the entitlement check.
  var PRODUCT = 'bloomshot.levels.full', ENTITLEMENT = 'levels_full';

  // Cluster centres for each layout, in board coordinates (420 x 560, danger line at 448). Clusters are big packed
  // bunches (SHAPES), so a layout holds two to four of them. The top* layouts are for drops: reinforcements that arrive
  // at the top once there is room for them, three rows at most.
  var FORMATIONS = {
    duo: [[118, 150], [302, 150]],
    duoHigh: [[118, 112], [302, 112]],
    row: [[86, 140], [210, 140], [334, 140]],
    vee: [[86, 104], [210, 172], [334, 104]],
    arch: [[86, 188], [210, 112], [334, 188]],
    zigzag: [[86, 112], [210, 196], [334, 112]],
    stairs: [[86, 102], [210, 162], [334, 222]],
    quad: [[112, 104], [308, 104], [112, 222], [308, 222]],
    diamond: [[210, 96], [100, 174], [320, 174], [210, 246]],
    ring: [[210, 92], [94, 172], [326, 172], [210, 246]],
    cols: [[90, 130], [210, 188], [330, 130]],
    escort: [[96, 206], [324, 206]],
    escort4: [[90, 186], [330, 186], [168, 262], [252, 262]],
    top1: [[210, 72]],
    top2: [[118, 72], [302, 72]],
    top3: [[86, 72], [210, 72], [334, 72]],
    topsides: [[100, 72], [320, 72]]
  };
  // Packed bunches on a hex lattice: buds R across, centres D apart side to side and H between rows, so neighbours
  // touch (centres within r + r + TOUCH, rush.js colour links) and nothing overlaps. Each shape lists its cells with
  // the crowned relay first: a direct hit on the crown blooms the bunch-mates touching it. 'tri' points up with its
  // crown on top, or down (every third cluster, and any cupped one) with its crown at the bottom; 'stack' keeps its
  // crown on top, so it is opened from below or reached around, and 'kite' is a stack upside down with its crown at
  // the bottom; 'tri6' and 'hex' are the small drop and briar bunches.
  var R = 13.5, D = 30, H = 26;
  function rows(list) { var out = []; list.forEach(function (row) { row[1].forEach(function (x) { out.push([x, row[0]]); }); }); return out; }
  var CELLS = {
    tri: rows([[-39, [0]], [-13, [-15, 15]], [13, [-30, 0, 30]], [39, [-45, -15, 15, 45]]]),
    line: rows([[13, [0, -30, 30, -60, 60]], [-13, [-45, -15, 15, 45]]]),
    block: rows([[26, [-15, 15, -45, 45]], [0, [-30, 0, 30]], [-26, [-45, -15, 15, 45]]]),
    stack: rows([[-39, [0]], [-13, [-15, 15]], [13, [-30, 0, 30]], [39, [-15, 15]]]),
    kite: rows([[39, [0]], [13, [-15, 15]], [-13, [-30, 0, 30]], [-39, [-15, 15]]]),
    hex: rows([[26, [-15, 15]], [0, [-30, 0, 30]], [-26, [-15, 15]]]),
    tri6: rows([[-26, [0]], [0, [-15, 15]], [26, [-30, 0, 30]]])
  };
  var SHAPES = {};
  Object.keys(CELLS).forEach(function (name) {
    SHAPES[name] = function (gi, wave, down) {
      var cells = CELLS[name].map(function (c) { return [c[0], c[1]]; });
      // Pointing down: the bunch is flipped top to bottom (its crown with it).
      if ((name === 'tri' || name === 'tri6') && (down || (wave + gi) % 3 === 0)) cells = cells.map(function (c) { return [c[0], -c[1]]; });
      return cells;
    };
  });
  // Half the width and height a shape covers, bud edges included, for the layout checks and sway room.
  function extent(cells) {
    var w = 0, h = 0;
    cells.forEach(function (c) { w = Math.max(w, Math.abs(c[0])); h = Math.max(h, Math.abs(c[1])); });
    return { w: w + R, h: h + R };
  }
  var TYPES = ['gold', 'coral', 'lilac', 'sky', 'poppy'];

  // One recognisable guardian per layer. The fall speed is independent of its level's regular flowers,
  // so boss pressure rises steadily even where a new mechanic needs a gentler opening wave.
  var BOSSES = [
    ['sunny', 'Old Sunny', .45, 3.5, 9, 'Pop the bubble for double hits.'],
    ['root', 'Rootknot', .55, 3.85, 8.8, 'Bank around the roots.'],
    ['puff', 'Mother Morel', .65, 4.2, 8.6, 'Puffcaps hurt her for two.'],
    ['crystal', 'Crystal Heart', .75, 4.55, 8.4, 'Follow the beating heart.'],
    ['lotus', 'Lantern Lily', .85, 4.9, 8.2, 'Her pad guards below. The lantern opens it.'],
    ['fossil', 'Ammonite Queen', .95, 5.25, 8, 'Click the mouth. Both gaps score double.'],
    ['ember', 'Ember Rose', 1.05, 5.6, 7.8, 'Tunnel hits count triple.'],
    ['geode', 'Geode King', 1.15, 5.95, 7.6, 'Break a plate. Gap hits count double.'],
    ['briar', 'Thornmother', 1.25, 6.3, 7.4, 'Clear a patch to cut its vine.'],
    ['core', 'The Starseed', 1.35, 6.65, 7.2, 'Break the stars to drop the dome.']
  ].map(function (b) { return { kind: b[0], name: b[1], hp: Bosses.health[b[0]], rate: b[2], descent: b[3], interval: b[4], warning: b[5], telegraph: Bosses.telegraph }; });

  // Turning shells, set per level. gap is half the opening (radians either side of where it points), spin is
  // radians a second. The easiest shell level turns fastest with the widest opening, the hardest turns slowest
  // with the narrowest, and every wave of a level uses the same pair. For a shot from one direction the opening
  // stays over it for 2 * gap / spin seconds and comes back after (2 * PI - 2 * gap) / spin: at least 1.3 s open
  // and at most 3.6 s closed here (qa/test-shells.cjs keeps the floor of 1 s and 4 s).
  var SHELLS = { 6: { gap: 1.40, spin: 2.0 }, 8: { gap: 1.19, spin: 1.5 }, 10: { gap: 1.01, spin: 1.2 } };
  var SHELL_DEFAULT = { gap: Math.acos(.34), spin: 1.2 };
  function shellFor(levelId) { return SHELLS[levelId] || SHELL_DEFAULT; }

  // pace scales regular-flower fall speed. Levels with shells need more time for timing shots;
  // the free fourth level has a gentler pace than the paid layers, and the final layer combines their pressure.
  // The regression player checks careful aim, slower reactions and flat-out mashing without powerups.
  function lv(id, key, name, twist, pace, waves) {
    return { id: id, key: key, name: name, twist: twist, pace: pace, waves: waves };
  }
  // Wave fields: f layout, s cluster shape (or one per cluster), d fall speed (px/s), hp and hp3 (how many
  // buds in every six take two or three hits), sway (side-to-side px), fast (clusters that fall 1.6x faster),
  // cup (clusters whose two outer buds wear acorn cups), cupAll (all three cupped, crown too), puffs (puffcap
  // spots), rocks ([x, y, length, degrees, slide px, slide Hz]), petal ([x, y, degrees] of the leaf you turn),
  // boss ({ name, hp, r, type, sway, x, y, shell }), hint (shown when the wave starts), then (drops: the same fields
  // plus t, the earliest second it may arrive).
  // Deeper levels add: currents ([x, y, length, width, degrees it flows, turn rate]), gates (tunnel pairs
  // [x, y, exit x, exit y, exit degrees]: a straight shot into the first hole leaves the second at that heading),
  // shell (clusters in turning shells that only open on one side; how fast they turn and how wide they open is
  // the level's SHELLS row), geodes
  // ([x, y, hp, gems]: they crack into gems that must be bloomed too), and briar (crownless clusters that grow
  // back unless all three bloom within regrow seconds). Levels 2-5 add foes ([name, x, y, opts]: the new pieces of
  // foes.js, added beside the clusters) and vents ([x, y, first s, every s, count]: Moon Jelly vents).
  var LEVELS = [
    lv(1, 'meadow', 'Sunny Meadow', 'Learn the ropes', 1.55, [
      { f: 'duo', s: 'tri', d: 9, then: [{ f: 'top2', s: 'tri6', t: 6 }], hint: 'Drag up, let go. Crowns bloom the buds they touch.' },
      { f: 'row', s: 'tri', d: 9.5, then: [{ f: 'top2', s: 'line', t: 7 }] },
      { f: 'vee', s: 'tri', d: 10, hp: 1, then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }], hint: 'Ringed buds take two hits.' },
      { f: 'quad', s: 'kite', d: 10, hp: 2, then: [{ f: 'top2', s: 'tri6', t: 7, hp: 1 }] },
      { f: 'arch', s: 'kite', d: 10.5, sway: 14, then: [{ f: 'top2', s: 'tri6', t: 6, sway: 12 }, { f: 'top2', s: 'tri6', t: 12, hp: 2 }], hint: 'These ones sway. Lead your shot.' },
      { f: 'diamond', s: 'kite', d: 11, hp: 2, fast: [3], then: [{ f: 'top2', s: 'tri6', t: 6, fast: [0, 1] }], hint: 'Fast ones first!' },
      { f: 'zigzag', s: 'tri', d: 11, hp: 2, sway: 16, then: [{ f: 'top2', s: 'line', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, sway: 12 }] },
      { f: 'stairs', s: 'kite', d: 11.5, hp: 2, fast: [0, 2], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, fast: [0, 1] }] },
      { f: 'quad', s: 'kite', d: 12, hp: 3, sway: 12, petal: [210, 360, 135], then: [{ f: 'top2', s: 'tri6', t: 7, hp: 2, sway: 14 }, { f: 'top2', s: 'line', t: 13, hp: 3 }] },
      { f: 'escort', s: 'hex', d: 7, boss: { name: 'Old Sunny', r: 24, type: 'gold', sway: 50, x: 210, y: 104 }, then: [{ f: 'topsides', s: 'tri6', t: 9, hp: 1 }, { f: 'topsides', s: 'line', t: 18, hp: 2 }], hint: 'Big bloom! Hit it six times.' }
    ]),
    lv(2, 'roots', 'Root Tunnels', 'Bank around rocks', 1.4, [
      { f: 'duo', s: 'tri', d: 10, rocks: [[150, 330, 50, 0], [270, 330, 50, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }], hint: 'Rocks! Bounce your shots around them.' },
      { f: 'row', s: 'tri', d: 10.5, hp: 1, rocks: [[106, 298, 74, -22], [314, 298, 74, 22]], petal: [210, 372, 45], then: [{ f: 'top2', s: 'line', t: 6, hp: 1 }], foes: [['rolypoly', 136, 222], ['rolypoly', 284, 222]], hint: 'Bump a rolypoly and it bowls into the rest!' },
      { f: 'quad', s: 'kite', d: 10.5, hp: 2, rocks: [[210, 296, 60, 0], [86, 352, 44, 90]], then: [{ f: 'top2', s: 'tri6', t: 7, hp: 2 }, { f: 'top2', s: 'hex', t: 13 }] },
      { f: 'row', s: 'stack', d: 11, hp: 1, rocks: [[124, 318, 46, 30], [296, 318, 46, -30]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 1 }], hint: 'Crowns on top. Crack them from below or go around.' },
      { f: 'vee', s: 'tri', d: 11.5, hp: 2, sway: 14, rocks: [[210, 290, 84, 0]], petal: [210, 380, 135], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'line', t: 12, sway: 14 }], foes: [['mole', 310, 268], ['rolypoly', 84, 200]], hint: 'Moles pop up! Watch which hill rumbles.' },
      { f: 'zigzag', s: 'tri', d: 11.5, hp: 2, rocks: [[92, 332, 110, 36], [328, 332, 110, -36]], petal: [210, 384, 45], then: [{ f: 'top2', s: 'hex', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, fast: [0] }] },
      { f: 'ring', s: 'kite', d: 12, hp: 2, fast: [3], rocks: [[210, 172, 40, 0], [210, 330, 50, 90]], petal: [150, 380, 45], then: [{ f: 'topsides', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'hex', t: 12, hp: 2, fast: [0] }], foes: [['mole', 110, 280]] },
      { f: 'cols', s: 'stack', d: 12.5, hp: 3, sway: 16, rocks: [[150, 300, 40, 0], [270, 300, 40, 0]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp: 3, sway: 12 }], foes: [['rolypoly', 153, 262], ['rolypoly', 267, 262]] },
      { f: 'quad', s: ['kite', 'kite', 'stack', 'kite'], d: 13, hp: 3, fast: [0], rocks: [[110, 322, 46, 0], [210, 292, 46, 0], [310, 322, 46, 0]], petal: [210, 384, 135], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 3 }, { f: 'top2', s: 'hex', t: 12, hp: 2, fast: [0, 1] }], foes: [['mole', 280, 262]] },
      { f: 'escort', s: 'hex', d: 7.5, hp: 1, rocks: [[150, 304, 44, -25], [270, 304, 44, 25]], boss: { name: 'Rootknot', r: 24, type: 'coral', sway: 56, x: 210, y: 104 }, then: [{ f: 'topsides', s: 'hex', t: 8, hp: 2 }, { f: 'topsides', s: 'tri6', t: 16, hp: 2 }], hint: 'Big bloom! Eight hits.' }
    ]),
    // Cups arrive in small patches, with exposed crowns and puffcaps between them.
    lv(3, 'grotto', 'Mushroom Grotto', 'Cups and puffcaps', 1.32, [
      { f: 'quad', s: 'kite', d: 11, puffs: [[210, 158]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1, puffs: [[175, 104]] }], hint: 'Pop a puffcap to bloom everything near it.' },
      { f: 'row', s: 'tri', d: 11.5, cup: [0, 2], then: [{ f: 'top2', s: 'tri6', t: 6, cup: [0, 1] }], hint: 'Cups block shots from below. Hit the crowns!' },
      { f: 'vee', s: 'tri', d: 11.5, cup: [0, 2], puffs: [[210, 100], [210, 210]], then: [{ f: 'top2', s: 'line', t: 7, hp: 2, cup: [0] }], hint: 'Bank around cups, or pop a nearby puffcap.' },
      { f: 'ring', s: 'kite', d: 12, hp: 2, sway: 14, puffs: [[156, 181], [264, 181]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'tri6', t: 12, puffs: [[210, 112]] }], foes: [['fibcap', 232, 146], ['fibcap', 232, 196]], hint: "Striped caps are fibcaps. Don't shoot them!" },
      { f: 'cols', s: 'tri', d: 12, hp: 1, cup: [2], cupAll: [0], puffs: [[96, 150], [324, 150]], rocks: [[96, 300, 50, 0], [324, 300, 50, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0] }, { f: 'top2', s: 'hex', t: 12, cup: [0] }], hint: 'Fully cupped? Bank above or pop the puffcap.' },
      { f: 'stairs', s: 'kite', d: 12.5, hp: 2, fast: [0, 2], puffs: [[124, 196], [296, 140]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, fast: [0, 1] }, { f: 'top2', s: 'line', t: 12, cup: [0, 1], puffs: [[210, 104]] }], foes: [['inkcap', 150, 252], ['inkcap', 300, 262], ['fibcap', 240, 110]], hint: 'Inkcaps drip! Drops gobble your seeds.' },
      { f: 'diamond', s: 'kite', d: 12.5, hp: 2, sway: 18, cup: [0, 3], rocks: [[210, 300, 60, 0]], petal: [210, 384, 45], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0], sway: 14 }, { f: 'top2', s: 'tri6', t: 12, cupAll: [0], puffs: [[140, 114], [260, 116]] }], foes: [['rolypoly', 110, 240], ['rolypoly', 310, 240]] },
      { f: 'zigzag', s: 'tri', d: 13, hp: 3, cup: [2], cupAll: [0], puffs: [[140, 112], [280, 112]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'tri6', t: 12, hp: 3, fast: [0, 1] }], foes: [['inkcap', 210, 240]] },
      { f: 'quad', s: 'kite', d: 13.5, hp: 2, cup: [0, 1, 3], puffs: [[150, 158], [270, 158]], rocks: [[210, 322, 50, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 3, cup: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp: 2, cupAll: [0], puffs: [[165, 116]] }], foes: [['fibcap', 150, 214], ['fibcap', 270, 214], ['inkcap', 210, 262]] },
      { f: 'escort', s: 'hex', d: 8, hp: 2, cup: [0, 1], puffs: [[146, 140], [274, 140]], rocks: [[150, 312, 40, 0], [270, 312, 40, 0]], boss: { name: 'Mother Morel', r: 25, type: 'lilac', sway: 56, x: 210, y: 100 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, cup: [0, 1] }, { f: 'topsides', s: 'tri6', t: 16, hp: 2, puffs: [[210, 66]] }], hint: 'Big bloom! Puffcaps hurt it too.' }
    ]),
    lv(4, 'crystal', 'Crystal Caves', 'Everything at once', 1.15, [
      { f: 'quad', s: 'kite', d: 12.5, hp: 2, rocks: [[210, 312, 56, 0, 92, 0.25]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'line', t: 12, hp: 3 }], hint: 'Moving crystals. Time your shots.' },
      { f: 'row', s: 'tri', d: 13, hp3: 2, cup: [0, 2], then: [{ f: 'top2', s: 'tri6', t: 6, hp3: 2, cup: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp: 2 }], hint: 'Double rings take three hits.' },
      { f: 'vee', s: 'tri', d: 13, hp: 2, sway: 16, rocks: [[120, 322, 44, 0, 50, 0.3], [300, 322, 44, 0, 50, 0.3]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 3, sway: 14 }, { f: 'top2', s: 'hex', t: 12, hp: 2 }], foes: [['chroma', 110, 250, { type: 'sky' }], ['chroma', 210, 250, { type: 'gold' }], ['chroma', 310, 250, { type: 'poppy' }]], hint: 'Crystals open only for a seed of their color.' },
      { f: 'row', s: 'stack', d: 13.5, hp: 1, cup: [0, 1, 2], puffs: [[174, 214], [246, 214]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'hex', t: 14, hp3: 1, cup: [0, 1] }], foes: [['bat', 110, 236], ['bat', 310, 236]], hint: 'Bats swoop! Catch one mid-air for a bonus.' },
      { f: 'ring', s: 'kite', d: 13.5, hp: 2, hp3: 1, fast: [2, 3], rocks: [[210, 171, 46, 90]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, fast: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp3: 2 }], foes: [['fibcap', 110, 262], ['chroma', 368, 262, { type: 'lilac' }]] },
      { f: 'cols', s: 'tri', d: 14, hp: 3, sway: 16, rocks: [[150, 300, 40, 30], [270, 300, 40, -30], [210, 352, 40, 0, 70, 0.35]], petal: [210, 400, 45], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 3, sway: 16 }, { f: 'top2', s: 'hex', t: 12, hp: 2, fast: [0, 1] }], foes: [['mole', 90, 262, { up: 1.2 }], ['bat', 324, 250]] },
      { f: 'zigzag', s: 'tri', d: 14, hp: 1, cup: [1], cupAll: [0, 2], puffs: [[105, 140], [245, 140]], rocks: [[210, 302, 60, 0, 80, 0.3]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cupAll: [0, 1], puffs: [[140, 112], [280, 112]] }, { f: 'top2', s: 'tri6', t: 12, hp3: 2, cup: [0, 1] }], foes: [['inkcap', 210, 206], ['chroma', 340, 240, { type: 'coral' }]] },
      { f: 'stairs', s: 'kite', d: 14.5, hp: 2, hp3: 2, fast: [0, 1, 2], sway: 18, then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, hp3: 1, fast: [0, 1], sway: 14 }, { f: 'top2', s: 'hex', t: 12, hp3: 2, fast: [0, 1] }], foes: [['bat', 140, 220], ['bat', 320, 140]] },
      { f: 'quad', s: 'kite', d: 15, hp: 2, hp3: 1, sway: 10, cup: [0, 1], cupAll: [3], puffs: [[210, 158]], rocks: [[210, 322, 50, 0, 90, 0.3]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, hp3: 1, cup: [0, 1], sway: 12 }, { f: 'top2', s: 'tri6', t: 12, hp3: 1, cupAll: [0], fast: [0, 1], puffs: [[120, 116], [280, 114]] }], foes: [['fibcap', 150, 158], ['fibcap', 270, 158], ['chroma', 150, 262, { type: 'sky' }], ['bat', 270, 262]] },
      { f: 'escort', s: 'hex', d: 8.5, hp: 2, cup: [0, 1], puffs: [[150, 138], [270, 138]], rocks: [[210, 304, 60, 0, 100, 0.3]], boss: { name: 'Crystal Heart', r: 26, type: 'coral', sway: 60, x: 210, y: 98 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, hp3: 1, cup: [0, 1] }, { f: 'topsides', s: 'hex', t: 16, hp3: 2, fast: [0, 1] }, { f: 'topsides', s: 'tri6', t: 24, hp: 3, puffs: [[210, 66]] }], hint: 'Crystal heart! Twelve hits.' }
    ]),
    lv(5, 'lake', 'Glowworm Lake', 'Ride the currents', 2.15, [
      { f: 'duo', s: 'tri', d: 10.5, currents: [[210, 330, 330, 60, 0, 4]], then: [{ f: 'top2', s: 'tri6', t: 6 }], hint: 'Currents bend shots. Follow the aim line.' },
      { f: 'row', s: 'tri', d: 11, hp: 1, currents: [[118, 320, 170, 60, 180, 4.5], [302, 320, 170, 60, 0, 4.5]], then: [{ f: 'top2', s: 'line', t: 6, hp: 1 }], vents: [[110, 400, 2, 4, 2], [310, 400, 4, 4, 2]], hint: 'Moon jellies rise. Hit them when they glide!' },
      { f: 'vee', s: 'tri', d: 11.5, hp: 1, cup: [0, 2], currents: [[210, 262, 340, 48, 180, 6]], then: [{ f: 'top2', s: 'tri6', t: 7, cup: [0, 1] }], foes: [['glowworm', 304, 206, { dir: -1 }]], hint: 'Glowworms! Hit the glowing head.' },
      { f: 'arch', s: 'kite', d: 11.5, hp: 2, sway: 12, currents: [[112, 360, 160, 56, -55, 4], [308, 360, 160, 56, -125, 4]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }, { f: 'top2', s: 'tri6', t: 12, hp: 2 }], foes: [['glowworm', 250, 250, { dir: -1 }]] },
      { f: 'quad', s: 'kite', d: 12, hp: 2, puffs: [[210, 158]], currents: [[210, 296, 80, 130, 90, 6]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, puffs: [[210, 104]] }], hint: 'Falling water pushes shots aside.', foes: [['fibcap', 150, 150], ['fibcap', 270, 150]] },
      { f: 'cols', s: 'stack', d: 12, hp: 2, currents: [[210, 380, 330, 50, 0, 5], [210, 286, 330, 50, 180, 5]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, fast: [0, 1] }], hint: 'Two currents, two ways. Plan the S-bend.', vents: [[90, 332, 1.5, 4.5, 2], [330, 332, 3.75, 4.5, 2]] },
      { f: 'ring', s: 'kite', d: 12.5, hp: 1, cupAll: [0], cup: [3], currents: [[58, 300, 280, 36, -90, 5], [362, 300, 280, 36, -90, 5]], then: [{ f: 'topsides', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, cupAll: [0] }], hint: 'Ride the side streams up and over.', foes: [['glowworm', 250, 171, { dir: -1 }]] },
      { f: 'zigzag', s: 'tri', d: 12, hp: 2, hp3: 1, sway: 14, currents: [[140, 350, 200, 56, -30, 4.5], [290, 258, 200, 56, -150, 4.5]], then: [{ f: 'top2', s: 'line', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp3: 1, sway: 12 }], foes: [['glowworm', 150, 236, { dir: 1 }]], vents: [[320, 404, 3, 5, 2]] },
      { f: 'quad', s: 'kite', d: 12.5, hp: 2, hp3: 1, cup: [0, 1, 2, 3], puffs: [[150, 158], [270, 158]], currents: [[210, 262, 340, 44, 180, 6], [210, 372, 330, 50, 0, 4]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp3: 2 }], foes: [['glowworm', 180, 70, { dir: 1 }], ['bat', 268, 206]], vents: [[310, 332, 3, 5, 2]] },
      { f: 'escort', s: 'hex', d: 8, hp: 2, cup: [0, 1], currents: [[210, 352, 330, 56, 0, 4.5]], boss: { name: 'Lantern Lily', r: 26, type: 'lilac', sway: 56, x: 210, y: 100 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, cup: [0, 1] }, { f: 'topsides', s: 'line', t: 16, hp: 2 }], hint: 'Big bloom! Thirteen hits.' }
    ]),
    // Batch 2: the Amberkeeper debuts in W2 (back in W5, W8, W9) among Rolypoly, Peekaboo Mole and Echo Bat rows.
    lv(6, 'fossil', 'Fossil Beds', 'Turning shells', 1.72, [
      { f: 'duo', s: 'tri', d: 10.5, shell: [0, 1], then: [{ f: 'top2', s: 'tri6', t: 6, shell: [0] }], hint: 'Shells turn. Shoot through the opening.' },
      { f: 'row', s: 'tri', d: 11, hp: 1, shell: [0, 2], rocks: [[150, 318, 52, 0], [270, 318, 52, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, shell: [0, 1] }], foes: [['amberkeeper', 210, 200]], hint: 'Amber seals buds! Break the trilobite to free them.' },
      { f: 'quad', s: 'kite', d: 11.5, shell: [0, 1, 2, 3], then: [{ f: 'top2', s: 'tri6', t: 7, hp: 1 }], hint: 'Crowns in shells. Wait for the gap.' },
      { f: 'diamond', s: 'kite', d: 12, hp: 2, shell: [0, 3], cup: [1, 2], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1, shell: [0, 1] }, { f: 'top2', s: 'hex', t: 12, cup: [0] }], foes: [['rolypoly', 210, 150]] },
      { f: 'ring', s: 'kite', d: 12, hp: 2, shell: [0, 1, 2], puffs: [[210, 171]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, shell: [0, 1] }], foes: [['amberkeeper', 160, 172]], hint: 'Puffcaps bloom shelled buds too.' },
      { f: 'quad', s: 'kite', d: 12.5, hp: 2, shell: [0, 1, 2, 3], rocks: [[110, 322, 46, 0], [310, 322, 46, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, shell: [0, 1] }], foes: [['bat', 150, 158], ['bat', 270, 158]] },
      { f: 'zigzag', s: 'tri', d: 13, hp: 2, sway: 14, shell: [0, 1, 2], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, shell: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp3: 1, sway: 12 }], foes: [['mole', 210, 268]] },
      { f: 'cols', s: 'tri', d: 13, hp: 2, hp3: 1, fast: [1], shell: [0, 2], rocks: [[210, 300, 60, 0, 70, 0.3]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, fast: [0, 1], shell: [0] }], foes: [['amberkeeper', 150, 250], ['rolypoly', 270, 262]] },
      { f: 'stairs', s: 'tri', d: 13.5, hp: 2, shell: [0, 1, 2], rocks: [[150, 330, 44, 30], [270, 330, 44, -30]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, shell: [0, 1] }, { f: 'top2', s: 'hex', t: 12, hp3: 2 }], foes: [['amberkeeper', 150, 200], ['bat', 330, 140]] },
      { f: 'escort', s: 'hex', d: 8.5, hp: 2, shell: [0, 1], cup: [0, 1], boss: { name: 'Ammonite Queen', r: 26, type: 'gold', sway: 56, x: 210, y: 100, shell: 1.1 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, shell: [0, 1] }, { f: 'topsides', s: 'hex', t: 16, hp: 2 }], hint: 'A shelled big bloom! Aim for the gap.' }
    ]),
    lv(7, 'ember', 'Ember Hollows', 'Tunnels', 2.1, [ // batch 2: the Whizzbang debuts in W5; Fibcap, Amberkeeper, Glowworm and Echo Bat mix in
      { f: 'quad', s: 'kite', d: 10.5, rocks: [[210, 300, 160, 0]], gates: [[80, 404, 350, 296, -125]], then: [{ f: 'top2', s: 'tri6', t: 6 }], hint: 'Tunnels! Shoot in one, out the other.' },
      { f: 'row', s: 'tri', d: 11, cupAll: [0, 1, 2], gates: [[100, 404, 56, 92, 30], [320, 404, 364, 92, 150]], then: [{ f: 'top2', s: 'tri6', t: 7, cup: [0, 1] }], hint: 'All cupped? Tunnel in from above.', foes: [['fibcap', 210, 228]] },
      { f: 'row', s: 'stack', d: 11.5, hp: 1, rocks: [[210, 292, 290, 0]], gates: [[150, 392, 64, 236, -62], [270, 392, 356, 236, -118]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 1 }], hint: 'Walled off? Take the tunnels around.', foes: [['amberkeeper', 205, 214]] },
      { f: 'ring', s: 'kite', d: 12, hp: 2, cupAll: [3], cup: [0], gates: [[300, 404, 210, 171, 90]], petal: [130, 380, 45], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, cup: [0] }], hint: 'This tunnel drops shots into the ring.', foes: [['glowworm', 300, 286, { dir: -1 }]] },
      { f: 'zigzag', s: 'tri', d: 12.5, hp: 2, fast: [0, 2], gates: [[96, 404, 360, 250, -150], [324, 404, 60, 250, -30]], then: [{ f: 'top2', s: 'line', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, fast: [0, 1], foes: [['whizzbang', 210, 110, { sway: 28 }]] }], foes: [['whizzbang', 140, 250, { sway: 28 }], ['whizzbang', 280, 250, { sway: 28 }]], hint: 'Light a whizzbang under a crowd. Whoosh, bang!' },
      { f: 'cols', s: 'stack', d: 12.5, hp: 2, cupAll: [1], cup: [0, 2], rocks: [[150, 300, 44, 0], [270, 300, 44, 0]], gates: [[210, 404, 210, 58, 90]], petal: [110, 384, 45], then: [{ f: 'topsides', s: 'hex', t: 6, hp: 2 }, { f: 'topsides', s: 'tri6', t: 12, hp: 2, cup: [0, 1] }], hint: 'Up the chimney, down on top of them.', foes: [['whizzbang', 210, 280, { sway: 24 }], ['fibcap', 150, 236]] },
      { f: 'quad', s: 'kite', d: 13, hp: 2, hp3: 1, cup: [0, 1], puffs: [[150, 158], [270, 158]], rocks: [[210, 300, 200, 0]], gates: [[150, 360, 62, 248, -45], [270, 360, 358, 248, -135]], petal: [330, 410, 45], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp3: 1, cup: [0, 1] }], foes: [['glowworm', 200, 262, { dir: -1 }]] },
      { f: 'diamond', s: ['kite', 'stack', 'stack', 'kite'], d: 13, hp: 2, hp3: 1, fast: [3], cupAll: [0], rocks: [[210, 312, 60, 0, 90, 0.3]], gates: [[64, 404, 356, 140, 180], [356, 404, 64, 140, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'hex', t: 12, hp: 2 }], foes: [['whizzbang', 210, 270, { sway: 30 }], ['bat', 302, 236]] },
      { f: 'quad', s: 'kite', d: 13, hp: 2, cupAll: [0, 1], cup: [2, 3], puffs: [[210, 158]], rocks: [[210, 300, 60, 0, 90, 0.3]], gates: [[100, 404, 56, 70, 35], [320, 404, 364, 70, 145]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'tri6', t: 12, hp3: 1 }], foes: [['whizzbang', 210, 262, { sway: 28 }]] },
      { f: 'escort', s: 'hex', d: 8.5, hp: 2, cupAll: [0, 1], rocks: [[210, 300, 120, 0]], gates: [[100, 404, 56, 120, 60], [320, 404, 364, 120, 120]], boss: { name: 'Ember Rose', r: 26, type: 'coral', sway: 58, x: 210, y: 100 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, cup: [0, 1] }, { f: 'topsides', s: 'hex', t: 16, hp: 2 }], hint: 'Big bloom! Fifteen hits.' }
    ]),
    lv(8, 'geode', 'Geode Mine', 'Geodes and gems', 2.0, [
      // Batch 2 foe rows: the Lodestone debuts in W3 (with its hint) and returns in W8 and W9; Chroma, Mole, Rolypoly, one Whizzbang mix in.
      { f: 'duo', s: 'tri', d: 10.5, geodes: [[210, 150, 2, 3]], then: [{ f: 'top2', s: 'tri6', t: 6 }], hint: 'Geodes crack into gems. Catch them!' },
      { f: 'row', s: 'kite', d: 11, hp: 1, geodes: [[120, 210, 2, 2], [300, 210, 2, 2]], rocks: [[210, 318, 60, 0, 90, 0.28]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }], hint: 'Mine carts roll by. Time your shots.', foes: [['rolypoly', 210, 200], ['chroma', 60, 236, { type: 'sky' }]] },
      { f: 'vee', s: 'tri', d: 11.5, hp: 1, cup: [0, 2], geodes: [[210, 252, 3, 3]], then: [{ f: 'top2', s: 'line', t: 6, hp: 1 }, { f: 'top2', s: 'tri6', t: 12, geodes: [[158, 100, 2, 2]] }], foes: [['lodestone', 112, 240], ['chroma', 318, 236, { type: 'poppy' }]], hint: 'Lodestones tug seeds! Curl one onto the moss.' },
      { f: 'quad', s: 'kite', d: 12, hp: 2, geodes: [[150, 158, 2, 3], [270, 158, 2, 3]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }, { f: 'top2', s: 'line', t: 12, hp: 2 }], foes: [['mole', 210, 276], ['chroma', 330, 262, { type: 'sky' }]] },
      { f: 'row', s: 'stack', d: 12.5, hp: 1, cup: [0, 1, 2], geodes: [[102, 236, 2, 2], [318, 236, 2, 2]], rocks: [[210, 320, 56, 0, 100, 0.3]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 1 }, { f: 'top2', s: 'tri6', t: 12, hp: 2, cup: [0, 1] }], foes: [['chroma', 150, 268, { type: 'gold' }], ['chroma', 270, 268, { type: 'lilac' }]] },
      { f: 'ring', s: 'kite', d: 12.5, hp: 2, hp3: 1, geodes: [[210, 171, 3, 3]], rocks: [[120, 330, 50, 0, 60, 0.35], [300, 330, 50, 0, 60, 0.35]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp3: 1 }], hint: 'Crack the big geode before it sinks.', foes: [['whizzbang', 150, 262, { sway: 26 }], ['rolypoly', 270, 262]] },
      { f: 'zigzag', s: 'tri', d: 13, hp: 2, fast: [0], geodes: [[105, 240, 2, 3], [315, 240, 2, 3]], rocks: [[210, 330, 70, 0, 100, 0.32]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'hex', t: 12, hp: 2, fast: [0, 1] }], foes: [['chroma', 150, 268, { type: 'sky' }]] },
      { f: 'cols', s: 'stack', d: 13, hp: 2, cupAll: [1], cup: [0, 2], geodes: [[153, 150, 2, 2], [267, 150, 2, 2]], gates: [[210, 404, 210, 58, 90]], petal: [110, 384, 45], then: [{ f: 'topsides', s: 'hex', t: 6, hp: 2 }, { f: 'topsides', s: 'tri6', t: 12, hp: 2, cup: [0, 1] }], hint: 'Up the shaft, down onto the cups.', foes: [['lodestone', 153, 236], ['chroma', 267, 236, { type: 'lilac' }]] },
      { f: 'quad', s: 'kite', d: 13.5, hp: 2, hp3: 1, shell: [0, 3], cup: [0, 1], puffs: [[150, 220], [270, 220]], geodes: [[150, 158, 3, 3], [270, 158, 3, 3]], rocks: [[210, 312, 60, 0, 100, 0.3]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp3: 1 }], hint: 'Pop the puffcaps before the geodes sink.', foes: [['lodestone', 210, 266]] },
      { f: 'escort', s: 'hex', d: 8.5, hp: 2, cup: [0, 1], geodes: [[120, 260, 2, 3], [300, 260, 2, 3]], rocks: [[210, 330, 60, 0, 100, 0.3]], boss: { name: 'Geode King', r: 26, type: 'coral', sway: 58, x: 210, y: 100 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, geodes: [[210, 92, 2, 2]] }, { f: 'topsides', s: 'hex', t: 16, hp: 2, cup: [0, 1] }], hint: 'Big bloom! Sixteen hits.' }
    ]),
    lv(9, 'briar', 'Briar Vault', 'Briars grow back', 2.65, [
      { f: 'duo', s: 'tri', d: 10.5, briar: [0, 1], regrow: 5, then: [{ f: 'top2', s: 'tri6', t: 6 }], hint: 'Briars regrow. Bloom all three fast!' },
      { f: 'row', s: 'kite', d: 11, briar: [0, 1, 2], regrow: 4.5, puffs: [[70, 178], [210, 178], [350, 178]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }], foes: [['fibcap', 210, 232]], hint: 'A puffcap blooms a whole briar patch.' },
      { f: 'vee', s: 'tri', d: 11.5, hp: 1, briar: [0, 2], cup: [0, 2], regrow: 4.5, then: [{ f: 'top2', s: 'tri6', t: 6, briar: [0, 1] }], foes: [['sweetheart', 210, 250]], hint: 'Sweethearts bloom together. Hit both fast!' },
      { f: 'quad', s: 'kite', d: 12, hp: 1, briar: [0, 1, 2, 3], regrow: 4, rocks: [[210, 300, 64, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1, briar: [0, 1] }, { f: 'top2', s: 'hex', t: 12 }], foes: [['mole', 90, 280]], hint: 'Crack ringed briars first, then bloom.' },
      { f: 'row', s: 'stack', d: 12, briar: [0, 1, 2], regrow: 5, then: [{ f: 'top2', s: 'hex', t: 6, briar: [0, 1] }], foes: [['sweetheart', 205, 222, { dx: 52, dy: 24 }]], hint: 'Stacked briars. Fire fast, bottom up.' },
      { f: 'ring', s: 'kite', d: 12.5, hp: 2, briar: [0, 1, 2], puffs: [[210, 171]], regrow: 4, then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, briar: [0] }, { f: 'top2', s: 'line', t: 12 }], foes: [['lodestone', 348, 101], ['fibcap', 300, 272]] },
      { f: 'zigzag', s: 'kite', d: 13, hp: 1, briar: [0, 1, 2], regrow: 4, gates: [[96, 404, 360, 250, -150], [324, 404, 60, 250, -30]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, briar: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp: 1 }], foes: [['sweetheart', 210, 262]] },
      { f: 'cols', s: 'tri', d: 13, hp: 1, briar: [0, 1, 2], cup: [0, 2], regrow: 5, currents: [[210, 330, 330, 56, 0, 4]], then: [{ f: 'top2', s: 'hex', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 14, hp: 2, briar: [0, 1], foes: [['sweetheart', 175, 115]] }], foes: [['inkcap', 210, 264]] },
      { f: 'quad', s: 'kite', d: 13.5, hp: 2, briar: [0, 1, 2, 3], regrow: 4.5, puffs: [[150, 158], [270, 158]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1, briar: [0, 1] }, { f: 'top2', s: 'line', t: 12, hp3: 1 }], foes: [['sweetheart', 210, 262], ['fibcap', 90, 272]] },
      { f: 'escort', s: 'hex', d: 8.5, hp: 1, briar: [0], regrow: 4, boss: { name: 'Thornmother', r: 26, type: 'lilac', sway: 58, x: 210, y: 100 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 1, briar: [0, 1] }, { f: 'topsides', s: 'line', t: 16, hp: 2 }], hint: 'Big bloom! Seventeen hits.' }
    ]),
    lv(10, 'core', 'Starseed Core', 'The final test', 2.2, [
      { f: 'quad', s: 'kite', d: 11, hp: 1, shell: [0, 1], currents: [[210, 330, 330, 56, 0, 4]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 1 }], hint: 'The last level. Everything you learned.' },
      { f: 'row', s: 'tri', d: 11.5, hp: 1, cupAll: [0, 2], cup: [1], gates: [[100, 404, 56, 92, 30], [320, 404, 364, 92, 150]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2, cup: [0] }], foes: [['wishstar', 210, 248]], hint: 'Wishing stars! Bloom them in order, 1 to 4.' },
      { f: 'vee', s: 'tri', d: 12, hp: 1, briar: [0, 2], cup: [0, 2], geodes: [[210, 252, 2, 3]], then: [{ f: 'top2', s: 'line', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, briar: [0] }], foes: [['chroma', 104, 216, { type: 'sky' }]], vents: [[210, 404, 3, 5, 2]] },
      { f: 'ring', s: 'kite', d: 12, hp: 1, shell: [1, 2], puffs: [[210, 171]], currents: [[58, 300, 280, 36, -90, 5], [362, 300, 280, 36, -90, 5]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp: 2, shell: [0] }], foes: [['glowworm', 250, 60, { dir: -1 }], ['bat', 264, 178]] },
      { f: 'zigzag', s: 'tri', d: 12.5, hp: 3, briar: [0, 1, 2], regrow: 4.5, gates: [[96, 404, 360, 250, -150], [324, 404, 60, 250, -30]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp: 2, briar: [0, 1] }], foes: [['sweetheart', 210, 262], ['amberkeeper', 84, 210]] },
      { f: 'quad', s: 'kite', d: 12.5, hp: 2, shell: [0, 1], geodes: [[150, 158, 2, 2], [270, 158, 2, 2]], rocks: [[210, 312, 60, 0, 90, 0.3]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'tri6', t: 12, hp3: 1 }], foes: [['whizzbang', 210, 262, { sway: 26 }]], vents: [[100, 400, 2.5, 5, 2]] },
      { f: 'cols', s: 'tri', d: 13, hp: 2, briar: [0, 2], cup: [0, 1, 2], currents: [[210, 290, 330, 44, 180, 6]], then: [{ f: 'topsides', s: 'tri6', t: 6, hp: 2, cup: [0, 1] }, { f: 'top2', s: 'tri6', t: 12, hp: 2, briar: [0] }], foes: [['wishstar', 156, 166, { spin: -1 }], ['lodestone', 284, 130]] },
      { f: 'diamond', s: ['kite', 'stack', 'stack', 'kite'], d: 13, hp: 2, shell: [0, 3], geodes: [[210, 152, 2, 3]], gates: [[64, 404, 356, 140, 180], [356, 404, 64, 140, 0]], then: [{ f: 'top2', s: 'tri6', t: 6, hp: 2 }, { f: 'top2', s: 'hex', t: 14, hp: 2 }], foes: [['sweetheart', 210, 262], ['bat', 300, 208], ['chroma', 64, 244, { type: 'poppy' }]] },
      { f: 'quad', s: 'kite', d: 13.5, hp: 2, cupAll: [0], shell: [0, 1], briar: [2, 3], puffs: [[150, 158], [270, 158]], gates: [[210, 404, 210, 58, 90]], currents: [[58, 340, 200, 36, -90, 5], [362, 340, 200, 36, -90, 5]], petal: [110, 384, 45], then: [{ f: 'topsides', s: 'tri6', t: 6, hp: 2, shell: [0, 1] }, { f: 'topsides', s: 'tri6', t: 12, hp: 2, briar: [0, 1] }], foes: [['wishstar', 271, 253, { spin: -1 }], ['glowworm', 184, 70, { dir: 1 }]], vents: [[160, 340, 3, 5, 2]] },
      { f: 'escort', s: 'hex', d: 8.5, hp: 2, cup: [0, 1], briar: [0, 1], currents: [[210, 352, 330, 50, 180, 4]], boss: { name: 'The Starseed', r: 27, type: 'gold', sway: 60, x: 210, y: 100, shell: 1.1 }, then: [{ f: 'topsides', s: 'tri6', t: 8, hp: 2, shell: [0, 1] }, { f: 'topsides', s: 'line', t: 16, hp3: 1, geodes: [[210, 90, 2, 3]] }, { f: 'topsides', s: 'tri6', t: 24, hp: 2, briar: [0, 1] }], hint: 'The Starseed! Hit it through its shell.' }
    ])
  ];

  // Authored specs, public wave metadata and the live encounter all read the same ring count.
  LEVELS.forEach(function (level) { level.waves.forEach(function (spec) {
    if (spec.boss) spec.boss.hp = Bosses.health[BOSSES[level.id - 1].kind];
  }); });

  function byId(id) { return LEVELS.filter(function (level) { return level.id === id; })[0] || null; }
  function list(value, length) { return Array.isArray(value) ? value : Array.from({ length: length }, function () { return value; }); }
  function has(listValue, index) { return Array.isArray(listValue) && listValue.indexOf(index) >= 0; }

  // Colours inside a bunch come in touching patches, so a well-placed shot sets off a colour link cascade (rush.js).
  // Patches take sizes from PATCHES in turn and three colours of the bunch's own; a patch never touches another patch
  // of its colour, so every patch is exactly one cascade. All of it is a fixed function of the level, wave and cluster.
  var PATCHES = [3, 4, 2, 5, 3, 2, 4, 3];
  function paint(cells, base, seed) {
    var n = cells.length, near = [], colour = [], i, j;
    for (i = 0; i < n; i++) { near.push([]); colour.push(null); }
    for (i = 0; i < n; i++) for (j = i + 1; j < n; j++) if (Math.hypot(cells[i][0] - cells[j][0], cells[i][1] - cells[j][1]) <= D + 1) { near[i].push(j); near[j].push(i); }
    var own = [TYPES[base % 5], TYPES[(base + 2) % 5], TYPES[(base + 4) % 5]], p = 0;
    for (i = 0; i < n; i++) {
      if (colour[i]) continue;
      var size = PATCHES[(seed + p) % PATCHES.length], patch = [i], k = 0;
      colour[i] = 'x';
      while (k < patch.length && patch.length < size) {
        near[patch[k]].forEach(function (m) { if (!colour[m] && patch.length < size) { colour[m] = 'x'; patch.push(m); } });
        k++;
      }
      var used = {};
      patch.forEach(function (m) { near[m].forEach(function (o) { if (colour[o] && colour[o] !== 'x') used[colour[o]] = true; }); });
      var pick = null;
      for (k = 0; k < 3 && !pick; k++) { var c = own[(p + k) % 3]; if (!used[c]) pick = c; }
      for (k = 0; k < 5 && !pick; k++) if (!used[TYPES[(base + k) % 5]]) pick = TYPES[(base + k) % 5];
      patch.forEach(function (m) { colour[m] = pick || own[0]; });
      p++;
    }
    return colour;
  }
  function segmentGap(px, py, rock) {
    var ux = Math.cos(rock.angle), uy = Math.sin(rock.angle), half = rock.length / 2;
    var t = Math.max(-half, Math.min(half, (px - rock.x) * ux + (py - rock.y) * uy));
    return Math.hypot(px - rock.x - ux * t, py - rock.y - uy * t);
  }
  function inLane(lane, x, y, pad) {
    var dx = x - lane.x, dy = y - lane.y, c = Math.cos(lane.angle), s = Math.sin(lane.angle);
    return Math.abs(dx * c + dy * s) <= lane.length / 2 + pad && Math.abs(-dx * s + dy * c) <= lane.width / 2 + pad;
  }
  // Is a bud at (x, y) clear of the wave's fixed pieces? A bunch is carved around them, so every authored foe, puffcap,
  // geode, rock, current, tunnel and the guardian's path keeps its place and the flowers fill in round it.
  function clearSpot(x, y, room) {
    if (!room) return true;
    var i;
    for (i = 0; i < room.pieces.length; i++) { var q = room.pieces[i]; if (Math.hypot(q.x - x, q.y - y) < (q.r || 11) + R + 6) return false; }
    for (i = 0; i < room.rocks.length; i++) if (!room.rocks[i].slide && segmentGap(x, y, room.rocks[i]) <= R + 6 + 5.5 + 2) return false;
    for (i = 0; i < room.currents.length; i++) if (inLane(room.currents[i], x, y, R + 2)) return false;
    for (i = 0; i < room.gates.length; i++) if (Math.hypot(room.gates[i].x - x, room.gates[i].y - y) < room.gates[i].r + R + 4) return false;
    if (room.boss && Math.abs(y - room.boss.y) < room.boss.r + R + 22 && Math.abs(x - room.boss.x) < room.boss.sway + room.boss.r + R + 8) return false;
    return true;
  }
  // Turns one group spec (the wave itself or a drop) into fresh, plain bud objects. room, when given, holds the wave's
  // fixed pieces for clearSpot.
  function group(spec, tag, levelId, number, room) {
    var anchors = typeof spec.f === 'string' ? FORMATIONS[spec.f] : spec.f, shapes = list(spec.s || 'tri', anchors.length);
    var buds = [], extras = [], k = 0;
    (spec.geodes || []).forEach(function (spot, i) {
      extras.push({ id: tag + '-geode-' + i, group: tag + '-geode-' + i, x: spot[0], y: spot[1], baseX: spot[0], startY: spot[1], r: 14,
        type: TYPES[(i + number + levelId) % TYPES.length], relay: false, hp: spot[2] || 2, maxHp: spot[2] || 2, geode: true, gems: spot[3] || 3,
        shield: false, fall: 1, sway: 0, swayW: 0, swayPhase: 0 });
    });
    (spec.puffs || []).forEach(function (spot, i) {
      extras.push({ id: tag + '-puff-' + i, group: tag + '-puff-' + i, x: spot[0], y: spot[1], baseX: spot[0], startY: spot[1], r: 12,
        type: 'gold', relay: false, hp: 1, maxHp: 1, puff: true, shield: false, fall: 1, sway: 0, swayW: 0, swayPhase: 0 });
    });
    // The new pieces (foes.js): [name, x, y, options]. A foe's buds share the group `<tag>-foe<i>`.
    if (Foes) (spec.foes || []).forEach(function (spot, i) {
      Foes.make(spot[0], spot, tag, i, levelId, number).forEach(function (bud) { extras.push(bud); });
    });
    var space = { pieces: extras.concat(room ? room.pieces : []), rocks: room ? room.rocks : [], currents: room ? room.currents : [], gates: room ? room.gates : [], boss: room ? room.boss : null };
    // First every bunch's cells, carved round the fixed pieces; then the sway each may have without meeting a wall or
    // the next bunch; then the buds.
    var bunches = anchors.map(function (anchor, gi) {
      var cupped = has(spec.cup, gi) || has(spec.cupAll, gi), name = has(spec.briar, gi) && shapes[gi] !== 'tri6' ? 'hex' : shapes[gi];
      var cells = SHAPES[name](gi, number, cupped).filter(function (c) { return clearSpot(anchor[0] + c[0], anchor[1] + c[1], space); });
      return { anchor: anchor, gi: gi, cells: cells, name: name, cupped: cupped };
    });
    // A bunch carved down to a handful slides a little (up to 36 px) or takes a rounder shape to keep more of its buds,
    // staying on the board and clear of the other bunches.
    var spots = function (bunch) { return bunch.cells.map(function (c) { return [bunch.anchor[0] + c[0], bunch.anchor[1] + c[1]]; }); };
    bunches.forEach(function (bunch) {
      var full = SHAPES[bunch.name](bunch.gi, number, bunch.cupped).length;
      if (!room || bunch.cells.length >= Math.min(6, full)) return;
      var taken = [];
      bunches.forEach(function (other) { if (other !== bunch) taken = taken.concat(spots(other)); });
      var best = null, names = has(spec.briar, bunch.gi) ? [bunch.name] : [bunch.name, 'hex', 'stack', 'kite', 'tri6'];
      [0, 18, -18, 36, -36].forEach(function (dy) { [0, 18, -18, 36, -36].forEach(function (dx) { names.forEach(function (name, ni) {
        var a = [bunch.anchor[0] + dx, bunch.anchor[1] + dy];
        var cells = SHAPES[name](bunch.gi, number, bunch.cupped).filter(function (c) {
          var x = a[0] + c[0], y = a[1] + c[1];
          return y - R >= 30 && y + R <= 300 && x - R >= LEFT - 11 && x + R <= RIGHT + 11 && clearSpot(x, y, space) &&
            taken.every(function (t) { return Math.hypot(t[0] - x, t[1] - y) >= 2 * R + 8; });
        });
        var score = cells.length * 100 - Math.abs(dx) - Math.abs(dy) - ni * 6;
        if (!best || score > best.score) best = { score: score, anchor: a, cells: cells };
      }); }); });
      if (best && best.cells.length > bunch.cells.length) { bunch.anchor = best.anchor; bunch.cells = best.cells; }
    });
    bunches.forEach(function (bunch) { bunch.box = bunch.cells.length ? extent(bunch.cells) : { w: 0, h: 0 }; });
    bunches.forEach(function (bunch) {
      var a = bunch.anchor, room2 = Math.min(a[0] - bunch.box.w - LEFT, RIGHT - bunch.box.w - a[0]);
      bunches.forEach(function (other) {
        if (other === bunch || !other.cells.length) return;
        var o = other.anchor;
        if (Math.abs(o[1] - a[1]) >= bunch.box.h + other.box.h + 4) return;
        room2 = Math.min(room2, (Math.abs(o[0] - a[0]) - bunch.box.w - other.box.w - 8) / 2);
      });
      bunch.sway = Math.max(0, Math.min(spec.sway || 0, room2));
    });
    bunches.forEach(function (bunch) {
      var gi = bunch.gi, anchor = bunch.anchor, cells = bunch.cells, name = tag + '-' + gi;
      if (!cells.length) return;
      var briar = has(spec.briar, gi), shelled = has(spec.shell, gi);
      var colours = paint(cells, gi + number + levelId, levelId * 7 + number * 3 + gi);
      cells.forEach(function (offset, bi) {
        var mix = (k * 5 + number + levelId) % 6, hp = mix < (spec.hp3 || 0) ? 3 : mix < (spec.hp3 || 0) + (spec.hp || 0) ? 2 : 1;
        var x = anchor[0] + offset[0], y = anchor[1] + offset[1];
        var bud = { id: name + '-' + bi, group: name, x: x, y: y, baseX: x, startY: y, r: R,
          type: colours[bi], relay: bi === 0 && !briar, hp: hp, maxHp: hp,
          // Cups guard the half of the bunch that faces the launcher (all of it for cupAll); the crown stays open.
          shield: has(spec.cupAll, gi) || (bi > 0 && has(spec.cup, gi) && offset[1] >= 0),
          fall: has(spec.fast, gi) ? 1.6 : 1, sway: bunch.sway, swayW: 2 * Math.PI * .34, swayPhase: gi * 1.3 };
        // Shells (the crown and every other bud of a shelled bunch) start with their openings spread around and turn in
        // opposite directions cluster to cluster.
        if (shelled && bi % 2 === 0) { bud.shell = true; bud.shellAngle = Math.PI / 2 + gi * 1.9 + bi * 2.1; bud.shellSpin = (gi % 2 ? -1 : 1) * shellFor(levelId).spin; bud.shellGap = shellFor(levelId).gap; }
        if (briar) bud.briar = true;
        buds.push(bud);
        k++;
      });
    });
    return buds.concat(extras);
  }
  // Builds one wave of a level: the opening buds, any drops still to come, the leaf and the rocks.
  function wave(levelId, number) {
    var level = byId(levelId);
    if (!level || !Number.isInteger(number) || number < 1 || number > WAVES) throw new RangeError('No such wave.');
    var spec = level.waves[number - 1], tag = 'd' + levelId + '-' + number;
    var petal = spec.petal || [210, 350, 45];
    var bumpers = [{ id: 'petal', x: petal[0], y: petal[1], length: 64, angle: petal[2] * Math.PI / 180, oneWay: true }];
    (spec.rocks || []).forEach(function (rock, i) {
      bumpers.push({ id: tag + '-rock-' + i, kind: 'rock', x: rock[0], y: rock[1], baseX: rock[0], length: rock[2],
        angle: rock[3] * Math.PI / 180, slide: rock[4] || 0, slideW: 2 * Math.PI * (rock[5] || 0) });
    });
    var currents = (spec.currents || []).map(function (lane, i) {
      return { id: tag + '-current-' + i, x: lane[0], y: lane[1], length: lane[2], width: lane[3], angle: lane[4] * Math.PI / 180, turn: lane[5] || 2.4 };
    });
    // A tunnel's entry faces the launcher, so a straight shot into it leaves the exit at the exit's own heading.
    var gates = [];
    (spec.gates || []).forEach(function (pair, i) {
      var a = tag + '-gate-' + i + '-in', z = tag + '-gate-' + i + '-out', r = pair[5] || 17;
      gates.push({ id: a, pair: z, x: pair[0], y: pair[1], r: r, angle: Math.atan2(pair[1] - LAUNCHER.y, pair[0] - LAUNCHER.x) });
      gates.push({ id: z, pair: a, x: pair[2], y: pair[3], r: r, angle: pair[4] * Math.PI / 180 });
    });
    var room = { pieces: [], rocks: bumpers.filter(function (b) { return b.kind === 'rock'; }), currents: currents, gates: gates,
      boss: spec.boss ? { x: spec.boss.x, y: spec.boss.y, r: spec.boss.r, sway: spec.boss.sway || 0 } : null };
    var buds = group(spec, tag, levelId, number, room);
    if (spec.boss) {
      var b = spec.boss, profile = BOSSES[levelId - 1], reachB = b.r + 2, swayB = Math.max(0, Math.min(b.sway || 0, b.x - reachB - LEFT, RIGHT - reachB - b.x));
      var boss = { id: tag + '-boss', group: tag + '-boss', name: profile.name, bossKind: profile.kind, x: b.x, y: b.y, baseX: b.x, startY: b.y, r: b.r, type: b.type,
        relay: false, hp: profile.hp, maxHp: profile.hp, boss: true, shield: false,
        fall: profile.descent / (Math.round(spec.d * level.pace * 10) / 10), sway: swayB, swayW: profile.rate, swayPhase: 0,
        bossFall: profile.descent, bossInterval: profile.interval, bossTelegraph: profile.telegraph, bossHint: profile.warning, bossPhase: 0, bossEnraged: false };
      if (b.shell) { boss.shell = true; boss.shellAngle = Math.PI / 2; boss.shellSpin = b.shell; }
      buds.push(boss);
    }
    var drops = (spec.then || []).map(function (drop, i) {
      return { at: drop.t, buds: group(drop, tag + '-drop' + (i + 1), levelId, number + i + 1) };
    });
    // Moon Jelly vents: [x, y, first s, every s, count] of wave time.
    var vents = (spec.vents || []).map(function (v, i) { return { id: tag + '-vent-' + i, x: v[0], y: v[1], first: v[2], every: v[3], count: v[4] }; });
    return { level: levelId, wave: number, buds: buds, drops: drops, bumpers: bumpers, currents: currents, gates: gates, vents: vents,
      descent: Math.round(spec.d * level.pace * 10) / 10, regrow: spec.regrow || 4,
      speed: Math.min(640, 470 + levelId * 12 + number * 5), fireDelay: Math.max(.42, .6 - levelId * .02 - number * .008),
      boss: Boolean(spec.boss), hint: spec.boss ? BOSSES[levelId - 1].warning : spec.hint || '' };
  }

  // Stars are the lives kept: clear a level without losing one for all three.
  function starsFor(lives) { return Math.max(0, Math.min(3, Math.floor(Number(lives) || 0))); }
  function integer(value, max) { return Number.isInteger(value) && value >= 0 ? Math.min(max, value) : 0; }
  // Saved progress: { [levelId]: { stars, best, wave } }. Anything unknown or damaged is dropped.
  function normalize(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (var id = 1; id <= TOTAL; id++) {
      var item = raw[id];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      var entry = { stars: integer(item.stars, 3), best: integer(item.best, 1e9), wave: integer(item.wave, WAVES) };
      if (entry.stars || entry.best || entry.wave) out[id] = entry;
    }
    return out;
  }
  // The wave picker. starCap: the most stars a run that starts at this wave can keep.
  function starCap(startWave) { var w = Math.floor(Number(startWave)) || 1; return w <= 1 ? 3 : w < CHECKPOINT ? 2 : 1; }
  // Waves reached are saved as reached: { [levelId]: wave } (absent until a run reaches wave 2), written at each wave
  // start of a level run. An older save has none, so the furthest wave is also read from the level's own wave field.
  function reachedNormalize(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (var id = 1; id <= TOTAL; id++) { var wave = integer(raw[id], WAVES); if (wave >= 2) out[id] = wave; }
    return out;
  }
  function reachedWave(progress, reached, id) {
    if (!byId(id)) return 1;
    var a = progress && progress[id] ? integer(progress[id].wave, WAVES) : 0, b = reached ? integer(reached[id], WAVES) : 0;
    return Math.max(1, a, b);
  }
  // Notes a wave reached; returns the new map (the old one when nothing changed).
  function noteReached(reached, id, wave) {
    var next = reachedNormalize(reached), w = integer(wave, WAVES);
    if (!byId(id) || w < 2 || (next[id] || 0) >= w) return next;
    next[id] = w; return next;
  }
  // A level opens when the one before it is cleared. Levels past the free ones also need the unlock.
  function unlocked(progress, id, ownsFull) {
    if (!byId(id)) return false;
    if (id > FREE && !ownsFull) return false;
    return id === 1 || Boolean(progress && progress[id - 1] && progress[id - 1].stars > 0);
  }
  function record(progress, id, result) {
    var next = normalize(progress), before = next[id] || { stars: 0, best: 0, wave: 0 };
    if (!byId(id)) return { progress: next, firstClear: false, newStars: 0 };
    var stars = result && result.won ? starsFor(result.lives) : 0;
    next[id] = { stars: Math.max(before.stars, stars), best: Math.max(before.best, integer(result && result.score, 1e9)),
      wave: Math.max(before.wave, integer(result && result.wave, WAVES)) };
    return { progress: next, firstClear: before.stars === 0 && stars > 0, newStars: Math.max(0, stars - before.stars) };
  }

  // The Guardian Hall: rematches of guardians already beaten, for ribbons only. A rematch is the level's own wave 10
  // (the same start as "Try the boss"); it never touches stars, bests, seeds, goals or the level's checkpoint.
  // Saved as hall: { [levelId]: { wins, bestTime, ribbon } }, absent until the first rematch is won. bestTime is in
  // seconds of game time from the first seed to the guardian's bloom (a pause stops it). Ribbons only ever go up:
  // bronze for a win, silver for a win without losing a life, gold for that under the guardian's par.
  // PAR is the average practice bot's 25th-percentile clean-win fight (24 boss-only runs a guardian, first seed to
  // bloom), rounded to 5 s: the average bot beats it in about one clean win in five, the good bot in about two in three.
  var RIBBONS = ['bronze', 'silver', 'gold'];
  var PAR = { 1: 20, 2: 35, 3: 40, 4: 60, 5: 45, 6: 60, 7: 70, 8: 65, 9: 75, 10: 110 };
  function ribbonRank(ribbon) { return RIBBONS.indexOf(ribbon) + 1; }
  function hallNormalize(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (var id = 1; id <= TOTAL; id++) {
      var item = raw[id];
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      var wins = integer(item.wins, Number.MAX_SAFE_INTEGER), time = Number(item.bestTime);
      if (!wins || !ribbonRank(item.ribbon) || !(time > 0 && time < 1e6)) continue;
      out[id] = { wins: wins, bestTime: Math.round(time * 10) / 10, ribbon: item.ribbon };
    }
    return out;
  }
  // A guardian is beaten once its level is cleared (a full run or a boss-only one) or beaten in a rematch.
  function beaten(progress, hall, id) {
    return Boolean(byId(id) && (progress && progress[id] && progress[id].stars > 0 || hall && hall[id] && hall[id].wins > 0));
  }
  // Only a beaten guardian can be rematched, and a paid level's only while the levels unlock is owned.
  function hallOpen(progress, hall, id, ownsFull) { return beaten(progress, hall, id) && (id <= FREE || Boolean(ownsFull)); }
  // A rematch is timed in tenths of a second: the time judged against par is the time saved and shown.
  function tenths(seconds) { return Math.round(Math.max(.1, Number(seconds) || 0) * 10) / 10; }
  function ribbonFor(id, result) {
    if (!result || !result.won || !byId(id)) return '';
    if ((Number(result.livesLost) || 0) > 0) return 'bronze';
    return tenths(result.seconds) <= PAR[id] ? 'gold' : 'silver';
  }
  function hallRecord(hall, id, result) {
    var next = hallNormalize(hall), before = next[id] || null, ribbon = ribbonFor(id, result);
    if (!ribbon) return { hall: next, ribbon: '', newRibbon: false, newBest: false };
    var seconds = tenths(result.seconds);
    var best = before ? Math.min(before.bestTime, seconds) : seconds, kept = before && ribbonRank(before.ribbon) > ribbonRank(ribbon) ? before.ribbon : ribbon;
    next[id] = { wins: Math.min(Number.MAX_SAFE_INTEGER, (before ? before.wins : 0) + 1), bestTime: best, ribbon: kept };
    return { hall: next, ribbon: ribbon, newRibbon: !before || ribbonRank(ribbon) > ribbonRank(before.ribbon), newBest: Boolean(before) && seconds < before.bestTime };
  }

  // Level badges: three per level beyond its stars, each won once and kept. Saved as badges: { [levelId]: [ids] } in
  // catalog order, absent until the first badge. Only a level run earns them: never a Guardian Hall rematch, a free
  // taste or Meadow Rush (app.js only asks from a level run).
  //   guardian: the guardian bloomed with no life lost on its wave (any start, Try the boss too).
  //   chain:    a chain of CHAIN_BADGE or more in one run of the level, won or lost.
  //   climb:    the level cleared from wave 1, not from a picked wave (a run picked up after the app closed counts).
  var BADGES = [
    { id: 'guardian', name: 'Untouched guardian', how: 'Beat the guardian without losing a life on its wave.' },
    { id: 'chain', name: 'Chain 25', how: 'Make a chain of 25 in one run.' },
    { id: 'climb', name: 'Clean climb', how: 'Clear the level from wave 1, not from a picked wave.' }
  ];
  var BADGE_IDS = BADGES.map(function (b) { return b.id; }), CHAIN_BADGE = 25;
  function badgesNormalize(raw) {
    var out = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    for (var id = 1; id <= TOTAL; id++) {
      var list = raw[id];
      if (!Array.isArray(list)) continue;
      var kept = BADGE_IDS.filter(function (b) { return list.indexOf(b) >= 0; });
      if (kept.length) out[id] = kept;
    }
    return out;
  }
  // run: { won, startWave, bossBreaches (lives lost on the guardian's wave), chain (best chain of the run) }.
  function badgesFor(run) {
    if (!run || typeof run !== 'object') return [];
    var out = [];
    if (run.won && (Number(run.bossBreaches) || 0) === 0) out.push('guardian');
    if ((Number(run.chain) || 0) >= CHAIN_BADGE) out.push('chain');
    if (run.won && (run.startWave || 1) === 1) out.push('climb');
    return out;
  }
  function badgesRecord(badges, id, run) {
    var next = badgesNormalize(badges);
    if (!byId(id)) return { badges: next, fresh: [] };
    var had = next[id] || [], earned = badgesFor(run), fresh = earned.filter(function (b) { return had.indexOf(b) < 0; });
    if (fresh.length) next[id] = BADGE_IDS.filter(function (b) { return had.indexOf(b) >= 0 || fresh.indexOf(b) >= 0; });
    return { badges: next, fresh: fresh };
  }
  function badgeTotal(badges) {
    var all = badgesNormalize(badges), n = 0;
    for (var id in all) n += all[id].length;
    return n;
  }

  // Bloom Master: every star, every badge and every gold Hall ribbon. It opens once level 10 is cleared; the Levels
  // map teases it from level 4 on.
  function master(progress, badges, hall) {
    var p = normalize(progress), h = hallNormalize(hall), stars = 0, gold = 0;
    for (var id = 1; id <= TOTAL; id++) { stars += p[id] ? p[id].stars : 0; if (h[id] && h[id].ribbon === 'gold') gold++; }
    var out = { stars: stars, starsMax: TOTAL * 3, badges: badgeTotal(badges), badgesMax: TOTAL * BADGES.length, gold: gold, goldMax: TOTAL,
      open: Boolean(p[TOTAL] && p[TOTAL].stars > 0), teaser: Boolean(p[FREE] && p[FREE].stars > 0) };
    out.done = out.stars + out.badges + out.gold; out.max = out.starsMax + out.badgesMax + out.goldMax;
    out.complete = out.done === out.max;
    return out;
  }

  // The near-miss track on a lost level's card: waves 1 to 10 with the guardian as the last node. info: { wave (where
  // the run ended), startWave, bestWave (the furthest reached before this run), bossHp, bossMax (when the guardian
  // was reached) }. Each node is 'done' (cleared), 'here' (the wave that ended the run) or 'ahead'.
  function lossTrack(info) {
    var at = Math.max(1, Math.min(WAVES, Math.floor(Number(info && info.wave) || 1))), before = Math.max(0, Math.min(WAVES, Math.floor(Number(info && info.bestWave) || 0)));
    var nodes = [];
    for (var n = 1; n <= WAVES; n++) nodes.push({ wave: n, boss: n === WAVES, state: n < at ? 'done' : n === at ? 'here' : 'ahead' });
    var max = Number(info && info.bossMax) || 0, hp = Math.max(0, Number(info && info.bossHp) || 0);
    var bossLeft = at === WAVES && max > 0 ? Math.max(1, Math.min(100, Math.ceil(hp / max * 100))) : null;
    return { nodes: nodes, wave: at, best: Math.max(before, at), previousBest: before, newBest: at > before && before > 0, bossLeft: bossLeft };
  }

  // Meadow Rush (rush.js endlessRush) borrows the level kit for its daily board and its visitors: the cluster builder, the
  // layouts, and the foes each level's waves bring. Nothing here changes a level run.
  function foeWaves(levelId) {
    var level = byId(levelId);
    if (!level) return [];
    return level.waves.filter(function (spec) { return !spec.boss && spec.foes && spec.foes.length; }).map(function (spec) {
      return { f: typeof spec.f === 'string' ? spec.f : spec.f.map(function (a) { return a.slice(); }), s: Array.isArray(spec.s) ? spec.s.slice() : spec.s,
        foes: spec.foes.map(function (spot) { return spot.map(function (v) { return v && typeof v === 'object' ? Object.assign({}, v) : v; }); }) };
    });
  }
  var formations = {};
  Object.keys(FORMATIONS).forEach(function (key) { formations[key] = FORMATIONS[key].map(function (a) { return a.slice(); }); });

  return Object.freeze({ build: group, formations: formations, foeWaves: foeWaves, levels: LEVELS.map(function (level) { return { id: level.id, key: level.key, name: level.name, twist: level.twist, waves: WAVES }; }),
    total: TOTAL, waveCount: WAVES, free: FREE, checkpoint: CHECKPOINT, puffReach: PUFF_REACH, shells: SHELLS, shellFor: shellFor, product: PRODUCT, entitlement: ENTITLEMENT,
    bosses: BOSSES.map(function (boss) { return Object.assign({}, boss); }),
    level: byId, wave: wave, starsFor: starsFor, normalize: normalize, unlocked: unlocked, record: record,
    starCap: starCap, reached: Object.freeze({ normalize: reachedNormalize, wave: reachedWave, note: noteReached }),
    hall: Object.freeze({ ribbons: RIBBONS.slice(), par: Object.freeze(Object.assign({}, PAR)), normalize: hallNormalize, beaten: beaten, open: hallOpen, ribbonFor: ribbonFor, tenths: tenths, record: hallRecord, rank: ribbonRank }),
    badges: Object.freeze({ list: BADGES.map(function (b) { return Object.freeze(Object.assign({}, b)); }), ids: BADGE_IDS.slice(), chain: CHAIN_BADGE, normalize: badgesNormalize, earned: badgesFor, record: badgesRecord, total: badgeTotal }),
    master: master, lossTrack: lossTrack });
});
