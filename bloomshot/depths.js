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
  // A level lost on this wave or deeper can be tried again from this wave, free and as often as wanted, for at most two stars.
  var CHECKPOINT = 6;
  var LEFT = 34, RIGHT = 386, PUFF_REACH = 74, LAUNCHER = { x: 210, y: 498 };
  // Levels 5 to 10 unlock together with one purchase; the store owns the price and the entitlement check.
  var PRODUCT = 'bloomshot.levels.full', ENTITLEMENT = 'levels_full';

  // Cluster centers for each layout, in board coordinates (420 x 560, danger line at 448). The top* layouts
  // are for drops: reinforcements that arrive at the top once there is room for them.
  var FORMATIONS = {
    square: [[116, 112], [304, 112], [116, 210], [304, 210]],
    wall: [[70, 128], [140, 128], [210, 128], [280, 128], [350, 128]],
    vee: [[70, 96], [140, 134], [210, 172], [280, 134], [350, 96]],
    arch: [[70, 190], [140, 146], [210, 110], [280, 146], [350, 190]],
    grid: [[90, 110], [210, 110], [330, 110], [90, 205], [210, 205], [330, 205]],
    diamond: [[210, 92], [118, 152], [302, 152], [210, 212]],
    stairs: [[70, 96], [140, 130], [210, 164], [280, 198], [350, 232]],
    zigzag: [[70, 104], [140, 172], [210, 104], [280, 172], [350, 104]],
    ring: [[210, 96], [310, 134], [310, 208], [210, 246], [110, 208], [110, 134]],
    columns: [[96, 100], [96, 192], [210, 132], [210, 224], [324, 100], [324, 192]],
    stacks: [[80, 140], [163, 140], [247, 140], [330, 140]],
    stacks5: [[66, 140], [138, 140], [210, 140], [282, 140], [354, 140]],
    top5: [[70, 66], [140, 66], [210, 66], [280, 66], [350, 66]],
    top4: [[92, 66], [171, 66], [249, 66], [328, 66]],
    top3: [[105, 66], [210, 66], [315, 66]],
    topsides: [[70, 66], [140, 66], [280, 66], [350, 66]],
    topvee: [[70, 62], [140, 80], [210, 98], [280, 80], [350, 62]],
    topstacks: [[80, 70], [163, 70], [247, 70], [330, 70]],
    trio: [[100, 120], [210, 150], [320, 120]],
    cross: [[210, 92], [104, 160], [316, 160], [210, 228]],
    corners: [[86, 100], [334, 100], [86, 220], [334, 220]]
  };
  // Three buds a cluster. The first is the crowned relay: a direct hit on it blooms the other two.
  var SHAPES = {
    tri: function (gi, wave) { return (wave + gi) % 3 === 0 ? [[0, 17], [-18, -13], [18, -13]] : [[0, -17], [-18, 13], [18, 13]]; },
    line: function () { return [[0, 0], [-23, 0], [23, 0]]; },
    // The crown sits on top, so a stack has to be cracked from the bottom or reached around.
    stack: function () { return [[0, -23], [0, 0], [0, 23]]; }
  };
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
      { f: 'square', s: 'tri', d: 9, then: [{ t: 6, f: 'top3', s: 'tri' }], hint: 'Drag up and let go. Crowns bloom their whole bunch.' },
      { f: 'wall', s: 'tri', d: 9.5, then: [{ t: 7, f: 'top4', s: 'line' }] },
      { f: 'vee', s: 'tri', d: 10, hp: 1, then: [{ t: 6, f: 'top5', s: 'tri', hp: 1 }], hint: 'Ringed buds take two hits.' },
      { f: 'grid', s: 'tri', d: 10, hp: 2, then: [{ t: 7, f: 'topvee', s: 'tri', hp: 1 }] },
      { f: 'arch', s: 'line', d: 10.5, sway: 14, then: [{ t: 6, f: 'top4', s: 'tri', sway: 12 }, { t: 12, f: 'top3', s: 'tri', hp: 2 }], hint: 'These ones sway. Lead your shot.' },
      { f: 'diamond', s: ['tri', 'line', 'line', 'tri'], d: 11, hp: 2, fast: [3], then: [{ t: 6, f: 'top5', s: 'tri', fast: [0, 4] }], hint: 'Fast ones first!' },
      { f: 'zigzag', s: 'tri', d: 11, hp: 2, sway: 16, then: [{ t: 6, f: 'top4', s: 'line', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', sway: 12 }] },
      { f: 'stairs', s: 'line', d: 11.5, hp: 2, fast: [0, 4], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'top4', s: 'tri', fast: [1, 2] }] },
      { f: 'grid', s: 'tri', d: 12, hp: 3, sway: 12, petal: [210, 360, 135], then: [{ t: 7, f: 'topvee', s: 'tri', hp: 2, sway: 14 }, { t: 13, f: 'top5', s: 'line', hp: 3 }] },
      { f: [[80, 178], [340, 178], [118, 248], [302, 248]], s: 'tri', d: 7, boss: { name: 'Old Sunny', hp: 6, r: 24, type: 'gold', sway: 50, x: 210, y: 104 }, then: [{ t: 9, f: 'topsides', s: 'tri', hp: 1 }, { t: 18, f: 'topsides', s: 'line', hp: 2 }], hint: 'Big bloom! Hit it six times.' }
    ]),
    lv(2, 'roots', 'Root Tunnels', 'Bank around rocks', 1.4, [
      { f: 'square', s: 'tri', d: 10, rocks: [[150, 330, 50, 0], [270, 330, 50, 0]], then: [{ t: 6, f: 'top4', s: 'tri', hp: 1 }], hint: 'Rocks! Bounce your shots around them.' },
      { f: 'wall', s: 'tri', d: 10.5, hp: 1, rocks: [[106, 298, 74, -22], [314, 298, 74, 22]], petal: [210, 372, 45], then: [{ t: 6, f: 'top5', s: 'line', hp: 1 }], foes: [['rolypoly', 136, 222], ['rolypoly', 284, 222]], hint: 'Bump a rolypoly and it bowls into the rest!' },
      { f: 'grid', s: 'tri', d: 10.5, hp: 2, rocks: [[210, 296, 60, 0], [86, 352, 44, 90]], then: [{ t: 7, f: 'top4', s: 'tri', hp: 2 }, { t: 13, f: 'top3', s: 'stack' }] },
      { f: 'stacks', s: 'stack', d: 11, hp: 1, rocks: [[124, 318, 46, 30], [296, 318, 46, -30]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 1 }], hint: 'Crowns on top. Crack them from below or go around.' },
      { f: 'vee', s: 'tri', d: 11.5, hp: 2, sway: 14, rocks: [[210, 290, 84, 0]], petal: [210, 380, 135], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topvee', s: 'line', sway: 14 }], foes: [['mole', 310, 268], ['rolypoly', 84, 200]], hint: 'Moles pop up! Watch which hill rumbles.' },
      { f: 'zigzag', s: 'tri', d: 11.5, hp: 2, rocks: [[92, 332, 110, 36], [328, 332, 110, -36]], petal: [210, 384, 45], then: [{ t: 6, f: 'top4', s: 'stack', hp: 2 }, { t: 12, f: 'top5', s: 'tri', fast: [2] }] },
      { f: 'ring', s: 'tri', d: 12, hp: 2, fast: [3], rocks: [[210, 172, 40, 0], [210, 330, 50, 90]], petal: [150, 380, 45], then: [{ t: 6, f: 'topsides', s: 'tri', hp: 2 }, { t: 12, f: 'top3', s: 'stack', hp: 2, fast: [1] }], foes: [['mole', 110, 280]] },
      { f: 'columns', s: 'stack', d: 12.5, hp: 3, sway: 16, rocks: [[150, 300, 40, 0], [270, 300, 40, 0]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 2 }, { t: 12, f: 'top5', s: 'tri', hp: 3, sway: 12 }], foes: [['rolypoly', 153, 262], ['rolypoly', 267, 262]] },
      { f: 'grid', s: ['tri', 'stack', 'tri', 'stack', 'tri', 'stack'], d: 13, hp: 3, fast: [1], rocks: [[110, 322, 46, 0], [210, 292, 46, 0], [310, 322, 46, 0]], petal: [210, 384, 135], then: [{ t: 6, f: 'topvee', s: 'tri', hp: 3 }, { t: 12, f: 'topstacks', s: 'stack', hp: 2, fast: [0, 3] }], foes: [['mole', 280, 262]] },
      { f: [[70, 182], [350, 182], [140, 236], [280, 236]], s: ['stack', 'stack', 'tri', 'tri'], d: 7.5, hp: 1, rocks: [[150, 304, 44, -25], [270, 304, 44, 25]], boss: { name: 'Rootknot', hp: 8, r: 24, type: 'coral', sway: 56, x: 210, y: 104 }, then: [{ t: 8, f: 'topsides', s: 'stack', hp: 2 }, { t: 16, f: 'topsides', s: 'tri', hp: 2 }], hint: 'Big bloom! Eight hits.' }
    ]),
    // Cups arrive in small patches, with exposed crowns and puffcaps between them.
    lv(3, 'grotto', 'Mushroom Grotto', 'Cups and puffcaps', 1.32, [
      { f: 'grid', s: 'tri', d: 11, puffs: [[210, 158]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 1, puffs: [[175, 104]] }], hint: 'Pop a puffcap to bloom everything near it.' },
      { f: 'wall', s: 'tri', d: 11.5, cup: [1, 3], then: [{ t: 6, f: 'top4', s: 'tri', cup: [1, 2] }], hint: 'Cups block shots from below. Hit the crowns!' },
      { f: 'vee', s: 'tri', d: 11.5, cup: [1, 3], puffs: [[210, 100], [210, 210]], then: [{ t: 7, f: 'top5', s: 'line', hp: 2, cup: [2] }], hint: 'Bank around cups, or pop a nearby puffcap.' },
      { f: 'ring', s: 'tri', d: 12, hp: 2, sway: 14, puffs: [[156, 181], [264, 181]], then: [{ t: 6, f: 'top4', s: 'tri', hp: 2, cup: [1, 2] }, { t: 12, f: 'top5', s: 'tri', puffs: [[210, 112]] }], foes: [['fibcap', 232, 146], ['fibcap', 232, 196]], hint: "Striped caps are fibcaps. Don't shoot them!" },
      { f: 'columns', s: 'tri', d: 12, hp: 1, cup: [1, 5], cupAll: [0], puffs: [[96,150],[324,150]], rocks: [[96, 300, 50, 0], [324, 300, 50, 0]], then: [{ t: 6, f: 'topvee', s: 'tri', hp: 2, cup: [2] }, { t: 12, f: 'top3', s: 'stack', cup: [1] }], hint: 'Fully cupped? Bank above or pop the puffcap.' },
      { f: 'stairs', s: 'line', d: 12.5, hp: 2, fast: [0, 4], puffs: [[124, 196], [296, 140]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, fast: [1, 3] }, { t: 12, f: 'top4', s: 'line', cup: [1, 2], puffs: [[210, 104]] }], foes: [['inkcap', 150, 252], ['inkcap', 300, 262], ['fibcap', 240, 110]], hint: 'Inkcaps drip! Drops gobble your seeds.' },
      { f: 'diamond', s: 'tri', d: 12.5, hp: 2, sway: 18, cup: [0, 3], rocks: [[210, 300, 60, 0]], petal: [210, 384, 45], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, cup: [2], sway: 14 }, { t: 12, f: 'topvee', s: 'tri', cupAll: [2], puffs: [[140, 114], [260, 116]] }], foes: [['rolypoly', 110, 240], ['rolypoly', 310, 240]] },
      { f: 'zigzag', s: 'tri', d: 13, hp: 3, cup: [1, 3], cupAll: [0], puffs: [[140, 112], [280, 112]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 2, cup: [0, 3] }, { t: 12, f: 'top5', s: 'tri', hp: 3, fast: [0, 4] }], foes: [['inkcap', 210, 240]] },
      { f: 'grid', s: 'tri', d: 13.5, hp: 2, cup: [0, 2, 4], puffs: [[150, 158], [270, 158]], rocks: [[210, 322, 50, 0]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 3, cup: [1, 3] }, { t: 12, f: 'topvee', s: 'line', hp: 2, cupAll: [2], puffs: [[165, 116]] }], foes: [['fibcap', 150, 214], ['fibcap', 270, 214], ['inkcap', 210, 262]] },
      { f: [[78, 176], [342, 176]], s: 'tri', d: 8, hp: 2, cup: [0, 1], puffs: [[146, 140], [274, 140]], rocks: [[150, 312, 40, 0], [270, 312, 40, 0]], boss: { name: 'Mother Morel', hp: 9, r: 25, type: 'lilac', sway: 56, x: 210, y: 100 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, cup: [0, 1, 2, 3] }, { t: 16, f: 'topsides', s: 'tri', hp: 2, puffs: [[210, 66]] }], hint: 'Big bloom! Puffcaps hurt it too.' }
    ]),
    lv(4, 'crystal', 'Crystal Caves', 'Everything at once', 1.15, [
      { f: 'grid', s: 'tri', d: 12.5, hp: 2, rocks: [[210, 312, 56, 0, 92, .25]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'top4', s: 'line', hp: 3 }], hint: 'Moving crystals. Time your shots.' },
      { f: 'wall', s: 'tri', d: 13, hp3: 2, cup: [0, 4], then: [{ t: 6, f: 'top5', s: 'tri', hp3: 2, cup: [1, 3] }, { t: 12, f: 'topvee', s: 'line', hp: 2 }], hint: 'Double rings take three hits.' },
      { f: 'vee', s: 'tri', d: 13, hp: 2, sway: 16, rocks: [[120, 322, 44, 0, 50, .3], [300, 322, 44, 0, 50, .3]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 3, sway: 14 }, { t: 12, f: 'topstacks', s: 'stack', hp: 2 }], foes: [['chroma', 110, 250, { type: 'sky' }], ['chroma', 210, 250, { type: 'gold' }], ['chroma', 310, 250, { type: 'poppy' }]], hint: 'Crystals open only for a seed of their color.' },
      { f: 'stacks5', s: 'stack', d: 13.5, hp: 1, cup: [0, 1, 2, 3, 4], puffs: [[174, 214], [246, 214]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, cup: [0, 2, 4] }, { t: 14, f: 'topstacks', s: 'stack', hp3: 1, cup: [0, 1, 2, 3] }], foes: [['bat', 110, 236], ['bat', 310, 236]], hint: 'Bats swoop! Catch one mid-air for a bonus.' },
      { f: 'ring', s: 'tri', d: 13.5, hp: 2, hp3: 1, fast: [2, 3], rocks: [[210, 171, 46, 90]], then: [{ t: 6, f: 'topvee', s: 'tri', hp: 2, fast: [0, 4] }, { t: 12, f: 'top5', s: 'line', hp3: 2 }], foes: [['fibcap', 110, 262], ['chroma', 368, 262, { type: 'lilac' }]] },
      { f: 'columns', s: 'tri', d: 14, hp: 3, sway: 16, rocks: [[150, 300, 40, 30], [270, 300, 40, -30], [210, 352, 40, 0, 70, .35]], petal: [210, 400, 45], then: [{ t: 6, f: 'top5', s: 'tri', hp: 3, sway: 16 }, { t: 12, f: 'top4', s: 'stack', hp: 2, fast: [1, 2] }], foes: [['mole', 90, 262, { up: 1.2 }], ['bat', 324, 250]] },
      { f: 'zigzag', s: 'tri', d: 14, hp: 1, cup: [0, 2, 4], cupAll: [1, 3], puffs: [[105, 140], [245, 140]], rocks: [[210, 302, 60, 0, 80, .3]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, cupAll: [0, 4], puffs: [[140, 112], [280, 112]] }, { t: 12, f: 'topvee', s: 'tri', hp3: 2, cup: [1, 2, 3] }], foes: [['inkcap', 210, 206], ['chroma', 340, 240, { type: 'coral' }]] },
      { f: 'stairs', s: 'line', d: 14.5, hp: 2, hp3: 2, fast: [0, 2, 4], sway: 18, then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, hp3: 1, fast: [1, 3], sway: 14 }, { t: 12, f: 'topstacks', s: 'stack', hp3: 2, fast: [0, 3] }], foes: [['bat', 140, 220], ['bat', 320, 140]] },
      { f: 'grid', s: 'tri', d: 15, hp: 2, hp3: 1, sway: 10, cup: [0, 2], cupAll: [4], puffs: [[210, 158]], rocks: [[210, 322, 50, 0, 90, .3]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, hp3: 1, cup: [0, 2, 4], sway: 12 }, { t: 12, f: 'topvee', s: 'tri', hp3: 1, cupAll: [2], fast: [0, 4], puffs: [[120, 116], [280, 114]] }], foes: [['fibcap', 150, 158], ['fibcap', 270, 158], ['chroma', 150, 262, { type: 'sky' }], ['bat', 270, 262]] },
      { f: [[76, 192], [344, 192], [140, 252], [280, 252]], s: 'tri', d: 8.5, hp: 2, cup: [0, 1, 2, 3], puffs: [[150, 138], [270, 138]], rocks: [[210, 304, 60, 0, 100, .3]], boss: { name: 'Crystal Heart', hp: 12, r: 26, type: 'coral', sway: 60, x: 210, y: 98 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, hp3: 1, cup: [0, 1, 2, 3] }, { t: 16, f: 'topsides', s: 'stack', hp3: 2, fast: [0, 3] }, { t: 24, f: 'topsides', s: 'tri', hp: 3, puffs: [[210, 66]] }], hint: 'Crystal heart! Twelve hits.' }
    ]),
    lv(5, 'lake', 'Glowworm Lake', 'Ride the currents', 2.15, [
      { f: 'square', s: 'tri', d: 10.5, currents: [[210, 330, 330, 60, 0, 4]], then: [{ t: 6, f: 'top3', s: 'tri' }], hint: 'Currents bend shots. Follow the aim line.' },
      { f: 'wall', s: 'tri', d: 11, hp: 1, currents: [[118, 320, 170, 60, 180, 4.5], [302, 320, 170, 60, 0, 4.5]], then: [{ t: 6, f: 'top4', s: 'line', hp: 1 }], vents: [[110, 400, 2, 4, 2], [310, 400, 4, 4, 2]], hint: 'Moon jellies rise. Hit them when they glide!' },
      { f: 'vee', s: 'tri', d: 11.5, hp: 1, cup: [0, 1, 3], currents: [[210, 262, 340, 48, 180, 6]], then: [{ t: 7, f: 'top5', s: 'tri', cup: [1, 3] }], foes: [['glowworm', 304, 206, { dir: -1 }]], hint: 'Glowworms! Hit the glowing head.' },
      { f: 'arch', s: 'line', d: 11.5, hp: 2, sway: 12, currents: [[112, 360, 160, 56, -55, 4], [308, 360, 160, 56, -125, 4]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 1 }, { t: 12, f: 'topvee', s: 'tri', hp: 2 }], foes: [['glowworm', 250, 250, { dir: -1 }]] },
      { f: 'grid', s: 'tri', d: 12, hp: 2, puffs: [[210, 158]], currents: [[210, 296, 80, 130, 90, 6]], then: [{ t: 6, f: 'top4', s: 'tri', hp: 2, puffs: [[210, 104]] }], hint: 'Falling water pushes shots aside.', foes: [['fibcap', 150, 150], ['fibcap', 270, 150]] },
      { f: 'columns', s: 'stack', d: 12, hp: 2, currents: [[210, 380, 330, 50, 0, 5], [210, 286, 330, 50, 180, 5]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 2 }, { t: 12, f: 'top5', s: 'tri', fast: [1, 3] }], hint: 'Two currents, two ways. Plan the S-bend.', vents: [[90, 332, 1.5, 4.5, 2], [330, 332, 3.75, 4.5, 2]] },
      { f: 'ring', s: 'tri', d: 12.5, hp: 1, cupAll: [0], cup: [3], currents: [[58, 300, 280, 36, -90, 5], [362, 300, 280, 36, -90, 5]], then: [{ t: 6, f: 'topsides', s: 'tri', hp: 2 }, { t: 12, f: 'top3', s: 'tri', cupAll: [1] }], hint: 'Ride the side streams up and over.', foes: [['glowworm', 250, 171, { dir: -1 }]] },
      { f: 'zigzag', s: 'tri', d: 12, hp: 2, hp3: 1, sway: 14, currents: [[140, 350, 200, 56, -30, 4.5], [290, 258, 200, 56, -150, 4.5]], then: [{ t: 6, f: 'top5', s: 'line', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', hp3: 1, sway: 12 }], foes: [['glowworm', 150, 236, { dir: 1 }]], vents: [[320, 404, 3, 5, 2]] },
      { f: 'grid', s: ['tri', 'line', 'tri', 'line', 'tri', 'line'], d: 12.5, hp: 2, hp3: 1, cup: [0, 2, 3, 5], puffs: [[150, 158], [270, 158]], currents: [[210, 262, 340, 44, 180, 6], [210, 372, 330, 50, 0, 4]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, cup: [1, 3] }, { t: 12, f: 'topvee', s: 'line', hp3: 2 }], foes: [['glowworm', 180, 70, { dir: 1 }], ['bat', 268, 206]], vents: [[310, 332, 3, 5, 2]] },
      { f: [[76, 192], [344, 192], [140, 250], [280, 250]], s: 'tri', d: 8, hp: 2, cup: [2, 3], currents: [[210, 352, 330, 56, 0, 4.5]], boss: { name: 'Lantern Lily', hp: 13, r: 26, type: 'lilac', sway: 56, x: 210, y: 100 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, cup: [0, 1, 2, 3] }, { t: 16, f: 'topsides', s: 'line', hp: 2 }], hint: 'Big bloom! Thirteen hits.' }
    ]),
    // Batch 2: the Amberkeeper debuts in W2 (back in W5, W8, W9) among Rolypoly, Peekaboo Mole and Echo Bat rows.
    lv(6, 'fossil', 'Fossil Beds', 'Turning shells', 1.72, [
      { f: 'square', s: 'tri', d: 10.5, shell: [0, 3], then: [{ t: 6, f: 'top3', s: 'tri', shell: [1] }], hint: 'Shells turn. Shoot through the opening.' },
      { f: 'wall', s: 'tri', d: 11, hp: 1, shell: [1, 3], rocks: [[150, 318, 52, 0], [270, 318, 52, 0]], then: [{ t: 6, f: 'top4', s: 'tri', shell: [1, 2] }], foes: [['amberkeeper', 210, 200]], hint: 'Amber seals buds! Break the trilobite to free them.' },
      { f: 'corners', s: 'tri', d: 11.5, shell: [0, 1, 2, 3], then: [{ t: 7, f: 'top4', s: 'tri', hp: 1 }], hint: 'Crowns in shells. Wait for the gap.' },
      { f: 'diamond', s: 'tri', d: 12, hp: 2, shell: [0, 3], cup: [1, 2], then: [{ t: 6, f: 'top5', s: 'tri', hp: 1, shell: [0, 4] }, { t: 12, f: 'top3', s: 'stack', cup: [1] }], foes: [['rolypoly', 210, 150]] },
      { f: 'ring', s: 'tri', d: 12, hp: 2, shell: [0, 2, 4], puffs: [[210, 171]], then: [{ t: 6, f: 'top4', s: 'tri', hp: 2, shell: [1, 2] }], foes: [['amberkeeper', 160, 172]], hint: 'Puffcaps bloom shelled buds too.' },
      { f: 'grid', s: 'tri', d: 12.5, hp: 2, shell: [0, 1, 2, 3, 4, 5], rocks: [[110, 322, 46, 0], [310, 322, 46, 0]], then: [{ t: 6, f: 'topvee', s: 'tri', hp: 2 }, { t: 12, f: 'top4', s: 'tri', shell: [0, 3] }], foes: [['bat', 150, 158], ['bat', 270, 158]] },
      { f: 'zigzag', s: 'tri', d: 13, hp: 2, sway: 14, shell: [0, 2, 4], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, shell: [1, 3] }, { t: 12, f: 'topvee', s: 'line', hp3: 1, sway: 12 }], foes: [['mole', 210, 268]] },
      { f: 'columns', s: 'tri', d: 13, hp: 2, hp3: 1, fast: [2, 3], shell: [0, 1, 4, 5], rocks: [[210, 300, 60, 0, 70, .3]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 2 }, { t: 12, f: 'top5', s: 'tri', fast: [0, 4], shell: [2] }], foes: [['amberkeeper', 150, 250], ['rolypoly', 270, 262]] },
      { f: 'stairs', s: 'tri', d: 13.5, hp: 2, shell: [0, 1, 2, 3, 4], rocks: [[150, 330, 44, 30], [270, 330, 44, -30]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, shell: [0, 2, 4] }, { t: 12, f: 'topstacks', s: 'stack', hp3: 2 }], foes: [['amberkeeper', 150, 200], ['bat', 330, 140]] },
      { f: [[76, 192], [344, 192], [140, 252], [280, 252]], s: 'tri', d: 8.5, hp: 2, shell: [0, 1], cup: [2, 3], boss: { name: 'Ammonite Queen', hp: 14, r: 26, type: 'gold', sway: 56, x: 210, y: 100, shell: 1.1 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, shell: [0, 3] }, { t: 16, f: 'topsides', s: 'stack', hp: 2 }], hint: 'A shelled big bloom! Aim for the gap.' }
    ]),
    lv(7, 'ember', 'Ember Hollows', 'Tunnels', 2.1, [ // batch 2: the Whizzbang debuts in W5; Fibcap, Amberkeeper, Glowworm and Echo Bat mix in
      { f: 'grid', s: 'tri', d: 10.5, rocks: [[210, 300, 160, 0]], gates: [[80, 404, 350, 296, -125]], then: [{ t: 6, f: 'top3', s: 'tri' }], hint: 'Tunnels! Shoot in one, out the other.' },
      { f: [[110, 150], [210, 150], [310, 150]], s: 'tri', d: 11, cupAll: [0, 1, 2], gates: [[100, 404, 56, 92, 30], [320, 404, 364, 92, 150]], then: [{ t: 7, f: 'top3', s: 'tri', cup: [0, 1, 2] }], hint: 'All cupped? Tunnel in from above.', foes: [['fibcap', 210, 228]] },
      { f: 'stacks', s: 'stack', d: 11.5, hp: 1, rocks: [[210, 292, 290, 0]], gates: [[150, 392, 64, 236, -62], [270, 392, 356, 236, -118]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 1 }], hint: 'Walled off? Take the tunnels around.', foes: [['amberkeeper', 205, 214]] },
      { f: 'ring', s: 'tri', d: 12, hp: 2, cupAll: [3], cup: [0], gates: [[300, 404, 210, 171, 90]], petal: [130, 380, 45], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', cup: [2] }], hint: 'This tunnel drops shots into the ring.', foes: [['glowworm', 300, 286, { dir: -1 }]] },
      { f: 'zigzag', s: 'tri', d: 12.5, hp: 2, fast: [1, 3], gates: [[96, 404, 360, 250, -150], [324, 404, 60, 250, -30]], then: [{ t: 6, f: 'top5', s: 'line', hp: 2 }, { t: 12, f: 'top4', s: 'tri', fast: [0, 3], foes: [['whizzbang', 210, 110, { sway: 28 }]] }], foes: [['whizzbang', 140, 250, { sway: 28 }], ['whizzbang', 280, 250, { sway: 28 }]], hint: 'Light a whizzbang under a crowd. Whoosh, bang!' },
      { f: 'columns', s: 'stack', d: 12.5, hp: 2, cupAll: [2], cup: [0, 4], rocks: [[150, 300, 44, 0], [270, 300, 44, 0]], gates: [[210, 404, 210, 58, 90]], petal: [110, 384, 45], then: [{ t: 6, f: 'topsides', s: 'stack', hp: 2 }, { t: 12, f: 'topsides', s: 'tri', hp: 2, cup: [0, 3] }], hint: 'Up the chimney, down on top of them.', foes: [['whizzbang', 210, 280, { sway: 24 }], ['fibcap', 150, 236]] },
      { f: 'grid', s: 'tri', d: 13, hp: 2, hp3: 1, cup: [0, 1, 2], puffs: [[150, 158], [270, 158]], rocks: [[210, 300, 200, 0]], gates: [[150, 360, 62, 248, -45], [270, 360, 358, 248, -135]], petal: [330, 410, 45], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', hp3: 1, cup: [1, 3] }], foes: [['glowworm', 200, 262, { dir: -1 }]] },
      { f: 'diamond', s: ['tri', 'stack', 'stack', 'tri'], d: 13, hp: 2, hp3: 1, fast: [3], cupAll: [0], rocks: [[210, 312, 60, 0, 90, .3]], gates: [[64, 404, 356, 140, 180], [356, 404, 64, 140, 0]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topstacks', s: 'stack', hp: 2 }], foes: [['whizzbang', 210, 270, { sway: 30 }], ['bat', 302, 236]] },
      { f: 'grid', s: 'tri', d: 13, hp: 2, cupAll: [0, 2], cup: [1, 3, 4, 5], puffs: [[210, 158]], rocks: [[210, 300, 60, 0, 90, .3]], gates: [[100, 404, 56, 70, 35], [320, 404, 364, 70, 145]], then: [{ t: 6, f: 'top3', s: 'tri', hp: 2, cup: [0, 2] }, { t: 12, f: 'top3', s: 'tri', hp3: 1 }], foes: [['whizzbang', 210, 262, { sway: 28 }]] },
      { f: [[80, 190], [340, 190]], s: 'tri', d: 8.5, hp: 2, cupAll: [0, 1], rocks: [[210, 300, 120, 0]], gates: [[100, 404, 56, 120, 60], [320, 404, 364, 120, 120]], boss: { name: 'Ember Rose', hp: 15, r: 26, type: 'coral', sway: 58, x: 210, y: 100 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, cup: [0, 3] }, { t: 16, f: 'topsides', s: 'stack', hp: 2 }], hint: 'Big bloom! Fifteen hits.' }
    ]),
    lv(8, 'geode', 'Geode Mine', 'Geodes and gems', 2.0, [
      // Batch 2 foe rows: the Lodestone debuts in W3 (with its hint) and returns in W8 and W9; Chroma, Mole, Rolypoly, one Whizzbang mix in.
      { f: 'square', s: 'tri', d: 10.5, geodes: [[210, 150, 2, 3]], then: [{ t: 6, f: 'top3', s: 'tri' }], hint: 'Geodes crack into gems. Catch them!' },
      { f: 'wall', s: 'line', d: 11, hp: 1, geodes: [[120, 210, 2, 2], [300, 210, 2, 2]], rocks: [[210, 318, 60, 0, 90, .28]], then: [{ t: 6, f: 'top4', s: 'tri', hp: 1 }], hint: 'Mine carts roll by. Time your shots.', foes: [['rolypoly', 210, 200], ['chroma', 60, 236, { type: 'sky' }]] },
      { f: 'vee', s: 'tri', d: 11.5, hp: 1, cup: [1, 3], geodes: [[210, 252, 3, 3]], then: [{ t: 6, f: 'top5', s: 'line', hp: 1 }, { t: 12, f: 'top3', s: 'tri', geodes: [[158, 100, 2, 2]] }], foes: [['lodestone', 112, 240], ['chroma', 318, 236, { type: 'poppy' }]], hint: 'Lodestones tug seeds! Curl one onto the moss.' },
      { f: 'grid', s: 'tri', d: 12, hp: 2, geodes: [[150, 158, 2, 3], [270, 158, 2, 3]], then: [{ t: 6, f: 'topvee', s: 'tri', hp: 1 }, { t: 12, f: 'top4', s: 'line', hp: 2 }], foes: [['mole', 210, 276], ['chroma', 330, 262, { type: 'sky' }]] },
      { f: 'stacks5', s: 'stack', d: 12.5, hp: 1, cup: [0, 2, 4], geodes: [[102, 236, 2, 2], [318, 236, 2, 2]], rocks: [[210, 320, 56, 0, 100, .3]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 1 }, { t: 12, f: 'top5', s: 'tri', hp: 2, cup: [1, 3] }], foes: [['chroma', 150, 268, { type: 'gold' }], ['chroma', 270, 268, { type: 'lilac' }]] },
      { f: 'ring', s: 'tri', d: 12.5, hp: 2, hp3: 1, geodes: [[210, 171, 3, 3]], rocks: [[120, 330, 50, 0, 60, .35], [300, 330, 50, 0, 60, .35]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', hp3: 1 }], hint: 'Crack the big geode before it sinks.', foes: [['whizzbang', 150, 262, { sway: 26 }], ['rolypoly', 270, 262]] },
      { f: 'zigzag', s: 'tri', d: 13, hp: 2, fast: [1], geodes: [[105, 240, 2, 3], [315, 240, 2, 3]], rocks: [[210, 330, 70, 0, 100, .32]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'top4', s: 'stack', hp: 2, fast: [1, 2] }], foes: [['chroma', 150, 268, { type: 'sky' }]] },
      { f: 'columns', s: 'stack', d: 13, hp: 2, cupAll: [2], cup: [0, 4], geodes: [[153, 150, 2, 2], [267, 150, 2, 2]], gates: [[210, 404, 210, 58, 90]], petal: [110, 384, 45], then: [{ t: 6, f: 'topsides', s: 'stack', hp: 2 }, { t: 12, f: 'topsides', s: 'tri', hp: 2, cup: [0, 3] }], hint: 'Up the shaft, down onto the cups.', foes: [['lodestone', 153, 236], ['chroma', 267, 236, { type: 'lilac' }]] },
      { f: 'grid', s: 'tri', d: 13.5, hp: 2, hp3: 1, shell: [1, 4], cup: [0, 2], puffs: [[150, 220], [270, 220]], geodes: [[150, 158, 3, 3], [270, 158, 3, 3]], rocks: [[210, 312, 60, 0, 100, .3]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, cup: [0, 4] }, { t: 12, f: 'top4', s: 'line', hp3: 1 }], hint: 'Pop the puffcaps before the geodes sink.', foes: [['lodestone', 210, 266]] },
      { f: [[76, 186], [344, 186]], s: 'tri', d: 8.5, hp: 2, cup: [0, 1], geodes: [[120, 260, 2, 3], [300, 260, 2, 3]], rocks: [[210, 330, 60, 0, 100, .3]], boss: { name: 'Geode King', hp: 16, r: 26, type: 'coral', sway: 58, x: 210, y: 100 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, geodes: [[210, 92, 2, 2]] }, { t: 16, f: 'topsides', s: 'stack', hp: 2, cup: [0, 3] }], hint: 'Big bloom! Sixteen hits.' }
    ]),
    lv(9, 'briar', 'Briar Vault', 'Briars grow back', 2.65, [
      { f: 'square', s: 'tri', d: 10.5, briar: [0, 1], regrow: 5, then: [{ t: 6, f: 'top3', s: 'tri' }], hint: 'Briars regrow. Bloom all three fast!' },
      { f: 'wall', s: 'line', d: 11, briar: [0, 2, 4], regrow: 4.5, puffs: [[70, 178], [210, 178], [350, 178]], then: [{ t: 6, f: 'top4', s: 'tri', hp: 1 }], foes: [['fibcap', 210, 232]], hint: 'A puffcap blooms a whole briar patch.' },
      { f: 'vee', s: 'tri', d: 11.5, hp: 1, briar: [1, 3], cup: [0, 4], regrow: 4.5, then: [{ t: 6, f: 'top5', s: 'tri', briar: [1, 3] }], foes: [['sweetheart', 210, 250]], hint: 'Sweethearts bloom together. Hit both fast!' },
      { f: 'grid', s: 'tri', d: 12, hp: 1, briar: [0, 2, 3, 5], regrow: 4, rocks: [[210, 300, 64, 0]], then: [{ t: 6, f: 'topvee', s: 'tri', hp: 1, briar: [0, 4] }, { t: 12, f: 'top3', s: 'stack' }], foes: [['mole', 90, 280]], hint: 'Crack ringed briars first, then bloom.' },
      { f: 'stacks', s: 'stack', d: 12, briar: [0, 1, 2, 3], regrow: 5, then: [{ t: 6, f: 'topstacks', s: 'stack', briar: [1, 2] }], foes: [['sweetheart', 205, 222, { dx: 52, dy: 24 }]], hint: 'Stacked briars. Fire fast, bottom up.' },
      { f: 'ring', s: 'tri', d: 12.5, hp: 2, briar: [0, 2, 4], puffs: [[210, 171]], regrow: 4, then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, briar: [2] }, { t: 12, f: 'topvee', s: 'line' }], foes: [['lodestone', 348, 101], ['fibcap', 300, 272]] },
      { f: 'zigzag', s: 'line', d: 13, hp: 1, briar: [0, 1, 2, 3, 4], regrow: 4, gates: [[96, 404, 360, 250, -150], [324, 404, 60, 250, -30]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2, briar: [0, 4] }, { t: 12, f: 'top4', s: 'line', hp: 1 }], foes: [['sweetheart', 210, 262]] },
      { f: 'columns', s: 'tri', d: 13, hp: 1, briar: [1, 3, 5], cup: [0, 4], regrow: 5, currents: [[210, 330, 330, 56, 0, 4]], then: [{ t: 6, f: 'topstacks', s: 'stack', hp: 2 }, { t: 14, f: 'top5', s: 'tri', hp: 2, briar: [1, 3], foes: [['sweetheart', 175, 115]] }], foes: [['inkcap', 210, 264]] },
      { f: 'grid', s: 'tri', d: 13.5, hp: 2, briar: [0, 1, 2, 3, 4, 5], regrow: 4.5, puffs: [[150, 158], [270, 158]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 1, briar: [0, 2, 4] }, { t: 12, f: 'topvee', s: 'line', hp3: 1 }], foes: [['sweetheart', 210, 262], ['fibcap', 90, 272]] },
      { f: [[80, 190], [340, 190]], s: 'tri', d: 8.5, hp: 1, briar: [0], regrow: 4, boss: { name: 'Thornmother', hp: 17, r: 26, type: 'lilac', sway: 58, x: 210, y: 100 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 1, briar: [0, 3] }, { t: 16, f: 'topsides', s: 'line', hp: 2 }], hint: 'Big bloom! Seventeen hits.' }
    ]),
    lv(10, 'core', 'Starseed Core', 'The final test', 2.2, [
      { f: 'grid', s: 'tri', d: 11, hp: 1, shell: [0, 2], currents: [[210, 330, 330, 56, 0, 4]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 1 }], hint: 'The last level. Everything you learned.' },
      { f: [[110, 150], [210, 150], [310, 150]], s: 'tri', d: 11.5, hp: 1, cupAll: [0, 2], cup: [1], gates: [[100, 404, 56, 92, 30], [320, 404, 364, 92, 150]], then: [{ t: 6, f: 'top3', s: 'tri', hp: 2, cup: [1] }], foes: [['wishstar', 210, 248]], hint: 'Wishing stars! Bloom them in order, 1 to 4.' },
      { f: 'vee', s: 'tri', d: 12, hp: 1, briar: [1, 3], cup: [0, 4], geodes: [[210, 252, 2, 3]], then: [{ t: 6, f: 'top5', s: 'line', hp: 2 }, { t: 12, f: 'top3', s: 'tri', briar: [1] }], foes: [['chroma', 104, 216, { type: 'sky' }]], vents: [[210, 404, 3, 5, 2]] },
      { f: 'ring', s: 'tri', d: 12, hp: 1, shell: [1, 4], puffs: [[210, 171]], currents: [[58, 300, 280, 36, -90, 5], [362, 300, 280, 36, -90, 5]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', hp: 2, shell: [2] }], foes: [['glowworm', 250, 60, { dir: -1 }], ['bat', 264, 178]] },
      { f: 'zigzag', s: 'tri', d: 12.5, hp: 3, briar: [0, 2, 4], regrow: 4.5, gates: [[96, 404, 360, 250, -150], [324, 404, 60, 250, -30]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'top4', s: 'tri', hp: 2, briar: [1, 2] }], foes: [['sweetheart', 210, 262], ['amberkeeper', 84, 210]] },
      { f: 'grid', s: 'tri', d: 12.5, hp: 2, shell: [0, 1, 2], geodes: [[150, 158, 2, 2], [270, 158, 2, 2]], rocks: [[210, 312, 60, 0, 90, .3]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 12, f: 'topvee', s: 'tri', hp3: 1 }], foes: [['whizzbang', 210, 262, { sway: 26 }]], vents: [[100, 400, 2.5, 5, 2]] },
      { f: 'columns', s: 'tri', d: 13, hp: 2, briar: [1, 5], cup: [0, 2, 4], currents: [[210, 290, 330, 44, 180, 6]], then: [{ t: 6, f: 'topsides', s: 'tri', hp: 2, cup: [0, 3] }, { t: 12, f: 'top5', s: 'tri', hp: 2, briar: [2] }], foes: [['wishstar', 156, 166, { spin: -1 }], ['lodestone', 284, 130]] },
      { f: 'diamond', s: ['tri', 'stack', 'stack', 'tri'], d: 13, hp: 2, shell: [0, 3], geodes: [[210, 152, 2, 3]], gates: [[64, 404, 356, 140, 180], [356, 404, 64, 140, 0]], then: [{ t: 6, f: 'top5', s: 'tri', hp: 2 }, { t: 14, f: 'topstacks', s: 'stack', hp: 2 }], foes: [['sweetheart', 210, 262], ['bat', 300, 208], ['chroma', 64, 244, { type: 'poppy' }]] },
      { f: 'grid', s: 'tri', d: 13.5, hp: 2, cupAll: [1], shell: [0, 2], briar: [3, 5], puffs: [[150, 158], [270, 158]], gates: [[210, 404, 210, 58, 90]], currents: [[58, 340, 200, 36, -90, 5], [362, 340, 200, 36, -90, 5]], petal: [110, 384, 45], then: [{ t: 6, f: 'topsides', s: 'tri', hp: 2, shell: [1, 2] }, { t: 12, f: 'topsides', s: 'tri', hp: 2, briar: [0, 3] }], foes: [['wishstar', 271, 253, { spin: -1 }], ['glowworm', 184, 70, { dir: 1 }]], vents: [[160, 340, 3, 5, 2]] },
      { f: [[76, 196], [344, 196], [150, 256], [270, 256]], s: 'tri', d: 8.5, hp: 2, cup: [0, 1], briar: [2, 3], currents: [[210, 352, 330, 50, 180, 4]], boss: { name: 'The Starseed', hp: 18, r: 27, type: 'gold', sway: 60, x: 210, y: 100, shell: 1.1 }, then: [{ t: 8, f: 'topsides', s: 'tri', hp: 2, shell: [1, 2] }, { t: 16, f: 'topsides', s: 'line', hp3: 1, geodes: [[210, 90, 2, 3]] }, { t: 24, f: 'topsides', s: 'tri', hp: 2, briar: [0, 3] }], hint: 'The Starseed! Hit it through its shell.' }
    ])
  ];

  // Authored specs, public wave metadata and the live encounter all read the same ring count.
  LEVELS.forEach(function (level) { level.waves.forEach(function (spec) {
    if (spec.boss) spec.boss.hp = Bosses.health[BOSSES[level.id - 1].kind];
  }); });

  function byId(id) { return LEVELS.filter(function (level) { return level.id === id; })[0] || null; }
  function list(value, length) { return Array.isArray(value) ? value : Array.from({ length: length }, function () { return value; }); }
  function has(listValue, index) { return Array.isArray(listValue) && listValue.indexOf(index) >= 0; }

  // Turns one group spec (the wave itself or a drop) into fresh, plain bud objects.
  function group(spec, tag, levelId, number) {
    var anchors = typeof spec.f === 'string' ? FORMATIONS[spec.f] : spec.f, shapes = list(spec.s || 'tri', anchors.length);
    var buds = [], k = 0;
    anchors.forEach(function (anchor, gi) {
      var offsets = SHAPES[shapes[gi]](gi, number), name = tag + '-' + gi;
      // Sway never carries a bud past the side walls.
      var reach = Math.max.apply(null, offsets.map(function (o) { return Math.abs(o[0]); })) + 11;
      var sway = Math.max(0, Math.min(spec.sway || 0, anchor[0] - reach - LEFT, RIGHT - reach - anchor[0]));
      var briar = has(spec.briar, gi), shelled = has(spec.shell, gi);
      offsets.forEach(function (offset, bi) {
        var mix = (k * 5 + number + levelId) % 6, hp = mix < (spec.hp3 || 0) ? 3 : mix < (spec.hp3 || 0) + (spec.hp || 0) ? 2 : 1;
        var x = anchor[0] + offset[0], y = anchor[1] + offset[1];
        var bud = { id: name + '-' + bi, group: name, x: x, y: y, baseX: x, startY: y, r: 11,
          type: TYPES[(gi + number + levelId) % TYPES.length], relay: bi === 0 && !briar, hp: hp, maxHp: hp,
          shield: has(spec.cupAll, gi) || (bi > 0 && has(spec.cup, gi)),
          fall: has(spec.fast, gi) ? 1.6 : 1, sway: sway, swayW: 2 * Math.PI * .34, swayPhase: gi * 1.3 };
        // Shells start with their openings spread around and turn in opposite directions cluster to cluster.
        if (shelled) { bud.shell = true; bud.shellAngle = Math.PI / 2 + gi * 1.9 + bi * 2.1; bud.shellSpin = (gi % 2 ? -1 : 1) * shellFor(levelId).spin; bud.shellGap = shellFor(levelId).gap; }
        if (briar) bud.briar = true;
        buds.push(bud);
        k++;
      });
    });
    (spec.geodes || []).forEach(function (spot, i) {
      buds.push({ id: tag + '-geode-' + i, group: tag + '-geode-' + i, x: spot[0], y: spot[1], baseX: spot[0], startY: spot[1], r: 14,
        type: TYPES[(i + number + levelId) % TYPES.length], relay: false, hp: spot[2] || 2, maxHp: spot[2] || 2, geode: true, gems: spot[3] || 3,
        shield: false, fall: 1, sway: 0, swayW: 0, swayPhase: 0 });
    });
    (spec.puffs || []).forEach(function (spot, i) {
      buds.push({ id: tag + '-puff-' + i, group: tag + '-puff-' + i, x: spot[0], y: spot[1], baseX: spot[0], startY: spot[1], r: 12,
        type: 'gold', relay: false, hp: 1, maxHp: 1, puff: true, shield: false, fall: 1, sway: 0, swayW: 0, swayPhase: 0 });
    });
    // The new pieces (foes.js): [name, x, y, options]. A foe's buds share the group `<tag>-foe<i>`.
    if (Foes) (spec.foes || []).forEach(function (spot, i) {
      Foes.make(spot[0], spot, tag, i, levelId, number).forEach(function (bud) { buds.push(bud); });
    });
    return buds;
  }
  // Builds one wave of a level: the opening buds, any drops still to come, the leaf and the rocks.
  function wave(levelId, number) {
    var level = byId(levelId);
    if (!level || !Number.isInteger(number) || number < 1 || number > WAVES) throw new RangeError('No such wave.');
    var spec = level.waves[number - 1], tag = 'd' + levelId + '-' + number;
    var buds = group(spec, tag, levelId, number);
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
  //   climb:    the level cleared from wave 1, with no checkpoint restart (a run picked up after the app closed counts).
  var BADGES = [
    { id: 'guardian', name: 'Untouched guardian', how: 'Beat the guardian without losing a life on its wave.' },
    { id: 'chain', name: 'Chain 25', how: 'Make a chain of 25 in one run.' },
    { id: 'climb', name: 'Clean climb', how: 'Clear the level from wave 1 with no restart from a checkpoint.' }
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
    hall: Object.freeze({ ribbons: RIBBONS.slice(), par: Object.freeze(Object.assign({}, PAR)), normalize: hallNormalize, beaten: beaten, open: hallOpen, ribbonFor: ribbonFor, tenths: tenths, record: hallRecord, rank: ribbonRank }),
    badges: Object.freeze({ list: BADGES.map(function (b) { return Object.freeze(Object.assign({}, b)); }), ids: BADGE_IDS.slice(), chain: CHAIN_BADGE, normalize: badgesNormalize, earned: badgesFor, record: badgesRecord, total: badgeTotal }),
    master: master, lossTrack: lossTrack });
});
