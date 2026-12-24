/* BLOOMSHOT — a lush, luminous floral arcade, drawn in layers. */
(function (root) {
  'use strict';

  const TAU = Math.PI * 2;
  const PAPER = {
    meadow: { top: '#bdeffe', bottom: '#8be8c5', ink: '#075e79', leaf: '#23b786', leafDark: '#087b68', fine: '#8de074', edge: '#38c4ba', halo: '#e7fff1', track: '#067e9f' },
    moon: { top: '#261c63', bottom: '#49348c', ink: '#e0e7ff', leaf: '#6a63d8', leafDark: '#3acdcc', fine: '#cb83e5', edge: '#9181ed', halo: '#9283ef', track: '#aefff5' },
    koi: { top: '#a2f3f2', bottom: '#44cdb7', ink: '#065e70', leaf: '#12a98d', leafDark: '#087f89', fine: '#89e6bb', edge: '#3badc6', halo: '#c6fff1', track: '#056c91' }
  };
  const FLOWERS = {
    coral: { dark: '#d32871', base: '#fa558b', light: '#ff94b0', tip: '#ffe1ce', heart: '#be526c', seed: '#ffec7e' },
    gold: { dark: '#eea31d', base: '#ffc735', light: '#ffe76b', tip: '#fffec8', heart: '#da8033', seed: '#fffac4' },
    lilac: { dark: '#7351d2', base: '#a079fa', light: '#cbb0ff', tip: '#ede2ff', heart: '#7363ca', seed: '#eaffaf' },
    // A forget-me-not blue with a sunny eye, and a poppy orange with a dark velvet heart.
    sky: { dark: '#1d6ad6', base: '#3aa6ff', light: '#8ed2ff', tip: '#e6f7ff', heart: '#f0a01c', seed: '#ffe46a' },
    poppy: { dark: '#d23c14', base: '#ff6a2a', light: '#ffa45e', tip: '#ffe4c6', heart: '#3a2546', seed: '#6b4a80' }
  };
  // How each flower opens: petal count, reach and breadth, the petal's outline, and the size of its heart.
  // inner is the second layer (petals as reach, breadth, turn offset, three FLOWERS colors and alpha; or a white ring).
  // The unfurl reads twist (how far each petal swings as it opens), the sepal colors of its casing shards, and how
  // spread the cracks run.
  const OPEN = {
    gold: { count: 12, reach: 1.52, breadth: .25, shape: 'gold', heart: .49, seeds: 29,
      inner: { count: 12, reach: 1.03, breadth: .25, offset: .5, fill: ['light', 'tip', 'base'], alpha: .92, shape: 'gold' },
      twist: .34, sepal: ['#62c46a', '#2f8d4e', '#c9f5a8'], cracks: .5 },
    coral: { count: 6, reach: 1.52, breadth: .65, shape: 'coral', heart: .32, seeds: 15,
      inner: { count: 5, reach: .95, breadth: .46, offset: .34, fill: ['base', 'light', 'dark'], alpha: .85, shape: 'coral' },
      twist: .62, sepal: ['#43c184', '#1f8a66', '#bff3d2'], cracks: .42 },
    lilac: { count: 6, reach: 1.62, breadth: .35, shape: 'lilac', heart: .24, seeds: 7,
      inner: { count: 3, reach: 1.1, breadth: .28, offset: .25, fill: ['light', 'tip', 'base'], alpha: 1, shape: 'lilac' },
      twist: .78, sepal: ['#3dae8c', '#1c7766', '#b8eedc'], cracks: .36 },
    sky: { count: 5, reach: 1.42, breadth: .66, shape: 'sky', heart: .26, seeds: 8,
      inner: { ring: .44 },
      twist: .5, sepal: ['#48c39b', '#1f8a72', '#c2f6e2'], cracks: .44 },
    poppy: { count: 6, reach: 1.56, breadth: .74, shape: 'coral', heart: .3, seeds: 13,
      inner: { count: 4, reach: 1.0, breadth: .62, offset: .5, fill: ['light', 'tip', 'base'], alpha: .9, shape: 'coral' },
      twist: .7, sepal: ['#78b84f', '#41782c', '#d9f4b0'], cracks: .5 }
  };

  const backdropCache = new Map();
  // Room for a level's open flowers in all seven variations, their closed sprites and the boss (prewarm fills it).
  const flowerCache = new Map(), FLOWER_CACHE = 96;
  const gateCache = new Map();
  const flowerVariants = new WeakMap();
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const ease = n => 1 - Math.pow(1 - clamp(n, 0, 1), 3);

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      let n = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      n = n + Math.imul(n ^ (n >>> 7), 61 | n) ^ n;
      return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
    };
  }

  function circle(ctx, x, y, r, fill, stroke, width) {
    ctx.beginPath(); ctx.arc(x, y, Math.max(0, r), 0, TAU);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.lineWidth = width || 1; ctx.strokeStyle = stroke; ctx.stroke(); }
  }

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath(); ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }

  function leaf(ctx, x, y, length, width, angle, color, vein) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-width * .7, -length * .23, -width * .55, -length * .75, 0, -length);
    ctx.bezierCurveTo(width * .66, -length * .68, width * .6, -length * .23, 0, 0);
    ctx.fillStyle = color; ctx.fill();
    if (vein) {
      ctx.beginPath(); ctx.moveTo(0, -length * .11); ctx.quadraticCurveTo(width * .04, -length * .55, 0, -length * .86);
      ctx.strokeStyle = vein; ctx.lineWidth = .65; ctx.stroke();
      ctx.globalAlpha *= .55;
      for (let i = 1; i <= 3; i++) {
        const y0 = -length * (i * .18 + .12);
        ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(width * .24, y0 - length * .1); ctx.stroke();
      }
    }
    ctx.restore();
  }

  function branch(ctx, x, y, scale, flip, colors, opacity) {
    ctx.save(); ctx.translate(x, y); ctx.scale(scale * flip, scale); ctx.globalAlpha = opacity;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(26, -34, -6, -83, 25, -131);
    ctx.lineWidth = 1.1; ctx.strokeStyle = colors.leafDark; ctx.stroke();
    const leaves = [[7, -13, 27, 14, -.77], [11, -28, 30, 15, .97], [10, -46, 29, 12, -.8], [9, -64, 28, 12, .78], [12, -82, 22, 10, -.49], [17, -100, 22, 10, .75], [24, -123, 18, 8, .24]];
    leaves.forEach((p, i) => leaf(ctx, ...p, i % 2 ? colors.leaf : colors.fine, colors.leafDark));
    ctx.restore();
  }

  function drawMoon(ctx, x, y, radius, options) {
    if (!ctx) return;
    const r = Math.max(2, Number(radius) || 24), settings = options || {};
    ctx.save(); ctx.translate(x, y);
    if (settings.glow !== false) {
      const halo = ctx.createRadialGradient(-r * .1, -r * .1, r * .65, 0, 0, r * 2.15);
      halo.addColorStop(0, 'rgba(167,225,246,.19)'); halo.addColorStop(.5, 'rgba(171,167,246,.085)'); halo.addColorStop(1, 'rgba(165,181,248,0)');
      circle(ctx, 0, 0, r * 2.15, halo);
    }
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.clip();
    const sphere = ctx.createRadialGradient(-r * .37, -r * .46, r * .10, r * .1, r * .12, r * 1.28);
    sphere.addColorStop(0, '#fffde6'); sphere.addColorStop(.37, '#ebf4ec'); sphere.addColorStop(.7, '#c8d6e5'); sphere.addColorStop(.88, '#9ba8cb'); sphere.addColorStop(1, '#7882b0');
    circle(ctx, 0, 0, r, sphere);
    // Irregular translucent maria and overlapping washes keep the moon illustrated.
    ctx.save(); ctx.scale(r, r);
    ctx.fillStyle = 'rgba(100,120,157,.13)';
    ctx.beginPath(); ctx.moveTo(-.63, -.38); ctx.bezierCurveTo(-.79, -.62, -.26, -.79, -.05, -.62);
    ctx.bezierCurveTo(.15, -.67, .30, -.43, .11, -.27); ctx.bezierCurveTo(.26, -.02, -.04, .19, -.26, .02);
    ctx.bezierCurveTo(-.58, .1, -.62, -.18, -.63, -.38); ctx.fill();
    ctx.beginPath(); ctx.moveTo(.24, -.1); ctx.bezierCurveTo(.49, -.34, .74, -.14, .67, .16);
    ctx.bezierCurveTo(.87, .31, .6, .56, .36, .49); ctx.bezierCurveTo(.13, .37, .06, .04, .24, -.1); ctx.fill();
    ctx.fillStyle = 'rgba(127,142,171,.105)';
    ctx.beginPath(); ctx.moveTo(-.7, .25); ctx.bezierCurveTo(-.36, .06, -.06, .27, -.12, .58);
    ctx.bezierCurveTo(-.39, .87, -.71, .67, -.7, .25); ctx.fill();
    ctx.restore();
    const craters = [[-.49,-.27,.14,.82],[-.21,-.53,.105,.93],[.12,-.67,.085,.65],[.37,-.37,.105,.82],[.52,.04,.16,.75],[-.14,.25,.13,.95],[-.46,.52,.115,.72],[.22,.56,.085,.79],[.69,.38,.063,.66],[-.72,.07,.075,.63],[.04,-.10,.055,1],[.05,.75,.055,.59]];
    for (const [cx, cy, cr, flat] of craters) {
      const px = cx * r, py = cy * r, rr = cr * r;
      const basin = ctx.createRadialGradient(px - rr * .2, py - rr * .35, .1, px, py, rr);
      basin.addColorStop(0, 'rgba(114,133,168,.26)'); basin.addColorStop(.62, 'rgba(134,153,182,.16)'); basin.addColorStop(1, 'rgba(190,203,218,0)');
      ctx.beginPath(); ctx.ellipse(px, py, rr, rr * flat, -.25, 0, TAU); ctx.fillStyle = basin; ctx.fill();
      ctx.beginPath(); ctx.ellipse(px, py, rr * .82, rr * flat * .82, -.25, .12, Math.PI * 1.02);
      ctx.strokeStyle = 'rgba(250,254,235,.52)'; ctx.lineWidth = Math.max(.35, r * .012); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(px, py, rr * .82, rr * flat * .82, -.25, Math.PI * 1.1, TAU - .1);
      ctx.strokeStyle = 'rgba(102,121,158,.23)'; ctx.lineWidth = Math.max(.35, r * .012); ctx.stroke();
    }
    const speck = rng(9073);
    for (let i = 0; i < 54; i++) {
      const a = speck() * TAU, d = Math.sqrt(speck()) * r * .96;
      circle(ctx, Math.cos(a) * d, Math.sin(a) * d, r * (.009 + speck() * .011), i % 3 ? 'rgba(242,246,229,.22)' : 'rgba(103,124,163,.14)');
    }
    const limb = ctx.createLinearGradient(-r, -r * .2, r, r * .5);
    limb.addColorStop(0, 'rgba(255,252,220,.13)'); limb.addColorStop(.58, 'rgba(101,107,160,0)'); limb.addColorStop(1, 'rgba(67,64,126,.27)');
    circle(ctx, 0, 0, r, limb); ctx.restore();
    ctx.beginPath(); ctx.arc(0, 0, r - .35, Math.PI * .93, Math.PI * 1.94);
    ctx.strokeStyle = 'rgba(247,255,229,.54)'; ctx.lineWidth = Math.max(.55, r * .018); ctx.stroke();
    ctx.restore();
  }

  const scenery = theme => root.BloomScenery && root.BloomScenery.has(theme);
  function makeBackdrop(w, h, theme, rush, frame = true) {
    let surface;
    if (typeof OffscreenCanvas !== 'undefined') surface = new OffscreenCanvas(w, h);
    else if (typeof document !== 'undefined') { surface = document.createElement('canvas'); surface.width = w; surface.height = h; }
    else return null;
    paintBackdrop(surface.getContext('2d'), w, h, theme, rush, frame);
    return surface;
  }
  // Level scenes and the garden worlds are painted in scenery.js; the older garden paper stays as a fallback.
  function paintBackdrop(ctx, w, h, theme, rush, frame = true) {
    const painter = root.BloomScenery;
    if (scenery(theme)) { ctx.save(); ctx.scale(w / 420, h / 560); painter.paint(ctx, theme, { frame }); ctx.restore(); }
    else if (painter && painter.garden && painter.garden(theme)) { ctx.save(); ctx.scale(w / 420, h / 560); painter.paintGarden(ctx, theme, rush, frame); ctx.restore(); }
    else paintGarden(ctx, w, h, theme, rush);
  }

  function paintGarden(ctx, w, h, theme, rush) {
    const p = PAPER[theme] || PAPER.meadow;
    ctx.save(); ctx.scale(w / 420, h / 560);
    const wash = ctx.createLinearGradient(40, 0, 340, 560);
    wash.addColorStop(0, p.top); wash.addColorStop(.50, theme === 'moon' ? '#464094' : '#d8fff0'); wash.addColorStop(1, p.bottom);
    ctx.fillStyle = wash; ctx.fillRect(0, 0, 420, 560);
    const glow = ctx.createRadialGradient(196, 154, 15, 198, 220, 330);
    glow.addColorStop(0, theme === 'moon' ? 'rgba(207,129,255,.20)' : 'rgba(255,255,238,.78)'); glow.addColorStop(.8, 'rgba(255,255,255,0)');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, 420, 560);
    // Broad, soft color fields create depth without noise behind the targets.
    for (const [x, y, color] of [[12, 175, 'rgba(49,211,228,.22)'], [405, 295, 'rgba(242,111,217,.16)'], [160, 568, 'rgba(255,224,104,.38)']]) {
      const mist = ctx.createRadialGradient(x, y, 1, x, y, 190);
      mist.addColorStop(0, color); mist.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = mist; ctx.fillRect(0, 0, 420, 560);
    }
    paintScenery(ctx, theme, rush, p);
    if (theme === 'moon') {
      drawMoon(ctx, 370, 48, 25.5);
      ctx.save(); ctx.globalAlpha = .8;
      for (const star of [[39, 76], [87, 33], [382, 218], [22, 251], [332, 29]]) {
        ctx.beginPath(); ctx.moveTo(star[0] - 2.5, star[1]); ctx.lineTo(star[0] + 2.5, star[1]);
        ctx.moveTo(star[0], star[1] - 2.5); ctx.lineTo(star[0], star[1] + 2.5);
        ctx.strokeStyle = '#d5c3ff'; ctx.lineWidth = 1; ctx.stroke();
      }
      ctx.restore();
    } else if (theme === 'koi') {
      for (const [x, y, r, a] of [[30, 210, 22, .4], [392, 170, 18, 2.2], [36, 470, 26, 1.1], [388, 420, 21, 3.4], [300, 34, 15, 4.6], [120, 30, 13, 5.5]]) {
        ctx.save(); ctx.translate(x, y); ctx.rotate(a);
        const pad = ctx.createRadialGradient(-r * .3, -r * .3, 1, 0, 0, r);
        pad.addColorStop(0, '#7fe08a'); pad.addColorStop(1, '#249a62');
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, r, .25, TAU - .05); ctx.closePath(); ctx.fillStyle = pad; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = .8;
        for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(.5 + k) * r * .85, Math.sin(.5 + k) * r * .85); ctx.stroke(); }
        ctx.restore();
      }
      paintFlower(ctx, 392, 170, 8, 'coral', 1, 0, 2.2);
      paintFlower(ctx, 36, 470, 9, 'lilac', 1, 0, .6);
      ctx.save(); ctx.globalAlpha = .27; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3;
      for (let i = 0; i < 5; i++) {
        ctx.beginPath(); ctx.ellipse(346, 376, 25 + i * 19, 7 + i * 5.5, -.18, 0, TAU); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(34, 119, 20 + i * 17, 7 + i * 6, .15, 0, TAU); ctx.stroke();
      }
      ctx.restore();
    }
    // Sunlit bokeh has no closed-bud silhouette, keeping playable targets distinct.
    const random = rng(14141);
    for (let i = 0; i < 70; i++) {
      const x = random() * 420, y = random() * 560, radius = 1 + random() * 9;
      ctx.globalAlpha = .04 + random() * .13;
      circle(ctx, x, y, radius, '#ffffff');
    }
    ctx.globalAlpha = 1;
    branch(ctx, rush ? -34 : -9, 574, 1.55, 1, p, .93);
    branch(ctx, rush ? 451 : 427, 575, 1.44, -1, p, .98);
    branch(ctx, -23, 347, .96, 1, p, .52);
    branch(ctx, 442, 314, .87, -1, p, .58);
    branch(ctx, -32, 167, .93, 1, p, .44);
    branch(ctx, 452, 146, .91, -1, p, .48);
    // Oversized, cropped blossoms belong to the lush border, outside the hit area.
    if (!rush) {
      paintFlower(ctx, -15, 388, 20, 'coral', 1, 0, .9);
      paintFlower(ctx, 431, 445, 23, 'lilac', 1, 0, 2.5);
    }
    paintFlower(ctx, 26, 557, 29, 'gold', 1, 0, 1.1);
    paintFlower(ctx, 72, 567, 22, 'coral', 1, 0, 2);
    paintFlower(ctx, 351, 570, 25, 'coral', 1, 0, .4);
    paintFlower(ctx, 399, 560, 27, 'lilac', 1, 0, 1.7);
    ctx.strokeStyle = theme === 'moon' ? 'rgba(177,139,255,.45)' : 'rgba(14,159,159,.27)'; ctx.lineWidth = 3;
    roundRect(ctx, 13, 13, 394, 534, 28); ctx.stroke();
    ctx.globalAlpha = .7; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
    roundRect(ctx, 16, 16, 388, 528, 25); ctx.stroke();
    ctx.restore();
  }


  // Painted depth: a warm sun (or nebula), raking light and three rolling
  // hill bands kept below the play area so targets stay readable.
  function paintScenery(ctx, theme, rush, p) {
    const night = theme === 'moon';
    ctx.save();
    if (night) {
      for (const [x, y, r, c] of [[90, 120, 170, 'rgba(255,92,201,.16)'], [330, 260, 190, 'rgba(84,226,255,.13)'], [210, 40, 150, 'rgba(176,120,255,.20)']]) {
        const neb = ctx.createRadialGradient(x, y, 2, x, y, r);
        neb.addColorStop(0, c); neb.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = neb; ctx.fillRect(0, 0, 420, 560);
      }
      const stars = rng(5101);
      for (let i = 0; i < 90; i++) {
        const x = stars() * 420, y = stars() * 430, big = stars() > .9;
        ctx.globalAlpha = .25 + stars() * .6;
        if (big) sparkle(ctx, x, y, 2.6, '#f4ecff', stars());
        else circle(ctx, x, y, .5 + stars() * .9, '#efe6ff');
      }
      ctx.globalAlpha = 1;
    } else {
      const sun = ctx.createRadialGradient(338, 58, 4, 338, 58, 230);
      sun.addColorStop(0, 'rgba(255,252,214,.95)'); sun.addColorStop(.18, 'rgba(255,236,150,.55)');
      sun.addColorStop(.5, 'rgba(255,214,140,.16)'); sun.addColorStop(1, 'rgba(255,214,140,0)');
      ctx.fillStyle = sun; ctx.fillRect(0, 0, 420, 560);
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 7; i++) {
        const a = 1.95 + i * .19, spread = .035 + (i % 3) * .018;
        ctx.beginPath(); ctx.moveTo(338, 58);
        ctx.lineTo(338 + Math.cos(a - spread) * 700, 58 + Math.sin(a - spread) * 700);
        ctx.lineTo(338 + Math.cos(a + spread) * 700, 58 + Math.sin(a + spread) * 700);
        ctx.closePath(); ctx.fillStyle = `rgba(255,250,215,${.025 + (i % 2) * .018})`; ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    const bands = night
      ? [[452, '#5b48b5', .55, 3], [486, '#4a3a9e', .7, 5], [516, '#35297c', .85, 7]]
      : theme === 'koi'
        ? [[456, '#7fe0d0', .5, 3], [488, '#4fc8b4', .65, 5], [518, '#2aa894', .8, 7]]
        : [[452, '#9fe6b0', .55, 3], [484, '#5fd193', .7, 5], [516, '#2fb57c', .85, 7]];
    bands.forEach(([base, color, alpha, seed], band) => {
      const r = rng(seed * 977);
      ctx.beginPath(); ctx.moveTo(-10, 570); ctx.lineTo(-10, base + 10);
      let x = -10;
      while (x < 430) {
        const w = 70 + r() * 90, h = 10 + r() * (18 + band * 6);
        ctx.quadraticCurveTo(x + w / 2, base - h, x + w, base + (r() - .5) * 10); x += w;
      }
      ctx.lineTo(430, 570); ctx.closePath();
      const g = ctx.createLinearGradient(0, base - 30, 0, 560);
      g.addColorStop(0, color); g.addColorStop(1, night ? '#21185a' : '#178a62');
      ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fill();
      // Rim light along each ridge, painted as a soft highlight.
      ctx.globalAlpha = alpha * .35; ctx.strokeStyle = night ? '#c9b6ff' : '#f6ffd8'; ctx.lineWidth = 1.4; ctx.stroke();
      // Tiny wildflowers dot the nearer slopes.
      ctx.globalAlpha = .9;
      const dots = night ? ['#cfa8ff', '#8ff6ff', '#ffd7f5'] : ['#ff7aa6', '#ffd44f', '#b48cff', '#ffffff'];
      for (let i = 0; i < 18 + band * 16; i++) {
        const fx = r() * 420, fy = base + 12 + r() * (560 - base);
        const c = dots[Math.floor(r() * dots.length)], s = .9 + r() * (1 + band * .6);
        for (let k = 0; k < 5; k++) circle(ctx, fx + Math.cos(k * 1.257) * s, fy + Math.sin(k * 1.257) * s, s * .75, c);
        circle(ctx, fx, fy, s * .55, night ? '#fff6c4' : '#fff3a8');
      }
    });
    ctx.restore();
  }

  function drawGarden(ctx, w, h, theme, options) {
    if (!ctx) return;
    w = w || 420; h = h || 560; theme = PAPER[theme] || scenery(theme) ? theme : 'meadow';
    // Six bounded background variants: three themes, with clear Rush side margins.
    const rush = options && options.mode === 'rush';
    const frame = !(options && options.frame === false);
    const key = `${theme}:${rush ? 'rush' : 'garden'}:${frame ? 'frame' : 'full'}`;
    let surface = backdropCache.get(key);
    if (!surface) { surface = makeBackdrop(840, 1120, theme, rush, frame); if (surface) backdropCache.set(key, surface); }
    if (surface) ctx.drawImage(surface, 0, 0, w, h);
    else paintBackdrop(ctx, w, h, theme, rush, frame);
  }

  function petal(ctx, radius, breadth, bend, color, light, dark, index, shape) {
    ctx.save(); ctx.rotate(bend);
    ctx.beginPath(); ctx.moveTo(-radius * .085, radius * .12);
    if (shape === 'gold') {
      // Sunstar rays have a keen tip and a folded, tapering midrib.
      ctx.bezierCurveTo(-breadth * .88, -radius * .25, -breadth * .68, -radius * .68, 0, -radius);
      ctx.bezierCurveTo(breadth * .32, -radius * .67, breadth * .9, -radius * .33, radius * .08, radius * .12);
    } else if (shape === 'sky') {
      // Forget-me-not petals are round fans that nearly touch their neighbours.
      ctx.bezierCurveTo(-breadth * 1.15, -radius * .28, -breadth * 1.05, -radius * .96, 0, -radius);
      ctx.bezierCurveTo(breadth * 1.05, -radius * .96, breadth * 1.15, -radius * .28, radius * .08, radius * .12);
    } else if (shape === 'lilac') {
      // Long iris standards curl to one side instead of forming a round daisy.
      ctx.bezierCurveTo(-breadth * .66, -radius * .16, -breadth * 1.1, -radius * .68, -radius * .07, -radius);
      ctx.quadraticCurveTo(radius * .04, -radius * 1.015, radius * .10, -radius * .94);
      ctx.bezierCurveTo(breadth * .98, -radius * .7, breadth * .38, -radius * .23, radius * .08, radius * .12);
    } else {
      // Broad cosmos petals carry three soft scallops along the outer lip.
      ctx.bezierCurveTo(-breadth, -radius * .17, -breadth * .97, -radius * .72, -radius * .33, -radius * .95);
      ctx.quadraticCurveTo(-radius * .24, -radius * 1.05, -radius * .13, -radius * .97);
      ctx.quadraticCurveTo(0, -radius * 1.09, radius * .11, -radius * .98);
      ctx.quadraticCurveTo(radius * .25, -radius * 1.055, radius * .35, -radius * .93);
      ctx.bezierCurveTo(breadth, -radius * .72, breadth * .88, -radius * .2, radius * .08, radius * .12);
    }
    ctx.closePath();
    const gradient = ctx.createLinearGradient(0, 3, 0, -radius);
    gradient.addColorStop(0, dark); gradient.addColorStop(.38, color); gradient.addColorStop(.81, light); gradient.addColorStop(1, light);
    ctx.fillStyle = gradient; ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.20)'; ctx.lineWidth = .6; ctx.stroke();
    // A few irregular growth lines give each petal a botanical feel.
    ctx.strokeStyle = dark; ctx.globalAlpha *= .2; ctx.lineWidth = .5;
    for (let j = -1; j <= 1; j++) {
      ctx.beginPath(); ctx.moveTo(j * radius * .035, -radius * .12);
      ctx.quadraticCurveTo(j * radius * .13, -radius * .45, j * radius * .1 + Math.sin(index) * radius * .035, -radius * .82);
      ctx.stroke();
    }
    if (shape === 'gold' || shape === 'lilac') {
      ctx.globalAlpha *= 2.1; ctx.strokeStyle = light; ctx.lineWidth = .75;
      ctx.beginPath(); ctx.moveTo(0, -radius * .23); ctx.quadraticCurveTo(radius * .04, -radius * .56, 0, -radius * .91); ctx.stroke();
    }
    ctx.restore();
  }

  function closedBudPath(ctx, r, type) {
    ctx.beginPath();
    if (type === 'gold') {
      ctx.moveTo(0, -r * 1.02);
      ctx.bezierCurveTo(r * .28, -r * .84, r * .20, -r * .66, r * .54, -r * .75);
      ctx.quadraticCurveTo(r * .64, -r * .5, r * .89, -r * .35);
      ctx.bezierCurveTo(r * .80, r * .42, r * .33, r * .81, 0, r * .84);
      ctx.bezierCurveTo(-r * .39, r * .82, -r * .88, r * .33, -r * .86, -r * .34);
      ctx.quadraticCurveTo(-r * .61, -r * .46, -r * .54, -r * .77);
      ctx.quadraticCurveTo(-r * .25, -r * .66, 0, -r * 1.02);
    } else if (type === 'sky') {
      // A round bell bud, gathered into a soft crown at the top.
      ctx.moveTo(0, -r * .78);
      ctx.quadraticCurveTo(r * .16, -r * 1.02, r * .34, -r * .8);
      ctx.bezierCurveTo(r * .92, -r * .62, r * .98, r * .36, r * .5, r * .74);
      ctx.bezierCurveTo(r * .22, r * .94, -r * .22, r * .94, -r * .5, r * .74);
      ctx.bezierCurveTo(-r * .98, r * .36, -r * .92, -r * .62, -r * .34, -r * .8);
      ctx.quadraticCurveTo(-r * .16, -r * 1.02, 0, -r * .78);
    } else if (type === 'poppy') {
      // A poppy bud: a plump teardrop with a twisted point.
      ctx.moveTo(r * .06, -r * 1.06);
      ctx.bezierCurveTo(r * .34, -r * .74, r * .9, -r * .36, r * .84, r * .2);
      ctx.bezierCurveTo(r * .78, r * .7, r * .3, r * .9, 0, r * .9);
      ctx.bezierCurveTo(-r * .32, r * .9, -r * .8, r * .66, -r * .84, r * .16);
      ctx.bezierCurveTo(-r * .88, -r * .36, -r * .3, -r * .7, r * .06, -r * 1.06);
    } else if (type === 'lilac') {
      ctx.moveTo(0, -r * 1.08);
      ctx.bezierCurveTo(r * .17, -r * .6, r * .84, -r * .49, r * .8, -r * .02);
      ctx.bezierCurveTo(r * .7, r * .36, r * .24, r * .72, 0, r * .92);
      ctx.bezierCurveTo(-r * .27, r * .71, -r * .83, r * .29, -r * .78, -r * .10);
      ctx.bezierCurveTo(-r * .77, -r * .47, -r * .19, -r * .62, 0, -r * 1.08);
    } else {
      ctx.moveTo(0, r * .87);
      ctx.bezierCurveTo(-r * .75, r * .73, -r * 1.00, r * .07, -r * .81, -r * .52);
      ctx.quadraticCurveTo(-r * .63, -r * 1.03, -r * .22, -r * .78);
      ctx.quadraticCurveTo(r * .04, -r * 1.03, r * .32, -r * .78);
      ctx.bezierCurveTo(r * .82, -r * .93, r * .99, -r * .31, r * .86, r * .15);
      ctx.quadraticCurveTo(r * .69, r * .76, 0, r * .87);
    }
    ctx.closePath();
  }

  // Small stems and leaves belong to the target itself, not a background plant.
  function paintStem(ctx, r) {
    ctx.beginPath(); ctx.moveTo(0, 5); ctx.quadraticCurveTo(r * .05, r * .75, -r * .13, r * 1.04);
    ctx.strokeStyle = '#26a578'; ctx.lineWidth = Math.max(1, r * .085); ctx.stroke();
    leaf(ctx, -r * .07, r * .80, r * .72, r * .38, -.86, '#4dca8d', '#219d80');
    leaf(ctx, -r * .04, r * .65, r * .60, r * .29, 1.02, '#8ada78', '#46b484');
  }
  // The heart: a disc, a lighter seed bed and a sunflower spiral of seeds.
  function paintHeart(ctx, r, type) {
    const c = FLOWERS[type], form = OPEN[type], heartSize = form.heart;
    circle(ctx, 0, 0, r * heartSize, c.heart, 'rgba(255,255,255,.65)', .6);
    circle(ctx, -r * .035, -r * .055, r * (heartSize - .07), c.seed);
    const seedCount = form.seeds;
    for (let i = 0; i < seedCount; i++) {
      const ang = i * 2.39996, dist = Math.sqrt(i / seedCount) * r * (heartSize - .07);
      circle(ctx, Math.cos(ang) * dist, Math.sin(ang) * dist, Math.max(.48, r * .032), i % 3 ? c.heart : c.tip);
    }
  }
  // parts picks layers for the unfurl atlas (1 stem, 2 closed bud, 4 open flower); every other caller paints all three.
  function paintFlower(ctx, x, y, r, type, openness, time, phase, parts) {
    if (!ctx) return;
    type = FLOWERS[type] ? type : 'coral';
    const c = FLOWERS[type], o = clamp(Number(openness) || 0, 0, 1), layers = parts || 7;
    r = Math.max(2, Number(r) || 16);
    ctx.save(); ctx.translate(x, y);
    if (layers & 1) paintStem(ctx, r);

    if (o < .94 && layers & 2) {
      const a = 1 - ease(Math.max(0, o - .25) / .69);
      ctx.save(); ctx.globalAlpha *= a;
      // A glassy disc in the flower's own color, with a bright rim, marks the hit area and makes each target a jewel of color.
      const disc = ctx.createRadialGradient(-r * .35, -r * .45, r * .1, 0, 0, r + 2.4);
      disc.addColorStop(0, 'rgba(255,255,255,.95)'); disc.addColorStop(.45, c.tip); disc.addColorStop(.85, c.light); disc.addColorStop(1, c.base);
      ctx.save(); ctx.globalAlpha *= .9; circle(ctx, 0, 0, r + 2.4, disc); ctx.restore();
      circle(ctx, 0, 0, r + 2.4, null, 'rgba(255,255,255,.95)', 1.3);
      // A crisp inked edge outside the bright rim and a glossy highlight, so every target pops off any level's scene
      // (still inside the seed's reach: a seed blooms it from r + 5.5).
      circle(ctx, 0, 0, r + 3.6, null, c.dark, 1.7);
      ctx.save(); ctx.globalAlpha *= .85; ctx.beginPath(); ctx.arc(0, 0, r + .9, Math.PI * 1.08, Math.PI * 1.42);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = Math.max(1.2, r * .14); ctx.lineCap = 'round'; ctx.stroke(); ctx.restore();
      ctx.shadowColor = c.dark + '44'; ctx.shadowBlur = r * .5; ctx.shadowOffsetY = r * .15;
      const bud = ctx.createLinearGradient(-r, -r, r, r);
      bud.addColorStop(0, c.tip); bud.addColorStop(.24, c.light); bud.addColorStop(.65, c.base); bud.addColorStop(1, c.dark);
      closedBudPath(ctx, r, type);
      ctx.fillStyle = bud; ctx.fill(); ctx.shadowColor = 'transparent';
      ctx.strokeStyle = c.dark; ctx.lineWidth = .8; ctx.stroke();
      ctx.beginPath();
      if (type === 'coral') {
        ctx.moveTo(-r * .72, -r * .28); ctx.bezierCurveTo(-r * .3, -r * .55, r * .61, -r * .33, r * .27, r * .25);
        ctx.bezierCurveTo(r * .05, r * .48, -r * .49, r * .10, -r * .14, -r * .14);
        ctx.moveTo(r * .74, -.03 * r); ctx.quadraticCurveTo(r * .22, r * .47, -.12 * r, r * .75);
      } else if (type === 'gold') {
        ctx.moveTo(0, -r * .87); ctx.quadraticCurveTo(-r * .2, -r * .11, 0, r * .73);
        ctx.moveTo(-r * .53, -r * .6); ctx.quadraticCurveTo(-r * .55, r * .1, 0, r * .73);
        ctx.moveTo(r * .51, -r * .61); ctx.quadraticCurveTo(r * .59, r * .02, 0, r * .73);
      } else if (type === 'sky') {
        ctx.moveTo(0, -r * .78); ctx.quadraticCurveTo(-r * .08, 0, 0, r * .86);
        ctx.moveTo(-r * .34, -r * .8); ctx.quadraticCurveTo(-r * .62, 0, -r * .3, r * .8);
        ctx.moveTo(r * .34, -r * .8); ctx.quadraticCurveTo(r * .62, 0, r * .3, r * .8);
      } else if (type === 'poppy') {
        ctx.moveTo(r * .06, -r * 1.02); ctx.bezierCurveTo(-r * .3, -r * .5, r * .42, -r * .1, -r * .1, r * .84);
        ctx.moveTo(r * .06, -r * 1.02); ctx.quadraticCurveTo(r * .62, -r * .2, r * .46, r * .7);
      } else {
        ctx.moveTo(0, -r * .95); ctx.bezierCurveTo(-r * .12, -r * .14, r * .29, r * .06, 0, r * .79);
        ctx.moveTo(-r * .68, -r * .21); ctx.quadraticCurveTo(-r * .13, r * .08, 0, r * .65);
        ctx.moveTo(r * .69, -r * .18); ctx.quadraticCurveTo(r * .16, r * .03, 0, r * .65);
      }
      ctx.strokeStyle = c.dark; ctx.globalAlpha *= .45; ctx.lineWidth = .85; ctx.stroke(); ctx.restore();
      // A warm pinprick is the seed tucked inside each bud.
      ctx.save(); ctx.globalAlpha *= a;
      ctx.beginPath(); ctx.ellipse(-r * .3, -r * .31, r * .15, r * .29, .6, 0, TAU);
      ctx.fillStyle = 'rgba(255,255,255,.74)'; ctx.fill();
      ctx.restore();
    }

    if (o > .001 && layers & 4) {
      ctx.save();
      const bloom = ease(o);
      const pop = 1 + Math.sin(o * Math.PI) * .29;
      ctx.scale((.34 + bloom * .66) * pop, (.34 + bloom * .66) * pop);
      ctx.globalAlpha *= Math.min(1, o * 3.2);
      ctx.rotate(Math.sin(phase) * .25 + (1 - bloom) * .25);
      ctx.shadowColor = c.dark + '55'; ctx.shadowBlur = r * .48; ctx.shadowOffsetY = r * .15;
      const form = OPEN[type], count = form.count, pr = r * form.reach;
      for (let i = 0; i < count; i++) {
        petal(ctx, pr * (1 + Math.sin(i * 7.3 + phase) * .045), pr * form.breadth, i * TAU / count, c.base, c.light, c.dark, i, form.shape);
      }
      ctx.shadowColor = 'transparent';
      const inner = form.inner;
      // Sky: a white ring around the sunny eye, as on a real forget-me-not. The rest: a second, smaller layer of petals.
      if (inner.ring) circle(ctx, 0, 0, r * inner.ring, 'rgba(255,255,255,.92)');
      else {
        ctx.save(); if (inner.alpha !== 1) ctx.globalAlpha *= inner.alpha;
        for (let i = 0; i < inner.count; i++) petal(ctx, r * inner.reach, r * inner.breadth, (i + inner.offset) * TAU / inner.count, c[inner.fill[0]], c[inner.fill[1]], c[inner.fill[2]], i, inner.shape);
        ctx.restore();
      }
      paintHeart(ctx, r, type);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFlower(ctx, x, y, r, type, openness, time, fixedVariant) {
    if (!ctx) return;
    type = FLOWERS[type] ? type : 'coral';
    r = Math.max(2, Number(r) || 16);
    const o = clamp(Number(openness) || 0, 0, 1);
    const variant = Number.isInteger(fixedVariant) ? fixedVariant : ((Math.floor(x) * 31 + Math.floor(y) * 17) % 7 + 7) % 7;
    const phase = variant * .81;
    // Bloom choreography composites crisp sprites; dozens of simultaneous
    // blossoms should spend their frame budget on motion, not repeated shadows.
    if (o > 0 && o < 1) {
      const a = 1 - ease(Math.max(0, o - .25) / .69);
      if (a > 0) { ctx.save(); ctx.globalAlpha *= a; drawFlower(ctx, x, y, r, type, 0, time, variant); ctx.restore(); }
      const bloom = ease(o), scale = (.34 + bloom * .66) * (1 + Math.sin(o * Math.PI) * .29);
      ctx.save(); ctx.translate(x, y); ctx.rotate((1 - bloom) * .25); ctx.scale(scale, scale); ctx.translate(-x, -y);
      ctx.globalAlpha *= Math.min(1, o * 3.2); drawFlower(ctx, x, y, r, type, 1, time, variant); ctx.restore();
      return;
    }
    // Crisp 3x resting sprites retain petal veins, relief and soft shadows.
    if (o === 0 || o === 1) {
      const key = `${type}:${r.toFixed(2)}:${o}:${o ? variant : 0}`;
      let sprite = flowerCache.get(key);
      if (!sprite) {
        const size = Math.ceil(r * 4 + 12), pixels = size * 3;
        let surface;
        if (typeof OffscreenCanvas !== 'undefined') surface = new OffscreenCanvas(pixels, pixels);
        else if (typeof document !== 'undefined') { surface = document.createElement('canvas'); surface.width = pixels; surface.height = pixels; }
        if (surface) {
          warmMark(surface);
          const context = surface.getContext('2d'); context.scale(3, 3);
          paintFlower(context, size / 2, size / 2, r, type, o, time, phase);
          sprite = { surface, size };
          if (flowerCache.size >= FLOWER_CACHE) flowerCache.delete(flowerCache.keys().next().value);
          flowerCache.set(key, sprite);
        }
      }
      if (sprite) { ctx.drawImage(sprite.surface, x - sprite.size / 2, y - sprite.size / 2, sprite.size, sprite.size); return; }
    }
    paintFlower(ctx, x, y, r, type, o, time, phase);
  }

  // The bloom moment. A hit bud flashes white, cracks from the side it was struck, sheds its casing and unfurls petal
  // by petal from the far side, alternating left and right, before handing off to the resting sprite. Everything is
  // stateless (a function of the bud and its age) and composited from 3x sprites painted once with the same petal()
  // geometry, so a frame full of blooms costs drawImage calls, not gradients or shadows.
  const UNFURL = .55, FLASH = .035, UNFURL_MAX = 16, UNFURL_LOW = 6, BOSS_SQUASH = .2;
  // Every sprite painted (or sheet frame baked) bumps this count, so the app can tell a frame that paid for a first
  // paint from one that is really slow (the quality governor skips the former).
  let painted = 0;
  const atlas = new Map();
  const budSeeds = new WeakMap(), budSprites = new WeakMap();
  const unfurlPick = new Set(), unfurlPool = [];
  const unfurlOptions = { time: 0, reducedMotion: false, quality: 0 };
  const NO_DASH = [], LINK_DOTS = [.1, 6], STREAM_WIDE = [12, 8], STREAM_FINE = [2.5, 13], SPORE_RING = [.1, 6], SPORE_REACH = 74;
  const CRACK_STEPS = [.26, .24, .2, .17, .13], PT = { x: 0, y: 0 };
  let trembleKey = null, trembleTime = 1;
  const bloomBack = (t, s) => { t = clamp(t, 0, 1) - 1; return 1 + (s + 1) * t * t * t + s * t * t; };
  const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  function easeBounce(t) {
    t = clamp(t, 0, 1);
    if (t < 1 / 2.75) return 7.5625 * t * t;
    if (t < 2 / 2.75) { t -= 1.5 / 2.75; return 7.5625 * t * t + .75; }
    if (t < 2.5 / 2.75) { t -= 2.25 / 2.75; return 7.5625 * t * t + .9375; }
    t -= 2.625 / 2.75; return 7.5625 * t * t + .984375;
  }
  function hash01(seed, n) {
    let h = Math.imul(seed ^ Math.imul(n + 1, 0x9e3779b1), 0x85ebca6b);
    h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  }
  // A boss is one of a kind, so it always wears the first variation and its open sprite can be painted ahead.
  function variantOf(bud) {
    if (!flowerVariants.has(bud)) flowerVariants.set(bud, bud.boss ? 0 : ((Math.floor(Number(bud.x) || 0) * 31 + Math.floor(Number(bud.y) || 0) * 17) % 7 + 7) % 7);
    return flowerVariants.get(bud);
  }
  function seedOf(bud) {
    let seed = budSeeds.get(bud);
    if (seed === undefined) { seed = idSeed(bud.id != null ? bud.id : `${Math.round(Number(bud.x) || 0)}:${Math.round(Number(bud.startY ?? bud.y) || 0)}`); budSeeds.set(bud, seed); }
    return seed;
  }
  function makeSurface(w, h) {
    w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
    if (typeof OffscreenCanvas !== 'undefined') { try { return warmMark(new OffscreenCanvas(w, h)); } catch (error) { /* fall back below */ } }
    if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
      const surface = document.createElement('canvas'); surface.width = w; surface.height = h; return warmMark(surface);
    }
    return null;
  }
  // Painting into a sprite's canvas only records the strokes: the browser does the real work (and hands the result
  // to the GPU) the first time the sprite is drawn somewhere. While the warm-up runs, every canvas it paints into is
  // noted here, and the warm-up then draws each one once onto the board, nearly invisibly, so that cost lands in the
  // level's intro instead of on a bloom's first frame in play.
  let warmDirty = null;
  function warmMark(surface) { if (warmDirty && surface) warmDirty.add(surface); return surface; }
  // A sprite painted once at 3x inside the box (x0, y0)-(x1, y1) around its own origin. Null where there is no canvas
  // (node), and callers then draw plain paths.
  function atlasSprite(key, x0, y0, x1, y1, paint) {
    // Least recently used: a hit moves to the back, so the cap evicts sprites no longer drawn, never the seed or bloom
    // sprites every level keeps using (batch 2's levels hold more sprites than the cap).
    if (atlas.has(key)) { const hit = atlas.get(key); atlas.delete(key); atlas.set(key, hit); return hit; }
    const w = Math.ceil((x1 - x0) * 3), h = Math.ceil((y1 - y0) * 3), surface = makeSurface(w, h);
    let sprite = null;
    const g = surface && surface.getContext('2d');
    if (g) { g.scale(3, 3); g.translate(-x0, -y0); paint(g); sprite = { surface, x: x0, y: y0, w: w / 3, h: h / 3 }; painted++; }
    if (atlas.size >= 260) atlas.delete(atlas.keys().next().value);
    atlas.set(key, sprite);
    return sprite;
  }
  function blit(ctx, sprite) { ctx.drawImage(sprite.surface, sprite.x, sprite.y, sprite.w, sprite.h); }
  // One outer petal pointing up from the flower's center, with the same soft shadow the resting sprite gives it.
  function outerSprite(type, r) {
    const form = OPEN[type], c = FLOWERS[type], pr = r * form.reach, b = pr * form.breadth, pad = 2 + r * .2;
    const half = Math.max(b * 1.2, pr * .4) + pad;
    return atlasSprite(`o:${type}:${r.toFixed(2)}`, -half, -pr * 1.12 - pad, half, pr * .14 + pad, g => {
      g.shadowColor = c.dark + '55'; g.shadowBlur = r * .48;
      petal(g, pr, b, 0, c.base, c.light, c.dark, 0, form.shape);
    });
  }
  // The whole inner layer as paintFlower paints it (each petal at the layer's alpha), so it opens as one rosette.
  function innerSprite(type, r) {
    const inner = OPEN[type].inner, c = FLOWERS[type], e = r * (inner.ring || inner.reach * 1.12) + 3;
    return atlasSprite(`i:${type}:${r.toFixed(2)}`, -e, -e, e, e, g => {
      if (inner.ring) { circle(g, 0, 0, r * inner.ring, 'rgba(255,255,255,.92)'); return; }
      g.globalAlpha = inner.alpha;
      for (let i = 0; i < inner.count; i++) petal(g, r * inner.reach, r * inner.breadth, (i + inner.offset) * TAU / inner.count, c[inner.fill[0]], c[inner.fill[1]], c[inner.fill[2]], i, inner.shape);
    });
  }
  // One inner petal pointing up, as paintFlower paints it (no shadow); the inner sheet places it at the layer's alpha.
  function innerPetalSprite(type, r) {
    const inner = OPEN[type].inner, c = FLOWERS[type], pr = r * inner.reach, b = r * inner.breadth, pad = 2;
    const half = Math.max(b * 1.2, pr * .4) + pad;
    return atlasSprite(`q:${type}:${r.toFixed(2)}`, -half, -pr * 1.12 - pad, half, pr * .14 + pad,
      g => petal(g, pr, b, 0, c[inner.fill[0]], c[inner.fill[1]], c[inner.fill[2]], 0, inner.shape));
  }
  function heartSprite(type, r) {
    const e = r * OPEN[type].heart + 1.5;
    return atlasSprite(`h:${type}:${r.toFixed(2)}`, -e, -e, e, e, g => paintHeart(g, r, type));
  }
  function stemSprite(r) {
    return atlasSprite(`s:${r.toFixed(2)}`, -r * 1.1 - 3, -3, r * 1.05 + 3, r * 1.2 + 6, g => paintStem(g, r));
  }
  // The closed bud without its stem: it squashes, cracks and pops on its own.
  function budSprite(type, r) {
    const e = r * 1.25 + 6;
    return atlasSprite(`b:${type}:${r.toFixed(2)}`, -e, -e, e, e, g => paintFlower(g, 0, 0, r, type, 0, 0, 0, 2));
  }
  // The one-frame hit: the whole bud, stem and all, in pure white (its soft shadow becomes a white halo).
  function silhouetteSprite(type, rb) {
    const e = rb * 1.3 + 6;
    return atlasSprite(`w:${type}:${rb}`, -e, -e, e, e, g => {
      paintFlower(g, 0, 0, rb, type, 0, 0, 0, 3);
      g.globalCompositeOperation = 'source-in'; g.fillStyle = '#ffffff'; g.fillRect(-e, -e, e * 2, e * 2);
    });
  }
  // Soft additive light, painted once: a per-color bloom flash, a warm gold flare and a tight spark.
  function flashSprite(type) {
    const c = FLOWERS[type] || FLOWERS.coral;
    return atlasSprite(`f:${FLOWERS[type] ? type : 'coral'}`, -40, -40, 40, 40, g => {
      const flash = g.createRadialGradient(0, 0, 0, 0, 0, 40);
      flash.addColorStop(0, 'rgba(255,255,240,.9)'); flash.addColorStop(.45, c.light + 'aa'); flash.addColorStop(1, c.base + '00');
      g.fillStyle = flash; g.fillRect(-40, -40, 80, 80);
    });
  }
  // Warm, not white: on the bright meadow sky additive light should gild a flower, not bleach it.
  function goldSprite() {
    return atlasSprite('g:gold', -40, -40, 40, 40, g => {
      const glow = g.createRadialGradient(0, 0, 0, 0, 0, 40);
      glow.addColorStop(0, 'rgba(255,224,130,.82)'); glow.addColorStop(.28, 'rgba(255,196,72,.52)');
      glow.addColorStop(.62, 'rgba(255,160,50,.16)'); glow.addColorStop(1, 'rgba(255,150,40,0)');
      g.fillStyle = glow; g.fillRect(-40, -40, 80, 80);
    });
  }
  // A chain link's head: a tight warm glow with a four-point star baked in, added onto the scene so the star burns white.
  function headSprite() {
    return atlasSprite('g:head', -40, -40, 40, 40, g => {
      const glow = g.createRadialGradient(0, 0, 0, 0, 0, 40);
      glow.addColorStop(0, 'rgba(255,246,196,.95)'); glow.addColorStop(.18, 'rgba(255,214,96,.7)');
      glow.addColorStop(.5, 'rgba(255,176,60,.18)'); glow.addColorStop(1, 'rgba(255,160,50,0)');
      g.fillStyle = glow; g.fillRect(-40, -40, 80, 80);
      sparkle(g, 0, 0, 17, '#fffdf0', .3);
    });
  }
  // Draws a centered sprite at (x, y), radius-scaled, with no transform calls.
  function dab(ctx, sprite, x, y, scale) {
    ctx.drawImage(sprite.surface, x + sprite.x * scale, y + sprite.y * scale, sprite.w * scale, sprite.h * scale);
  }
  // Every sprite one bloom needs, painted together on its first frame (one small hitch, not one per stage) and kept
  // on the bud so later frames skip the key lookups. Null members mean there is no canvas to paint into.
  function spritesFor(bud, type, r) {
    let set = budSprites.get(bud);
    if (!set || set.type !== type || set.r !== r) {
      set = { type, r, stem: stemSprite(r), closed: budSprite(type, r), outer: outerSprite(type, r), inner: innerSprite(type, r),
        heart: heartSprite(type, r), white: silhouetteSprite(type, Math.max(4, Math.round(r))), sheet: null, innerSheet: null, innerPetal: null };
      set.ready = Boolean(set.stem && set.closed && set.outer && set.inner && set.heart && set.white);
      if (set.ready) {
        set.sheet = sheetFor('outer', type, r);
        if (!OPEN[type].inner.ring) { set.innerPetal = innerPetalSprite(type, r); set.innerSheet = sheetFor('inner', type, r); }
      }
      budSprites.set(bud, set);
    }
    return set;
  }
  function drawSilhouette(ctx, x, y, r, type, scale) {
    type = FLOWERS[type] ? type : 'coral';
    const rb = Math.max(4, Math.round(r)), k = r / rb * (scale || 1), sprite = silhouetteSprite(type, rb);
    if (sprite) { dab(ctx, sprite, x, y, k); return; }
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    circle(ctx, 0, 0, rb + 2.4, '#ffffff'); paintStem(ctx, rb); ctx.restore();
  }
  // The unfurl places dozens of sprites a frame. Rather than save, rotate, scale and restore around each one, it reads
  // the transform once and sets each sprite's full matrix in a single call.
  const BASE = new Float64Array(6), FRAME = new Float64Array(6);
  function readBase(ctx) {
    if (typeof ctx.getTransform !== 'function') return false;
    const m = ctx.getTransform();
    if (!m || !Number.isFinite(m.a) || !Number.isFinite(m.b) || !Number.isFinite(m.c) || !Number.isFinite(m.d) || !Number.isFinite(m.e) || !Number.isFinite(m.f)) return false;
    BASE[0] = m.a; BASE[1] = m.b; BASE[2] = m.c; BASE[3] = m.d; BASE[4] = m.e; BASE[5] = m.f;
    return true;
  }
  // FRAME = BASE x translate(x, y) x rotate(turn)
  function setFrame(x, y, turn) {
    const c = Math.cos(turn), s = Math.sin(turn);
    FRAME[4] = BASE[0] * x + BASE[2] * y + BASE[4]; FRAME[5] = BASE[1] * x + BASE[3] * y + BASE[5];
    FRAME[0] = BASE[0] * c + BASE[2] * s; FRAME[1] = BASE[1] * c + BASE[3] * s;
    FRAME[2] = BASE[2] * c - BASE[0] * s; FRAME[3] = BASE[3] * c - BASE[1] * s;
  }
  // Draws a sprite at FRAME x translate(ox, oy) x rotate(angle) x scale(sx, sy).
  function stamp(ctx, sprite, ox, oy, angle, sx, sy) {
    const c = Math.cos(angle), s = Math.sin(angle);
    ctx.setTransform((FRAME[0] * c + FRAME[2] * s) * sx, (FRAME[1] * c + FRAME[3] * s) * sx, (FRAME[2] * c - FRAME[0] * s) * sy, (FRAME[3] * c - FRAME[1] * s) * sy,
      FRAME[0] * ox + FRAME[2] * oy + FRAME[4], FRAME[1] * ox + FRAME[3] * oy + FRAME[5]);
    ctx.drawImage(sprite.surface, sprite.x, sprite.y, sprite.w, sprite.h);
  }
  function quadAt(t, ax, ay, cx, cy, bx, by) {
    const u = 1 - t; PT.x = u * u * ax + 2 * u * t * cx + t * t * bx; PT.y = u * u * ay + 2 * u * t * cy + t * t * by; return PT;
  }
  // sparkle()'s four-point star added to the current path, turned by computing its points rather than the transform.
  function starPath(ctx, x, y, size, turn) {
    const c = Math.cos(turn) * size, s = Math.sin(turn) * size;
    const X = (u, v) => x + u * c - v * s, Y = (u, v) => y + u * s + v * c;
    ctx.moveTo(X(0, -1), Y(0, -1));
    ctx.quadraticCurveTo(X(.16, -.13), Y(.16, -.13), X(1, 0), Y(1, 0));
    ctx.quadraticCurveTo(X(.15, .14), Y(.15, .14), X(0, 1), Y(0, 1));
    ctx.quadraticCurveTo(X(-.16, .14), Y(-.16, .14), X(-1, 0), Y(-1, 0));
    ctx.quadraticCurveTo(X(-.14, -.15), Y(-.14, -.15), X(0, -1), Y(0, -1));
    ctx.closePath();
  }
  // Index distance from the lead petal folded to (-n/2, n/2]; the opening order is 0, 1, -1, 2, -2 ...
  function foldIndex(i, lead, n) { let d = ((i - lead) % n + n) % n; if (d > n / 2) d -= n; return d; }
  function leadPetal(angle, n, rot) {
    // A petal at bend b points along b - PI/2 on screen.
    return ((Math.round((angle + Math.PI / 2 - rot) / (TAU / n)) % n) + n) % n;
  }
  // The heart pops between .2 and .32 s, overshooting to 1.25 before settling.
  function heartPop(age) {
    const k = (age - .2) / .12;
    if (k <= 0) return 0;
    if (k >= 1) return 1;
    return k < .55 ? 1.25 * (1 - Math.pow(1 - k / .55, 3)) : 1.25 - .25 * (.5 - .5 * Math.cos(Math.PI * (k - .55) / .45));
  }
  // Two or three jagged cracks race across the bud from the point it was struck, thick near the hit and fine at the
  // tips, with the flower's light leaking through. Drawn in the bud's own (current) frame as five batched strokes.
  const CRACKS = new Float64Array(3 * 6 * 2);
  function drawCracks(ctx, r, type, impact, seed, grow) {
    if (!(grow > 0)) return;
    const form = OPEN[type], c = FLOWERS[type], count = 2 + (seed & 1), side = impact + Math.PI, alpha = ctx.globalAlpha;
    const ox = Math.cos(side) * r * .94, oy = Math.sin(side) * r * .94;
    let reach = 0;
    for (let j = 0; j < count; j++) {
      const lane = count === 2 ? (j ? .5 : -.5) : j - 1;
      const heading = impact + lane * form.cracks * 1.6 + (hash01(seed, j + 40) - .5) * .25;
      const full = r * (lane === 0 ? 1.45 : 1.05) * (.85 + hash01(seed, j + 50) * .3);
      let x = ox, y = oy, left = full * grow, k = j * 12;
      CRACKS[k] = x; CRACKS[k + 1] = y;
      for (let s = 0; s < 5; s++) {
        const turn = heading + (s % 2 ? -1 : 1) * (.28 + hash01(seed, j * 7 + s + 60) * .4), step = Math.max(0, Math.min(left, full * CRACK_STEPS[s]));
        x += Math.cos(turn) * step; y += Math.sin(turn) * step; left -= step;
        CRACKS[k + 2 + s * 2] = x; CRACKS[k + 3 + s * 2] = y;
      }
      reach = count;
    }
    const trace = (from, to) => {
      ctx.beginPath();
      for (let j = 0; j < reach; j++) {
        const k = j * 12;
        ctx.moveTo(CRACKS[k + from * 2], CRACKS[k + from * 2 + 1]);
        for (let s = from + 1; s <= to; s++) ctx.lineTo(CRACKS[k + s * 2], CRACKS[k + s * 2 + 1]);
      }
    };
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // A soft glow of the flower's light, then a dark seam and the bright crack itself, each thick at the root.
    trace(0, 5); ctx.strokeStyle = c.tip; ctx.globalAlpha = alpha * .45; ctx.lineWidth = 3.6; ctx.stroke();
    trace(0, 2); ctx.strokeStyle = c.dark; ctx.globalAlpha = alpha * .6; ctx.lineWidth = 2.5; ctx.stroke();
    trace(2, 5); ctx.lineWidth = 1.3; ctx.stroke();
    trace(0, 2); ctx.strokeStyle = '#ffffff'; ctx.globalAlpha = alpha; ctx.lineWidth = 1.5; ctx.stroke();
    trace(2, 5); ctx.lineWidth = .8; ctx.stroke();
    ctx.globalAlpha = alpha;
  }
  // Curved wedges of the green casing fly off the struck side, spinning and falling: computed from age and the bud's
  // seed, never stored. They leave as the bud bursts, just after the white hit frame. Each wedge is an arc of the bud's
  // rim with a ragged inner edge; all of a bud's wedges are one path, filled and outlined once, then one highlight stroke.
  const SHARD_SPAN = .78;
  function shardPass(ctx, x, y, r, impact, seed, u, t, total, count, quality, highlight) {
    const side = impact + Math.PI;
    ctx.beginPath();
    for (let j = 0; j < count; j++) {
      const slot = quality >= 1 ? j * 2 : j;
      const dir = side + (total > 1 ? slot / (total - 1) - .5 : 0) * 2.2 + (hash01(seed, slot) - .5) * .35;
      const reach = 30 + hash01(seed, slot + 10) * 30, travel = reach * (1 - Math.pow(1 - u, 2.6));
      const px = x + Math.cos(dir) * (r * .8 + travel), py = y + Math.sin(dir) * (r * .8 + travel) + 200 * t * t;
      const size = Math.min(7.5, r * (.42 + hash01(seed, slot + 20) * .22)) * (1 - u * .3), spin = dir + (hash01(seed, slot + 30) - .5) * 30 * t;
      const cx = px - Math.cos(spin) * size * .55, cy = py - Math.sin(spin) * size * .55;
      if (highlight) {
        const from = spin - SHARD_SPAN * .7, radius = size * .82;
        ctx.moveTo(cx + Math.cos(from) * radius, cy + Math.sin(from) * radius); ctx.arc(cx, cy, radius, from, spin + SHARD_SPAN * .55);
      } else {
        ctx.moveTo(cx + Math.cos(spin - SHARD_SPAN) * size, cy + Math.sin(spin - SHARD_SPAN) * size);
        ctx.arc(cx, cy, size, spin - SHARD_SPAN, spin + SHARD_SPAN);
        ctx.lineTo(cx + Math.cos(spin + SHARD_SPAN * .4) * size * .45, cy + Math.sin(spin + SHARD_SPAN * .4) * size * .45);
        ctx.lineTo(cx + Math.cos(spin - SHARD_SPAN * .5) * size * .5, cy + Math.sin(spin - SHARD_SPAN * .5) * size * .5);
        ctx.closePath();
      }
    }
  }
  function drawShards(ctx, x, y, r, type, impact, seed, age, quality) {
    const t = age - .03;
    if (!(t >= 0 && t < .27) || quality >= 2) return;
    const total = 4 + (seed % 3 + 3) % 3, count = quality >= 1 ? Math.ceil(total / 2) : total;
    const u = t / .27, sepal = OPEN[type].sepal, alpha = ctx.globalAlpha;
    ctx.globalAlpha = alpha * (u < .55 ? 1 : (1 - u) / .45); ctx.lineJoin = 'round';
    shardPass(ctx, x, y, r, impact, seed, u, t, total, count, quality, false);
    ctx.fillStyle = sepal[0]; ctx.fill(); ctx.strokeStyle = sepal[1]; ctx.lineWidth = .8; ctx.stroke();
    shardPass(ctx, x, y, r, impact, seed, u, t, total, count, quality, true);
    ctx.strokeStyle = sepal[2]; ctx.lineWidth = .9; ctx.stroke();
    ctx.globalAlpha = alpha;
  }
  // Each layer's opening for one type and radius, baked into a sheet of frames with its lead petal pointing up and
  // turned into place when drawn: one drawImage instead of up to twelve petals and their highlights. The outer layer
  // has 24 frames from .03 s, the inner layer 19 from .12 s. Each frame is painted the first time a bloom reaches it.
  // Regular buds only (r <= 16); a boss's single bloom goes petal by petal.
  // At most sixteen sheets are kept (a level's flowers need ten to sixteen, all baked ahead by prewarm). A full cache only frees a sheet no bloom has drawn for a few seconds; otherwise the
  // new bloom goes petal by petal, so boards that mix sizes (gems, geodes) never make sheets churn. Bosses are not
  // cached at all, so they never push a sheet out.
  const SHEET_COLS = 6, SHEET_SCALE = 2.25, SHEET_MAX = 16, SHEET_IDLE = 180;
  const sheets = new Map(), sheetOf = new WeakMap();
  let sheetClock = 0;
  const sheetDone = sheet => { for (let k = 1; k < sheet.frames; k++) if (!sheet.baked[k]) return false; return true; };
  function sheetFor(layer, type, r) {
    const form = OPEN[type], outer = layer === 'outer';
    if (!(r <= 16) || (!outer && form.inner.ring)) return null;
    const key = `${layer}:${type}:${r.toFixed(2)}`;
    let sheet = sheets.get(key);
    if (sheet) { sheet.used = sheetClock; return sheet; }
    if (sheets.size >= SHEET_MAX) {
      let idleKey = null, idleAt = Infinity;
      for (const [name, entry] of sheets) if (entry.used < idleAt) { idleAt = entry.used; idleKey = name; }
      if (sheetClock - idleAt < SHEET_IDLE) return null;
      sheets.delete(idleKey);
    }
    const half = outer ? (r * form.reach * 1.12 + r * .5) * 1.12 : (r * form.inner.reach * 1.12 + 2) * 1.12;
    const frames = outer ? 24 : 19, cell = Math.ceil(half * 2 * SHEET_SCALE);
    const surface = makeSurface(cell * SHEET_COLS, cell * Math.ceil(frames / SHEET_COLS)), g = surface && surface.getContext('2d');
    if (!g) return null;
    sheet = { surface, g, type, outer, cell, half: cell / SHEET_SCALE / 2, frames, from: outer ? .03 : .12, step: outer ? .5 / 23 : .02, baked: new Uint8Array(frames), used: sheetClock };
    sheets.set(key, sheet); sheetOf.set(surface, sheet);
    return sheet;
  }
  // The frame nearest this age, painted now if it never has been. Petals open in order from the lead (0, 1, -1, 2,
  // -2 ...): each grows from nothing and swings from its folded angle to its open one with a little overshoot, and an
  // outer petal catches the light as it arrives.
  function sheetFrame(sheet, sprite, age) {
    const k = clamp(Math.round((age - sheet.from) / sheet.step), 0, sheet.frames - 1);
    // Frame 0 is the layer before it starts to open: never drawn, so never painted.
    if (k === 0 || sheet.baked[k]) return k;
    sheet.baked[k] = 1; painted++; warmMark(sheet.surface);
    const g = sheet.g, cell = sheet.cell, h = sheet.half, form = OPEN[sheet.type], outer = sheet.outer, t = sheet.from + k * sheet.step;
    const n = outer ? form.count : form.inner.count, delay = outer ? .03 : .12, stagger = (outer ? .3 : .16) / n, span = outer ? .22 : .2;
    const twist = form.twist * (outer ? 1 : .6), wide = outer ? .5 : .55;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(k % SHEET_COLS * cell, Math.floor(k / SHEET_COLS) * cell, cell, cell);
    g.setTransform(SHEET_SCALE, 0, 0, SHEET_SCALE, (k % SHEET_COLS + .5) * cell, (Math.floor(k / SHEET_COLS) + .5) * cell);
    g.save(); g.beginPath(); g.rect(-h, -h, h * 2, h * 2); g.clip();
    g.imageSmoothingQuality = 'high';
    if (!outer) g.globalAlpha = form.inner.alpha;
    for (let i = 0; i < n; i++) {
      const d = foldIndex(i, 0, n), order = d > 0 ? d * 2 - 1 : -d * 2, p = (t - delay - order * stagger) / span;
      if (p <= 0) continue;
      const e = bloomBack(p, 1.7);
      g.save(); g.rotate(i * TAU / n - Math.sign(d) * twist * (1 - e)); g.scale(e * (wide + (1 - wide) * ease(p)), e); blit(g, sprite);
      if (outer && p < .45) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = .5 * (1 - p / .45) * (1 - p / .45); blit(g, sprite); }
      g.restore();
    }
    g.restore();
    return k;
  }
  function drawSheet(ctx, sheet, k, x, y, turn) {
    const cell = sheet.cell, h = sheet.half;
    setFrame(x, y, turn);
    ctx.setTransform(FRAME[0], FRAME[1], FRAME[2], FRAME[3], FRAME[4], FRAME[5]);
    ctx.drawImage(sheet.surface, k % SHEET_COLS * cell, Math.floor(k / SHEET_COLS) * cell, cell, cell, -h, -h, h * 2, h * 2);
  }
  // drawUnfurl(ctx, bud, age, {time, reducedMotion, quality}): one bloom, age seconds after bud.bloomAt.
  function drawUnfurl(ctx, bud, age, options) {
    if (!ctx || !bud) return;
    options = options || {};
    const type = FLOWERS[bud.type] ? bud.type : 'coral', r = Math.max(2, Number(bud.r) || 16);
    const x = Number(bud.x) || 0, y = Number(bud.y) || 0, variant = variantOf(bud);
    const time = Number.isFinite(options.time) ? options.time : (Number(bud.bloomAt) || 0) + (Number(age) || 0);
    age = Number(age);
    if (!(age < UNFURL)) { drawFlower(ctx, x, y, r, type, 1, time, variant); return; }
    if (!(age >= 0)) { drawFlower(ctx, x, y, r, type, 0, time, variant); return; }
    const still = Boolean(options.reducedMotion), quality = Number(options.quality) || 0;
    const impact = Number.isFinite(bud.impactAngle) ? bud.impactAngle : -Math.PI / 2, seed = seedOf(bud);
    const sprites = spritesFor(bud, type, r);
    ctx.save();
    // A boss gets no white frame: its hit is held long (hit-stop and slow motion), so its own bud cracks instead.
    const white = !still && age < FLASH && !bud.boss;
    if (!sprites.ready || !readBase(ctx)) {
      // No canvas to paint sprites into (node): the white frame, then the plain crossfade, with shards as paths.
      if (white) drawSilhouette(ctx, x, y, r, type, 1.08);
      else drawFlower(ctx, x, y, r, type, age / UNFURL, time, variant);
      ctx.restore();
      if (!still) { ctx.save(); drawShards(ctx, x, y, r, type, impact, seed, age, quality); ctx.restore(); }
      return;
    }
    const alpha = ctx.globalAlpha, op = ctx.globalCompositeOperation;
    if (white) {
      // The hit frame: the whole bud in white, a touch larger.
      setFrame(x, y, 0); stamp(ctx, sprites.white, 0, 0, 0, r / Math.max(4, Math.round(r)) * 1.08, r / Math.max(4, Math.round(r)) * 1.08);
      ctx.setTransform(BASE[0], BASE[1], BASE[2], BASE[3], BASE[4], BASE[5]);
      drawShards(ctx, x, y, r, type, impact, seed, age, quality);
      ctx.restore();
      return;
    }
    const form = OPEN[type], phase = variant * .81, rot = Math.sin(phase) * .25, twist = still ? 0 : form.twist;
    setFrame(x, y, 0); stamp(ctx, sprites.stem, 0, 0, 0, 1, 1);
    // Outer petals: each grows from nothing and swings from its folded angle to its open one, overshooting a little.
    const n = form.count, outer = sprites.outer, lead = leadPetal(impact, n, rot), shine = !still && quality < 1, sheet = still ? null : sprites.sheet;
    const k = sheet ? sheetFrame(sheet, outer, age) : 0;
    if (sheet) sheet.used = sheetClock;
    if (k > 0) drawSheet(ctx, sheet, k, x, y, rot + lead * TAU / n);
    setFrame(x, y, rot);
    for (let i = 0; i < n && !sheet; i++) {
      const d = foldIndex(i, lead, n), order = d > 0 ? d * 2 - 1 : -d * 2;
      const p = (age - .03 - order * .3 / n) / .22;
      if (p <= 0) continue;
      const e = bloomBack(p, 1.7), length = 1 + Math.sin(i * 7.3 + phase) * .045, angle = i * TAU / n - Math.sign(d) * twist * (1 - e);
      stamp(ctx, outer, 0, 0, angle, e * (.5 + .5 * ease(p)), e * length);
      // Each petal catches the light as it arrives.
      if (shine && p < .45) {
        ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha * .5 * (1 - p / .45) * (1 - p / .45);
        ctx.drawImage(outer.surface, outer.x, outer.y, outer.w, outer.h);
        ctx.globalCompositeOperation = op; ctx.globalAlpha = alpha;
      }
    }
    // The inner layer follows from .12 s in the same order, from its own petal nearest the hit: from a sheet, or petal
    // by petal for a boss. The sky's white ring, and every layer with animations off, opens as one rosette.
    const inner = form.inner, m = inner.count, p = (age - .12) / .2, innerSheet = still ? null : sprites.innerSheet;
    const first = inner.ring ? 0 : leadPetal(impact, m, rot + inner.offset * TAU / m);
    if (innerSheet) {
      const j = sheetFrame(innerSheet, sprites.innerPetal, age);
      innerSheet.used = sheetClock;
      if (j > 0) drawSheet(ctx, innerSheet, j, x, y, rot + (first + inner.offset) * TAU / m);
    } else if (!still && sprites.innerPetal) {
      setFrame(x, y, rot); ctx.globalAlpha = alpha * inner.alpha;
      for (let i = 0; i < m; i++) {
        const d = foldIndex(i, first, m), order = d > 0 ? d * 2 - 1 : -d * 2, q = (age - .12 - order * .16 / m) / .2;
        if (q <= 0) continue;
        const e = bloomBack(q, 1.7);
        stamp(ctx, sprites.innerPetal, 0, 0, (i + inner.offset) * TAU / m - Math.sign(d) * twist * .6 * (1 - e), e * (.55 + .45 * ease(q)), e);
      }
      ctx.globalAlpha = alpha;
    } else if (p > 0) {
      const e = bloomBack(p, 1.7);
      setFrame(x, y, rot); stamp(ctx, sprites.inner, 0, 0, -twist * .5 * (1 - e), e, e);
    }
    // The closed bud squashes along the hit and cracks, then pops like a bubble over the petals pushing out.
    const burst = (age - .065) / .06, budAlpha = burst <= 0 ? 1 : 1 - Math.pow(clamp(burst, 0, 1), 1.6);
    if (budAlpha > 0) {
      const squash = still ? 0 : Math.sin(Math.PI * clamp(age / .1, 0, 1)) * .15, swell = 1 + .2 * ease(burst);
      // BASE x translate(x, y) x rotate(impact) x scale(along, across) x rotate(-impact)
      const ci = Math.cos(impact), si = Math.sin(impact), sa = (1 - squash) * swell, sc = (1 + squash * .7) * swell;
      const a = ci * ci * sa + si * si * sc, b = ci * si * (sa - sc), d = si * si * sa + ci * ci * sc;
      setFrame(x, y, 0);
      ctx.setTransform(FRAME[0] * a + FRAME[2] * b, FRAME[1] * a + FRAME[3] * b, FRAME[0] * b + FRAME[2] * d, FRAME[1] * b + FRAME[3] * d, FRAME[4], FRAME[5]);
      ctx.globalAlpha = alpha * budAlpha;
      blit(ctx, sprites.closed);
      if (!still) drawCracks(ctx, r, type, impact, seed, ease((age - FLASH * .5) / .035));
      ctx.globalAlpha = alpha;
    }
    // The heart pops last.
    const pop = still ? (age >= .2 ? 1 : 0) : heartPop(age);
    if (pop > 0) { setFrame(x, y, rot); stamp(ctx, sprites.heart, 0, 0, 0, pop, pop); }
    if (!still) { ctx.setTransform(BASE[0], BASE[1], BASE[2], BASE[3], BASE[4], BASE[5]); drawShards(ctx, x, y, r, type, impact, seed, age, quality); }
    // The last few frames melt into the resting sprite, so the hand-off at .55 s has no jump.
    if (age > UNFURL - .05) {
      ctx.setTransform(BASE[0], BASE[1], BASE[2], BASE[3], BASE[4], BASE[5]);
      ctx.globalAlpha = alpha * clamp((age - (UNFURL - .05)) / .05, 0, 1);
      drawFlower(ctx, x, y, r, type, 1, time, variant);
    }
    ctx.restore();
  }
  // Which fresh blooms get the full unfurl this frame: those closest to done, up to the budget. The rest crossfade.
  function pickUnfurls(buds, time, options) {
    sheetClock++; // once per drawn frame: how recently each sheet was used
    unfurlPick.clear();
    if (options.reducedMotion) return unfurlPick;
    const limit = (Number(options.quality) || 0) >= 2 ? UNFURL_LOW : UNFURL_MAX;
    for (const bud of buds) {
      if (!bud || !bud.bloomed || bud.gift || bud.puff || typeof bud.bloomAt !== 'number') continue;
      const age = time - bud.bloomAt;
      if (age >= 0 && age < UNFURL) unfurlPool.push(bud);
    }
    if (unfurlPool.length > limit) unfurlPool.sort((a, b) => a.bloomAt - b.bloomAt);
    for (let i = 0; i < unfurlPool.length && i < limit; i++) unfurlPick.add(unfurlPool[i]);
    unfurlPool.length = 0;
    return unfurlPick;
  }
  // The one group that will reach the danger line soonest, if it gets there within .8 s.
  function findTremble(state) {
    trembleKey = null; trembleTime = 1;
    const line = Number(state.dangerY);
    if (state.mode !== 'rush' || state.scripted || !(line > 0) || state.lullaby > 0 || state.status === 'won' || state.status === 'lost') return;
    const speed = Number(state.descentSpeed) || 0;
    let best = .8;
    for (const bud of Array.isArray(state.buds) ? state.buds : []) {
      if (!bud || bud.bloomed || bud.gift || bud.puff || bud.inert || bud.hidden || bud.ghost || !Number.isFinite(bud.y)) continue;
      const t = (line - (bud.y + (Number(bud.r) || 11))) / Math.max(1, speed * (Number(bud.fall) || 1));
      if (t < best) { best = t; trembleKey = bud.group == null ? bud : bud.group; trembleTime = t; }
    }
  }
  function trembles(bud) { return trembleKey !== null && !bud.bloomed && !bud.gift && !bud.puff && (bud.group == null ? bud : bud.group) === trembleKey; }
  // The per-bud pass's tumble-in and tremble (below, in draw), for a foe drawn in a pass of its own (the glowworm):
  // how far to move it and how faint to draw it. Animations off: in place and solid.
  function budShift(bud, time, still) {
    const out = { dx: 0, dy: 0, alpha: 1 };
    if (still) return out;
    if (typeof bud.enterAt === 'number') {
      const span = Number(bud.enterDur) > 0 ? Number(bud.enterDur) : .4;
      if (!(typeof bud.spawnAt === 'number' && bud.spawnAt > bud.enterAt + span)) {
        const k = (time - bud.enterAt) / span;
        if (k < 0) out.alpha = .25;
        else if (k < 1) {
          out.dy = -(Number.isFinite(bud.enterDrop) ? bud.enterDrop : 48) * (1 - (bud.enterBounce ? easeBounce(k) : bloomBack(k, 1.4)));
          out.alpha = Math.min(1, .25 + k * 3);
        }
      }
    }
    if (trembles(bud)) out.dx = Math.sin(time * 22 * TAU + (flowerVariants.get(bud) || 0) * 2.1) * 1.5 * (.45 + .55 * clamp((.8 - trembleTime) / .35, 0, 1));
    return out;
  }
  // The finale sweep: each bloomed flower flares with gold light and a white glint as feel's wave passes it. The glows
  // are added in one 'lighter' pass; the glints, which grow and shrink as they twinkle, are one path and one fill.
  // A flower that has sunk out of sight past the danger line gets no flare (its light would hang on the soil); a spent
  // flower the light brings back gets its full flare as it returns.
  function drawFlares(ctx, buds, time, options, line = Infinity) {
    if (options.reducedMotion) return;
    const glints = !((Number(options.quality) || 0) >= 1);
    let started = false, glow = null, alpha = 1, op = 'source-over', shine = 0;
    for (const bud of buds) {
      if (!bud || typeof bud.flareAt !== 'number') continue;
      const age = time - bud.flareAt;
      // A flower's flare lasts .35 s and its ring .5 s.
      if (!(age >= 0 && age < .5)) continue;
      if (!started) { started = true; ctx.save(); alpha = ctx.globalAlpha; op = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter'; glow = goldSprite(); }
      if (age >= .35) continue;
      const seen = sinkAlpha(bud, time, line, false, true);
      if (!(seen > 0)) continue;
      const q = age / .35, r = Number(bud.r) || 13, x = Number(bud.x) || 0, y = Number(bud.y) || 0, radius = r * (2.6 + q * .9);
      ctx.globalAlpha = alpha * (1 - q) * seen;
      if (glow) dab(ctx, glow, x, y, radius / 40);
      else circle(ctx, x, y, radius * .55, 'rgba(255,236,170,.6)');
      if (glints && q < 2 / 3) shine++;
    }
    if (!started) return;
    ctx.globalCompositeOperation = op;
    // A thin gold ring opens around each flower as the light reaches it.
    ctx.strokeStyle = '#ffe08a';
    for (const bud of buds) {
      if (!bud || typeof bud.flareAt !== 'number') continue;
      const q = (time - bud.flareAt) / .5, seen = q >= 0 && q < 1 ? sinkAlpha(bud, time, line, false, true) : 0;
      if (!(seen > 0)) continue;
      const r = Number(bud.r) || 13;
      ctx.globalAlpha = alpha * (1 - q) * .9 * seen; ctx.lineWidth = 2.6 * (1 - q) + .6;
      ctx.beginPath(); ctx.arc(Number(bud.x) || 0, Number(bud.y) || 0, r * (1.2 + ease(q) * 1.6), 0, TAU); ctx.stroke();
    }
    ctx.globalAlpha = alpha;
    if (shine) {
      // The glint catches the upper right petal.
      ctx.beginPath();
      for (const bud of buds) {
        if (!bud || typeof bud.flareAt !== 'number') continue;
        const q = (time - bud.flareAt) / .35, r = Number(bud.r) || 13;
        if (!(q >= 0 && q < 2 / 3) || !(sinkAlpha(bud, time, line, false, true) > 0)) continue;
        const twinkle = Math.sin(Math.PI * q * 1.5);
        if (twinkle > .02) starPath(ctx, (Number(bud.x) || 0) + r * .42, (Number(bud.y) || 0) - r * .46, r * .95 * twinkle, q * .9);
      }
      ctx.fillStyle = '#ffffff'; ctx.fill();
    }
    ctx.restore();
  }
  function budById(buds, id) {
    for (let i = 0; i < buds.length; i++) if (buds[i] && buds[i].id === id) return buds[i];
    return null;
  }
  // Chains you can see: each queued bloom that knows its source draws how the bloom travels to it. Links are gathered
  // first (up to the budget) and then drawn kind by kind, so each stroke style is one call for all links of a kind;
  // every lit head is then added in one pass.
  const LINK_ITEM = [], LINK_TARGET = [], LINK_SLOT = [], HEADS = [], RINGS = [];
  const KIND_PUFF = 1, KIND_BOSS = 2, KIND_SUN = 4, KIND_RELAY = 8, KIND_COLOR = 16;
  const kindOf = item => item.via === 'color' ? KIND_COLOR : item.via === 'puff' ? KIND_PUFF : item.via === 'boss' ? KIND_BOSS : item.via === 'sun' ? KIND_SUN : KIND_RELAY;
  const LINK_COLORS = Object.keys(FLOWERS);
  // Where link i stands: its ends (L.fx, L.fy, L.tx, L.ty) and its eased progress k from item.at to item.when.
  const L = { fx: 0, fy: 0, tx: 0, ty: 0, k: 0, n: 0 };
  function linkAt(i, time) {
    const item = LINK_ITEM[i], target = LINK_TARGET[i];
    const at = Number.isFinite(item.at) ? item.at : time, when = Number.isFinite(item.when) ? item.when : time;
    L.fx = item.from.x; L.fy = item.from.y; L.tx = target.x; L.ty = target.y; L.n = LINK_SLOT[i];
    L.k = when > at ? clamp((time - at) / (when - at), 0, 1) : 1;
    return L;
  }
  // A relay arc bends 40 px off the straight line, always to the upper side.
  function relayBend(l) {
    const dx = l.tx - l.fx, dy = l.ty - l.fy, dist = Math.hypot(dx, dy) || 1, nx = dy / dist, ny = -dx / dist, flip = ny > 0 ? -1 : 1;
    PT.x = (l.fx + l.tx) / 2 + nx * 40 * flip; PT.y = (l.fy + l.ty) / 2 + ny * 40 * flip;
    return PT;
  }
  function beadPath(ctx, x, y, radius) { ctx.moveTo(x + radius, y); ctx.arc(x, y, radius, 0, TAU); }
  function drawChainLinks(ctx, state, time, options) {
    if (!ctx || !state) return;
    options = options || {};
    const pending = state.pending, quality = Number(options.quality) || 0;
    if (!Array.isArray(pending) || !pending.length || quality >= 2) return;
    const buds = Array.isArray(state.buds) ? state.buds : [], limit = quality >= 1 ? 12 : 24, still = Boolean(options.reducedMotion);
    time = Number(time) || 0;
    let count = 0, kinds = 0;
    for (let n = 0; n < pending.length && count < limit; n++) {
      const item = pending[n], from = item && item.from;
      if (!from || !Number.isFinite(from.x) || !Number.isFinite(from.y)) continue;
      const target = budById(buds, item.id);
      if (!target || target.bloomed || !Number.isFinite(target.x) || !Number.isFinite(target.y)) continue;
      LINK_ITEM[count] = item; LINK_TARGET[count] = target; LINK_SLOT[count] = n; count++;
      kinds |= kindOf(item);
    }
    if (!count) return;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (still) {
      // Animations off: a faint dotted thread for as long as each bloom is on its way.
      ctx.setLineDash(LINK_DOTS); ctx.globalAlpha = .4; ctx.strokeStyle = '#fff6d8'; ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let i = 0; i < count; i++) { ctx.moveTo(LINK_ITEM[i].from.x, LINK_ITEM[i].from.y); ctx.lineTo(LINK_TARGET[i].x, LINK_TARGET[i].y); }
      ctx.stroke();
    } else {
      HEADS.length = 0;
      if (kinds & KIND_BOSS) {
        // A stream of gold pours from the big bloom toward each flower: a soft band with bright dashes flowing outward.
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (kindOf(LINK_ITEM[i]) !== KIND_BOSS) continue;
          const l = linkAt(i, time), e = ease(l.k), hx = l.fx + (l.tx - l.fx) * e, hy = l.fy + (l.ty - l.fy) * e;
          ctx.moveTo(l.fx, l.fy); ctx.lineTo(hx, hy); HEADS.push(hx, hy, 12, .85, l.n);
        }
        ctx.globalAlpha = .3; ctx.strokeStyle = '#ffcf4a'; ctx.lineWidth = 6; ctx.stroke();
        ctx.setLineDash(STREAM_WIDE); ctx.lineDashOffset = -time * 110; ctx.globalAlpha = .9; ctx.strokeStyle = '#ffc531'; ctx.lineWidth = 2.6; ctx.stroke();
        ctx.setLineDash(STREAM_FINE); ctx.lineDashOffset = -time * 170; ctx.globalAlpha = 1; ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 1.5; ctx.stroke();
        ctx.setLineDash(NO_DASH); ctx.lineDashOffset = 0;
      }
      if (kinds & KIND_SUN) {
        // A straight ray of sunlight with a bright head, its tail catching up.
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (kindOf(LINK_ITEM[i]) !== KIND_SUN) continue;
          const l = linkAt(i, time), e = ease(l.k), tail = Math.max(0, e - .5), dx = l.tx - l.fx, dy = l.ty - l.fy;
          ctx.moveTo(l.fx + dx * tail, l.fy + dy * tail); ctx.lineTo(l.fx + dx * e, l.fy + dy * e); HEADS.push(l.fx + dx * e, l.fy + dy * e, 12, 1, l.n);
        }
        ctx.globalAlpha = .4; ctx.strokeStyle = '#ffc93a'; ctx.lineWidth = 5; ctx.stroke();
        ctx.globalAlpha = 1; ctx.strokeStyle = '#ffe680'; ctx.lineWidth = 2.2; ctx.stroke();
        ctx.strokeStyle = '#fffdf0'; ctx.lineWidth = 1; ctx.stroke();
      }
      if (kinds & KIND_RELAY) {
        // A relay: a gold spark hops along an arc to the next flower in its cluster, three dots trailing it.
        ctx.beginPath();
        for (let i = 0; i < count; i++) {
          if (kindOf(LINK_ITEM[i]) !== KIND_RELAY) continue;
          const l = linkAt(i, time), bend = relayBend(l), cx = bend.x, cy = bend.y, e = smooth(l.k);
          for (let s = 0; s <= 10; s++) {
            const p = quadAt(Math.max(0, e - .45) + Math.min(e, .45) * s / 10, l.fx, l.fy, cx, cy, l.tx, l.ty);
            if (s) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
          }
          const head = quadAt(e, l.fx, l.fy, cx, cy, l.tx, l.ty);
          HEADS.push(head.x, head.y, 11, 1, l.n);
        }
        ctx.globalAlpha = .4; ctx.strokeStyle = '#ffc93a'; ctx.lineWidth = 3.4; ctx.stroke();
        ctx.globalAlpha = .9; ctx.strokeStyle = '#fff3b8'; ctx.lineWidth = 1.3; ctx.stroke();
        ctx.fillStyle = '#ffd24a'; ctx.strokeStyle = '#fff8d8'; ctx.lineWidth = .6;
        for (let j = 3; j >= 1; j--) {
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
            if (kindOf(LINK_ITEM[i]) !== KIND_RELAY) continue;
            const l = linkAt(i, time), bend = relayBend(l), p = quadAt(Math.max(0, smooth(l.k) - j * .09), l.fx, l.fy, bend.x, bend.y, l.tx, l.ty);
            beadPath(ctx, p.x, p.y, 2.7 - j * .45);
          }
          ctx.globalAlpha = 1 - j * .2; ctx.fill(); ctx.stroke();
        }
      }
      if (kinds & KIND_COLOR) {
        // A colour link: a spark in the flower's own colour leaps straight to the touching bud, a white core inside it,
        // one stroke per colour for all links of that colour.
        for (const color of LINK_COLORS) {
          let any = false;
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
            const item = LINK_ITEM[i];
            if (kindOf(item) !== KIND_COLOR || (item.color || LINK_TARGET[i].type) !== color) continue;
            const l = linkAt(i, time), e = ease(l.k), tail = Math.max(0, e - .65), dx = l.tx - l.fx, dy = l.ty - l.fy;
            ctx.moveTo(l.fx + dx * tail, l.fy + dy * tail); ctx.lineTo(l.fx + dx * e, l.fy + dy * e);
            HEADS.push(l.fx + dx * e, l.fy + dy * e, 13, 1, l.n); any = true;
          }
          if (!any) continue;
          const tone = FLOWERS[color];
          ctx.globalAlpha = .55; ctx.strokeStyle = tone.base; ctx.lineWidth = 7; ctx.stroke();
          ctx.globalAlpha = 1; ctx.strokeStyle = tone.light; ctx.lineWidth = 3.2; ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3; ctx.stroke();
        }
      }
      if (kinds & KIND_PUFF) {
        // One cloud of spores swells from each puffcap out to its reach, and a spore drifts to each flower it touches.
        // The cloud ends exactly at the puff's reach (PUFF_REACH in rush.js), so it shows which flowers it catches.
        RINGS.length = 0;
        const reach = Number(root.BloomRush && root.BloomRush.PUFF_REACH) || SPORE_REACH;
        for (let i = 0; i < count; i++) {
          if (kindOf(LINK_ITEM[i]) !== KIND_PUFF) continue;
          const l = linkAt(i, time), at = Number.isFinite(LINK_ITEM[i].at) ? LINK_ITEM[i].at : time;
          let seen = false;
          for (let r = 0; r < RINGS.length && !seen; r += 3) seen = RINGS[r] === l.fx && RINGS[r + 1] === l.fy && RINGS[r + 2] === at;
          if (seen) continue;
          RINGS.push(l.fx, l.fy, at);
          const u = clamp((time - at) / .4, 0, 1), radius = 8 + ease(u) * (reach - 8), fade = 1 - u * u;
          if (!(fade > .004)) continue;
          ctx.beginPath(); ctx.arc(l.fx, l.fy, radius, 0, TAU);
          ctx.globalAlpha = .28 * fade; ctx.lineWidth = 9; ctx.strokeStyle = '#fff3d6'; ctx.stroke();
          ctx.setLineDash(SPORE_RING); ctx.lineDashOffset = -time * 14;
          ctx.globalAlpha = .55 * fade; ctx.lineWidth = 4.2; ctx.strokeStyle = '#a77b52'; ctx.stroke();
          ctx.globalAlpha = .95 * fade; ctx.lineWidth = 2.8; ctx.strokeStyle = '#fff6e2'; ctx.stroke();
          ctx.setLineDash(NO_DASH); ctx.lineDashOffset = 0;
        }
        ctx.fillStyle = '#fff6e4'; ctx.strokeStyle = '#9c7149';
        for (let j = 3; j >= 0; j--) {
          ctx.beginPath();
          for (let i = 0; i < count; i++) {
            if (kindOf(LINK_ITEM[i]) !== KIND_PUFF) continue;
            const l = linkAt(i, time), dx = l.tx - l.fx, dy = l.ty - l.fy, dist = Math.hypot(dx, dy) || 1;
            const e = ease(l.k), wob = Math.sin(l.k * Math.PI * 3 + l.n) * 4 * (1 - l.k) * (1 - j * .2), s = Math.max(0, e - j * .08);
            beadPath(ctx, l.fx + dx * s - dy / dist * wob, l.fy + dy * s + dx / dist * wob, j ? 2.2 - j * .4 : 3.1);
          }
          ctx.globalAlpha = j ? .7 - j * .17 : 1; ctx.lineWidth = j ? .7 : 1; ctx.fill(); ctx.stroke();
        }
      }
      if (HEADS.length) {
        // Every head glows in one additive pass, each pulsing a little.
        const head = headSprite();
        ctx.globalCompositeOperation = 'lighter';
        for (let h = 0; h < HEADS.length; h += 5) {
          const x = HEADS[h], y = HEADS[h + 1], radius = HEADS[h + 2] * (1 + .12 * Math.sin(time * 31 + HEADS[h + 4] * 1.7));
          ctx.globalAlpha = HEADS[h + 3];
          if (head) dab(ctx, head, x, y, radius / 40);
          else circle(ctx, x, y, radius * .55, 'rgba(255,236,170,.6)');
        }
      }
    }
    ctx.restore();
    LINK_ITEM.length = 0; LINK_TARGET.length = 0; LINK_SLOT.length = 0;
  }
  function drawBumper(ctx, bumper, selected, time, colors, reducedMotion) {
    const x = Number(bumper.x) || 0, y = Number(bumper.y) || 0;
    const length = Number(bumper.length) || 62;
    let a = Number(bumper.angle) || 0;
    if (!reducedMotion && typeof bumper.fromAngle === 'number' && typeof bumper.rotateAt === 'number') {
      const progress = ease((time - bumper.rotateAt) / .19);
      let delta = a - bumper.fromAngle;
      if (delta < -Math.PI) delta += TAU;
      if (delta > Math.PI) delta -= TAU;
      a = bumper.fromAngle + delta * progress;
    }
    ctx.save(); ctx.translate(x, y);
    const half = length / 2 + 4.5;
    // A soft cream halo sits behind the petal so it reads on every scene, light or dark; while it can be turned it
    // breathes slowly, which is the cue that it is something to tap.
    const breathe = selected && !reducedMotion ? .5 + Math.sin(time * 2.6) * .5 : .5;
    const halo = ctx.createRadialGradient(0, 0, 4, 0, 0, half + 12);
    halo.addColorStop(0, `rgba(255,250,232,${.42 + breathe * .2})`); halo.addColorStop(.62, `rgba(255,248,226,${.18 + breathe * .12})`); halo.addColorStop(1, 'rgba(255,248,226,0)');
    ctx.fillStyle = halo; ctx.beginPath(); ctx.arc(0, 0, half + 12, 0, TAU); ctx.fill();
    if (selected) {
      // The turn ring: cream dashes over a darker shadow, and an arrow showing which way it swings.
      ctx.save(); ctx.lineCap = 'round'; ctx.setLineDash([4, 5]);
      ctx.beginPath(); ctx.arc(0, .8, length * .62, 0, TAU); ctx.strokeStyle = 'rgba(16,52,44,.38)'; ctx.lineWidth = 3.2; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, length * .62, 0, TAU); ctx.strokeStyle = 'rgba(255,250,236,.95)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      ctx.rotate(a - .55);
      const r = length * .62;
      ctx.beginPath(); ctx.moveTo(r - 5, -6); ctx.lineTo(r, 0); ctx.lineTo(r + 5, -6);
      ctx.strokeStyle = 'rgba(16,52,44,.5)'; ctx.lineWidth = 4.2; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 2.2; ctx.stroke(); ctx.restore();
    }
    ctx.rotate(a);
    const jade = ctx.createLinearGradient(-half * .3, -9, half * .25, 9);
    jade.addColorStop(0, '#e2fff3'); jade.addColorStop(.24, '#8ef0cd'); jade.addColorStop(.52, '#2fcc9f'); jade.addColorStop(1, '#0f8c72');
    // Two leaf lobes retain the same paddle span while giving it a made object identity. The drawn leaf is a little
    // fuller than its bounce line, the way a sticker is; the bounce itself is unchanged.
    const lobes = () => {
      ctx.beginPath(); ctx.moveTo(-half, 0);
      ctx.bezierCurveTo(-half * .8, -8.2, -half * .23, -10.6, 0, -6.9);
      ctx.bezierCurveTo(half * .31, -9.7, half * .84, -7.4, half, 0);
      ctx.bezierCurveTo(half * .7, 8.3, half * .25, 9.5, 0, 6.9);
      ctx.bezierCurveTo(-half * .32, 9.8, -half * .87, 7.8, -half, 0); ctx.closePath();
    };
    // A cream sticker edge with a soft contact shadow lifts it off the scene.
    lobes(); ctx.shadowColor = 'rgba(14,44,36,.5)'; ctx.shadowBlur = 8; ctx.shadowOffsetY = 3;
    ctx.lineJoin = 'round'; ctx.strokeStyle = '#fffaf0'; ctx.lineWidth = 5.4; ctx.stroke(); ctx.shadowColor = 'transparent';
    lobes(); ctx.fillStyle = jade; ctx.fill();
    ctx.strokeStyle = '#0d6a5c'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-half + 3, -1);
    ctx.bezierCurveTo(-half * .62, -6.6, -half * .27, -8.1, -9, -5.8);
    ctx.moveTo(9, -5.8); ctx.bezierCurveTo(half * .37, -7.6, half * .74, -6.1, half - 3, -.9);
    ctx.strokeStyle = 'rgba(239,255,241,.9)'; ctx.lineWidth = 1.2; ctx.stroke();
    // Incised veins angle toward each leaf tip from a fine brass central rib.
    for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
      const p = side * (10 + i * (half - 17) / 4);
      const height = (1 - Math.abs(p) / half) * 7 + .5;
      ctx.beginPath(); ctx.moveTo(p, -.4); ctx.quadraticCurveTo(p + side * 3, -height * .62, p + side * 6, -height);
      ctx.moveTo(p, .6); ctx.quadraticCurveTo(p + side * 3, height * .65, p + side * 6, height);
      ctx.strokeStyle = 'rgba(4,122,105,.48)'; ctx.lineWidth = .6; ctx.stroke();
    }
    const brass = ctx.createLinearGradient(0, -2, 0, 2);
    brass.addColorStop(0, '#ffedbb'); brass.addColorStop(.4, '#e6bd67'); brass.addColorStop(1, '#ac813d');
    roundRect(ctx, -half + 2, -1, (half - 2) * 2, 2, 1); ctx.fillStyle = brass; ctx.fill();
    circle(ctx, 0, 0, 7.8, '#ba8f49', '#f7dfa0', .8);
    circle(ctx, -.25, -.3, 6.1, '#f0d28c', '#a78449', .7);
    circle(ctx, 0, 0, 3.8, '#3eb392', '#f7e5b4', .75);
    ctx.beginPath(); ctx.moveTo(-1.7, .2); ctx.quadraticCurveTo(-.1, -2.1, 1.6, -.5); ctx.quadraticCurveTo(.7, 1.7, -1.7, .2);
    ctx.strokeStyle = '#eeffce'; ctx.lineWidth = .65; ctx.stroke();
    ctx.restore();
  }

  // Feel: the finale camera, the pod's slingshot pose, comet seeds and the danger drama. Glows and veils are
  // sprites made once at 3x (OffscreenCanvas, else a page canvas); in Node there is no surface and plain shapes
  // stand in. draw() sets interpolation between resolved physics positions and the quality tier.
  let frameAhead = 0, frameAlpha = null, feelQuality = 0, feelOpts = null, aimSince = null, lockTarget = null, lockSince = 0;
  const seedOffset = { x: 0, y: 0 };
  function projectileOffset(ball) {
    seedOffset.x = seedOffset.y = 0;
    if (frameAlpha !== null) {
      // The trail ends at the previous fixed-step position. Interpolate only the already-resolved motion,
      // never into a future collision. Tunnels clear the trail, so nothing slides across the portal gap.
      const trail = ball.trail, previous = Array.isArray(trail) && trail[trail.length - 1];
      if (previous && !previous.move && Number.isFinite(previous.x) && Number.isFinite(previous.y)) {
        seedOffset.x = (previous.x - ball.x) * (1 - frameAlpha);
        seedOffset.y = (previous.y - ball.y) * (1 - frameAlpha);
      }
    } else if (frameAhead) {
      seedOffset.x = (Number(ball.vx) || 0) * frameAhead; seedOffset.y = (Number(ball.vy) || 0) * frameAhead;
    }
    return seedOffset;
  }
  const feelSprites = new Map();
  const easeBack = k => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(k - 1, 3) + c1 * Math.pow(k - 1, 2); };
  // Squash, lean and ring timings follow the real clock, so the tutorial's slow motion never makes them sluggish.
  const feelClock = time => feelOpts && Number.isFinite(feelOpts.realTime) ? feelOpts.realTime : Number(time) || 0;
  function feelSurface(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return warmMark(new OffscreenCanvas(w, h));
    if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
      const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; return warmMark(canvas);
    }
    return null;
  }
  // A soft round glow, cached per key: `stops` run from the center (0) to clear at the rim (1).
  function feelGlow(key, radius, stops) {
    if (feelSprites.has(key)) return feelSprites.get(key);
    const px = Math.ceil(radius * 6) + 2, canvas = feelSurface(px, px);
    let sprite = null;
    if (canvas) {
      const g = canvas.getContext('2d'), c = px / 2, fill = g.createRadialGradient(c, c, 0, c, c, radius * 3);
      for (const [at, color] of stops) fill.addColorStop(at, color);
      g.fillStyle = fill; g.fillRect(0, 0, px, px); painted++;
      sprite = { canvas, size: px / 3 };
    }
    feelSprites.set(key, sprite);
    return sprite;
  }
  function drawGlowSprite(ctx, sprite, x, y, scale) {
    const size = sprite.size * (scale || 1);
    ctx.drawImage(sprite.canvas, x - size / 2, y - size / 2, size, size);
  }
  // A gradient strip (vertical unless `across`), stretched to any size when drawn: streaks, edge light, the danger band.
  function feelStrip(key, across, stops) {
    if (feelSprites.has(key)) return feelSprites.get(key);
    const w = across ? 96 : 4, h = across ? 4 : 96, canvas = feelSurface(w, h);
    let sprite = null;
    if (canvas) {
      const g = canvas.getContext('2d'), fill = across ? g.createLinearGradient(0, 0, w, 0) : g.createLinearGradient(0, 0, 0, h);
      for (const [at, color] of stops) fill.addColorStop(at, color);
      g.fillStyle = fill; g.fillRect(0, 0, w, h); painted++;
      sprite = canvas;
    }
    feelSprites.set(key, sprite);
    return sprite;
  }
  // A full-board vignette in one color: clear in the middle, deepening toward the edges and corners.
  function veilSprite(rgb) {
    const key = 'veil|' + rgb;
    let sprite = feelSprites.get(key);
    if (sprite === undefined) {
      const canvas = feelSurface(420, 560);
      sprite = null;
      if (canvas) {
        const g = canvas.getContext('2d');
        g.scale(1, 560 / 420);
        const fill = g.createRadialGradient(210, 210, 60, 210, 210, 300);
        fill.addColorStop(0, `rgba(${rgb},0)`); fill.addColorStop(.4, `rgba(${rgb},.08)`); fill.addColorStop(.62, `rgba(${rgb},.5)`);
        fill.addColorStop(.85, `rgba(${rgb},.9)`); fill.addColorStop(1, `rgba(${rgb},1)`);
        g.fillStyle = fill; g.fillRect(0, 0, 420, 420); painted++;
        sprite = canvas;
      }
      feelSprites.set(key, sprite);
    }
    return sprite;
  }
  const VEILS = ['38,18,64', '232,36,84', '236,40,80', '120,240,200'];
  let boardLight = null, boardLightMask = null;
  function drawBoardLight(ctx, options, paint, composite) {
    if (options.backdrop !== false) { paint(ctx); return; }
    // Fullscreen scenery continues beyond the physics canvas. Only its background light fades here;
    // flowers, seeds, targets and other game objects keep their full opacity at the board edges.
    if (!boardLight) boardLight = feelSurface(420, 560);
    if (!boardLightMask) {
      boardLightMask = feelSurface(420, 560);
      if (boardLightMask) {
        const m = boardLightMask.getContext('2d'), fade = (w, h) => {
          const g = m.createLinearGradient(0, 0, w, h), span = w || h;
          g.addColorStop(0, 'transparent'); g.addColorStop(8 / span, 'transparent');
          g.addColorStop(64 / span, '#fff'); g.addColorStop(1 - 64 / span, '#fff');
          g.addColorStop(1 - 8 / span, 'transparent'); g.addColorStop(1, 'transparent');
          return g;
        };
        m.fillStyle = fade(420, 0); m.fillRect(0, 0, 420, 560);
        m.globalCompositeOperation = 'destination-in'; m.fillStyle = fade(0, 560); m.fillRect(0, 0, 420, 560);
      }
    }
    if (!boardLight || !boardLightMask) { paint(ctx); return; }
    const light = boardLight.getContext('2d');
    light.clearRect(0, 0, 420, 560); light.save(); paint(light); light.restore();
    light.save(); light.globalCompositeOperation = 'destination-in'; light.drawImage(boardLightMask, 0, 0); light.restore();
    ctx.save(); if (composite) ctx.globalCompositeOperation = composite;
    ctx.drawImage(boardLight, 0, 0, 420, 560); ctx.restore();
  }
  function feelVeil(ctx, rgb, alpha) {
    if (!(alpha > .002)) return;
    const sprite = veilSprite(rgb);
    ctx.save(); ctx.globalAlpha = clamp(alpha, 0, 1);
    if (sprite) ctx.drawImage(sprite, 0, 0, 420, 560);
    else { ctx.globalAlpha *= .35; ctx.fillStyle = `rgb(${rgb})`; ctx.fillRect(0, 0, 420, 560); }
    ctx.restore();
  }
  // One tapered ribbon through a seed's trail into its head: full width at the seed, a point at the tail.
  function trailX(trail, start, n, hx, i) { return i < n ? trail[start + i].x : hx; }
  function trailY(trail, start, n, hy, i) { return i < n ? trail[start + i].y : hy; }
  function cometEdge(ctx, trail, start, n, hx, hy, i, width, sign) {
    const x = trailX(trail, start, n, hx, i), y = trailY(trail, start, n, hy, i);
    const a = Math.max(0, i - 1), b = Math.min(n, i + 1);
    let dx = trailX(trail, start, n, hx, b) - trailX(trail, start, n, hx, a), dy = trailY(trail, start, n, hy, b) - trailY(trail, start, n, hy, a);
    const length = Math.hypot(dx, dy) || 1, w = width * i / n * sign;
    dx /= length; dy /= length;
    ctx.lineTo(x - dy * w, y + dx * w);
  }
  function cometTrail(ctx, trail, hx, hy, width, color, alpha) {
    if (!Array.isArray(trail) || trail.length < 2) return;
    let start = 0;
    for (let i = trail.length - 1; i > 0; i--) if (trail[i].move) { start = i; break; }
    const n = trail.length - start;
    if (n < 2 || !Number.isFinite(trail[start].x)) return;
    ctx.beginPath(); ctx.moveTo(trail[start].x, trail[start].y);
    for (let i = 1; i <= n; i++) cometEdge(ctx, trail, start, n, hx, hy, i, width, 1);
    for (let i = n; i >= 1; i--) cometEdge(ctx, trail, start, n, hx, hy, i, width, -1);
    ctx.closePath();
    ctx.globalAlpha = alpha; ctx.fillStyle = color; ctx.fill(); ctx.globalAlpha = 1;
  }
  // The pod pulls back and leans toward the aim like a slingshot, and kicks back along the shot when it fires.
  // podPose returns how far the seed sits drawn back in the pod, against the aim, like a stretched band.
  const podPull = { x: 0, y: 0 };
  function podPose(ctx, state, time, x, y) {
    const aim = state.aim, live = state.status !== 'won' && state.status !== 'lost', now = feelClock(time);
    let hold = 0, lean = 0, rx = 0, ry = 0;
    podPull.x = podPull.y = 0;
    if (live && Array.isArray(aim) && aim.length > 1 && aim[0] && aim[1] && Number.isFinite(aim[1].x) && Number.isFinite(aim[0].x)) {
      if (aimSince === null || now < aimSince) aimSince = now;
      hold = ease((now - aimSince) / .15);
      const dx = aim[1].x - aim[0].x, dy = aim[1].y - aim[0].y, length = Math.hypot(dx, dy) || 1;
      const off = Math.atan2(dy, dx) + Math.PI / 2;
      lean = clamp(off / 1.2, -1, 1) * .18 * hold;
      podPull.x = -dx / length * 4 * hold; podPull.y = -dy / length * 4 * hold;
    } else aimSince = null;
    if (Number.isFinite(state.recoilAt)) {
      const t = (time - state.recoilAt) / .18;
      if (t >= 0 && t < 1) {
        const push = 5 * (1 - easeBack(t)), a = Number.isFinite(state.recoilAngle) ? state.recoilAngle : -Math.PI / 2;
        rx = -Math.cos(a) * push; ry = -Math.sin(a) * push;
      }
    }
    if (!hold && !rx && !ry) return podPull;
    ctx.translate(x + rx, y + 19 + ry); ctx.rotate(lean); ctx.scale(1 + .06 * hold, 1 - .1 * hold); ctx.translate(-x, -y - 19);
    return podPull;
  }
  function heartPath(ctx, px, y) {
    ctx.beginPath(); ctx.moveTo(px, y + 30);
    ctx.bezierCurveTo(px - 7, y + 26, px - 3, y + 21, px, y + 25);
    ctx.bezierCurveTo(px + 3, y + 21, px + 7, y + 26, px, y + 30);
  }
  // A lost life: the heart cracks down the middle and its halves tip apart and fall.
  function brokenHeart(ctx, px, y, age) {
    const k = clamp(age / .7, 0, 1), fall = 18 * k * k, tilt = .5 * ease(k);
    ctx.save();
    if (k < .35) { ctx.globalAlpha = (1 - k / .35) * .8; circle(ctx, px, y + 26, 5 + k * 26, null, '#ff8fb0', 2 - k * 4); }
    for (const side of [-1, 1]) {
      ctx.save(); ctx.globalAlpha = 1 - k * k;
      ctx.translate(px + side * (.6 + 3.2 * k), y + 30 + fall); ctx.rotate(side * tilt); ctx.translate(-px, -y - 30);
      ctx.beginPath(); ctx.moveTo(px, y + 18); ctx.lineTo(px + .9, y + 22.6); ctx.lineTo(px - 1.1, y + 25.2); ctx.lineTo(px + .8, y + 27.6); ctx.lineTo(px, y + 31.5);
      ctx.lineTo(px + side * 10, y + 31.5); ctx.lineTo(px + side * 10, y + 18); ctx.closePath(); ctx.clip();
      heartPath(ctx, px, y); ctx.fillStyle = '#ef668e'; ctx.fill(); ctx.strokeStyle = '#c8517a'; ctx.lineWidth = .65; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  // A breach leaves a wilted ghost of each lost flower on the line: a bent stem with its head hanging, in the
  // flower's own colors gone dusty. It tips over, sinks and fades. Each type is drawn once into a sprite.
  function dusty(hex, amount) {
    const n = parseInt(String(hex).slice(1), 16), dust = [150, 128, 116];
    const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v, i) => Math.round(v + (dust[i] - v) * amount));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }
  function paintWilt(g, type) {
    const tint = FLOWERS[type] || FLOWERS.coral, petal = dusty(tint.base, .42), edge = dusty(tint.dark, .38), stem = '#7f9156';
    g.lineCap = 'round'; g.lineJoin = 'round';
    // The stem rises from the foot (0, 0), bends over and hangs the head down to the right.
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-1.5, -12, 2, -22, 9, -21); g.quadraticCurveTo(12.5, -20.5, 12.5, -16.5);
    g.strokeStyle = '#ffffff'; g.lineWidth = 3.4; g.globalAlpha = .7; g.stroke(); g.globalAlpha = 1;
    g.strokeStyle = stem; g.lineWidth = 1.7; g.stroke();
    g.beginPath(); g.ellipse(-3.2, -8, 4.6, 1.7, .55, 0, TAU); g.fillStyle = '#93a463'; g.fill(); g.strokeStyle = '#6c7d48'; g.lineWidth = .6; g.stroke();
    // Five petals droop from the head in a loose bell.
    for (let i = 0; i < 5; i++) {
      const a = Math.PI / 2 + (i - 2) * .38, px = 12.5 + Math.cos(a) * 4.6, py = -15 + Math.sin(a) * 4.6;
      g.beginPath(); g.ellipse(px, py, 5.4, 2.6, a, 0, TAU);
      g.fillStyle = petal; g.fill(); g.strokeStyle = edge; g.lineWidth = .7; g.stroke();
    }
    g.beginPath(); g.arc(12.5, -16.2, 2.3, 0, TAU); g.fillStyle = stem; g.fill(); g.strokeStyle = '#5f7040'; g.lineWidth = .6; g.stroke();
  }
  function wiltSprite(type) {
    const key = 'wilt|' + type;
    if (feelSprites.has(key)) return feelSprites.get(key);
    const w = 36, h = 36, canvas = feelSurface(w * 3, h * 3);
    let sprite = null;
    if (canvas) {
      const g = canvas.getContext('2d'); g.scale(3, 3); g.translate(10, 30);
      paintWilt(g, type);
      sprite = { canvas, w, h, ox: 10, oy: 30 };
    }
    feelSprites.set(key, sprite);
    return sprite;
  }
  function drawWilts(ctx, state, time, reducedMotion) {
    const wilts = Array.isArray(state.wilts) ? state.wilts : [];
    for (const w of wilts) {
      const age = time - w.at;
      if (!(age >= 0 && age < 1.2) || !Number.isFinite(w.x) || !Number.isFinite(w.y)) continue;
      const k = age / 1.2, e = reducedMotion ? 0 : ease(k), side = Math.floor(w.x / 7) % 2 ? 1 : -1;
      const s = clamp((Number(w.r) || 11) / 11, .8, 1.6) * 1.4, type = FLOWERS[w.type] ? w.type : 'coral', sprite = wiltSprite(type);
      ctx.save(); ctx.globalAlpha = .95 * (1 - k * k);
      // The foot stays on the line while the whole flower tips over and sinks below it.
      ctx.translate(w.x, w.y + 14 * e); ctx.scale(side * s, s); ctx.rotate(.08 + .5 * e);
      if (sprite) ctx.drawImage(sprite.canvas, -sprite.ox, -sprite.oy, sprite.w, sprite.h);
      else paintWilt(ctx, type);
      ctx.restore();
    }
  }

  // Screen-space overlays after the board: the finale's dusk vignette, the last-life pulse, the red flash of a
  // lost life and the mint glow of a close call. Each is a cached veil drawn with an alpha; nothing here filters.
  function drawFeelOverlay(ctx, state, time, options) {
    const reduced = Boolean(options.reducedMotion), d = options.danger, live = state.status !== 'lost' && state.status !== 'won';
    if (!reduced) feelVeil(ctx, '38,18,64', Number(options.vignette) || 0);
    if (d && state.mode === 'rush') {
      // The last life breathes at 1 Hz between .10 and .18 at the middle of each edge (the veil is half strength
      // there and full in the corners), and holds still at .12 with reduced motion.
      if (d.lastLife && live) feelVeil(ctx, '232,36,84', 2 * (reduced ? .12 : .14 + Math.sin(feelClock(time) * TAU) * .04));
      if (!reduced && d.redFlash > 0) {
        ctx.save(); ctx.globalAlpha = .22 * clamp(d.redFlash, 0, 1); ctx.fillStyle = 'rgb(255,70,90)'; ctx.fillRect(0, 0, 420, 560); ctx.restore();
        feelVeil(ctx, '236,40,80', .55 * d.redFlash);
      }
      if (!reduced && d.mintFlash > 0) feelVeil(ctx, '120,240,200', .3 * d.mintFlash);
    }
    // The frame is done: seeds outside draw() (the collection showcase) draw where they are.
    frameAhead = 0; frameAlpha = null; feelOpts = null;
  }

  // The seed tray beside the pod: the three seeds waiting behind the one in the cup, like birds beside a slingshot.
  // Full slots hold a seed, empty ones are dimples, and the next one to regrow fills like a clock. It sits right of
  // the pod, clear of the sun fan above it, the hearts below, the trick stamps' lane on the left and the badge.
  const TRAY = { x: 242, y: 498, w: 74, h: 30, slots: [257, 279, 301], sy: 513 };
  // The seed color glyphs (spec 1.11): from Level 4 (state.colorAhead) every waiting seed wears its color as a tinted
  // disc and a glyph, so a crystal's color reads without seeing color: a sun-dot (gold), heart (coral), crescent (lilac),
  // drop (sky) and star (poppy). White, inked in the color's dark, GLYPH.size board px tall (7.3 CSS px at 360 px).
  // Each shape spans exactly -size/2..size/2 in y, so its height is the glyph size.
  const GLYPH = Object.freeze({ size: 8.5, box: 6.2, disc: 10, launcher: 9 });
  function paintGlyph(c, type, s = GLYPH.size) {
    const color = FLOWERS[type] || FLOWERS.gold, h = s / 2;
    c.beginPath();
    if (type === 'gold') {
      c.arc(0, 0, s * .26, 0, TAU);
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, ux = Math.cos(a), uy = Math.sin(a), w = s * .085, b = s * .31;
        c.moveTo(ux * b - uy * w, uy * b + ux * w); c.lineTo(ux * h, uy * h); c.lineTo(ux * b + uy * w, uy * b - ux * w); c.closePath();
      }
    } else if (type === 'coral') {
      c.moveTo(0, h); c.arc(-s * .24, -s * .23, s * .27, Math.PI * .75, Math.PI * 1.89); c.arc(s * .24, -s * .23, s * .27, Math.PI * 1.11, Math.PI * 2.25); c.closePath();
    } else if (type === 'lilac') {
      // The outer disc with a bite (a smaller disc up and to the right) taken out of it.
      const dx = s * .26, dy = -s * .08, R = h, r = s * .4, d = Math.hypot(dx, dy), a = (R * R - r * r + d * d) / (2 * d), k = Math.sqrt(R * R - a * a);
      const px = dx * a / d, py = dy * a / d, p1 = [px - k * dy / d, py + k * dx / d], p2 = [px + k * dy / d, py - k * dx / d], bite = Math.atan2(dy, dx);
      const turn = (from, to) => ((to - from) % TAU + TAU) % TAU;
      let A = p1, B = p2;
      if (turn(Math.atan2(A[1], A[0]), bite) < turn(Math.atan2(A[1], A[0]), Math.atan2(B[1], B[0]))) { A = p2; B = p1; }
      const a0 = Math.atan2(A[1], A[0]), a1 = Math.atan2(B[1], B[0]), b0 = Math.atan2(B[1] - dy, B[0] - dx), b1 = Math.atan2(A[1] - dy, A[0] - dx);
      c.arc(0, 0, R, a0, a1); c.arc(dx, dy, r, b0, b1, turn(b0, bite + Math.PI) >= turn(b0, b1)); c.closePath();
    } else if (type === 'sky') {
      const r = s * .3, cy = h - r, t = Math.acos(r / (cy + h));
      c.moveTo(0, -h); c.arc(0, cy, r, -Math.PI / 2 + t, Math.PI * 1.5 - t); c.closePath();
    } else {
      const R = s / (1 + Math.cos(Math.PI / 5)), cy = R - h;
      for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? R * .45 : R; c.lineTo(Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      c.closePath();
    }
    c.lineJoin = 'round'; c.lineWidth = 2.4; c.strokeStyle = color.dark; c.stroke(); c.fillStyle = '#ffffff'; c.fill();
  }
  const glyphSprite = type => atlasSprite(`glyph:${type}`, -GLYPH.box, -GLYPH.box, GLYPH.box, GLYPH.box, c => paintGlyph(c, type));
  // The tinted disc behind a waiting seed: its color at .85 with a 1.2 px ring in its dark, r GLYPH.disc, so a 2.6 px
  // halo of color shows around the 7.4 px seed.
  function paintGlyphDisc(c, type) {
    const color = FLOWERS[type] || FLOWERS.gold;
    c.globalAlpha = .85; c.beginPath(); c.arc(0, 0, GLYPH.disc, 0, TAU); c.fillStyle = color.base; c.fill();
    c.globalAlpha = 1; c.beginPath(); c.arc(0, 0, GLYPH.disc - .6, 0, TAU); c.lineWidth = 1.2; c.strokeStyle = color.dark; c.stroke();
  }
  const glyphDisc = type => atlasSprite(`glyph-disc:${type}`, -GLYPH.disc - .8, -GLYPH.disc - .8, GLYPH.disc + .8, GLYPH.disc + .8, c => paintGlyphDisc(c, type));
  // A cached piece at (x, y), scaled; painted live where there is no canvas (node).
  function glyphAt(ctx, sprite, paint, x, y, scale = 1) {
    ctx.save(); ctx.translate(x, y); if (scale !== 1) ctx.scale(scale, scale);
    if (sprite) blit(ctx, sprite); else paint(ctx);
    ctx.restore();
  }
  const drawGlyph = (ctx, type, x, y, scale = 1) => glyphAt(ctx, glyphSprite(type), c => paintGlyph(c, type), x, y, scale);
  const drawGlyphDisc = (ctx, type, x, y) => glyphAt(ctx, glyphDisc(type), c => paintGlyphDisc(c, type), x, y);
  function paintTrayBody(c, x, y) {
    c.save(); c.shadowColor = 'rgba(20,70,64,.28)'; c.shadowBlur = 5; c.shadowOffsetY = 1.5;
    roundRect(c, x, y, TRAY.w, TRAY.h, TRAY.h / 2); c.fillStyle = 'rgba(255,251,240,.94)'; c.fill(); c.restore();
  }
  const trayBody = () => stageSprite('tray', TRAY.w + 12, TRAY.h + 12, c => paintTrayBody(c, 6, 6));
  function drawSeedTray(ctx, state, time, style, reducedMotion, dry) {
    const pod = Math.max(0, Math.min(4, Math.floor(Number(state.pod) || 0))), grow = clamp(Number(state.podGrow) || 0, 0, 1);
    ctx.save();
    // The tray's shadowed body is painted once (spec 1.11), so no shadowBlur runs per frame; the dry-tint rim stays live.
    const body = trayBody();
    if (body) ctx.drawImage(body.surface, TRAY.x - 6, TRAY.y - 6, body.w, body.h); else paintTrayBody(ctx, TRAY.x, TRAY.y);
    roundRect(ctx, TRAY.x, TRAY.y, TRAY.w, TRAY.h, TRAY.h / 2); ctx.lineWidth = 2; ctx.strokeStyle = dry ? `rgb(${Math.round(14 + 241 * dry)},${Math.round(143 - 23 * dry)},${Math.round(134 - 30 * dry)})` : '#0e8f86'; ctx.stroke();
    // From Level 4, the color each waiting seed will grow into (a tinted disc under it, its glyph over it).
    const ahead = state.colorAhead && typeof state.typeAhead === 'function';
    TRAY.slots.forEach((sx, i) => {
      const slot = i + 1;
      if (pod > slot) {
        const since = Number.isFinite(state.podAt) && pod === slot + 1 ? time - state.podAt : Infinity;
        const pop = !reducedMotion && since >= 0 && since < .2 ? 1 + .3 * (1 - since / .2) : 1, type = ahead ? state.typeAhead(slot) : null;
        if (FLOWERS[type]) drawGlyphDisc(ctx, type, sx, TRAY.sy);
        drawSeed(ctx, sx, TRAY.sy, 7.4 * pop, time, false, style, 7.4);
        if (FLOWERS[type]) drawGlyph(ctx, type, sx, TRAY.sy, pop);
        return;
      }
      circle(ctx, sx, TRAY.sy, 7.6, dry ? `rgba(255,138,122,${.25 + .35 * dry})` : 'rgba(14,143,134,.14)', 'rgba(14,143,134,.55)', 1.3);
      if (pod === slot && grow > 0) {
        ctx.beginPath(); ctx.moveTo(sx, TRAY.sy); ctx.arc(sx, TRAY.sy, 7.6, -Math.PI / 2, -Math.PI / 2 + grow * TAU); ctx.closePath();
        ctx.fillStyle = 'rgba(19,169,143,.75)'; ctx.fill();
      }
    });
    ctx.restore();
  }

  function drawLauncher(ctx, state, time, colors, style, kick, reducedMotion, skin) {
    const x = (state.launcher && Number(state.launcher.x)) || 210;
    const y = (state.launcher && Number(state.launcher.y)) || 498;
    const rush = state.mode === 'rush';
    const left = rush ? (state.lives == null ? 3 : state.lives) : state.shotsLeft == null ? 3 : state.shotsLeft;
    const k = reducedMotion ? 0 : clamp(Number(kick) || 0, 0, 1), next = FLOWERS[state.nextType];
    // The seed pod (Rush): the cup holds the next seed only when the pod has one; empty, it shows the regrow ring.
    const live = state.status !== 'lost' && state.status !== 'won';
    const podded = rush && live && Number(state.podSize) > 0 && Number.isFinite(state.pod);
    const loaded = !podded || Number(state.superBloom) > 0 || state.pod >= 1;
    const dryAge = podded && Number.isFinite(state.dryAt) ? time - state.dryAt : Infinity;
    const dry = dryAge >= 0 && dryAge < .24 ? 1 - dryAge / .24 : 0;
    ctx.save();
    // A larger cup reads at phone size; its center, seed tray and hearts keep their authored positions.
    ctx.translate(x, y); ctx.scale(1.12, 1.12); ctx.translate(-x, -y);
    if (dry && !reducedMotion) ctx.translate(Math.sin(dryAge * 75) * 3 * dry, 0);
    const pull = reducedMotion ? null : podPose(ctx, state, time, x, y);
    // A shot pushes the pod down and wide for a blink before it springs back, with a puff of air around it.
    if (k > 0) {
      circle(ctx, x, y, 20 + (1 - k) * 18, null, next ? next.light : '#ffffff', 3 * k);
      ctx.translate(x, y); ctx.scale(1 + .13 * k, 1 - .13 * k); ctx.translate(-x, -y);
    }
    // The muzzle flash: a short star of light in the seed's colour at the cup's mouth, pointing along the shot.
    if (k > .35 && Number.isFinite(state.recoilAngle)) {
      const a = state.recoilAngle, f = (k - .35) / .65, mx = x + Math.cos(a) * 21, my = y + Math.sin(a) * 21;
      ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = f; ctx.translate(mx, my); ctx.rotate(a);
      ctx.beginPath();
      for (const [ang, len, w] of [[0, 20, 5], [.75, 11, 3.5], [-.75, 11, 3.5], [1.6, 7, 2.6], [-1.6, 7, 2.6]]) {
        const c = Math.cos(ang), sn = Math.sin(ang), L = len * (.6 + .4 * f);
        ctx.moveTo(-sn * w, c * w); ctx.lineTo(c * L, sn * L); ctx.lineTo(sn * w, -c * w);
      }
      ctx.fillStyle = next ? next.light : '#fff3b0'; ctx.fill();
      circle(ctx, 0, 0, 4.5 * f + 2, '#ffffff');
      ctx.restore();
    }
    // A Bloom Rank pod skin (rank.js) recolours the cup and adds its pattern; without one it is the mint cup.
    const skinGlow = skin ? podSkinHalo(skin) : null;
    const halo = reducedMotion ? null : skinGlow ? feelGlow(skinGlow.key, 30, skinGlow.stops) : feelGlow('pod-halo', 30, [[0, 'rgba(18,188,193,.5)'], [.62, 'rgba(18,188,193,.28)'], [1, 'rgba(18,188,193,0)']]);
    if (halo) drawGlowSprite(ctx, halo, x, y + 2);
    else { ctx.shadowColor = skinGlow ? skinGlow.shadow : '#12bcc199'; ctx.shadowBlur = 16; }
    circle(ctx, x, y + 2, 22, 'rgba(5,155,150,.15)');
    if (skin) drawPodSkin(ctx, skin, x, y, true);
    circle(ctx, x, y, 19.5, skin ? skin.colors[0] : '#50d7bb', '#ffffff', 1.5);
    if (skin) drawPodSkin(ctx, skin, x, y, false);
    circle(ctx, x, y, 14.7, skin ? skin.look === 'rainbow' ? '#fffdf4' : skin.colors[1] : loaded ? '#d6ffee' : '#bfe9dc', skin ? '#ffffffaa' : '#9be9d8', 1);
    ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0;
    if (!loaded) {
      // Empty: a hollow cup with a mint ring that fills clockwise from the top as the next seed regrows.
      const grow = clamp(Number(state.podGrow) || 0, 0, 1), beat = reducedMotion ? 0 : .5 + .5 * Math.sin(time * 6);
      circle(ctx, x, y, 7.5, 'rgba(14,143,134,.10)', 'rgba(14,143,134,.38)', 1.2);
      circle(ctx, x, y, 17.1, null, dry ? `rgba(255,120,104,${.55 + .45 * dry})` : 'rgba(255,255,255,.72)', 3.2);
      if (grow > 0) {
        ctx.beginPath(); ctx.arc(x, y, 17.1, -Math.PI / 2, -Math.PI / 2 + grow * TAU);
        ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.strokeStyle = '#13a98f'; ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 17.1, -Math.PI / 2 + grow * TAU - .01, -Math.PI / 2 + grow * TAU);
        ctx.lineWidth = 5 + beat * 1.5; ctx.strokeStyle = '#7ff0cf'; ctx.stroke(); ctx.lineCap = 'butt';
      }
    } else if (next && rush && !state.armed && live) circle(ctx, x, y, 17.1, null, next.base, 2.2);
    if (rush && state.armed && POWER_TINT[state.armed] && live) {
      // An armed powerup sits in the launcher in place of the seed, with a ring that breathes (dim while the pod is empty).
      const beat = .5 + Math.sin(time * 5) * .5;
      if (!loaded) ctx.globalAlpha = .45;
      circle(ctx, x, y, 22 + beat * 3, null, POWER_TINT[state.armed], 2.4);
      drawPowerIcon(ctx, state.armed, x, y, 12.5, time);
      ctx.globalAlpha = 1;
    } else if (loaded && (state.status === 'aiming' || !state.status || (rush && state.status !== 'lost'))) {
      const since = podded && Number.isFinite(state.podAt) && state.pod === 1 ? time - state.podAt : Infinity;
      const pop = !reducedMotion && since >= 0 && since < .2 ? 1 + .3 * (1 - since / .2) : 1;
      drawSeed(ctx, x + (pull ? pull.x : 0), y + (pull ? pull.y : 0), 8.4 * pop, time, false, style, 8.4);
      // From Level 4 the cup seed wears its color's glyph, GLYPH.launcher board px tall (the cup is drawn at 1.12).
      if (state.colorAhead && rush && FLOWERS[state.nextType]) drawGlyph(ctx, state.nextType, x + (pull ? pull.x : 0), y + (pull ? pull.y : 0), pop * GLYPH.launcher / GLYPH.size / 1.12);
    }
    ctx.restore();
    if (podded) drawSeedTray(ctx, state, time, style, reducedMotion, dry);
    // Lives (Rush) or shots left sit still under the pod; a heart just lost cracks in two and falls away. Rush hearts
    // are drawn a third bigger so they read on a small phone.
    ctx.save(); ctx.fillStyle = colors.ink; ctx.globalAlpha = .7;
    if (rush) { ctx.translate(x, y + 27); ctx.scale(1.3, 1.3); ctx.translate(-x, -y - 27); ctx.globalAlpha = 1; }
    const broken = rush && !reducedMotion && state.heartBreak && Number.isFinite(state.heartBreak.at) ? state.heartBreak : null;
    for (let i = 0; i < 3; i++) {
      const px = x + (i - 1) * (rush ? 11 : 9);
      if (rush) {
        heartPath(ctx, px, y);
        ctx.fillStyle = i < left ? '#ef668e' : 'rgba(255,255,255,.40)'; ctx.fill();
        ctx.strokeStyle = i < left ? '#c8517a' : 'rgba(143,178,171,.7)'; ctx.lineWidth = .65; ctx.stroke();
        if (broken && broken.index === i && i >= left && time - broken.at >= 0 && time - broken.at < .7) brokenHeart(ctx, px, y, time - broken.at);
      } else if (i < left) {
        ctx.beginPath(); ctx.ellipse(px, y + 27, 1.9, 3, .45, 0, TAU); ctx.fill();
      } else circle(ctx, px, y + 27, 1.7, null, colors.fine, .7);
    }
    ctx.restore();
  }

  // Rush tempo: as the multiplier climbs, warm light streams up the glasshouse and its edges glow.
  // Stateless (a function of time), so it costs nothing to keep and nothing to reset. Streaks and edges are
  // cached gradient strips, so a frame makes no gradients.
  function drawTempo(ctx, state, time) {
    const heat = clamp((Number(state.tempo) || 1) - 1, 0, 1);
    if (!(heat > 0) || state.status === 'lost') return;
    // Normal blending: additive light vanishes against the bright meadow sky.
    ctx.save(); ctx.lineCap = 'round';
    const streak = feelStrip('tempo-streak', false, [[0, 'rgba(255,214,120,0)'], [.35, 'rgba(255,206,104,1)'], [1, 'rgba(255,240,190,0)']]);
    const count = 5 + Math.round(heat * 13), speed = 170 + heat * 280, peak = .22 + heat * .3;
    for (let i = 0; i < count; i++) {
      const x = 34 + (i * 137.508) % 352, length = 16 + heat * 34 + (i % 3) * 9, width = 1.4 + (i % 2) * .9;
      const y = 610 - ((time * speed * (.75 + (i % 4) * .12) + i * 211.7) % 720);
      if (streak) { ctx.globalAlpha = peak; ctx.drawImage(streak, x - width / 2, y, width, length); }
      else { ctx.globalAlpha = peak * .5; ctx.strokeStyle = 'rgb(255,206,104)'; ctx.lineWidth = width; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + length); ctx.stroke(); }
    }
    const glow = .10 + heat * .22 + Math.sin(time * 5.5) * .03 * heat;
    const edge = feelStrip('tempo-edge', true, [[0, 'rgba(255,190,90,1)'], [1, 'rgba(255,190,90,0)']]);
    ctx.globalAlpha = clamp(glow, 0, 1);
    if (edge) { ctx.drawImage(edge, 0, 0, 34, 560); ctx.translate(420, 0); ctx.scale(-1, 1); ctx.drawImage(edge, 0, 0, 34, 560); }
    else { ctx.globalAlpha *= .5; ctx.fillStyle = 'rgb(255,190,90)'; ctx.fillRect(0, 0, 12, 560); ctx.fillRect(408, 0, 12, 560); }
    ctx.restore();
  }

  // How close the lowest open flower is to the line, from 0 (far) to 1 (touching).
  function threatOf(state, y) {
    let threat = 0;
    for (const bud of Array.isArray(state.buds) ? state.buds : []) {
      if (!bud || bud.bloomed || bud.gift || bud.inert || bud.hidden || bud.ghost || !Number.isFinite(bud.y)) continue;
      threat = Math.max(threat, clamp(1 - (y - bud.y - (Number(bud.r) || 11)) / 110, 0, 1));
    }
    return threat;
  }
  const DANGER_TAG_X = 74;
  function drawRushBoundary(ctx, state, theme, time, reducedMotion) {
    const y = clamp(Number(state.dangerY) || 448, 100, 510);
    const night = theme === 'moon' || Boolean(root.BloomScenery && root.BloomScenery.dark(theme));
    const threat = state.status === 'lost' || state.status === 'won' ? 0 : threatOf(state, y);
    // A heartbeat: two quick swells, then a rest, quicker the closer the flowers are.
    const beat = reducedMotion ? .5 : Math.pow(Math.max(0, Math.sin((Number(time) || 0) * (5 + threat * 5))), 6);
    const heat = Math.pow(threat, 1.5) * (.5 + .5 * beat);
    ctx.save();
    // A rosy band that swells up from the line and fades below it, from two cached strips (no gradient per frame).
    const reach = 15 + heat * 70, up = feelStrip('line-up', false, [[0, 'rgba(255,60,110,0)'], [1, 'rgba(255,60,110,1)']]);
    const down = feelStrip('line-down', false, [[0, 'rgba(255,60,110,1)'], [1, 'rgba(255,60,110,0)']]);
    if (up && down) {
      ctx.globalAlpha = .08 + heat * .5; ctx.drawImage(up, 22, y - reach, 376, reach); ctx.drawImage(down, 22, y, 376, 33);
      // The line's own glow, tighter and brighter as the danger beats.
      if (heat > .05) { const g = 4 + heat * 10; ctx.globalAlpha = Math.min(1, heat * 1.3) * .7; ctx.drawImage(up, 24, y - g, 372, g); ctx.drawImage(down, 24, y, 372, g); }
      ctx.globalAlpha = 1;
    } else { ctx.globalAlpha = .08 + heat * .5; ctx.fillStyle = 'rgba(255,60,110,.5)'; ctx.fillRect(22, y - reach * .4, 376, reach * .4 + 12); ctx.globalAlpha = 1; }
    drawWilts(ctx, state, Number(time) || 0, reducedMotion);
    ctx.beginPath(); ctx.moveTo(24, y + .8); ctx.lineTo(396, y + .8);
    ctx.strokeStyle = night ? 'rgba(255,234,238,.55)' : 'rgba(255,255,255,.9)'; ctx.lineWidth = 3 + heat * 2.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(24, y); ctx.lineTo(396, y);
    ctx.setLineDash([8, 5]); ctx.lineDashOffset = reducedMotion ? 0 : -(Number(time) || 0) * (8 + threat * 30);
    ctx.strokeStyle = heat > .3 ? '#ff3d6e' : night ? '#ff91b1' : '#e86189'; ctx.lineWidth = 1.6 + heat * 1.6; ctx.stroke(); ctx.setLineDash([]); ctx.lineDashOffset = 0;
    for (const x of [28, 392]) {
      ctx.beginPath(); ctx.moveTo(x, y - 4); ctx.lineTo(x + 3, y); ctx.lineTo(x, y + 4); ctx.lineTo(x - 3, y); ctx.closePath();
      ctx.fillStyle = night ? '#ffd8e5' : '#e86189'; ctx.fill();
    }
    // The tag sits at the line's left end, clear of the sun fan over the pod and of every aim line.
    const tx = DANGER_TAG_X;
    ctx.font = '600 12px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (heat > .05) { ctx.translate(tx, y + 15); ctx.scale(1 + heat * .14, 1 + heat * .14); ctx.translate(-tx, -y - 15); }
    // Painted level scenes are busy behind the label, so it sits on its own little tag there.
    if (root.BloomScenery && root.BloomScenery.has(theme)) {
      const w = ctx.measureText('Danger line').width + 16;
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(tx - w / 2, y + 6, w, 18, 9); else ctx.rect(tx - w / 2, y + 6, w, 18);
      ctx.fillStyle = night ? 'rgba(38,24,58,.82)' : 'rgba(255,250,240,.94)'; ctx.fill();
      ctx.strokeStyle = night ? 'rgba(255,145,177,.65)' : 'rgba(232,97,137,.6)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.fillStyle = night ? '#ffcedd' : '#a54164'; ctx.fillText('Danger line', tx, y + 15);
    ctx.restore();
  }

  // An acorn cup worn under a bud: shots from below glance off it, so it shows exactly which side is guarded.
  function drawCup(ctx, bud) {
    const r = (Number(bud.r) || 11) + 3.2, x = bud.x, y = bud.y + 1.5;
    ctx.save();
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.bezierCurveTo(x - r, y + r * 1.15, x + r, y + r * 1.15, x + r, y); ctx.closePath();
    ctx.fillStyle = '#b5804a'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.strokeStyle = 'rgba(110,64,28,.75)'; ctx.lineWidth = .9;
    for (let k = -3; k <= 3; k++) {
      ctx.beginPath(); ctx.moveTo(x + k * 4.6 - 8, y); ctx.lineTo(x + k * 4.6 + 6, y + r); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x + k * 4.6 + 8, y); ctx.lineTo(x + k * 4.6 - 6, y + r); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(80,44,18,.28)'; ctx.fillRect(x, y, r + 2, r * 1.2);
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(x - r, y); ctx.bezierCurveTo(x - r, y + r * 1.15, x + r, y + r * 1.15, x + r, y);
    ctx.strokeStyle = '#5a3417'; ctx.lineWidth = 1.5; ctx.stroke();
    roundRect(ctx, x - r - 1.5, y - 2.6, r * 2 + 3, 4.6, 2.3); ctx.fillStyle = '#dcaa70'; ctx.fill(); ctx.strokeStyle = '#5a3417'; ctx.lineWidth = 1.3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - r + 2, y - 1.2); ctx.lineTo(x - 2, y - 1.2); ctx.strokeStyle = 'rgba(255,240,210,.8)'; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  }
  // A puffcap: a round little mushroom that bursts in a spore cloud and blooms everything around it.
  function drawPuffcap(ctx, bud, time, still) {
    const r = Number(bud.r) || 12, x = bud.x, y = bud.y, breathe = still ? 1 : 1 + Math.sin(time * 3.1 + x * .05) * .04;
    ctx.save(); ctx.translate(x, y); ctx.scale(breathe, 1 / breathe);
    circle(ctx, 0, 1, r + 6, 'rgba(255,240,200,.16)');
    ctx.beginPath(); ctx.moveTo(-r * .45, r * .55); ctx.quadraticCurveTo(0, r * 1.15, r * .45, r * .55); ctx.closePath(); ctx.fillStyle = '#e8d2b0'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * .9, 0, 0, TAU); ctx.fillStyle = '#fff4e2'; ctx.fill();
    ctx.save(); ctx.clip(); ctx.beginPath(); ctx.ellipse(r * .25, r * .3, r, r * .9, 0, 0, TAU); ctx.rect(-r * 2, -r * 2, r * 4, r * 4); ctx.fillStyle = '#efd9bb'; ctx.fill('evenodd'); ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, 0, r, r * .9, 0, 0, TAU); ctx.strokeStyle = '#9a6e4c'; ctx.lineWidth = 1.5; ctx.stroke();
    for (const [sx, sy, sr] of [[-.42, .1, .13], [.38, .28, .1], [.1, .5, .09], [-.15, -.42, .08]]) circle(ctx, sx * r, sy * r, sr * r, '#e2c69f');
    // The pore on top, where the spores come out.
    ctx.beginPath(); for (let k = 0; k < 5; k++) { const a = -Math.PI / 2 + k * TAU / 5; ctx.lineTo(Math.cos(a) * 3.2, -r * .55 + Math.sin(a) * 2.2); ctx.lineTo(Math.cos(a + TAU / 10) * 1.3, -r * .55 + Math.sin(a + TAU / 10) * .9); }
    ctx.closePath(); ctx.fillStyle = '#b8875e'; ctx.fill();
    ctx.beginPath(); ctx.arc(-r * .35, -r * .3, r * .32, 3.5, 4.6); ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.lineWidth = 1.6; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  }
  // Each named boss has a different silhouette and material. Static path illustration is cached at 3x;
  // poses read the live boss controller, and breakable parts use the engine's exact collider positions.
  const BOSS_LOOKS = {
    sunny: { light: '#fff4aa', base: '#ffc638', dark: '#c47a24', ink: '#654126', leaf: '#71b45b', face: '#d99b4c', eye: '#694327', faceY: .06 },
    root: { light: '#e3c795', base: '#ad8150', dark: '#60412d', ink: '#433329', leaf: '#92c36b', face: '#c6a473', eye: '#648741', faceY: .14 },
    puff: { light: '#ffe7bd', base: '#dba56b', dark: '#88604b', ink: '#603f4d', leaf: '#9fb98b', face: '#fff0cf', eye: '#79576f', faceY: .52 },
    crystal: { light: '#ffe1f0', base: '#ff72b2', dark: '#a43c89', ink: '#682d70', leaf: '#d7abff', face: '#ffb0d1', eye: '#7052b2', faceY: .04 },
    lotus: { light: '#fff1d5', base: '#f49ece', dark: '#99549a', ink: '#66416f', leaf: '#60bba0', face: '#ffe9c6', eye: '#5e918d', faceY: .08 },
    fossil: { light: '#fff2cb', base: '#dcc19a', dark: '#8d775f', ink: '#63524e', leaf: '#a8ba95', face: '#f4ddb6', eye: '#5c8b91', faceX: .24, faceY: .24 },
    ember: { light: '#fff2b1', base: '#ff9652', dark: '#b63b65', ink: '#732c48', leaf: '#8ab35e', face: '#ffd396', eye: '#aa4b5a', faceY: .05 },
    geode: { light: '#e4d7eb', base: '#9e91ac', dark: '#65586f', ink: '#453849', leaf: '#97ad84', face: '#c799ed', eye: '#6258ab', faceY: .05 },
    briar: { light: '#ffc5e0', base: '#ea65b4', dark: '#943a7f', ink: '#623354', leaf: '#83ac57', face: '#f7a9cd', eye: '#66547b', faceY: -.08 },
    core: { light: '#fff6bd', base: '#ffd05a', dark: '#bf852e', ink: '#5b537b', leaf: '#9bdbbf', face: '#fff4d6', eye: '#56718d', faceY: .03 }
  };
  let bossScene = null;
  const bossLook = bud => BOSS_LOOKS[bud && bud.bossKind] || null;
  const bossSceneFor = bud => bud && bud.bossState || (bossScene && bossScene.kind === bud.bossKind ? bossScene : null);
  function bossPolygon(c, points, fill, edge, width) {
    c.beginPath(); points.forEach(([x, y], i) => { if (i) c.lineTo(x, y); else c.moveTo(x, y); }); c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); } if (edge) { c.strokeStyle = edge; c.lineWidth = width || .03; c.stroke(); }
  }
  function bossWash(c, look, x = -.3, y = -.45, radius = 1.6) {
    const g = c.createRadialGradient(x, y, .06, .2, .3, radius);
    g.addColorStop(0, look.light); g.addColorStop(.48, look.base); g.addColorStop(1, look.dark); return g;
  }
  function bossBlade(c, x, y, length, width, turn, fill, edge) {
    c.save(); c.translate(x, y); c.rotate(turn);
    c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-width, -length * .2, -width * .85, -length * .72, 0, -length);
    c.bezierCurveTo(width * .7, -length * .73, width, -length * .22, 0, 0); c.closePath();
    c.fillStyle = fill; c.fill(); c.strokeStyle = edge; c.lineWidth = .028; c.stroke();
    c.beginPath(); c.moveTo(0, -.08); c.quadraticCurveTo(width * .1, -length * .48, 0, -length * .84); c.strokeStyle = 'rgba(255,255,235,.5)'; c.lineWidth = .025; c.stroke(); c.restore();
  }
  function bossCrystal(c, x, y, height, width, turn, L) {
    c.save(); c.translate(x, y); c.rotate(turn);
    bossPolygon(c, [[0, -height], [width, -.28 * height], [width * .58, .12], [-width * .62, .12], [-width, -.3 * height]], L.base, L.dark);
    bossPolygon(c, [[0, -height], [0, .1], [-width * .62, .12], [-width, -.3 * height]], L.light);
    bossPolygon(c, [[0, -height], [width, -.28 * height], [width * .58, .12], [0, .1]], L.dark);
    c.beginPath(); c.moveTo(0, -height * .8); c.lineTo(0, -.02); c.strokeStyle = '#ffffff'; c.lineWidth = .025; c.stroke(); c.restore();
  }
  function bossHeartPath(c) {
    c.beginPath(); c.moveTo(0, -.62); c.bezierCurveTo(-.62, -1.43, -1.41, -.73, -1.1, .05);
    c.bezierCurveTo(-.92, .46, -.25, .97, 0, 1.14); c.bezierCurveTo(.29, .93, .94, .46, 1.1, .05);
    c.bezierCurveTo(1.41, -.73, .62, -1.43, 0, -.62); c.closePath();
  }
  function paintBossHeart(c, L) {
    bossHeartPath(c); c.fillStyle = bossWash(c, L); c.fill(); c.strokeStyle = L.dark; c.lineWidth = .05; c.stroke();
    c.save(); c.clip();
    bossPolygon(c, [[0, -.62], [-.85, -.83], [-1.03, -.12], [-.47, -.22]], L.light);
    bossPolygon(c, [[0, -.62], [.91, -.8], [.95, -.06], [.42, -.23]], L.base);
    bossPolygon(c, [[-.47, -.22], [0, .06], [0, 1.14], [-.91, .32]], '#d5579e');
    bossPolygon(c, [[.42, -.23], [.95, -.06], [.82, .35], [0, 1.14], [0, .06]], '#b5428e');
    bossPolygon(c, [[0, -.62], [-.47, -.22], [0, .06], [.42, -.23]], '#ffd3ec');
    c.beginPath(); c.moveTo(-.86, -.69); c.lineTo(-1.03, -.2); c.lineTo(-.62, .26); c.strokeStyle = '#fff8ff'; c.lineWidth = .065; c.stroke();
    c.restore();
  }
  function bossStarPath(c, radius = 1, inner = .48) {
    c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? radius * inner : radius; if (!i) c.moveTo(Math.cos(a) * r, Math.sin(a) * r); else c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath();
  }
  function paintBossPart(c, kind, r, rear, variant = '') {
    const L = BOSS_LOOKS[kind]; if (!L) return;
    c.save(); c.scale(r, r); c.lineCap = 'round'; c.lineJoin = 'round';
    const wash = bossWash(c, L), skin = c.createLinearGradient(-.6, -.7, .65, .95);
    skin.addColorStop(0, L.light); skin.addColorStop(.5, L.face); skin.addColorStop(1, L.base);
    if (rear) {
      if (kind === 'sunny') {
        for (let i = 0; i < 18; i++) bossBlade(c, 0, .02, i % 2 ? 1.49 : 1.67, .22, i * TAU / 18, i % 2 ? L.base : L.light, '#d29b33');
        for (const side of [-1, 1]) bossBlade(c, side * .22, .72, 1.1, .3, side * 1.14, L.leaf, '#498243');
      } else if (kind === 'root') {
        for (let i = 0; i < 6; i++) {
          const side = i % 2 ? 1 : -1, y = -.65 + Math.floor(i / 2) * .43;
          c.beginPath(); c.moveTo(side * .59, y); c.bezierCurveTo(side * 1.2, y - .32, side * 1.49, y + .06, side * 1.58, y - .23);
          c.strokeStyle = L.dark; c.lineWidth = .19; c.stroke(); c.strokeStyle = L.base; c.lineWidth = .1; c.stroke();
          c.beginPath(); c.moveTo(side * 1.27, y - .11); c.lineTo(side * 1.41, y - .41); c.strokeStyle = L.dark; c.lineWidth = .055; c.stroke();
        }
        for (const side of [-1, 1]) { c.beginPath(); c.moveTo(side * .35, .58); c.bezierCurveTo(side * .85, .87, side * .51, 1.44, side * 1.28, 1.28); c.strokeStyle = '#775236'; c.lineWidth = .17; c.stroke(); c.strokeStyle = '#caa371'; c.lineWidth = .07; c.stroke(); }
      } else if (kind === 'puff') {
        c.beginPath(); c.ellipse(0, .96, 1.04, .28, 0, 0, TAU); c.fillStyle = '#e6d9b5'; c.fill();
        for (const side of [-1, 1]) bossBlade(c, side * .37, .83, .65, .29, side * 1.92, '#b1bb86', '#789575');
      } else if (kind === 'crystal') {
        c.beginPath(); c.ellipse(0, .09, 1.25, 1.22, -.2, 0, TAU); c.fillStyle = '#ffe2f01c'; c.fill();
      } else if (kind === 'lotus') {
        c.beginPath(); c.ellipse(0, .9, 1.57, .52, -.08, .16, TAU - .23); c.lineTo(0, .9); c.closePath(); c.fillStyle = '#54a98d'; c.fill(); c.strokeStyle = '#317b73'; c.lineWidth = .045; c.stroke();
        c.beginPath(); c.ellipse(-.03, .82, 1.37, .36, -.08, .18, TAU - .24); c.strokeStyle = '#9ddbb1'; c.lineWidth = .035; c.stroke();
        for (const side of [-1, 1]) { c.beginPath(); c.moveTo(0, .9); c.quadraticCurveTo(side * .75, .5, side * 1.37, .79); c.strokeStyle = '#b4e2a8'; c.lineWidth = .023; c.stroke(); }
      } else if (kind === 'fossil') {
        c.beginPath(); c.ellipse(-.15, -.03, 1.27, 1.17, -.17, 0, TAU); c.fillStyle = wash; c.fill(); c.strokeStyle = '#8d775c'; c.lineWidth = .05; c.stroke();
        for (let i = 0; i < 23; i++) { const a = i * TAU / 23; c.beginPath(); c.moveTo(-.15 + Math.cos(a) * .8, -.03 + Math.sin(a) * .75); c.quadraticCurveTo(-.15 + Math.cos(a + .12), -.03 + Math.sin(a + .12), -.15 + Math.cos(a) * 1.25, -.03 + Math.sin(a) * 1.15); c.strokeStyle = '#9e8568'; c.lineWidth = .035; c.stroke(); }
      } else if (kind === 'ember') {
        for (let i = 0; i < 9; i++) bossBlade(c, 0, .2, 1.53 - (i % 3) * .14, .32, i * TAU / 9, i % 2 ? '#ffb653' : '#f27355', '#b44454');
      } else if (kind === 'geode') {
        // The cart's wheel circles and wood slats are scenery, not extra targets.
        for (const side of [-1, 1]) { circle(c, side * .77, 1.18, .24, '#645164', '#342d43', .045); circle(c, side * .77, 1.18, .13, '#b9adbc', '#65566d', .025); }
        bossPolygon(c, [[-1.3, .6], [1.3, .6], [1.12, 1.12], [-1.12, 1.12]], '#87736b', '#4b414d', .055);
        for (const y of [.75, .94]) { c.beginPath(); c.moveTo(-1.18, y); c.lineTo(1.18, y); c.strokeStyle = '#b49b83'; c.lineWidth = .035; c.stroke(); }
        for (const x of [-.87, 0, .87]) { c.beginPath(); c.moveTo(x, .64); c.lineTo(x, 1.05); c.strokeStyle = '#c9b5a3'; c.lineWidth = .05; c.stroke(); }
        for (const side of [-1, 1]) { circle(c, side * 1.04, .74, .038, '#e2d9c9'); circle(c, side * .99, 1, .035, '#d9d0bf'); }
      } else if (kind === 'briar') {
        c.beginPath(); c.moveTo(-1.38, -1.55); c.bezierCurveTo(-.55, -1.5, .67, -1.79, .41, -1.16); c.quadraticCurveTo(.15, -.63, 0, -.72);
        c.strokeStyle = '#4e6f40'; c.lineWidth = .14; c.stroke(); c.strokeStyle = '#98b46c'; c.lineWidth = .046; c.stroke();
        for (let i = 0; i < 4; i++) { const x = -1.14 + i * .38, y = -1.55 - Math.sin(i) * .1; bossPolygon(c, [[x, y], [x + .08, y - .22], [x + .15, y]], '#5d764c', '#d7deaa', .02); }
        for (const side of [-1, 1]) bossBlade(c, side * .13, -.72, .81, .34, side * 1.25, '#8bb064', '#527644');
      } else if (kind === 'core') {
        c.beginPath(); c.ellipse(0, 0, 1.5, 1.5, 0, 0, TAU); c.fillStyle = '#ffe09715'; c.fill();
      }
    } else if (kind === 'sunny') {
      circle(c, 0, .04, .98, wash, '#d39638', .045); circle(c, 0, .06, .84, skin, '#b98332', .032);
      for (let i = 0; i < 30; i++) { const a = i * 2.39996, k = .18 + Math.sqrt(i / 30) * .59; circle(c, Math.cos(a) * k, .06 + Math.sin(a) * k, .027, '#ad762b'); }
      for (const side of [-1, 1]) { c.beginPath(); c.moveTo(side * .48, .26); c.quadraticCurveTo(side * .61, .3, side * .62, .39); c.strokeStyle = '#9b6526'; c.lineWidth = .025; c.stroke(); }
    } else if (kind === 'root') {
      c.beginPath(); c.moveTo(-.63, -.86); c.bezierCurveTo(-1.17, -.71, -.88, .85, -.5, .98); c.bezierCurveTo(-.22, 1.2, .77, .99, .88, .46); c.bezierCurveTo(1.18, -.33, .59, -.97, -.03, -.9); c.closePath(); c.fillStyle = skin; c.fill(); c.strokeStyle = L.dark; c.lineWidth = .052; c.stroke();
      for (const side of [-1, 1]) for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(side * (.28 + i * .15), -.71); c.bezierCurveTo(side * (.59 + i * .12), -.35, side * (.24 + i * .14), .39, side * (.32 + i * .13), .74); c.strokeStyle = i % 2 ? '#dbc295' : '#8b633c'; c.lineWidth = .032; c.stroke(); }
      for (let i = 0; i < 3; i++) { c.beginPath(); c.ellipse(-.29, -.45, .15 + i * .1, .1 + i * .078, -.28, 0, TAU); c.strokeStyle = i % 2 ? '#dfc491' : '#916536'; c.lineWidth = .035; c.stroke(); }
      // A flower crown belongs to the old knot, rather than a generic floating gold crown.
      for (let i = -2; i <= 2; i++) { const x = i * .32, y = -.94 - .13 * (1 - Math.abs(i) / 2); for (let p = 0; p < 5; p++) { const a = p * TAU / 5; circle(c, x + Math.cos(a) * .085, y + Math.sin(a) * .085, .07, i % 2 ? '#ffc873' : '#ffa5c5', '#db9a83', .012); } circle(c, x, y, .052, '#fff1a0'); }
    } else if (kind === 'puff') {
      c.beginPath(); c.moveTo(-.52, -.33); c.bezierCurveTo(-.64, .3, -.69, .98, -.3, 1.17); c.bezierCurveTo(.5, 1.34, .68, .77, .49, -.3); c.closePath(); c.fillStyle = skin; c.fill(); c.strokeStyle = '#bc9473'; c.lineWidth = .04; c.stroke();
      const down = variant === 'bonnet' ? .3 : 0;
      c.save(); c.translate(0, down);
      c.beginPath(); c.moveTo(-.91, .03); c.bezierCurveTo(-1.08, -.92, -.32, -1.52, 0, -1.67); c.bezierCurveTo(.44, -1.4, 1.1, -.8, .9, .03); c.closePath(); c.fillStyle = '#b27b51'; c.fill(); c.strokeStyle = '#795043'; c.lineWidth = .045; c.stroke();
      for (let row = 0; row < 5; row++) for (let col = -2; col <= 2; col++) {
        const y = -.1 - row * .27, x = col * (.27 - row * .025) + (row % 2) * .07;
        if (Math.abs(x) > .77 - row * .11) continue;
        c.beginPath(); c.ellipse(x, y, .105 - row * .008, .12, col * .06, 0, TAU); c.fillStyle = '#6e4b3c'; c.fill(); c.strokeStyle = '#e2b575'; c.lineWidth = .045; c.stroke();
      }
      c.beginPath(); c.moveTo(-1.12, .09); c.bezierCurveTo(-1.21, -.55, -.62, -1.38, -.21, -1.53); c.lineTo(-.31, -1.26); c.bezierCurveTo(-.86, -.89, -.99, -.29, -.85, .03); c.quadraticCurveTo(-.12, .4, .95, .03); c.lineTo(1.16, .11); c.bezierCurveTo(.91, .71, -.81, .52, -1.12, .09); c.closePath(); c.fillStyle = '#d8dfc3'; c.fill(); c.strokeStyle = '#798873'; c.lineWidth = .035; c.stroke();
      for (let i = -5; i <= 5; i++) circle(c, i * .17, .34 + .12 * (1 - Math.abs(i) / 6), .066, '#fff1d9', '#b9b995', .012);
      for (const side of [-1, 1]) bossBlade(c, side * .49, .65, .53, .17, side * 2.43, '#b8ceac', '#6e8b70');
      c.restore();
      circle(c, -.52, .73, .072, '#e6aa92'); circle(c, .48, .75, .066, '#e6aa92');
    } else if (kind === 'crystal') {
      paintBossHeart(c, L);
      circle(c, 0, .13, .3, '#ffd5eb', '#eb83ba', .026);
    } else if (kind === 'lotus') {
      for (let layer = 0; layer < 2; layer++) for (let i = -3; i <= 3; i++) bossBlade(c, 0, .77 - layer * .21, 1.53 - Math.abs(i) * .13, .34 - layer * .035, i * .38 + layer * .11, layer ? '#ffe7f1' : '#e994c4', '#bd6b9f');
      c.beginPath(); c.moveTo(0, -.84); c.bezierCurveTo(.51, -.63, .72, .15, .37, .64); c.quadraticCurveTo(0, .92, -.41, .59); c.bezierCurveTo(-.77, .06, -.54, -.66, 0, -.84); c.closePath(); c.fillStyle = skin; c.fill(); c.strokeStyle = '#c482ab'; c.lineWidth = .032; c.stroke();
      for (const side of [-1, 1]) bossBlade(c, side * .2, .35, .82, .21, side * 1.8, '#d8c0d5', '#a473a4');
    } else if (kind === 'fossil') {
      c.beginPath();
      for (let i = 0; i < 80; i++) { const a = -1.6 + i * .17, rad = 1.02 * (1 - i / 85); if (!i) c.moveTo(-.21 + Math.cos(a) * rad, -.12 + Math.sin(a) * rad); else c.lineTo(-.21 + Math.cos(a) * rad, -.12 + Math.sin(a) * rad); }
      c.strokeStyle = '#786657'; c.lineWidth = .12; c.stroke(); c.strokeStyle = '#ffe7b9'; c.lineWidth = .04; c.stroke();
      c.beginPath(); c.ellipse(.29, .3, .61, .57, -.15, 0, TAU); c.fillStyle = skin; c.fill(); c.strokeStyle = '#b29474'; c.lineWidth = .034; c.stroke();
      for (let i = -2; i <= 2; i++) { const x = i * .25, y = -1.01 - .13 * (1 - Math.abs(i) / 2); circle(c, x, y, .096, '#fffae6', '#b49b7c', .023); circle(c, x - .023, y - .026, .026, '#ffffff'); }
      c.beginPath(); c.moveTo(-.54, -.93); c.lineTo(.54, -.93); c.strokeStyle = '#b99a66'; c.lineWidth = .06; c.stroke();
    } else if (kind === 'ember') {
      for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 5; i++) bossBlade(c, 0, .12, 1.2 - layer * .23, .52 - layer * .08, i * TAU / 5 + layer * .43, layer === 1 ? '#ffb56c' : layer === 2 ? '#ffe5a0' : '#e25b69', '#c75565');
      circle(c, 0, .08, .52, skin, '#db8960', .028);
      c.beginPath(); c.moveTo(-.79, .39); c.bezierCurveTo(-1.05, .77, -.54, 1.26, -.06, .95); c.bezierCurveTo(.38, 1.45, 1.08, .75, .85, .38); c.strokeStyle = '#ffd188'; c.lineWidth = .12; c.stroke();
      for (let i = 0; i < 7; i++) circle(c, -.69 + i * .23, .87 + Math.sin(i * .6) * .09, .04, '#fff0b9');
    } else if (kind === 'geode') {
      bossPolygon(c, [[-.92, -.75], [-.48, -1.17], [.44, -1.1], [1.05, -.39], [.84, .61], [.3, .83], [-.65, .73], [-1.07, .05]], wash, L.dark, .055);
      bossPolygon(c, [[-.87, -.73], [-.43, -1.08], [.16, -.74], [-.36, -.27], [-.97, -.03]], '#cbbecf');
      bossPolygon(c, [[.44, -1.02], [.98, -.35], [.76, .58], [.43, .25], [.19, -.34]], '#796b8c');
      bossPolygon(c, [[-.52, -.49], [0, -.76], [.55, -.38], [.6, .24], [.1, .67], [-.49, .37], [-.63, -.1]], '#765597', '#514162', .038);
      for (let i = 0; i < 5; i++) { const a = i * TAU / 5; bossCrystal(c, Math.cos(a) * .4, Math.sin(a) * .4, .45, .21, a + Math.PI / 2, { base: '#b77eee', light: '#f2cdff', dark: '#7751b2' }); }
      circle(c, 0, .01, .48, '#d4a2f0', '#8763b4', .026);
      bossPolygon(c, [[-.64, -.99], [-.7, -1.27], [-.28, -1.1], [0, -1.43], [.31, -1.08], [.69, -1.22], [.59, -.99]], '#d3b472', '#8d764f', .035);
    } else if (kind === 'briar') {
      c.beginPath(); c.moveTo(0, -.9); c.bezierCurveTo(-.66, -.96, -1.16, -.05, -1.18, .69); c.bezierCurveTo(-.94, .57, -.75, 1.35, -.43, .94); c.bezierCurveTo(-.17, 1.5, .2, 1.36, .43, .93); c.bezierCurveTo(.78, 1.37, 1.08, .61, 1.22, .71); c.bezierCurveTo(1.14, -.04, .75, -.91, 0, -.9); c.closePath(); c.fillStyle = wash; c.fill(); c.strokeStyle = '#a34080'; c.lineWidth = .05; c.stroke();
      for (const x of [-.6, 0, .6]) { c.beginPath(); c.moveTo(x * .42, -.71); c.bezierCurveTo(x * 1.7, -.1, x * 1.41, .47, x * 1.45, 1); c.strokeStyle = x ? '#e896c7' : '#ffb9dc'; c.lineWidth = .045; c.stroke(); }
      c.beginPath(); c.ellipse(0, -.2, .53, .49, 0, 0, TAU); c.fillStyle = skin; c.fill(); c.strokeStyle = '#c976a9'; c.lineWidth = .026; c.stroke();
      for (const side of [-1, 1]) { c.beginPath(); c.moveTo(side * .26, .9); c.lineTo(side * .32, 1.28); c.strokeStyle = '#8caa68'; c.lineWidth = .044; c.stroke(); circle(c, side * .32, 1.28, .086, '#ffec9f', '#ae9266', .018); }
    } else if (kind === 'core') {
      bossStarPath(c, 1.21, .52); c.fillStyle = wash; c.fill(); c.strokeStyle = '#c29b4a'; c.lineWidth = .046; c.stroke();
      c.save(); c.clip(); bossPolygon(c, [[0, -1.21], [-.25, .04], [-1.2, -.36]], '#fff5c1'); bossPolygon(c, [[.25, .03], [1.15, -.37], [.64, 1.01], [0, .51]], '#ddab4d'); c.restore();
      circle(c, 0, 0, .57, '#d9f4cf', '#e7b866', .03);
      c.beginPath(); for (let i = 0; i < 62; i++) { const a = i * .19, rad = .045 + i / 62 * .4; if (!i) c.moveTo(Math.cos(a) * rad, Math.sin(a) * rad); else c.lineTo(Math.cos(a) * rad, Math.sin(a) * rad); } c.strokeStyle = '#80bca5'; c.lineWidth = .064; c.stroke(); c.strokeStyle = '#f3ffe8'; c.lineWidth = .019; c.stroke();
    }
    c.restore();
  }
  function bossPart(bud, rear, variant = '') {
    const kind = bud.bossKind, r = Number(bud.r) || 24, e = r * 1.92 + 3;
    return atlasSprite(`guardian-rich:${kind}:${r}:${rear ? 'rear' : 'body'}:${variant}`, -e, -e, e, e, c => paintBossPart(c, kind, r, rear, variant));
  }
  function bossBodyPose(ctx, bud, time, still) {
    const s = bossSceneFor(bud), kind = bud.bossKind, mode = s && s.mode || '', t = still ? 0 : time;
    const warning = s && s.warning, winding = warning && Number.isFinite(warning.until) && time < warning.until;
    let tilt = 0, stretch = 1;
    if (!still) {
      if (kind === 'sunny' && mode === 'sleeping') tilt = -.05 + Math.sin(t * 1.5) * .025;
      else if (kind === 'sunny' && mode === 'dizzy') tilt = Math.sin(t * 9) * .095;
      else if (kind === 'ember') tilt = Math.sin(t * (mode === 'dive' ? 7 : 3.5)) * (mode === 'dive' ? .18 : .075);
      else if (kind === 'briar') tilt = Math.sin(t * 2.2) * .065;
      else if (kind === 'lotus') tilt = Math.sin(t * 2) * .045;
      else if (kind === 'crystal' && bud.real !== false) stretch = 1 + Math.pow(Math.max(0, Math.sin(t * 5.1)), 6) * .035;
      else if (kind === 'core' && mode === 'supernova') stretch = 1 + Math.sin(t * 8) * .025;
      if (winding && kind === 'root') tilt = -.07;
    }
    if (tilt || stretch !== 1) { ctx.translate(bud.x, bud.y); ctx.rotate(tilt); ctx.scale(stretch, stretch); ctx.translate(-bud.x, -bud.y); }
  }
  // Guardians read big (overhaul stage 3): the rear leaves and a soft presence glow are drawn 1.6x round the guardian's
  // middle, the body and face 1.15x. Draw scale only: the hit circle (r + the seed's 5.5) never changes. qa/test-boss-art
  // measures that the body stays a fair match for it: its median drawn radius is about r today, so 1.15x keeps a seed
  // from sinking visibly into the face before it blooms it, while the larger outer leaves make the silhouette grand.
  // Puff's tufts and Briar's thorns reach further out than the other bodies (median drawn radius 29 and 28 against r 25
  // and 26), so those two are drawn 1.05x: their median stays inside the hit circle (r + 5.5) and three quarters of the
  // outline within 3 px of it (scratch/s34/bossfit2.cjs). Hit circles never change.
  const GUARDIAN = Object.freeze({ rear: 1.6, body: 1.15, fit: Object.freeze({ puff: 1.05, briar: 1.05 }) });
  function guardianBody(bud) { return GUARDIAN.fit[bud.bossKind] || GUARDIAN.body; }
  function guardianScale(ctx, bud, k) { ctx.translate(bud.x, bud.y); ctx.scale(k, k); ctx.translate(-bud.x, -bud.y); }
  function presenceSprite(color) {
    return atlasSprite(`guardian-presence:${color}`, -60, -60, 60, 60, g => {
      const glow = g.createRadialGradient(0, 0, 8, 0, 0, 60);
      glow.addColorStop(0, color + '66'); glow.addColorStop(.45, color + '33'); glow.addColorStop(1, color + '00');
      g.fillStyle = glow; g.fillRect(-60, -60, 120, 120);
    });
  }
  function drawGuardianPresence(ctx, bud, color, time, still) {
    const r = Number(bud.r) || 24, k = r * GUARDIAN.rear * 1.55 / 60 * (still ? 1 : 1 + Math.sin(time * 1.9) * .04), sprite = presenceSprite(color);
    if (!sprite) return;
    ctx.save(); ctx.translate(bud.x, bud.y); ctx.scale(k, k); blit(ctx, sprite); ctx.restore();
  }
  function drawBossBody(ctx, bud, time = 0, still = true) {
    if (!bossLook(bud)) return false;
    const s = bossSceneFor(bud), variant = bud.bossKind === 'puff' && s && s.mode === 'bonnet' ? 'bonnet' : '';
    ctx.save(); bossBodyPose(ctx, bud, time, still);
    if (bossTilt.bud === bud && bossTilt.angle) { ctx.translate(bud.x, bud.y); ctx.rotate(bossTilt.angle); ctx.translate(-bud.x, -bud.y); }
    ctx.translate(bud.x, bud.y); const sprite = bossPart(bud, false, variant);
    if (sprite) blit(ctx, sprite); else paintBossPart(ctx, bud.bossKind, Number(bud.r) || 24, false, variant);
    ctx.restore(); return true;
  }
  function paintTargetPart(c, role, kind, r, lit, real) {
    const L = BOSS_LOOKS[kind] || BOSS_LOOKS.core;
    c.save(); c.scale(r, r); c.lineCap = 'round'; c.lineJoin = 'round';
    if (role === 'bubble') {
      const g = c.createRadialGradient(-.33, -.4, .05, .18, .26, 1.3); g.addColorStop(0, '#ffffff55'); g.addColorStop(.55, '#c0ecff0c'); g.addColorStop(1, '#9bd8ff88');
      circle(c, 0, 0, .96, g, '#eaf9ff', .04); circle(c, 0, 0, 1.02, null, '#78bada', .022);
      c.beginPath(); c.arc(0, 0, .82, -2.54, -1.72); c.strokeStyle = '#ffffff'; c.lineWidth = .07; c.stroke();
      c.font = '.45px Fredoka'; c.textAlign = 'center'; c.fillStyle = '#f3fcff'; c.fillText('z', .49, -.51);
      c.font = '.27px Fredoka'; c.fillText('z', .18, -.72);
    } else if (role === 'heart') {
      paintBossHeart(c, L);
      if (real) { circle(c, 0, .08, .2, '#fff0fc', '#ffb2d8', .022); }
    } else if (role === 'lantern') {
      c.beginPath(); c.moveTo(-.72, -.74); c.quadraticCurveTo(0, -1.1, .73, -.74); c.lineTo(.61, -.56); c.lineTo(-.62, -.56); c.closePath(); c.fillStyle = '#6da885'; c.fill(); c.strokeStyle = '#3c725e'; c.lineWidth = .045; c.stroke();
      const g = c.createRadialGradient(-.25, -.3, .05, .15, .16, .93); g.addColorStop(0, lit ? '#fffde1' : '#dde5c7'); g.addColorStop(.45, lit ? '#ffe58a' : '#b1bd9d'); g.addColorStop(1, lit ? '#d79f43' : '#7b947d');
      c.beginPath(); c.moveTo(-.53, -.58); c.bezierCurveTo(-.9, -.1, -.57, .75, 0, .87); c.bezierCurveTo(.62, .69, .87, -.13, .5, -.58); c.closePath(); c.fillStyle = g; c.fill(); c.strokeStyle = '#608f71'; c.lineWidth = .044; c.stroke();
      c.beginPath(); c.moveTo(-.21, -.49); c.quadraticCurveTo(-.48, -.05, -.26, .56); c.strokeStyle = '#fffceb'; c.lineWidth = .065; c.stroke();
      for (let i = 0; i < 4; i++) circle(c, -.16 + i * .1, .14 + Math.sin(i * 1.2) * .16, .105 - i * .011, lit ? '#fffce4' : '#879c79', '#bdac68', .02);
      c.beginPath(); c.arc(0, -.88, .19, Math.PI, 0); c.strokeStyle = '#4f8064'; c.lineWidth = .055; c.stroke();
    } else if (role === 'plate') {
      const fill = kind === 'fossil' ? '#e8d3ae' : '#afa1b6', edge = kind === 'fossil' ? '#9e8160' : '#6d5b7d';
      bossPolygon(c, [[-.83, -.47], [-.44, -.94], [.53, -.74], [.93, -.1], [.57, .81], [-.52, .83], [-.96, .13]], fill, edge, .055);
      bossPolygon(c, [[-.83, -.47], [-.44, -.94], [.17, -.58], [-.06, .06], [-.88, .12]], kind === 'fossil' ? '#fff1d1' : '#e4d4e7');
      bossPolygon(c, [[.53, -.74], [.93, -.1], [.57, .81], [.13, .35]], kind === 'fossil' ? '#c7b088' : '#84718f');
      c.beginPath(); c.moveTo(-.4, -.54); c.lineTo(-.11, -.28); c.lineTo(-.28, .03); c.lineTo(.19, .25); c.strokeStyle = edge; c.lineWidth = .055; c.stroke();
    } else if (role === 'satellite') {
      bossStarPath(c, .98, .5); c.fillStyle = lit ? '#ffe388' : '#949caf'; c.fill(); c.strokeStyle = lit ? '#b5893e' : '#62667c'; c.lineWidth = .07; c.stroke();
      bossStarPath(c, .73, .53); c.fillStyle = lit ? '#fff6c4' : '#c1c5d0'; c.fill(); circle(c, 0, .02, .17, lit ? '#a5dab9' : '#929eac', '#708aa0', .025);
    } else if (role === 'vine') {
      circle(c, 0, 0, .63, '#96ba6b', '#537b44', .046); bossHeartPath(c); c.save(); c.scale(.47, .47); c.fillStyle = '#f6a1c3'; c.fill(); c.restore();
      for (const side of [-1, 1]) bossBlade(c, side * .24, .08, .9, .24, side * 1.25, '#b9d78c', '#689451');
    }
    c.restore();
  }
  function drawBossTarget(ctx, bud, state, time, still, kitArt = null, quality = 0) {
    if (!bud.bossPart || bud.visible === false || bud.hidden || state.bossState && state.bossState.boss && state.bossState.boss.bloomed || bud.bloomed && !['lantern', 'satellite'].includes(bud.bossPart)) return;
    if (kitArt && kitArt.part(ctx, state, bud, time, still, FOE_KIT, quality)) return;
    const role = bud.bossPart, kind = bud.bossKind || state.bossState && state.bossState.kind || 'core', r = Math.max(3, Number(bud.r) || 12);
    const lit = !bud.bloomed && bud.lit !== false && !(bud.hp === 0), real = bud.real !== false;
    ctx.save(); ctx.translate(bud.x, bud.y);
    if (bud.bloomed && role === 'satellite') ctx.globalAlpha *= .28;
    if (bud.bloomed && role === 'lantern') ctx.globalAlpha *= .45;
    if (!still && role === 'heart' && real) { const beat = 1 + Math.pow(Math.max(0, Math.sin(time * 5.1)), 6) * .045; ctx.scale(beat, beat); }
    // All target art is centred on the physical part, including the unlit satellite and guttered lantern.
    const sprite = bossTargetSprite(role, kind, r, lit, real);
    if (sprite) blit(ctx, sprite); else paintTargetPart(ctx, role, kind, r, lit, real);
    if (role === 'heart') {
      const main = state.bossState && state.bossState.boss, face = { ...bud, x: 0, y: 0, hp: main ? main.hp : 1, maxHp: main ? main.maxHp : 1 };
      if (!(kitArt && kitArt.face(ctx, state, face, time, still, FOE_KIT, quality))) drawBossFace(ctx, face, time, still);
    }
    if (!bud.bloomed && Number(bud.maxHp) > 1) {
      const fraction = clamp((Number(bud.hp) || 0) / bud.maxHp, 0, 1);
      ctx.beginPath(); ctx.arc(0, 0, r + 3.5, -.5 * Math.PI, -.5 * Math.PI + TAU * fraction); ctx.strokeStyle = '#fff4c5'; ctx.lineWidth = 1.4; ctx.stroke();
    }
    ctx.restore();
  }
  function bossTargetSprite(role, kind, r, lit = true, real = true) {
    const e = r * 1.45 + 3, key = `boss-target:${role}:${kind}:${r}:${lit}:${real}`;
    return atlasSprite(key, -e, -e, e, e, c => paintTargetPart(c, role, kind, r, lit, real));
  }
  function drawBossSupports(ctx, state, time, still) {
    const s = state.bossState, boss = (state.buds || []).find(bud => bud.boss && !bud.bloomed);
    if (!s || !boss) return;
    ctx.save(); ctx.lineCap = 'round';
    if (s.kind === 'root' && s.mode === 'burrow' && Number.isFinite(s.station)) {
      ctx.beginPath(); ctx.ellipse(s.station, boss.y + boss.r * .7, boss.r * 1.1, boss.r * .4, 0, 0, TAU); ctx.fillStyle = '#4b352b'; ctx.fill(); ctx.strokeStyle = '#d2ac6b'; ctx.lineWidth = 2; ctx.stroke();
    }
    // Heart vines attach only to living parts/patches actually owned by this controller.
    if (s.kind === 'briar') for (const part of state.buds || []) {
      if (!part.bossPart || part.bossPart !== 'vine' || part.visible === false || part.bloomed && !part.regrowAt) continue;
      ctx.beginPath(); ctx.moveTo(boss.x, boss.y + boss.r * .6); ctx.bezierCurveTo(boss.x + (part.x - boss.x) * .2, boss.y + 48, part.x - 10, part.y - 20, part.x, part.y);
      ctx.strokeStyle = '#405f3e'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#9ac37c'; ctx.lineWidth = 1.7; ctx.stroke();
      if (!still && part.lit !== false) { const k = time * .45 % 1; circle(ctx, boss.x * (1 - k) + part.x * k, (boss.y + boss.r) * (1 - k) + part.y * k, 2.2, '#f6d5b0'); }
    }
    if (s.kind === 'briar') for (const patch of s.patches || []) {
      if (patch.cut) continue;
      const cluster = (state.buds || []).filter(part => part.group === patch.group && part.healing && (!part.bloomed || part.regrowAt));
      if (!cluster.length) continue;
      const x = cluster.reduce((sum, part) => sum + part.x, 0) / cluster.length, y = cluster.reduce((sum, part) => sum + part.y, 0) / cluster.length;
      ctx.beginPath(); ctx.moveTo(boss.x, boss.y + boss.r * .6); ctx.bezierCurveTo(boss.x + (x - boss.x) * .2, boss.y + 48, x - 10, y - 20, x, y);
      ctx.strokeStyle = '#43613b'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#a2c77c'; ctx.lineWidth = 1.6; ctx.stroke();
      if (!still && Number(patch.healAt) - Number(s.age) < 2) { const k = time * .65 % 1; circle(ctx, x * (1 - k) + boss.x * k, y * (1 - k) + (boss.y + boss.r * .4) * k, 2.5, '#ffe4bb'); }
    }
    if (s.kind === 'lotus') for (const part of state.buds || []) if (part.bossPart === 'lantern' && part.visible !== false) {
      ctx.beginPath(); ctx.moveTo(boss.x + boss.r * .55, boss.y + boss.r * .35); ctx.quadraticCurveTo(part.x - 14, part.y - 29, part.x, part.y - part.r);
      ctx.strokeStyle = '#4a8064'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = '#bad99f'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    if (s.kind === 'core' && s.mode === 'domed') {
      const r = Math.max(boss.r + 8, Number(s.domeRadius) || boss.r * 1.55);
      circle(ctx, boss.x, boss.y, r, '#9bdff51b', '#c6f6ff', 1.8);
      ctx.beginPath(); ctx.arc(boss.x, boss.y, r - 5, -2.7, -1.8); ctx.strokeStyle = '#effcff'; ctx.lineWidth = 3; ctx.stroke();
      // Only lit real satellite colliders sustain the dome: these lines never create extra targets.
      for (const part of state.buds || []) if (part.bossPart === 'satellite' && part.lit !== false && !part.bloomed && part.visible !== false) {
        ctx.beginPath(); ctx.moveTo(boss.x, boss.y); ctx.lineTo(part.x, part.y); ctx.strokeStyle = '#c1ecfb55'; ctx.lineWidth = 1; ctx.stroke();
      }
    }
    ctx.restore();
  }
  function drawBossDefense(ctx, bud, state, time, still) {
    const s = state.bossState;
    if (!s || s.kind !== bud.bossKind) return;
    const r = Number(bud.r) || 26;
    ctx.save(); ctx.translate(bud.x, bud.y); ctx.lineCap = 'round';
    if (s.kind === 'fossil' && Number.isFinite(s.lockAngle)) {
      const lockR = r + 12, gap = Math.acos(.25), angle = s.lockAngle;
      ctx.rotate(angle); ctx.beginPath(); ctx.arc(0, 0, lockR, gap, TAU - gap); ctx.strokeStyle = '#f8ecd3'; ctx.lineWidth = 5; ctx.stroke();
      ctx.strokeStyle = s.lockStage === 1 ? '#e6b452' : '#9b8b78'; ctx.lineWidth = 2.5; ctx.stroke();
      for (const a of [gap, -gap]) { const x = Math.cos(a) * lockR, y = Math.sin(a) * lockR; circle(ctx, x, y, 3.2, s.lockStage === 1 ? '#fff3a2' : '#c9c1b3', '#7e7465', 1); }
    }
    if (s.kind === 'ember' && s.mode === 'flame') {
      const k = still ? .5 : .5 + Math.sin(time * 5) * .16;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(side * r * .8, r * .53); ctx.bezierCurveTo(side * r * 1.45, r * .04, side * r * 1.04, -r * .5, side * r * .9, -r * (1.3 + k * .12));
        ctx.bezierCurveTo(side * r * .65, -r * .64, side * r * .65, -r * .3, side * r * .48, -r * .3); ctx.strokeStyle = '#fff7bc'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#ffb75a'; ctx.lineWidth = 2; ctx.stroke();
      }
    }
    if (s.kind === 'briar' && s.mode === 'sealed') {
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(side * r * 1.18, r); ctx.bezierCurveTo(side * r * 1.4, -r * .1, side * r * .76, -r * 1.38, 0, -r * 1.18); ctx.strokeStyle = '#40673f'; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = '#a3c080'; ctx.lineWidth = 1.4; ctx.stroke(); }
      for (let i = 0; i < 9; i++) { const a = i * TAU / 9, x = Math.cos(a) * r * 1.15, y = Math.sin(a) * r * 1.15; bossPolygon(ctx, [[x, y], [x + Math.cos(a) * 6, y + Math.sin(a) * 6], [x + Math.sin(a) * 3, y - Math.cos(a) * 3]], '#648549', '#dae3a5', .9); }
    }
    if (s.kind === 'core' && s.mode === 'domed') {
      const dome = Math.max(r + 8, Number(s.domeRadius) || r * 1.55);
      circle(ctx, 0, 0, dome, '#b8e9ff0d', '#c5efff', 1.6);
      ctx.beginPath(); ctx.ellipse(0, 0, dome * .42, dome, -.27, -.5, 2.9); ctx.strokeStyle = '#d6faff66'; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, dome - 4, -2.7, -1.75); ctx.strokeStyle = '#f1fcff'; ctx.lineWidth = 2.4; ctx.stroke();
    }
    ctx.restore();
  }
  function bossFlowerEffect(bud, time) {
    const effect = bud && bud.bossFlowerEffect;
    if (!effect || !BOSS_LOOKS[effect.kind] || bud.bloomed || bud.hidden || bud.visible === false || bud.boss || bud.bossPart || bud.gift || bud.puff || bud.geode || bud.gem) return null;
    return Number.isFinite(effect.at) && Number.isFinite(effect.until) && time >= effect.at && time < effect.until ? effect : null;
  }
  function paintFlowerEffectMark(c, kind) {
    const look = BOSS_LOOKS[kind];
    c.translate(12, 12); c.lineCap = 'round'; c.lineJoin = 'round';
    circle(c, 0, 0, 9.3, '#fffaf0', look.dark, 1.15);
    c.strokeStyle = look.ink; c.fillStyle = look.base; c.lineWidth = 1.4;
    if (kind === 'sunny') {
      circle(c, 0, 0, 2.7, '#ffd34c', look.dark, 1);
      for (let i = 0; i < 8; i++) { const a = i * TAU / 8; c.beginPath(); c.moveTo(Math.cos(a) * 4.3, Math.sin(a) * 4.3); c.lineTo(Math.cos(a) * 6.3, Math.sin(a) * 6.3); c.stroke(); }
    } else if (kind === 'root') {
      for (const side of [-1, 1]) { c.beginPath(); c.moveTo(side * 6.3, -3); c.lineTo(side * 2.2, 0); c.lineTo(side * 6.3, 3); c.stroke(); }
    } else if (kind === 'puff') {
      c.beginPath(); c.moveTo(-5.8, .2); c.bezierCurveTo(-5.2, -7, 5.2, -7, 5.8, .2); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(-1.8, 1); c.lineTo(-1.5, 5.5); c.lineTo(1.7, 5.5); c.lineTo(2, 1); c.stroke();
      for (const [x, y] of [[-2.4, -1.8], [1.9, -2.7]]) circle(c, x, y, .9, '#fff6e2');
    } else if (kind === 'crystal' || kind === 'geode') {
      bossPolygon(c, [[0, -6.6], [5.4, -1.7], [3.2, 5], [-3.2, 5], [-5.4, -1.7]], look.light, look.ink, 1.1);
      c.beginPath(); c.moveTo(0, -6.6); c.lineTo(1.8, -.8); c.lineTo(0, 5); c.lineTo(-1.8, -.8); c.closePath(); c.fillStyle = look.base; c.fill();
      if (kind === 'geode') { c.beginPath(); c.moveTo(3.7, 3.7); c.lineTo(7.3, 3.7); c.moveTo(5.5, 1.9); c.lineTo(5.5, 5.5); c.stroke(); }
    } else if (kind === 'lotus') {
      c.strokeStyle = '#388b78'; c.beginPath(); c.moveTo(0, 5.5); c.lineTo(0, -5.2); c.moveTo(-3, -2.2); c.lineTo(0, -5.2); c.lineTo(3, -2.2); c.stroke();
      leaf(c, -1, 4, 5.7, 2.7, -1.05, '#83cbb2', '#388b78'); leaf(c, 1, 4, 5.7, 2.7, 1.05, '#b2ddbd', '#388b78');
    } else if (kind === 'fossil') {
      c.beginPath(); c.arc(0, 0, 5.7, -.5, 4.8); c.arc(0, 0, 3.5, 4.8, .1, true); c.arc(.2, 0, 1.5, .1, 4.4); c.stroke();
    } else if (kind === 'ember') {
      c.beginPath(); c.moveTo(.1, -6.7); c.bezierCurveTo(1, -2.3, 6.1, -1.6, 4.5, 3.5); c.bezierCurveTo(2, 7.1, -5.9, 4.7, -4.5, .2); c.quadraticCurveTo(-1, 2, .1, -6.7); c.closePath(); c.fill(); c.stroke();
      c.beginPath(); c.moveTo(0, -.1); c.quadraticCurveTo(3.1, 4, -.9, 4.8); c.strokeStyle = '#fff0ab'; c.stroke();
    } else if (kind === 'briar') {
      c.beginPath(); c.moveTo(-4.7, 5.6); c.bezierCurveTo(6.1, 5.2, -6.4, -4.3, 4.9, -5.6); c.stroke();
      for (const [x, y, side] of [[-2.2, 2.4, -1], [.3, -1.3, 1], [2.5, -4.3, -1]]) bossPolygon(c, [[x, y], [x + side * 3.1, y - 2.4], [x + .8, y - 1.4]], '#71984d', look.ink, .7);
    } else if (kind === 'core') {
      sparkle(c, -2.8, -1.8, 4.3, '#b8a0e5', .1); sparkle(c, 3.5, 2.4, 4.3, '#ffd36a', .1);
    }
  }
  function drawFlowerEffectMark(ctx, kind, x, y, size) {
    if (!BOSS_LOOKS[kind]) return;
    const sprite = stageSprite(`guardian:flower-mark:${kind}`, 24, 24, c => paintFlowerEffectMark(c, kind));
    if (sprite) ctx.drawImage(sprite.surface, x - size / 2, y - size / 2, size, size);
    else { ctx.save(); ctx.translate(x - size / 2, y - size / 2); ctx.scale(size / 24, size / 24); paintFlowerEffectMark(ctx, kind); ctx.restore(); }
  }
  function drawBossFlowerWarning(ctx, state, time, still) {
    const warning = state.bossState && state.bossState.flowerWarning;
    if (!warning || !BOSS_LOOKS[warning.kind] || !Number.isFinite(warning.at) || !Number.isFinite(warning.until) || time < warning.at || time >= warning.until) return;
    const look = BOSS_LOOKS[warning.kind], span = Math.max(.1, Math.min(Number(root.BloomBosses && root.BloomBosses.telegraph) || 1.3, warning.until - warning.at));
    const progress = clamp(1 - (warning.until - time) / span, 0, 1);
    const buds = Array.isArray(state.buds) ? state.buds : [];
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const target of Array.isArray(warning.targets) ? warning.targets.slice(0, 4) : []) {
      const bud = buds.find(item => item.id === target.id);
      if (!bud || bud.bloomed || bud.hidden || bud.visible === false || bud.boss || bud.bossPart || bud.gift || !Number.isFinite(bud.x) || !Number.isFinite(bud.y)) continue;
      const radius = Math.max(2, Number(bud.r) || 13) + 5;
      ctx.setLineDash([3, 3]); circle(ctx, bud.x, bud.y, radius, null, '#fff8dc', 3.3); circle(ctx, bud.x, bud.y, radius, null, look.dark, 1.3); ctx.setLineDash([]);
      if (!still) { ctx.beginPath(); ctx.arc(bud.x, bud.y, radius + 3, -Math.PI / 2, -Math.PI / 2 + TAU * progress); ctx.strokeStyle = look.base; ctx.lineWidth = 1.8; ctx.stroke(); }
      drawFlowerEffectMark(ctx, warning.kind, bud.x + radius * .72, bud.y - radius * .72, 15);
      if (warning.kind === 'core' && Number.isFinite(target.echoX) && Number.isFinite(target.echoY) && Number.isFinite(target.echoR)) {
        const r = Math.max(2, target.echoR);
        ctx.setLineDash([3, 3]); ctx.beginPath();
        for (let i = 0; i < 8; i++) { const a = -Math.PI / 2 + i * TAU / 8, length = i % 2 ? r * .44 : r; const x = target.echoX + Math.cos(a) * length, y = target.echoY + Math.sin(a) * length; if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y); }
        ctx.closePath(); ctx.strokeStyle = '#fff8dc'; ctx.lineWidth = 3.3; ctx.stroke(); ctx.strokeStyle = '#a780d0'; ctx.lineWidth = 1.3; ctx.stroke(); ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }
  function drawVeiledFlower(ctx, bud, radius, time, effect) {
    const type = FLOWERS[bud.type] ? bud.type : 'coral';
    ctx.save(); ctx.globalAlpha *= clamp(Number(effect.opacity) || .4, .25, .6);
    drawFlower(ctx, bud.x, bud.y, radius, type, 0, time, flowerVariants.get(bud)); ctx.restore();
    // The faded fill remains a real target: its original silhouette and circular hit boundary stay solid.
    ctx.save(); ctx.translate(bud.x, bud.y); closedBudPath(ctx, radius, type);
    ctx.strokeStyle = '#fff6e9'; ctx.lineWidth = 2.8; ctx.stroke(); ctx.strokeStyle = FLOWERS[type].dark; ctx.lineWidth = 1.1; ctx.stroke();
    circle(ctx, 0, 0, radius + 2.4, null, '#fff7e9', 1.2); ctx.restore();
  }
  function drawBossFlowerAccent(ctx, bud, effect) {
    // Real shell, armor-ring, briar and ignition renderers already show those physical modifiers.
    if (!effect || !['sunny', 'root', 'crystal', 'lotus', 'core'].includes(effect.kind)) return;
    const r = Number(bud.r) || 13;
    drawFlowerEffectMark(ctx, effect.kind, bud.x + r + 4, bud.y - r - 3, 12);
  }
  function drawIgnitedBud(ctx, bud, state, time, still) {
    const s = state.bossState, effect = bossFlowerEffect(bud, time);
    const remaining = effect && effect.kind === 'ember' ? effect.until - time : s && s.kind === 'ember' ? Number(bud.bossFlameUntil) - Number(s.age) : 0;
    if (bud.bloomed || !(remaining > 0)) return;
    // Fire follows the actual warned escort. It adds no target, armor or collision geometry.
    const sprite = stageSprite('guardian:ignited-escort', 38, 38, c => {
      c.lineJoin = 'round';
      for (const [x, y, size] of [[9, 20, 6], [19, 15, 8], [29, 21, 5.5]]) {
        c.beginPath(); c.moveTo(x, y - size * 1.8); c.bezierCurveTo(x + size * .15, y - size * .7, x + size, y - size * .3, x + size * .64, y + size * .32);
        c.quadraticCurveTo(x, y + size, x - size * .62, y + size * .3); c.bezierCurveTo(x - size, y - size * .36, x - size * .25, y - size * .7, x, y - size * 1.8);
        c.fillStyle = '#ffa55f9c'; c.fill(); c.strokeStyle = '#ffe7a8'; c.lineWidth = 1.15; c.stroke();
        c.beginPath(); c.moveTo(x, y - size * .3); c.quadraticCurveTo(x + size * .4, y + size * .7, x - size * .22, y + size * .35); c.strokeStyle = '#fff7c6'; c.lineWidth = 1.8; c.stroke();
      }
    });
    if (!sprite) return;
    const size = (Number(bud.r) || 13) / 13, breathe = still ? 1 : .96 + Math.sin(time * 4 + bud.x * .03) * .035;
    ctx.save(); ctx.globalAlpha *= Math.min(1, remaining / .3) * .82;
    ctx.translate(bud.x, bud.y - (Number(bud.r) || 13) * .25); ctx.scale(size * breathe, size);
    ctx.drawImage(sprite.surface, -19, -26, 38, 38); ctx.restore();
  }
  function drawBossGestures(ctx, bud, time, still) {
    const s = bossSceneFor(bud), kind = bud.bossKind, r = Number(bud.r) || 26;
    if (!s || !['ember', 'geode', 'fossil'].includes(kind)) return;
    ctx.save(); bossBodyPose(ctx, bud, time, still); ctx.translate(bud.x, bud.y); ctx.scale(r, r); ctx.lineCap = 'round';
    if (kind === 'ember') {
      const wind = s.warning && time < s.warning.until, snap = still ? .3 : s.mode === 'dive' ? .25 : wind ? .7 : .35 + Math.sin(time * 6) * .14;
      for (const side of [-1, 1]) {
        cArm(side, snap);
        ctx.save(); ctx.translate(side * 1.21, .14); ctx.rotate(side * (.42 + snap));
        bossBlade(ctx, 0, .23, .76, .29, -.26 - snap * .12, '#8ea65c', '#486e45');
        bossBlade(ctx, 0, .23, .67, .25, .34 + snap * .24, '#c0d283', '#6c894f');
        ctx.restore();
      }
    } else if (kind === 'geode') {
      // Wheel spokes turn with the controller's movement clock; the plates remain separate live parts.
      const spin = still ? 0 : Number(s.moveAge == null ? s.age : s.moveAge) * 2.4;
      for (const side of [-1, 1]) { ctx.save(); ctx.translate(side * .77, 1.18); ctx.rotate(spin); for (let i = 0; i < 3; i++) { const a = i * TAU / 3; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * .15, Math.sin(a) * .15); ctx.strokeStyle = '#e0d2c5'; ctx.lineWidth = .025; ctx.stroke(); } ctx.restore(); }
      ctx.beginPath(); ctx.moveTo(-1.68, 1.44); ctx.lineTo(1.68, 1.44); ctx.strokeStyle = '#786c7f'; ctx.lineWidth = .08; ctx.stroke(); ctx.strokeStyle = '#d3c3d8'; ctx.lineWidth = .022; ctx.stroke();
    } else if (s.mode === 'jet') {
      const direction = Number.isFinite(s.jetFrom) && Number.isFinite(s.jetTo) && s.jetTo < s.jetFrom ? 1 : -1;
      const puff = still ? .5 : (Number(s.age) || 0) * 4 % 1;
      for (let i = 0; i < 4; i++) { ctx.globalAlpha *= .8; circle(ctx, direction * (1.02 + i * .22 + puff * .08), .48 + Math.sin(i * 1.4) * .12, .11 - i * .014, '#e9f6f188', '#c4e3d8', .017); }
    }
    ctx.restore();
    function cArm(side, snap) { ctx.beginPath(); ctx.moveTo(side * .6, .14); ctx.quadraticCurveTo(side * .86, .42 - snap * .3, side * 1.21, .17); ctx.strokeStyle = '#718a4d'; ctx.lineWidth = .09; ctx.stroke(); ctx.strokeStyle = '#c3d98e'; ctx.lineWidth = .027; ctx.stroke(); }
  }
  function drawRootWall(ctx, wall) {
    const length = Math.max(8, Number(wall.length) || 64);
    ctx.save(); ctx.translate(wall.x, wall.y); ctx.rotate(Number(wall.angle) || 0); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-length / 2, 0); ctx.bezierCurveTo(-length * .18, -3, length * .17, 3, length / 2, 0);
    ctx.strokeStyle = '#624b30'; ctx.lineWidth = 9; ctx.stroke(); ctx.strokeStyle = '#bd9660'; ctx.lineWidth = 4.5; ctx.stroke(); ctx.strokeStyle = '#e7c990'; ctx.lineWidth = 1.2; ctx.stroke();
    for (let i = -2; i <= 2; i++) { const x = i * length / 6, side = i % 2 ? 1 : -1; ctx.beginPath(); ctx.moveTo(x, 0); ctx.quadraticCurveTo(x - 1, side * 7, x + 7, side * 10); ctx.strokeStyle = '#947348'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.restore();
  }
  function activeBossWarning(state, time) {
    const w = state.bossWarning || state.bossState && state.bossState.warning;
    return !w || !Number.isFinite(w.until) || !(time < w.until) || !Number.isFinite(w.x) || !Number.isFinite(w.y) ? null : w;
  }
  // The move's ground marks: dashed footprints on its targets with a filling timer ring, under the flowers.
  function drawBossWarning(ctx, state, time, still) {
    const w = activeBossWarning(state, time);
    if (!w) return;
    const L = BOSS_LOOKS[w.kind] || BOSS_LOOKS.sunny, span = Math.max(.1, Math.min(Number(root.BloomBosses && root.BloomBosses.telegraph) || 1.3, w.until - (Number(w.at) || 0)));
    const p = clamp(1 - (w.until - time) / span, 0, 1);
    ctx.save(); ctx.lineCap = 'round';
    for (const t of Array.isArray(w.targets) ? w.targets.slice(0, 12) : []) {
      // Ordinary-flower tells have their own live-position marks, including Core copy destinations. Old Sunny's portal
      // marks sit just above his sprout rings, and his kit draws an opening portal there as their tell.
      if (t.effect || t.role === 'flower-effect' || t.role === 'portal' || !Number.isFinite(t.x) || !Number.isFinite(t.y)) continue;
      const radius = Math.max(8, Number(t.r) || 14) + 7;
      // A dashed footprint denotes an upcoming hazard, distinct from the seed's lock-on arrowheads.
      ctx.setLineDash([4, 4]); circle(ctx, t.x, t.y, radius, null, '#fff6ce', 4); circle(ctx, t.x, t.y, radius, null, '#b55c67', 2); ctx.setLineDash([]);
      if (!still) { ctx.beginPath(); ctx.arc(t.x, t.y, radius + 5, -Math.PI / 2, -Math.PI / 2 + TAU * p); ctx.strokeStyle = L.base; ctx.lineWidth = 2; ctx.stroke(); }
    }
    ctx.restore();
  }
  // The move's words, drawn after the pieces (and the kits' over hooks) and before aiming feedback and floaters, so a
  // flower sitting on the label spot never covers them. The ground marks above stay under the flowers.
  function drawBossWarningLabel(ctx, state, time) {
    const w = activeBossWarning(state, time);
    if (!w) return;
    const L = BOSS_LOOKS[w.kind] || BOSS_LOOKS.sunny;
    ctx.save();
    const text = String(w.text || 'A guardian is stirring'), tf = '600 12px Fredoka';
    ctx.font = tf; const width = Math.min(310, Math.max(130, ctx.measureText(text).width + 28)), x = clamp(w.x, width / 2 + 10, 410 - width / 2), y = clamp(w.y + 61, 45, 395);
    const sprite = stageSprite(`warning-rich:${w.kind}:${text}:${width}`, Math.ceil(width + 6), 32, c => {
      roundRect(c, 3, 3, width, 26, 10); c.fillStyle = '#fff6df'; c.fill(); c.strokeStyle = L.dark; c.lineWidth = 1.5; c.stroke();
      c.font = tf; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = L.ink; c.fillText(text, width / 2 + 3, 16, width - 18);
    });
    if (sprite) ctx.drawImage(sprite.surface, x - sprite.w / 2, y - 16, sprite.w, sprite.h);
    else { roundRect(ctx, x - width / 2, y - 13, width, 26, 10); ctx.fillStyle = '#fff6df'; ctx.fill(); ctx.strokeStyle = L.dark; ctx.lineWidth = 1.5; ctx.stroke(); ctx.font = tf; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = L.ink; ctx.fillText(text, x, y, width - 18); }
    ctx.restore();
  }

  // Legacy endless-mode bosses retain their leaves and crown. Campaign guardians use the atlas above.
  // Its mood follows its health: determined brows and gritted teeth at half, then sweat and a shiver near the end.
  function bossMood(bud) {
    const max = Math.max(1, Number(bud.maxHp) || 1), health = clamp((Number(bud.hp) || 0) / max, 0, 1);
    return { determined: health <= .5, sweat: health <= .2 };
  }
  // The shiver: a +/-.04 rad wobble at 6 Hz around the bloom's middle, shared by its leaves, face and crown.
  // The ring and crown are drawn without the clock, so the face leaves its tilt here for them.
  const bossTilt = { bud: null, angle: 0 };
  function bossWobble(ctx, bud, time, still) {
    const angle = still || !bossMood(bud).sweat ? 0 : Math.sin(time * TAU * 6) * .04;
    bossTilt.bud = bud; bossTilt.angle = angle;
    if (angle) { ctx.translate(bud.x, bud.y); ctx.rotate(angle); ctx.translate(-bud.x, -bud.y); }
  }
  function drawBossLeaves(ctx, bud, time, still) {
    const r = Number(bud.r) || 24, sway = still ? 0 : Math.sin(time * 1.6) * .06;
    ctx.save(); bossBodyPose(ctx, bud, time, still); bossWobble(ctx, bud, time, still);
    if (bossLook(bud)) {
      ctx.translate(bud.x, bud.y); const sprite = bossPart(bud, true);
      if (sprite) blit(ctx, sprite); else paintBossPart(ctx, bud.bossKind, r, true);
      ctx.restore(); return;
    }
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(bud.x + side * r * .35, bud.y + r * .55); ctx.rotate(side * (1.05 + sway));
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(-r * .45, -r * .35, -r * .35, -r * 1.05, 0, -r * 1.25); ctx.bezierCurveTo(r * .38, -r * 1.02, r * .45, -r * .35, 0, 0);
      ctx.fillStyle = '#52b86a'; ctx.fill(); ctx.strokeStyle = '#256b3f'; ctx.lineWidth = 1.6; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -2); ctx.quadraticCurveTo(r * .05, -r * .6, 0, -r * 1.1); ctx.strokeStyle = 'rgba(220,255,210,.7)'; ctx.lineWidth = 1.1; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
  function drawBossFace(ctx, bud, time, still) {
    const r = Number(bud.r) || 24, blink = still ? 1 : (time % 3.4 < .12 ? .15 : 1), hurt = Boolean(bud.bloomed) || (typeof bud.hitAt === 'number' && time - bud.hitAt < .3);
    const mood = bossMood(bud), look = bossLook(bud), kind = bud.bossKind, ink = look ? look.ink : '#4a2340', scene = bossSceneFor(bud);
    const sleeping = kind === 'sunny' && scene && scene.mode === 'sleeping';
    const gentle = kind === 'lotus' || kind === 'fossil' || kind === 'puff', fierce = kind === 'ember' || kind === 'briar', wide = kind === 'geode';
    ctx.save(); bossBodyPose(ctx, bud, time, still); bossWobble(ctx, bud, time, still); ctx.translate(bud.x + r * (look && look.faceX || 0), bud.y + r * (look && look.faceY != null ? look.faceY : .12));
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (const side of [-1, 1]) {
      if (sleeping) {
        ctx.beginPath(); ctx.moveTo(side * r * .1, 0); ctx.quadraticCurveTo(side * r * .26, r * .11, side * r * .43, 0); ctx.strokeStyle = ink; ctx.lineWidth = 1.8; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(side * r * .12, -r * .15); ctx.quadraticCurveTo(side * r * .26, -r * .24, side * r * .45, -r * .12); ctx.strokeStyle = '#fff0be'; ctx.lineWidth = 3; ctx.stroke();
        continue;
      }
      // Eyes narrow once it means business; a hit squeezes them shut.
      ctx.save(); ctx.translate(side * r * .26, 0); ctx.scale(1, hurt ? .2 : blink * (mood.determined ? .82 : 1));
      ctx.beginPath(); ctx.ellipse(0, 0, r * (wide ? .17 : gentle ? .12 : .13), r * (gentle ? .13 : fierce ? .14 : .17), fierce ? side * -.2 : 0, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.2; ctx.stroke();
      circle(ctx, side * -r * .02, r * .03, r * .075, look ? look.eye : '#2d1630'); circle(ctx, side * -r * .04, -r * .03, r * .028, '#ffffff');
      if (kind === 'crystal' || kind === 'core') sparkle(ctx, 0, r * .02, r * .032, '#ffffff', .25);
      ctx.restore();
      ctx.beginPath();
      if (mood.determined) { ctx.moveTo(side * r * .43, -r * .31); ctx.lineTo(side * r * .1, -r * .13); ctx.lineWidth = 2.5; }
      else { ctx.moveTo(side * r * .4, -r * .26); ctx.lineTo(side * r * .14, -r * .18); ctx.lineWidth = 1.6; }
      ctx.strokeStyle = ink; ctx.stroke();
      if (look && gentle) { ctx.beginPath(); ctx.moveTo(side * r * .42, -r * .21); ctx.quadraticCurveTo(side * r * .27, -r * .38, side * r * .12, -r * .21); ctx.strokeStyle = kind === 'fossil' ? '#f9edce' : ink; ctx.lineWidth = kind === 'fossil' ? 3 : 1.5; ctx.stroke(); }
      if (kind === 'lotus' || kind === 'briar') { for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(side * r * (.38 + i * .035), -r * .045); ctx.lineTo(side * r * (.45 + i * .05), -r * (.12 + i * .035)); ctx.strokeStyle = ink; ctx.lineWidth = 1.4; ctx.stroke(); } }
    }
    if (look) {
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * r * .45, r * .2, r * .11, r * .055, side * -.25, 0, TAU); ctx.fillStyle = kind === 'crystal' || kind === 'core' ? '#9fe0d7' : '#e6a28e'; ctx.globalAlpha *= .7; ctx.fill(); ctx.globalAlpha /= .7; }
      if (kind === 'fossil') {
        circle(ctx, r * .26, 0, r * .21, '#d6e9f515', '#b2955f', 1.6);
        ctx.beginPath(); ctx.moveTo(r * .43, r * .11); ctx.bezierCurveTo(r * .74, r * .26, r * .58, r * .6, r * .77, r * .7); ctx.strokeStyle = '#b2955f'; ctx.lineWidth = 1; ctx.stroke();
      }
      if (kind === 'sunny') for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(side * r * .42, -r * .3); ctx.quadraticCurveTo(side * r * .25, -r * .36, side * r * .11, -r * .22); ctx.strokeStyle = '#fff2c7'; ctx.lineWidth = 3; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(side * r * .31, r * .3); ctx.lineTo(side * r * .51, r * .36); ctx.strokeStyle = '#9d702b'; ctx.lineWidth = .8; ctx.stroke();
      }
      if (kind === 'root') { ctx.beginPath(); ctx.ellipse(0, r * .17, r * .095, r * .13, 0, 0, TAU); ctx.fillStyle = '#98754c'; ctx.fill(); ctx.strokeStyle = '#715334'; ctx.lineWidth = 1; ctx.stroke(); }
      if (kind === 'geode' || kind === 'crystal') bossPolygon(ctx, [[0, -r * .44], [r * .09, -r * .33], [0, -r * .22], [-r * .09, -r * .33]], look.light, look.dark, 1);
    }
    if (sleeping) {
      ctx.beginPath(); ctx.ellipse(0, r * .34, r * .08, r * .11, 0, 0, TAU); ctx.fillStyle = '#815b32'; ctx.fill(); ctx.strokeStyle = '#f5c984'; ctx.lineWidth = 1; ctx.stroke();
    } else if (mood.determined && !hurt) {
      // Gritted teeth: a little white bar with two tooth lines.
      const w = r * .36, h = r * .15, y = r * .26;
      roundRect(ctx, -w / 2, y, w, h, h * .45); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-w / 2 + 2, y + h / 2); ctx.lineTo(w / 2 - 2, y + h / 2);
      for (const tx of [-w / 6, w / 6]) { ctx.moveTo(tx, y + 1); ctx.lineTo(tx, y + h - 1); }
      ctx.lineWidth = .8; ctx.stroke();
    } else {
      ctx.beginPath(); ctx.arc(0, r * .3, r * .1, hurt ? Math.PI + .3 : .3, hurt ? -.3 : Math.PI - .3); ctx.strokeStyle = ink; ctx.lineWidth = 1.4; ctx.stroke();
    }
    if (mood.sweat) {
      // A drop of sweat runs down its brow and starts again, with a smaller one on the other side.
      for (const [side, phase, size] of [[1, 0, 1], [-1, .55, .7]]) {
        const k = still ? .3 : (time * .9 + phase) % 1, s = r * .1 * size;
        const x = side * r * .58, y = -r * .5 + k * r * .22;
        ctx.save(); ctx.globalAlpha *= still ? 1 : Math.min(1, (1 - k) * 4) * Math.min(1, k * 8);
        ctx.beginPath(); ctx.moveTo(x, y - s * 1.9);
        ctx.bezierCurveTo(x + s * .25, y - s * 1.1, x + s, y - s * .3, x + s, y + s * .2);
        ctx.arc(x, y + s * .2, s, 0, Math.PI);
        ctx.bezierCurveTo(x - s, y - s * .3, x - s * .25, y - s * 1.1, x, y - s * 1.9); ctx.closePath();
        ctx.fillStyle = '#9fdcff'; ctx.fill(); ctx.strokeStyle = '#3f8fd2'; ctx.lineWidth = 1; ctx.stroke();
        circle(ctx, x - s * .35, y, s * .28, 'rgba(255,255,255,.9)');
        ctx.restore();
      }
    }
    ctx.restore();
  }
  function drawBossRing(ctx, bud) {
    if (bossLook(bud)) return;
    const r = (Number(bud.r) || 24) + (bud.shell ? 11 : 7), hp = Math.max(0, Number(bud.hp) || 0), max = Math.max(1, Number(bud.maxHp) || 1), gap = .09;
    ctx.save(); ctx.lineCap = 'round';
    if (bossTilt.bud === bud && bossTilt.angle) { ctx.translate(bud.x, bud.y); ctx.rotate(bossTilt.angle); ctx.translate(-bud.x, -bud.y); }
    for (let i = 0; i < max; i++) {
      const a0 = -Math.PI / 2 + i * TAU / max + gap / 2, a1 = a0 + TAU / max - gap;
      ctx.beginPath(); ctx.arc(bud.x, bud.y, r, a0, a1); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5.4; ctx.stroke();
      ctx.beginPath(); ctx.arc(bud.x, bud.y, r, a0, a1); ctx.strokeStyle = i < hp ? (bossLook(bud) || FLOWERS[bud.type] || FLOWERS.coral).dark : 'rgba(120,120,140,.35)'; ctx.lineWidth = 3; ctx.stroke();
    }
    // The rich silhouettes carry their own flower crown, tiara or cart crest.
    if (!bossLook(bud)) drawBossEmblem(ctx, bud, bud.x, bud.y - (Number(bud.r) || 24) - 14);
    ctx.restore();
  }
  function drawBossCrown(ctx, x, crownY) {
    ctx.beginPath(); ctx.moveTo(x - 10, crownY + 6); ctx.lineTo(x - 12, crownY - 4); ctx.lineTo(x - 5, crownY + 1); ctx.lineTo(x, crownY - 8);
    ctx.lineTo(x + 5, crownY + 1); ctx.lineTo(x + 12, crownY - 4); ctx.lineTo(x + 10, crownY + 6); ctx.closePath();
    ctx.fillStyle = '#ffd64f'; ctx.fill(); ctx.strokeStyle = '#a8701f'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke();
    circle(ctx, x, crownY + 1.5, 1.8, '#ef5a7d');
  }
  function drawBossEmblem(ctx, bud, x, y) {
    const L = bossLook(bud);
    if (!L || bud.bossKind === 'sunny' || bud.bossKind === 'geode') { drawBossCrown(ctx, x, y); return; }
    ctx.save(); ctx.translate(x, y);
    if (bud.bossKind === 'core') sparkle(ctx, 0, 0, 8, '#f8ffd7', .2);
    else if (bud.bossKind === 'crystal') bossPolygon(ctx, [[0, -8], [5, 0], [0, 6], [-5, 0]], L.light, L.dark, 1.2);
    else if (bud.bossKind === 'puff') { circle(ctx, 0, 0, 4.7, '#ffe3b6', L.dark, 1.2); circle(ctx, -1, -1, 1.4, '#ffffff'); }
    else if (bud.bossKind === 'fossil') { ctx.beginPath(); ctx.arc(0, 0, 5, .2, TAU); ctx.arc(0, 0, 2.4, TAU, .3, true); ctx.strokeStyle = L.dark; ctx.lineWidth = 1.5; ctx.stroke(); }
    else { ctx.scale(9, 9); bossBlade(ctx, 0, .3, 1.05, .35, -.2, bud.bossKind === 'ember' ? L.light : L.leaf, L.dark); }
    ctx.restore();
  }
  // The boss's last hit is the level's hero frame, so it never turns into a white disc: through the crack (the
  // first .125 s of its bloom, held by the hit-stop and the slow motion) its leaves stay behind it and its face
  // squeezes shut on top, fading as the casing pops, while the crown is knocked up and away. 0 when not cracking.
  function bossCrack(bud, age, still) {
    if (!bud.boss || !bud.bloomed || still || !(age >= 0) || age >= .125) return 0;
    const burst = (age - .065) / .06;
    return burst <= 0 ? 1 : 1 - Math.pow(clamp(burst, 0, 1), 1.6);
  }
  function drawBossCrownFlying(ctx, bud, age) {
    const r = Number(bud.r) || 24, k = clamp(age / .125, 0, 1), side = (Number(bud.impactAngle) || 0) > -Math.PI / 2 ? -1 : 1;
    ctx.save(); ctx.translate(bud.x + side * k * r * .7, bud.y - r - 14 - ease(k) * r * .9); ctx.rotate(side * k * .9);
    drawBossEmblem(ctx, bud, 0, 0); ctx.restore();
  }

  // A fossil shell turns around its bud. Shots only get in through the open side, so the gap is drawn wide and
  // clean; the coiled whorl at one lip makes it read as a shell rather than a ring.
  // The opening is the same shellGap the hit rule uses (rush.js shellGap), so what you see is what lets a seed in:
  // the outline's ink stops right at the rule's edge (the body starts half a line width in), and the whorl and cap
  // sit on the shell just past each lip, never inside the opening.
  const SHELL_GAP = Math.acos(.34), SHELL_LINE = 1.4, WHORL = 4.3, CAP = 2.8;
  const shellGap = bud => root.BloomRush && root.BloomRush.shellGap ? root.BloomRush.shellGap(bud) : Number.isFinite(bud.shellGap) && bud.shellGap > 0 ? bud.shellGap : SHELL_GAP;
  function shellPath(ctx, r, open) {
    const edge = open + SHELL_LINE / 2 / (r - 2.7);
    ctx.beginPath(); ctx.arc(0, 0, r + 2.7, edge, TAU - edge); ctx.arc(0, 0, r - 2.7, TAU - edge, edge, true); ctx.closePath();
  }
  function drawShell(ctx, bud) {
    const r = (Number(bud.r) || 11) + 4.6, a = Number(bud.shellAngle) || 0, open = shellGap(bud);
    ctx.save(); ctx.translate(bud.x, bud.y); ctx.rotate(a);
    shellPath(ctx, r, open); ctx.fillStyle = '#ecd8ab'; ctx.fill();
    ctx.save(); ctx.clip();
    // Light comes from the upper left whichever way the shell has turned.
    ctx.rotate(-a);
    ctx.fillStyle = 'rgba(150,108,58,.32)'; ctx.beginPath(); ctx.arc(2.2, 2.6, r + 4, 0, TAU); ctx.arc(0, 0, r - 1, 0, TAU, true); ctx.fill('evenodd');
    ctx.beginPath(); ctx.arc(0, 0, r + 1.4, -2.7, -1.5); ctx.strokeStyle = 'rgba(255,250,232,.9)'; ctx.lineWidth = 1.3; ctx.lineCap = 'round'; ctx.stroke();
    ctx.rotate(a);
    ctx.strokeStyle = 'rgba(122,86,46,.6)'; ctx.lineWidth = .9;
    for (let k = open + .22; k < TAU - open - .08; k += .34) {
      ctx.beginPath(); ctx.moveTo(Math.cos(k) * (r - 2.7), Math.sin(k) * (r - 2.7));
      ctx.quadraticCurveTo(Math.cos(k + .07) * r, Math.sin(k + .07) * r, Math.cos(k) * (r + 2.7), Math.sin(k) * (r + 2.7)); ctx.stroke();
    }
    ctx.restore();
    shellPath(ctx, r, open); ctx.strokeStyle = '#7a5530'; ctx.lineWidth = SHELL_LINE; ctx.lineJoin = 'round'; ctx.stroke();
    // The whorl at the leading lip and a rounded cap at the other, each turned just far enough onto the shell that
    // its inked edge touches the lip.
    const past = size => open + Math.asin(Math.min(1, size / r));
    const wa = past(WHORL + SHELL_LINE / 2), wx = Math.cos(wa) * r, wy = Math.sin(wa) * r;
    circle(ctx, wx, wy, WHORL, '#f6e8c4', '#7a5530', 1.3);
    ctx.beginPath(); ctx.arc(wx + .4, wy, 2.4, 0, 4.6); ctx.arc(wx + .2, wy - .6, 1, 4.6, 1.2); ctx.strokeStyle = '#8c6338'; ctx.lineWidth = .9; ctx.stroke();
    const ca = -past(CAP + SHELL_LINE / 2), cx = Math.cos(ca) * r, cy = Math.sin(ca) * r;
    circle(ctx, cx, cy, CAP, '#e3c995', '#7a5530', 1.2);
    ctx.restore();
  }
  // A geode: a lumpy stone with amethyst showing through its cracks. Each hit opens the cracks wider.
  function idSeed(id) { let h = 7; for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) | 0; return h; }
  function drawGeode(ctx, bud, time) {
    const r = Number(bud.r) || 14, max = Math.max(1, Number(bud.maxHp) || 1), crack = max > 1 ? clamp((max - (Number(bud.hp) || 1)) / (max - 1), 0, 1) : 0;
    const random = rng(idSeed(bud.id)), lumps = [];
    for (let i = 0; i < 9; i++) lumps.push(r * (.9 + random() * .16));
    ctx.save(); ctx.translate(bud.x, bud.y);
    const outline = () => {
      ctx.beginPath();
      for (let i = 0; i <= 9; i++) {
        const a0 = (i - .5) * TAU / 9, a1 = i * TAU / 9, k = lumps[i % 9];
        if (i === 0) ctx.moveTo(Math.cos(a0) * k, Math.sin(a0) * k);
        ctx.quadraticCurveTo(Math.cos(a1 - TAU / 18) * k * 1.06, Math.sin(a1 - TAU / 18) * k * 1.06, Math.cos(a1 + TAU / 36) * lumps[(i + 1) % 9], Math.sin(a1 + TAU / 36) * lumps[(i + 1) % 9]);
      }
      ctx.closePath();
    };
    outline(); ctx.fillStyle = '#a49ab3'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#7f7393'; ctx.beginPath(); ctx.arc(r * .55, r * .6, r * 1.15, 0, TAU); ctx.fill();
    ctx.fillStyle = '#a49ab3'; ctx.beginPath(); ctx.arc(-r * .12, -r * .16, r * .98, 0, TAU); ctx.fill();
    for (let i = 0; i < 6; i++) circle(ctx, (random() - .5) * r * 1.5, (random() - .5) * r * 1.5, .9 + random() * .9, 'rgba(70,58,92,.35)');
    // The geode's crystal heart shows first at a chip in the upper left, then through spreading cracks.
    const glow = .55 + Math.sin(time * 3 + bud.x * .05) * .12;
    const crystals = [[-.35, -.42, .34], [.18, -.1, .26 + crack * .2], [-.1, .32, .22 + crack * .24], [.42, .36, crack * .3]];
    crystals.forEach(([cx, cy, size], i) => {
      if (size <= .02 || (i > 0 && crack <= 0 && i !== 1)) return;
      const s = size * r, x = cx * r, y = cy * r;
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x + s * .62, y - s * .1); ctx.lineTo(x + s * .32, y + s * .7); ctx.lineTo(x - s * .4, y + s * .62); ctx.lineTo(x - s * .64, y - s * .14); ctx.closePath();
      ctx.fillStyle = i === 1 && crack <= 0 ? '#8a6bc9' : '#b48cff'; ctx.fill(); ctx.strokeStyle = '#4b2f86'; ctx.lineWidth = .9; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y - s); ctx.lineTo(x - s * .1, y + s * .1); ctx.lineTo(x + s * .62, y - s * .1); ctx.fillStyle = `rgba(240,226,255,${glow})`; ctx.fill();
    });
    if (crack > 0) {
      ctx.strokeStyle = '#3d2c58'; ctx.lineWidth = 1.2; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      for (const [sx, sy, ex, ey] of [[-r, -.1 * r, .1 * r, .05 * r], [.2 * r, -r, .05 * r, .2 * r], [.9 * r, .5 * r, .2 * r, .25 * r]].slice(0, crack >= 1 ? 3 : 2)) {
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo((sx * 2 + ex) / 3 + 2, (sy * 2 + ey) / 3 - 2); ctx.lineTo((sx + ex * 2) / 3 - 1.5, (sy + ey * 2) / 3 + 1.5); ctx.lineTo(ex, ey); ctx.stroke();
      }
    }
    ctx.restore();
    outline(); ctx.strokeStyle = '#4a3d5e'; ctx.lineWidth = 1.7; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r * .78, 3.5, 4.4); ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1.4; ctx.lineCap = 'round'; ctx.stroke();
    ctx.restore();
  }
  // Gems tumble out of a cracked geode: a cut stone in the flower's color, with a glint.
  const GEMS = { coral: ['#ff7aa2', '#ffc6d6', '#a5305a'], gold: ['#ffc94a', '#fff2b0', '#9a6516'], lilac: ['#a77cff', '#e0ceff', '#57359f'] };
  function drawGem(ctx, bud, time, still) {
    const r = Number(bud.r) || 9, [base, light, ink] = GEMS[bud.type] || GEMS.coral, bob = still ? 0 : Math.sin(time * 4 + bud.x) * .8;
    ctx.save(); ctx.translate(bud.x, bud.y + bob);
    const pts = [[0, -r * 1.05], [r * .9, -r * .38], [r * .62, r * .62], [0, r * 1.05], [-r * .62, r * .62], [-r * .9, -r * .38]];
    ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.fillStyle = base; ctx.fill();
    ctx.beginPath(); ctx.moveTo(-r * .9, -r * .38); ctx.lineTo(0, -r * 1.05); ctx.lineTo(r * .9, -r * .38); ctx.lineTo(r * .36, -r * .1); ctx.lineTo(-r * .36, -r * .1); ctx.closePath(); ctx.fillStyle = light; ctx.fill();
    ctx.beginPath(); ctx.moveTo(r * .36, -r * .1); ctx.lineTo(r * .9, -r * .38); ctx.lineTo(r * .62, r * .62); ctx.lineTo(0, r * 1.05); ctx.closePath(); ctx.fillStyle = 'rgba(40,20,60,.2)'; ctx.fill();
    ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.strokeStyle = ink; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * .36, -r * .1); ctx.lineTo(r * .36, -r * .1); ctx.lineTo(0, r * 1.05); ctx.closePath(); ctx.strokeStyle = ink; ctx.globalAlpha *= .45; ctx.lineWidth = .8; ctx.stroke(); ctx.globalAlpha /= .45;
    sparkle(ctx, -r * .34, -r * .52, 2.6, '#ffffff', .3);
    ctx.restore();
  }
  // Spent flowers on the falling board fade away, so the board shows only what still needs a seed. A flower holds
  // through its whole bloom (flash, unfurl and ring are over by .85 s), then fades over the .55 s it took to open, in
  // game time, so a hit-stop and the finale's slow motion hold it too (a Lullaby only stops the falling, so spent
  // flowers still fade during one). A bloomed briar whose patch can still grow back is not spent: it keeps its
  // countdown ring at full strength and counts from the last frame its clock held it, so a patch that blooms for good
  // fades together, after its vine has withered. Once nothing is left to shoot (a boss has bloomed, the wave is clear,
  // the level is won) flowers still in full bloom stay for the sweep, the harvest and the result, and ones already
  // fading finish. When a level is won every spent flower comes back from bud.backAt, which the app sets: as the
  // finale's gold light reaches it, or all together at the win when there is no light (Animations off, or a win with
  // no final bloom), so the whole garden is there for the celebration and the result. The boss and its parts, the calm
  // boards and the scripted tutorial (which clears each step itself with bud.fade) keep their flowers. Seeds already
  // pass through bloomed flowers, so none of this touches play.
  const SPENT_HOLD = .85, SPENT_FADE = .55, GLOW_BACK = .3, spentHeld = new WeakMap(), spentStops = new WeakMap();
  let spentOn = false, spentWon = false, spentStop = Infinity;
  // Since when a board has had nothing left to shoot, set the first time a frame or the app sees it so, so both agree.
  function clearedAt(state, time) {
    if (!(state.bossDown || state.nextWaveAt != null || state.status === 'won')) { spentStops.delete(state); return Infinity; }
    if (!spentStops.has(state)) spentStops.set(state, time);
    return spentStops.get(state);
  }
  // Once a frame, before the briar vines (the first reader): whether this board fades its flowers, and since when.
  function findSpent(state, time) {
    spentOn = state.mode === 'rush' && !state.scripted;
    spentWon = spentOn && state.status === 'won';
    spentStop = spentOn ? clearedAt(state, time) : Infinity;
  }
  // How long a bloomed flower has been spent at `time`: -Infinity for one that never fades or whose clock still runs.
  function spentAge(bud, time) {
    if (bud.boss || bud.bossPart || bud.briar && bud.regrowAt || typeof bud.bloomAt !== 'number') return -Infinity;
    const held = spentHeld.get(bud);
    return time - (held > bud.bloomAt ? held : bud.bloomAt);
  }
  // lit: as the finale's light sees it, which counts a flower it is bringing back as already back.
  function spentAlpha(bud, time, lit) {
    if (!spentOn) return 1;
    if (bud.briar && bud.regrowAt) { spentHeld.set(bud, time); return 1; }
    const age = spentAge(bud, time);
    if (age <= SPENT_HOLD || spentStop - time + age <= SPENT_HOLD) return 1;
    const left = 1 - smooth((age - SPENT_HOLD) / SPENT_FADE);
    if (!spentWon || !(time >= bud.backAt)) return left;
    return lit ? 1 : Math.max(left, smooth((time - bud.backAt) / GLOW_BACK));
  }
  // For the app: whether a bloomed flower has begun to fade (or is gone), so the harvest's orbs and the sweep's light
  // and notes start only from flowers still in full bloom.
  function spentFlower(state, bud) {
    if (!state || !bud || !bud.bloomed || state.mode !== 'rush' || state.scripted) return false;
    const time = Number(state.time) || 0;
    return spentAge(bud, Math.min(time, clearedAt(state, time))) > SPENT_HOLD;
  }
  // How much of a bloomed flower still shows: it fades once spent (above), and as it sinks to the danger line once it
  // has finished opening, gone 26 px past it (and the tutorial fades a step's flowers out with bud.fade).
  function sinkAlpha(bud, time, line, still, lit) {
    let sink = 1;
    if (bud.bloomed && line < Infinity) {
      const over = bud.y + (bud.r || 16) - (line - 8), age = typeof bud.bloomAt === 'number' ? time - bud.bloomAt : Infinity;
      if (over > 0) sink = 1 - clamp(over / 26, 0, 1) * (still ? 1 : clamp((age - UNFURL) / .25, 0, 1));
      sink *= spentAlpha(bud, time, lit);
    }
    if (typeof bud.fade === 'number') sink *= clamp(bud.fade, 0, 1);
    return Math.max(0, sink);
  }
  // Briar patches: a thorny vine ties each patch together, so the player can see which three must bloom together.
  // Once a whole patch has bloomed for good the vine has done its job and withers away; it also sinks out with its
  // flowers, so no bare bramble is left lying on the danger line.
  function drawBriars(ctx, buds, time, line, still) {
    const patches = new Map();
    for (const bud of buds) if (bud.briar) { if (!patches.has(bud.group)) patches.set(bud.group, []); patches.get(bud.group).push(bud); }
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const base = ctx.globalAlpha;
    for (const patch of patches.values()) {
      if (patch.length < 2) continue;
      let alpha = 1, done = true, last = -Infinity;
      for (const bud of patch) {
        alpha = Math.min(alpha, sinkAlpha(bud, time, line, still));
        if (!bud.bloomed || bud.regrowAt) done = false;
        else if (typeof bud.bloomAt === 'number') last = Math.max(last, bud.bloomAt);
      }
      if (done) alpha *= still ? 0 : 1 - clamp((time - last - .2) / .45, 0, 1);
      if (alpha <= .01) continue;
      ctx.globalAlpha = base * alpha;
      const pts = patch.slice().sort((a, b) => a.x - b.x || a.y - b.y);
      // A pale halo first, so the bramble reads on dark stone as well as on light sand.
      for (const [width, color] of [[7, 'rgba(255,241,214,.55)'], [4.4, '#5e3324'], [2, '#a4643c']]) {
        ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
        for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; ctx.quadraticCurveTo((a.x + b.x) / 2, (a.y + b.y) / 2 + 9, b.x, b.y); }
        ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
      }
      // Every thorn along the vine in one path: one fill and one outline per patch, not two per thorn.
      ctx.beginPath();
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        for (let k = 1; k < 4; k++) {
          const t = k / 4, mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2 + 9;
          const x = (1 - t) * (1 - t) * a.x + 2 * t * (1 - t) * mx + t * t * b.x, y = (1 - t) * (1 - t) * a.y + 2 * t * (1 - t) * my + t * t * b.y;
          const dx = 2 * (1 - t) * (mx - a.x) + 2 * t * (b.x - mx), dy = 2 * (1 - t) * (my - a.y) + 2 * t * (b.y - my), len = Math.hypot(dx, dy) || 1;
          const side = k % 2 ? 1 : -1, nx = -dy / len * side, ny = dx / len * side;
          ctx.moveTo(x + dx / len * 2.6, y + dy / len * 2.6); ctx.lineTo(x + nx * 6, y + ny * 6); ctx.lineTo(x - dx / len * 2.6, y - dy / len * 2.6); ctx.closePath();
        }
      }
      ctx.fillStyle = '#4a261b'; ctx.fill(); ctx.strokeStyle = 'rgba(255,241,214,.75)'; ctx.lineWidth = .9; ctx.stroke();
    }
    ctx.restore();
  }
  const THORN_DIRS = [];
  for (let i = 0; i < 7; i++) THORN_DIRS.push(Math.cos(i * TAU / 7 + .3), Math.sin(i * TAU / 7 + .3));
  // The seven thorns round a briar bud, in one path: one fill and one outline.
  function paintThorns(ctx, r) {
    ctx.beginPath();
    for (let i = 0; i < 14; i += 2) {
      const ux = THORN_DIRS[i], uy = THORN_DIRS[i + 1];
      ctx.moveTo(ux * r - uy * 2.6, uy * r + ux * 2.6); ctx.lineTo(ux * (r + 5), uy * (r + 5)); ctx.lineTo(ux * r + uy * 2.6, uy * r - ux * 2.6); ctx.closePath();
    }
    ctx.fillStyle = '#6b3726'; ctx.fill(); ctx.strokeStyle = '#fff1d6'; ctx.lineWidth = 1; ctx.stroke();
  }
  // Painted once per size into a 3x sprite (a board of briars drew 14 antialiased paths a bud every frame); live paths in node.
  function drawThorns(ctx, bud) {
    const r = (Number(bud.r) || 11) + 1.5, e = r + 6.5;
    const sprite = atlasSprite(`t:${r.toFixed(2)}`, -e, -e, e, e, g => paintThorns(g, r));
    ctx.save(); ctx.translate(bud.x, bud.y);
    if (sprite) blit(ctx, sprite); else paintThorns(ctx, r);
    ctx.restore();
  }
  // A bloomed briar shows how long the patch has before it grows back: a ring that empties, turning red at the end.
  function drawRegrow(ctx, bud, time) {
    const span = Number(bud.regrowSpan) || 4, left = clamp((bud.regrowAt - time) / span, 0, 1), r = (Number(bud.r) || 11) + 7;
    if (left <= 0) return;
    ctx.save(); ctx.lineCap = 'round';
    circle(ctx, bud.x, bud.y, r, null, 'rgba(255,255,255,.75)', 4.2);
    ctx.beginPath(); ctx.arc(bud.x, bud.y, r, -Math.PI / 2, -Math.PI / 2 + left * TAU);
    ctx.strokeStyle = left < .3 ? '#e2445f' : '#4c8a3c'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.restore();
  }
  // Tunnel holes for the painted levels: a dark burrow in a ring of stones. The exit carries an arrow for the way
  // shots come out, and matching dots pair each entrance with its exit.
  const BURROWS = {
    'depth-ember': { rim: '#5b3b35', stone: '#7a4f44', lip: '#ff9b4f', hole: '#1b0d10', ink: '#2a1412', arrow: '#ffc27a' },
    'depth-geode': { rim: '#6d5238', stone: '#8c6a47', lip: '#e5b979', hole: '#170f1c', ink: '#3a2716', arrow: '#ffe2a6' },
    'depth-briar': { rim: '#56604c', stone: '#788670', lip: '#b8d48c', hole: '#111a12', ink: '#26301f', arrow: '#e6f5b8' },
    'depth-core': { rim: '#6a4a6e', stone: '#8d6b8c', lip: '#ffd36e', hole: '#1e0f24', ink: '#33183a', arrow: '#fff0b0' },
    default: { rim: '#5e5466', stone: '#7d7186', lip: '#c9b8e8', hole: '#151020', ink: '#2c2236', arrow: '#f2e8ff' }
  };
  const PAIR_DOTS = ['#ffcf4a', '#6fe0d2', '#ff8fb1'];
  function drawBurrows(ctx, gates, time, reducedMotion, theme) {
    if (!Array.isArray(gates) || !gates.length) return;
    const look = BURROWS[theme] || BURROWS.default;
    const pairKey = gate => [String(gate.id), String(gate.pair)].sort().join('|');
    const pairs = Array.from(new Set(gates.filter(Boolean).map(pairKey))).sort();
    gates.forEach(gate => {
      if (!gate || gate.kitDrawn || !Number.isFinite(gate.x) || !Number.isFinite(gate.y)) return; // a kit's moon gate draws itself (foe-art.js)
      const r = clamp(Number(gate.r) || 17, 8, 40), index = Math.max(0, pairs.indexOf(pairKey(gate))), exit = /-out$/.test(String(gate.id));
      ctx.save(); ctx.translate(gate.x, gate.y);
      circle(ctx, 1.5, 2.5, r + 5.5, 'rgba(20,10,20,.28)');
      circle(ctx, 0, 0, r + 5, look.rim, look.ink, 1.5);
      for (let i = 0; i < 9; i++) {
        const a = i * TAU / 9 + index, x = Math.cos(a) * (r + 2.4), y = Math.sin(a) * (r + 2.4);
        ctx.beginPath(); ctx.ellipse(x, y, 4.4, 3.2, a, 0, TAU); ctx.fillStyle = look.stone; ctx.fill(); ctx.strokeStyle = look.ink; ctx.lineWidth = .9; ctx.stroke();
      }
      const hole = ctx.createRadialGradient(-r * .2, -r * .25, 1, 0, 0, r);
      hole.addColorStop(0, look.hole); hole.addColorStop(.75, look.hole); hole.addColorStop(1, look.rim);
      circle(ctx, 0, 0, r - .5, hole);
      ctx.beginPath(); ctx.arc(0, 0, r - 1.6, .2, Math.PI - .2); ctx.strokeStyle = look.lip; ctx.globalAlpha = .75; ctx.lineWidth = 1.6; ctx.stroke(); ctx.globalAlpha = 1;
      const dots = Math.min(3, index + 1);
      for (let i = 0; i < dots; i++) circle(ctx, (i - (dots - 1) / 2) * 6, -r - 9, 2.6, PAIR_DOTS[index % PAIR_DOTS.length], look.ink, 1);
      if (exit) {
        ctx.save(); ctx.rotate(Number(gate.angle) || 0);
        ctx.beginPath(); ctx.moveTo(r + 4, -5); ctx.lineTo(r + 12, 0); ctx.lineTo(r + 4, 5); ctx.closePath();
        ctx.fillStyle = look.arrow; ctx.fill(); ctx.strokeStyle = look.ink; ctx.lineWidth = 1.2; ctx.lineJoin = 'round'; ctx.stroke();
        ctx.restore();
      }
      const age = Number.isFinite(gate.lastUsed) ? time - gate.lastUsed : Infinity;
      if (!reducedMotion && age >= 0 && age < .5) {
        const q = age / .5;
        ctx.globalAlpha = (1 - q) * .8; circle(ctx, 0, 0, r + 4 + ease(q) * 12, null, look.lip, 2 - q);
      }
      ctx.restore();
    });
  }

  function drawRelayCrown(ctx, bud) {
    const r = Number(bud.r) || 13, crownY = bud.y - r - 5;
    ctx.save();
    circle(ctx, bud.x, bud.y, r + 2.3, null, '#fff6ce', 3.3);
    circle(ctx, bud.x, bud.y, r + 2.3, null, '#dca53a', 1.35);
    ctx.beginPath(); ctx.moveTo(bud.x - 5.5, crownY + 3);
    ctx.lineTo(bud.x - 7, crownY - 3); ctx.lineTo(bud.x - 2.7, crownY - .6);
    ctx.lineTo(bud.x, crownY - 5.5); ctx.lineTo(bud.x + 2.7, crownY - .6);
    ctx.lineTo(bud.x + 7, crownY - 3); ctx.lineTo(bud.x + 5.5, crownY + 3); ctx.closePath();
    const gold = ctx.createLinearGradient(0, crownY - 5, 0, crownY + 3);
    gold.addColorStop(0, '#fff9c5'); gold.addColorStop(.5, '#ffdc72'); gold.addColorStop(1, '#dca444');
    ctx.strokeStyle = '#fffee7'; ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = gold; ctx.fill();
    ctx.strokeStyle = '#bc8b39'; ctx.lineWidth = .65; ctx.stroke();
    circle(ctx, bud.x, crownY + .5, .9, '#54b697');
    ctx.restore();
  }

  // hollow: the pod is empty, so the line is drawn as open rings (like the refill ring) until a seed is in the cup.
  // The first `length` px of an aim path (to its first gate hop), with no target: the aim guide napping (spec 1.9).
  function nappedAim(points, length) {
    const out = [{ x: points[0].x, y: points[0].y }];
    for (let i = 1, rest = length; i < points.length && rest > 0 && !points[i].move; i++) {
      const a = points[i - 1], b = points[i], len = Math.hypot(b.x - a.x, b.y - a.y), k = len ? Math.min(1, rest / len) : 0;
      out.push({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }); rest -= len;
    }
    return out;
  }
  function drawAim(ctx, points, colors, time, type, reducedMotion, hollow) {
    if (!Array.isArray(points) || points.length < 2) return;
    ctx.save(); ctx.lineCap = 'round';
    const tint = FLOWERS[type], dot = tint ? tint.base : colors.track, ring = tint ? tint.dark : colors.track;
    const dim = hollow ? .55 : 1;
    // The dots drift along the path toward where the seed will go.
    let carry = reducedMotion ? 0 : (Number(time) || 0) * 26 % 11, distance = 0, afterGate = Infinity;
    for (let i = 1; i < points.length; i++) {
      const prev = points[i - 1], next = points[i];
      if (!prev || !next || !Number.isFinite(prev.x) || !Number.isFinite(prev.y) || !Number.isFinite(next.x) || !Number.isFinite(next.y)) continue;
      // A teleport changes position without travelling through the intervening board.
      if (next.move) { carry = 0; afterGate = 0; continue; }
      const dx = next.x - prev.x, dy = next.y - prev.y, len = Math.hypot(dx, dy);
      if (!len) continue;
      for (let d = carry; d <= len; d += 11) {
        const fade = Math.max(clamp(1 - (distance + d) / 720, .16, .85), afterGate + d < 76 ? .78 - (afterGate + d) * .002 : 0);
        ctx.globalAlpha = fade * dim;
        const r = tint ? 2.7 - Math.min(1.1, (distance + d) / 500) : 2;
        if (hollow) circle(ctx, prev.x + dx * d / len, prev.y + dy * d / len, r, 'rgba(255,255,255,.35)', dot, 1.3);
        else circle(ctx, prev.x + dx * d / len, prev.y + dy * d / len, r, dot, '#ffffff', tint ? 1 : .65);
      }
      // Where the path turns off a petal, rock or wall, a small ring marks the bounce.
      const after = points[i + 1], ax = after ? after.x - next.x : 0, ay = after ? after.y - next.y : 0;
      const turn = after && !after.move ? (dx * ax + dy * ay) / (len * (Math.hypot(ax, ay) || 1)) : 1;
      if (tint && turn < .94 && distance + len < 640) {
        ctx.globalAlpha = clamp(1 - (distance + len) / 720, .3, .85) * dim;
        circle(ctx, next.x, next.y, 4.2, 'rgba(255,255,255,.55)', ring, 1.6);
      }
      if (prev.move && len > 12) {
        const d = Math.min(29, len - 3), x = prev.x + dx * d / len, y = prev.y + dy * d / len;
        ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(dy, dx)); ctx.globalAlpha = .92;
        ctx.beginPath(); ctx.moveTo(-4, -3.2); ctx.lineTo(0, 0); ctx.lineTo(-4, 3.2);
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.4; ctx.stroke();
        ctx.strokeStyle = colors.track; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
      }
      carry = (carry - len) % 11;
      if (carry < 0) carry += 11;
      distance += len;
      afterGate += len;
    }
    // Four little arrowheads snap in around the flower the line ends on and turn slowly, so the shot reads as
    // locked on. They sit outside the flower's own rings (a boss's health, a relay's crown).
    const target = points.target;
    if (target && !target.bloomed && Number.isFinite(target.x) && Number.isFinite(target.y)) {
      const now = feelClock(time);
      if (target !== lockTarget || now < lockSince) { lockTarget = target; lockSince = now; }
      const k = reducedMotion ? 1 : clamp((now - lockSince) / .2, 0, 1), e = reducedMotion ? 1 : easeBack(k);
      const radius = (Number(target.r) || 12) + (target.boss ? 15 : 11) + 18 * (1 - e);
      const spin = Math.PI / 4 + (reducedMotion ? 0 : now * .9), pulse = reducedMotion ? 1 : 1 + .08 * Math.sin(now * 7);
      ctx.globalAlpha = clamp(k * 2.5, 0, 1) * dim; ctx.lineJoin = 'round';
      for (let i = 0; i < 4; i++) {
        const a = spin + i * TAU / 4;
        ctx.save(); ctx.translate(target.x + Math.cos(a) * radius, target.y + Math.sin(a) * radius); ctx.rotate(a); ctx.scale(pulse, pulse);
        ctx.beginPath(); ctx.moveTo(-3.4, 0); ctx.lineTo(4.2, -5); ctx.quadraticCurveTo(2.4, 0, 4.2, 5); ctx.closePath();
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.2; ctx.stroke();
        // Hollow arrowheads while the pod refills: the lock shows where the seed will go, not that it can go yet.
        ctx.fillStyle = hollow ? 'rgba(255,255,255,.6)' : dot; ctx.fill(); ctx.strokeStyle = hollow ? dot : ring; ctx.lineWidth = hollow ? 1.3 : .9; ctx.stroke();
        ctx.restore();
      }
    } else lockTarget = null;
    ctx.restore();
  }

  // The locked-on bud's rim light: a bright arc on its top-left edge and a thin ring in its flower's light colour.
  function lockRim(ctx, bud, r, still, time) {
    const c = FLOWERS[bud.type] || FLOWERS.coral, rr = (Number(r) || 12) + 1.6;
    ctx.save(); ctx.lineCap = 'round';
    ctx.globalAlpha = still ? .8 : .7 + .2 * Math.sin(feelClock(time) * 8);
    ctx.beginPath(); ctx.arc(bud.x, bud.y, rr, 0, TAU); ctx.strokeStyle = c.light; ctx.lineWidth = 1.8; ctx.stroke();
    ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .9;
    ctx.beginPath(); ctx.arc(bud.x, bud.y, rr - .6, Math.PI * 1.05, Math.PI * 1.6); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2; ctx.stroke();
    ctx.restore();
  }
  function paintGate(ctx, r, violet) {
    const color = violet ? '#b992ff' : '#76efde', light = violet ? '#f0d8ff' : '#dcfff0';
    const halo = ctx.createRadialGradient(0, 0, r * .75, 0, 0, r + 12);
    halo.addColorStop(0, violet ? 'rgba(151,97,241,.25)' : 'rgba(84,223,222,.24)'); halo.addColorStop(1, 'rgba(107,193,226,0)');
    circle(ctx, 0, 0, r + 12, halo);
    ctx.shadowColor = 'rgba(12,14,64,.38)'; ctx.shadowBlur = 6; ctx.shadowOffsetY = 2;
    circle(ctx, 0, 0, r + 2.2, '#565891', '#cfbfaa', 1.1); ctx.shadowColor = 'transparent';
    const well = ctx.createRadialGradient(-r * .35, -r * .45, 1, r * .12, r * .17, r * 1.2);
    well.addColorStop(0, violet ? '#564384' : '#356f88'); well.addColorStop(.46, violet ? '#302c62' : '#243b68'); well.addColorStop(1, '#181c45');
    circle(ctx, 0, 0, r - .1, well, '#2e426b', 1.5);
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r - 1, 0, TAU); ctx.clip();
    const mist = ctx.createLinearGradient(-r, -r, r, r);
    mist.addColorStop(0, violet ? 'rgba(224,178,255,.02)' : 'rgba(178,250,232,.02)');
    mist.addColorStop(.65, violet ? 'rgba(191,120,255,.22)' : 'rgba(83,224,218,.24)'); mist.addColorStop(1, 'rgba(146,140,255,.02)');
    ctx.fillStyle = mist; ctx.fillRect(-r, -r, r * 2, r * 2);
    for (let i = 0; i < 3; i++) {
      ctx.beginPath(); ctx.ellipse(r * .08, r * .38, r * (.40 + i * .19), r * (.10 + i * .065), -.18, .12, Math.PI * 1.88);
      ctx.strokeStyle = i === 0 ? light : color; ctx.globalAlpha = .30 - i * .06; ctx.lineWidth = .65; ctx.stroke();
    }
    ctx.restore();
    // A carved moon sliver, with a pearl edge, cradles the dark aperture.
    const moon = ctx.createLinearGradient(-r, -r, r * .1, r);
    moon.addColorStop(0, '#fffce8'); moon.addColorStop(.37, '#e9ebf2'); moon.addColorStop(.77, '#a1b5d4'); moon.addColorStop(1, '#6d80b1');
    ctx.beginPath(); ctx.moveTo(r * .25, -r * .99);
    ctx.bezierCurveTo(-r * .85, -r * 1.2, -r * 1.36, r * .46, -r * .10, r * 1.03);
    ctx.bezierCurveTo(-r * .65, r * .40, -r * .62, -r * .65, r * .25, -r * .99);
    ctx.fillStyle = moon; ctx.fill(); ctx.strokeStyle = '#e6e8d8'; ctx.lineWidth = .5; ctx.stroke();
    for (const [x,y,size] of [[-.72,-.29,.095],[-.61,.23,.068],[-.47,-.65,.058]]) {
      circle(ctx, x * r, y * r, size * r, 'rgba(104,123,163,.25)');
      ctx.beginPath(); ctx.arc(x * r, y * r, size * r * .88, .2, Math.PI);
      ctx.strokeStyle = 'rgba(255,255,234,.62)'; ctx.lineWidth = .45; ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(0, 0, r + 1.8, -.93, 1.14);
    ctx.strokeStyle = light; ctx.lineWidth = 1.2; ctx.stroke();
    ctx.beginPath(); ctx.arc(0, 0, r + 4.1, .30, 1.86);
    ctx.strokeStyle = '#c7b582'; ctx.lineWidth = .9; ctx.stroke();
    for (let i = 0; i < 3; i++) {
      const a = .42 + i * .46, x = Math.cos(a) * (r + 3), y = Math.sin(a) * (r + 3);
      leaf(ctx, x, y, 5.1 - i * .3, 2.3, a + Math.PI * .65, i % 2 ? '#77b9b7' : '#a3d8cd', '#d9f1d7');
    }
    for (const a of [-1.58,-.96,2.12]) {
      const x = Math.cos(a) * (r + 2.6), y = Math.sin(a) * (r + 2.6);
      circle(ctx, x, y, 1.8, '#d1caa9', '#727898', .35);
      circle(ctx, x -.35, y -.35, 1.15, '#fff6dc');
    }
  }

  function drawGates(ctx, gates, time, reducedMotion) {
    if (!Array.isArray(gates) || !gates.length) return;
    const pairKey = gate => [String(gate.id), String(gate.pair)].sort().join('|');
    const pairs = Array.from(new Set(gates.filter(Boolean).map(pairKey))).sort();
    gates.forEach(gate => {
      if (!gate || gate.kitDrawn || !Number.isFinite(gate.x) || !Number.isFinite(gate.y)) return; // a kit's moon gate draws itself (foe-art.js)
      const r = clamp(Number(gate.r) || 18, 8, 40), violet = String(gate.id) > String(gate.pair);
      const index = pairs.indexOf(pairKey(gate)), color = violet ? '#cea8ff' : '#94fff0';
      const key = r.toFixed(2) + ':' + violet;
      let sprite = gateCache.get(key);
      if (!sprite) {
        const size = Math.ceil((r + 14) * 2);
        let canvas;
        if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(size * 3, size * 3);
        else if (typeof document !== 'undefined') { canvas = document.createElement('canvas'); canvas.width = canvas.height = size * 3; }
        if (canvas) {
          const c = canvas.getContext('2d'); c.scale(3, 3); c.translate(size / 2, size / 2); paintGate(c, r, violet);
          sprite = { canvas, size };
          if (gateCache.size >= 16) gateCache.delete(gateCache.keys().next().value);
          gateCache.set(key, sprite);
        }
      }
      ctx.save(); ctx.translate(gate.x, gate.y);
      if (sprite) ctx.drawImage(sprite.canvas, -sprite.size / 2, -sprite.size / 2, sprite.size, sprite.size);
      else paintGate(ctx, r, violet);
      // A fine compass notch shows the portal's rotational orientation.
      ctx.save(); ctx.rotate(Number(gate.angle) || 0);
      ctx.beginPath(); ctx.moveTo(r - .2, -2.5); ctx.lineTo(r + 3.7, 0); ctx.lineTo(r - .2, 2.5);
      ctx.strokeStyle = color; ctx.lineWidth = 1.25; ctx.lineJoin = 'round'; ctx.stroke(); ctx.restore();
      // Matching I / II strokes identify linked gates without adding a label panel.
      const marks = Math.min(3, index + 1);
      ctx.lineWidth = 1.15; ctx.strokeStyle = '#f8efd5'; ctx.lineCap = 'round';
      for (let i = 0; i < marks; i++) {
        const x = (i - (marks - 1) / 2) * 3.1;
        ctx.beginPath(); ctx.moveTo(x, -3.1); ctx.lineTo(x, 2.1); ctx.stroke();
      }
      if (!reducedMotion) {
        const drift = time * .45 + index * 1.4 + (violet ? 1 : 0);
        const a = -.65 + Math.sin(drift) * .24;
        ctx.save(); ctx.globalAlpha = .47 + Math.sin(drift * 1.2) * .15;
        sparkle(ctx, Math.cos(a) * (r - 4), Math.sin(a) * (r - 4), 1.7, color, .3); ctx.restore();
        const stamp = Number.isFinite(gate.lastUsed) ? gate.lastUsed : gate.hitAt;
        const age = Number.isFinite(stamp) ? time - stamp : Infinity;
        if (age >= 0 && age < .6) {
          const q = age / .6, ring = r + ease(q) * 14;
          ctx.save(); ctx.globalAlpha = (1 - q) * .72;
          circle(ctx, 0, 0, ring, null, color, 1.5 - q * .7);
          circle(ctx, 0, 0, r * (.5 + q * .42), null, '#fff9dc', .7);
          for (let i = 0; i < 4; i++) {
            const a = i * TAU / 4 + .5;
            sparkle(ctx, Math.cos(a) * ring, Math.sin(a) * ring, (1 - q) * 2.5, '#f2ffe7', a);
          }
          ctx.restore();
        }
      }
      ctx.restore();
    });
  }

  function paintRestingSeed(ctx, r, look) {
    if (look && look.shape) { paintGrownSeed(ctx, r, look); return; }
    ctx.shadowColor = look ? look.base + '88' : 'rgba(132,106,43,.23)'; ctx.shadowBlur = look ? 12 : 9; ctx.shadowOffsetY = 2;
    const seed = ctx.createRadialGradient(-r * .3, -r * .4, .2, 0, 0, r * 1.2);
    seed.addColorStop(0, look ? look.core : '#fffef1'); seed.addColorStop(.6, look ? look.light : '#f2dda0'); seed.addColorStop(1, look ? look.base : '#c8a465');
    ctx.beginPath(); ctx.ellipse(0, 0, r * .8, r, .4, 0, TAU); ctx.fillStyle = seed; ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.lineWidth = .8; ctx.strokeStyle = look ? look.rim : '#af925c'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * .21, -r * .65); ctx.quadraticCurveTo(-r * .3, -r * .02, r * .19, r * .59);
    ctx.lineWidth = .7; ctx.strokeStyle = 'rgba(158,118,48,.40)'; ctx.stroke();
  }
  function restingSeedSprite(r, look) {
    const edge = r + 14, key = `resting-seed:${look ? [look.core, look.light, look.base, look.rim].join(':') + (look.shape ? ':' + look.shape : '') : 'plain'}:${r}`;
    return atlasSprite(key, -edge, -edge, edge, edge, c => paintRestingSeed(c, r, look));
  }
  function drawSeed(ctx, x, y, r, time, flying, style, nominalRadius = r) {
    const look = style && style.seed, size = Number(nominalRadius) > 0 ? nominalRadius : r;
    const sprite = restingSeedSprite(size, look);
    ctx.save(); ctx.translate(x, y); ctx.rotate(flying ? time * 2.5 : -.35);
    if (sprite) { const scale = r / size; ctx.scale(scale, scale); blit(ctx, sprite); }
    else paintRestingSeed(ctx, r, look);
    ctx.restore();
  }

  function drawVines(ctx, buds, time, colors, reducedMotion) {
    const groups = new Map();
    for (const bud of buds) if (bud.group) {
      if (!groups.has(bud.group)) groups.set(bud.group, []);
      groups.get(bud.group).push(bud);
    }
    ctx.save(); ctx.lineCap = 'round';
    for (const members of groups.values()) {
      if (members.length < 2) continue;
      // A minimum spanning vine communicates exactly which buds bloom together.
      const reached = [members[0]], unreached = members.slice(1);
      while (unreached.length) {
        let nearest = Infinity, pair = null, index = 0;
        for (const a of reached) for (let j = 0; j < unreached.length; j++) {
          const b = unreached[j], distance = Math.hypot(a.x - b.x, a.y - b.y);
          if (distance < nearest) { nearest = distance; pair = [a, b]; index = j; }
        }
        const [a, b] = pair;
        const dx = b.x - a.x, dy = b.y - a.y;
        const distance = Math.hypot(dx, dy) || 1;
        const bend = Math.min(distance * .1, 12);
        const mx = (a.x + b.x) / 2 - dy / distance * bend;
        const my = (a.y + b.y) / 2 + dx / distance * bend;
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y);
        ctx.strokeStyle = a.bloomed && b.bloomed ? 'rgba(18,181,142,.55)' : 'rgba(48,178,134,.48)'; ctx.lineWidth = 1.65; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(a.x, a.y + 1); ctx.quadraticCurveTo(mx, my + 1, b.x, b.y + 1);
        ctx.strokeStyle = 'rgba(255,255,250,.62)'; ctx.lineWidth = .6; ctx.stroke();
        const lx = a.x * .25 + mx * .5 + b.x * .25, ly = a.y * .25 + my * .5 + b.y * .25;
        ctx.save(); ctx.globalAlpha = .62;
        leaf(ctx, lx, ly, Math.min(10, distance * .17), 4.5, Math.atan2(dy, dx) + .62, colors.fine, colors.leafDark);
        ctx.restore();
        // A glint travels along the stem while a linked bloom is opening.
        if (!reducedMotion && (a.bloomed || b.bloomed)) {
          const from = a.bloomed && (!b.bloomed || a.bloomAt < b.bloomAt) ? a : b;
          const age = time - (from.bloomAt || 0);
          if (age >= 0 && age < .35) {
            let q = age / .35; if (from === b) q = 1 - q;
            const x = (1-q)*(1-q)*a.x+2*(1-q)*q*mx+q*q*b.x;
            const y = (1-q)*(1-q)*a.y+2*(1-q)*q*my+q*q*b.y;
            ctx.save(); ctx.shadowColor = '#f3d68d'; ctx.shadowBlur = 8;
            circle(ctx, x, y, 2.2, '#fff3c6'); ctx.restore();
          }
        }
        reached.push(b); unreached.splice(index, 1);
      }
    }
    ctx.restore();
  }

  function drawLivingFoliage(ctx, time, colors, still) {
    const sway = still ? 0 : Math.sin(time * .55) * .035;
    ctx.save(); ctx.globalAlpha = .84;
    leaf(ctx, 13, 560, 78, 28, -.48 + sway, colors.leaf, colors.leafDark);
    leaf(ctx, 11, 560, 49, 21, .56 + sway * .7, colors.fine, colors.leafDark);
    leaf(ctx, 411, 560, 73, 26, .40 - sway, colors.leaf, colors.leafDark);
    leaf(ctx, 411, 560, 47, 21, -.64 - sway * .8, colors.fine, colors.leafDark);
    ctx.restore();
  }


  // Ambient life: drifting petals, glowing pollen, a passing butterfly and
  // grass that leans in the breeze. Pure functions of time, so it costs no state.
  const AMBIENT = {
    meadow: { petals: ['#ff8fb1', '#ffd45c', '#c2a2ff', '#ffffff'], mote: '255,246,190', grass: ['#2fb57c', '#5fd193', '#8de074'] },
    koi: { petals: ['#ff9d7a', '#ffe08a', '#ffffff', '#ffb4cf'], mote: '230,255,250', grass: ['#1f9d86', '#47c3a9', '#89e6bb'] },
    moon: { petals: ['#d9b8ff', '#9ff4ff', '#ffc8ef', '#ffffff'], mote: '200,180,255', grass: ['#4b3ca6', '#6a5bd0', '#8f7ff0'] },
    'depth-meadow': { petals: ['#ff8fb1', '#ffd23f', '#ffffff', '#4fc3ff'], mote: '255,246,190', motes: false },
    'depth-roots': { petals: ['#ff9f1c', '#ffd08a', '#7bc950'], mote: '255,232,190', butterfly: false, motes: false },
    'depth-grotto': { petals: ['#c6ff4a', '#2ec4b6', '#ff8af0'], mote: '160,255,230', butterfly: false, motes: false },
    'depth-crystal': { petals: ['#7fe7ff', '#ff4fa3', '#ffffff'], mote: '190,240,255', butterfly: false, motes: false },
    'depth-lake': { petals: ['#2ef2d0', '#ffb300', '#d2f6ee'], mote: '170,255,225', butterfly: false },
    'depth-fossil': { petals: ['#ff6f59', '#1dd3b0', '#ffe0b0'], mote: '255,240,200', butterfly: false, motes: false },
    'depth-ember': { petals: ['#ff7b00', '#ffe066', '#5e3a36'], mote: '255,150,80', butterfly: false },
    'depth-geode': { petals: ['#ff8fd1', '#ffe14d', '#c9a8ff'], mote: '220,190,255', butterfly: false, motes: false },
    'depth-briar': { petals: ['#ff3d7f', '#ffd6a5', '#45c46b'], mote: '230,255,170', butterfly: false },
    'depth-core': { petals: ['#fff275', '#b517ff', '#ffe3a8'], mote: '255,220,150', butterfly: false }
  };
  function drawAmbient(ctx, time, theme) {
    const a = AMBIENT[theme] || AMBIENT.meadow;
    ctx.save();
    for (let i = 0; i < 14; i++) {
      const speed = 13 + (i * 7) % 11, life = 640;
      const y = ((i * 71 + time * speed) % life) - 40;
      const x = ((i * 97.3 + time * (9 + i % 4)) % 470) - 25 + Math.sin(time * .9 + i * 1.7) * 18;
      const spin = time * (1.2 + (i % 5) * .3) + i;
      ctx.save(); ctx.translate(x, y); ctx.rotate(spin * .6);
      ctx.scale(.35 + Math.abs(Math.cos(spin)) * .65, 1);
      ctx.globalAlpha = .62;
      const size = 3.2 + (i % 4);
      ctx.beginPath(); ctx.moveTo(0, size); ctx.bezierCurveTo(-size * 1.3, size * .1, -size, -size * .9, 0, -size);
      ctx.bezierCurveTo(size * .9, -size * 1.2, size * 1.3, size * .1, 0, size);
      ctx.fillStyle = a.petals[i % a.petals.length]; ctx.fill();
      ctx.restore();
    }
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < (a.motes === false ? 0 : 9); i++) {
      const x = 30 + ((i * 131.7) % 360) + Math.sin(time * .5 + i * 2.1) * 20;
      const y = 520 - ((i * 63 + time * (6 + i % 3)) % 470);
      const pulse = .45 + Math.sin(time * 2.2 + i * 1.3) * .35;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 9);
      g.addColorStop(0, `rgba(${a.mote},${.75 * pulse})`); g.addColorStop(1, `rgba(${a.mote},0)`);
      ctx.fillStyle = g; ctx.fillRect(x - 9, y - 9, 18, 18);
    }
    ctx.globalCompositeOperation = 'source-over';
    const cycle = time % 17;
    if (cycle < 10 && theme !== 'moon' && a.butterfly !== false) {
      const q = cycle / 10, bx = -20 + q * 460, by = 150 + Math.sin(q * 9) * 34 + Math.sin(q * 23) * 6;
      const flap = Math.abs(Math.sin(time * 15));
      ctx.save(); ctx.translate(bx, by); ctx.rotate(Math.sin(q * 9) * .25 + .1);
      for (const side of [-1, 1]) {
        ctx.save(); ctx.scale(side * (.25 + flap * .75), 1);
        ctx.beginPath(); ctx.ellipse(5, -4, 6.5, 5, -.5, 0, TAU); ctx.fillStyle = '#ff7aa6'; ctx.fill();
        ctx.beginPath(); ctx.ellipse(4, 3.5, 4.2, 3.4, .5, 0, TAU); ctx.fillStyle = '#ffd45c'; ctx.fill();
        circle(ctx, 6, -5, 1.4, '#ffffff');
        ctx.restore();
      }
      ctx.beginPath(); ctx.ellipse(0, 0, 1.2, 5, 0, 0, TAU); ctx.fillStyle = '#3b2b4a'; ctx.fill();
      ctx.restore();
    }
    for (let i = 0; i < (a.grass ? 46 : 0); i++) {
      const edge = i < 23, k = edge ? i : i - 23;
      const x = edge ? 10 + k * 4.6 : 410 - k * 4.6;
      if (x > 118 && x < 302) continue;
      const h = 12 + ((i * 37) % 19), lean = Math.sin(time * 1.5 + x * .05) * 4 + (edge ? -2 : 2);
      ctx.beginPath(); ctx.moveTo(x - 2, 548); ctx.quadraticCurveTo(x + lean * .3, 548 - h * .6, x + lean, 548 - h);
      ctx.quadraticCurveTo(x + lean * .3 + 1, 548 - h * .5, x + 2, 548);
      ctx.fillStyle = a.grass[i % 3]; ctx.globalAlpha = .9; ctx.fill();
    }
    ctx.restore();
  }

  // Full-viewport scene life: tiny visitors, never interactive pieces. Each sprite is cached once;
  // motion only composites it in the calm outer edges chosen by scenery.js's deterministic schedule.
  const lifeAtlas = new Map();
  function paintLifeCritter(c, kind, part) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    const wing = part === 'wing';
    if (['butterfly', 'moth', 'bee', 'firefly', 'glowworm', 'bat'].includes(kind) && wing) {
      if (kind === 'bat') {
        c.beginPath(); c.moveTo(0, -1); c.quadraticCurveTo(5, -11, 16, -8); c.quadraticCurveTo(12, -3, 17, 3); c.quadraticCurveTo(10, 0, 7, 5); c.quadraticCurveTo(4, 1, 0, 4); c.closePath(); c.fillStyle = '#696190'; c.fill(); c.strokeStyle = '#bab0d5'; c.lineWidth = .7; c.stroke();
        c.beginPath(); c.moveTo(2, 0); c.lineTo(12, -6); c.moveTo(3, 1); c.lineTo(13, 1); c.strokeStyle = '#938ab2'; c.lineWidth = .55; c.stroke();
      } else if (kind === 'butterfly' || kind === 'moth') {
        const butterfly = kind === 'butterfly';
        c.beginPath(); c.ellipse(7, -4, 8, 6.4, -.48, 0, TAU); c.fillStyle = butterfly ? '#f7a7b4' : '#c7b4dc'; c.fill(); c.strokeStyle = butterfly ? '#c97d94' : '#9184a9'; c.lineWidth = .65; c.stroke();
        c.beginPath(); c.ellipse(5, 4, 5.3, 4.4, .4, 0, TAU); c.fillStyle = butterfly ? '#f5d391' : '#afcad4'; c.fill(); c.strokeStyle = '#bda1ac'; c.lineWidth = .65; c.stroke();
        circle(c, 8, -5, 2.5, '#fff1d8'); circle(c, 8, -5, 1.3, butterfly ? '#d4869b' : '#8f9bb7');
        c.beginPath(); c.moveTo(1, -.5); c.quadraticCurveTo(6, -4, 11, -8); c.strokeStyle = '#f7e1d4'; c.lineWidth = .6; c.stroke();
      } else { c.beginPath(); c.ellipse(5, -4, 6, 3.4, -.5, 0, TAU); c.fillStyle = '#d5e8e2bd'; c.fill(); c.strokeStyle = '#a1c3c5'; c.lineWidth = .5; c.stroke(); }
      return;
    }
    if (['butterfly', 'moth', 'bee', 'firefly', 'glowworm', 'bat'].includes(kind)) {
      if (kind === 'bat') {
        c.beginPath(); c.ellipse(0, 1, 3.6, 5.5, 0, 0, TAU); c.fillStyle = '#756680'; c.fill(); c.strokeStyle = '#bdadbf'; c.lineWidth = .6; c.stroke();
        for (const side of [-1, 1]) { c.beginPath(); c.moveTo(side * 1.2, -3); c.lineTo(side * 3.4, -7); c.lineTo(side * 3, -.9); c.fillStyle = '#948297'; c.fill(); }
        circle(c, -1.4, -.4, .6, '#f8e7cb'); circle(c, 1.4, -.4, .6, '#f8e7cb'); circle(c, 0, 1.3, .55, '#c78d9a');
      } else if (kind === 'bee') {
        c.beginPath(); c.ellipse(0, 1, 4.1, 6.4, -.12, 0, TAU); c.fillStyle = '#eac363'; c.fill(); c.strokeStyle = '#aa9160'; c.lineWidth = .65; c.stroke();
        for (const y of [-1, 3]) { c.beginPath(); c.moveTo(-3.5, y); c.quadraticCurveTo(0, y + 1.1, 3.5, y); c.strokeStyle = '#796353'; c.lineWidth = 1.6; c.stroke(); }
        circle(c, 0, -4.3, 2.4, '#8c7962'); circle(c, -1, -4.5, .55, '#fff3d7'); circle(c, 1, -4.5, .55, '#fff3d7');
      } else {
        c.beginPath(); c.ellipse(0, 0, kind === 'butterfly' || kind === 'moth' ? 1.5 : 2.7, kind === 'butterfly' || kind === 'moth' ? 6 : 4.8, 0, 0, TAU); c.fillStyle = kind === 'firefly' || kind === 'glowworm' ? '#88b49a' : '#79697b'; c.fill();
        circle(c, 0, -4.3, 1.7, '#8c7781');
        if (kind === 'firefly' || kind === 'glowworm') { const g = c.createRadialGradient(0, 4, .2, 0, 4, 8); g.addColorStop(0, '#fff8b7a0'); g.addColorStop(.3, '#eadf9170'); g.addColorStop(1, '#e7e69b00'); circle(c, 0, 4, 8, g); circle(c, 0, 4, 2, '#edf2ae'); }
      }
      c.beginPath(); c.moveTo(-.9, -5); c.quadraticCurveTo(-3.1, -7, -3, -8); c.moveTo(.9, -5); c.quadraticCurveTo(3.1, -7, 3, -8); c.strokeStyle = '#ad939f'; c.lineWidth = .6; c.stroke();
    } else if (kind === 'worm') {
      c.beginPath(); c.moveTo(-12, 4); c.bezierCurveTo(-6, 6, -10, -2, -4, 0); c.bezierCurveTo(0, 4, 1, -3, 7, -1); c.strokeStyle = '#bd837d'; c.lineWidth = 5; c.stroke(); c.strokeStyle = '#edb7a4'; c.lineWidth = 2.2; c.stroke();
      for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(-9 + i * 3, i % 2 ? 1 : 3); c.lineTo(-8.4 + i * 3, i % 2 ? 3 : 4.6); c.strokeStyle = '#c99184'; c.lineWidth = .55; c.stroke(); }
      circle(c, 7, -1.1, 3, '#edb8a1', '#bd8d84', .55); circle(c, 7.8, -1.8, .55, '#735b60'); circle(c, 9, -.6, .4, '#ce988a');
    } else if (kind === 'snail') {
      c.beginPath(); c.moveTo(-10, 6); c.quadraticCurveTo(-1, 1, 8, 5); c.quadraticCurveTo(13, 3, 11, -1); c.strokeStyle = '#799d86'; c.lineWidth = 5.6; c.stroke(); c.strokeStyle = '#b9d3a8'; c.lineWidth = 1.8; c.stroke();
      circle(c, -2, .4, 7.2, '#d7b49b', '#947989', .75); c.beginPath(); for (let i = 0; i < 30; i++) { const a = i * .24, rad = 5.7 * (1 - i / 34); c.lineTo(-2 + Math.cos(a) * rad, .4 + Math.sin(a) * rad); } c.strokeStyle = '#ad8a89'; c.lineWidth = .9; c.stroke();
      for (const x of [8, 11]) { c.beginPath(); c.moveTo(x, 3); c.lineTo(x + 1, -3); c.strokeStyle = '#779785'; c.lineWidth = .7; c.stroke(); circle(c, x + 1, -3, .65, '#e5e5c1', '#71897f', .5); }
    } else if (kind === 'beetle') {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(side * 3, -3 + i * 3); c.lineTo(side * 7.8, -4 + i * 3); c.strokeStyle = '#876a57'; c.lineWidth = .65; c.stroke(); }
      c.beginPath(); c.ellipse(0, 1.6, 4.5, 6.2, .05, 0, TAU); c.fillStyle = '#b98862'; c.fill(); c.strokeStyle = '#7f6957'; c.lineWidth = .65; c.stroke();
      c.beginPath(); c.moveTo(0, -3.8); c.lineTo(0, 7.3); c.strokeStyle = '#dcc394'; c.lineWidth = .85; c.stroke(); circle(c, -.8, -3.7, 2.5, '#9a7d60'); circle(c, -1.6, -4.2, .55, '#f7ddad'); circle(c, .7, -4.2, .55, '#f7ddad');
    } else if (kind === 'minnow') {
      if (part === 'tail') { c.beginPath(); c.moveTo(-7, 0); c.lineTo(-14, -4.3); c.quadraticCurveTo(-11, 0, -14, 4.3); c.closePath(); c.fillStyle = '#a4ced4'; c.fill(); c.strokeStyle = '#83b4bd'; c.lineWidth = .65; c.stroke(); return; }
      c.beginPath(); c.ellipse(0, 0, 9.8, 3.7, 0, 0, TAU); c.fillStyle = '#c3dce4'; c.fill(); c.strokeStyle = '#94bdcb'; c.lineWidth = .55; c.stroke();
      c.beginPath(); c.moveTo(-5, -2); c.quadraticCurveTo(0, -6, 3, -2.7); c.fillStyle = '#e2e5ed'; c.fill(); circle(c, 6.5, -.7, .8, '#5b7d8a'); circle(c, 6.3, -.9, .22, '#ffffff');
    } else if (['gopher', 'mouse', 'gecko', 'salamander', 'seed-sprite'].includes(kind)) {
      const colors = kind === 'gopher' ? ['#cbb199', '#9c8372', '#e8d3b8'] : kind === 'mouse' ? ['#b7b1aa', '#827c80', '#e5d5bf'] : kind === 'gecko' ? ['#c5b890', '#96836b', '#e5dbb6'] : kind === 'salamander' ? ['#dc9a79', '#a47677', '#f2d5a4'] : ['#d9c786', '#a49b6e', '#edf0b6'];
      if (part === 'tail') { c.beginPath(); c.moveTo(-6, 3); c.bezierCurveTo(-13, 7, -18, 0, -16, -4); c.strokeStyle = colors[1]; c.lineWidth = 4; c.stroke(); c.strokeStyle = colors[0]; c.lineWidth = 2.7; c.stroke(); return; }
      if (kind === 'mouse' || kind === 'gopher') for (const side of [-1, 1]) { circle(c, side * 6, -5.2, kind === 'mouse' ? 4.6 : 3.5, colors[0], colors[1], .6); circle(c, side * 6.1, -5.3, kind === 'mouse' ? 2.9 : 1.9, '#d9bab1'); }
      c.beginPath(); c.ellipse(0, 1, kind === 'seed-sprite' ? 7 : 9.8, kind === 'seed-sprite' ? 9.2 : 7.8, kind === 'seed-sprite' ? -.2 : -.05, 0, TAU); c.fillStyle = colors[0]; c.fill(); c.strokeStyle = colors[1]; c.lineWidth = .75; c.stroke();
      c.beginPath(); c.ellipse(2, 4, 5.5, 3.6, -.08, 0, TAU); c.fillStyle = colors[2]; c.fill();
      if (kind === 'seed-sprite') for (const side of [-1, 1]) { c.save(); c.translate(side * 1.2, -6.5); c.rotate(side * .73); c.beginPath(); c.ellipse(0, -3.4, 2.7, 5, 0, 0, TAU); c.fillStyle = '#9abca0'; c.fill(); c.strokeStyle = '#708e7a'; c.lineWidth = .65; c.stroke(); c.restore(); }
      for (const side of [-1, 1]) {
        if (part === 'blink') { c.beginPath(); c.moveTo(side * 3 - 1.2, .3); c.quadraticCurveTo(side * 3, 1.6, side * 3 + 1.2, .3); c.strokeStyle = '#6f6064'; c.lineWidth = .75; c.stroke(); }
        else { circle(c, side * 3, .3, .85, '#695d61'); circle(c, side * 3 - .15, .05, .21, '#ffffff'); }
      }
      circle(c, 1, 2.8, 1.05, kind === 'seed-sprite' ? '#97836b' : '#c38f89'); c.beginPath(); c.moveTo(-1.2, 5); c.quadraticCurveTo(1, 6.4, 2.8, 5); c.strokeStyle = '#8d7770'; c.lineWidth = .65; c.stroke();
      if (kind === 'mouse') { c.beginPath(); c.arc(0, -3.9, 9.1, Math.PI, TAU); c.fillStyle = '#dabc69'; c.fill(); c.strokeStyle = '#a78b5c'; c.lineWidth = .7; c.stroke(); c.beginPath(); c.moveTo(-11, -3.9); c.lineTo(10, -3.9); c.strokeStyle = '#e5cd86'; c.lineWidth = 2; c.stroke(); circle(c, 1.9, -7.4, 1.8, '#ece6bd', '#b89f72', .5); }
      if (kind === 'gecko' || kind === 'salamander') for (const [x, y] of [[-5, -3.8], [-2, -4.7], [1.5, -4.5]]) circle(c, x, y, 1.1, kind === 'salamander' ? '#e7c38d' : '#a89b77');
      for (const side of [-1, 1]) { c.beginPath(); c.moveTo(side * 6, 7); c.lineTo(side * 10, 8.3); c.strokeStyle = colors[1]; c.lineWidth = 1.2; c.stroke(); }
    } else if (kind === 'spider') {
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) { c.beginPath(); c.moveTo(side * 1.6, i); c.lineTo(side * (6 + i), -2 + i * 2); c.lineTo(side * (8 + i), 2 + i * 2); c.strokeStyle = '#8da287'; c.lineWidth = .7; c.stroke(); }
      c.beginPath(); c.ellipse(0, 0, 4, 5.2, 0, 0, TAU); c.fillStyle = '#9aae8c'; c.fill(); c.strokeStyle = '#6c816d'; c.lineWidth = .65; c.stroke(); circle(c, -1.5, 1.8, .8, '#e2e6b8'); circle(c, 1.5, 1.8, .8, '#e2e6b8'); circle(c, -1.5, 1.8, .35, '#678071'); circle(c, 1.5, 1.8, .35, '#678071');
    } else if (kind === 'glint' || kind === 'ember' || kind === 'starmote') {
      const color = kind === 'glint' ? '#dbf1ee' : kind === 'ember' ? '#ebc495' : '#e7dcb0', g = c.createRadialGradient(0, 0, .1, 0, 0, 7);
      g.addColorStop(0, color + '88'); g.addColorStop(1, color + '00'); circle(c, 0, 0, 7, g);
      if (kind === 'glint') { c.beginPath(); c.moveTo(-3.5, 0); c.lineTo(3.5, 0); c.moveTo(0, -5); c.lineTo(0, 5); c.strokeStyle = color; c.lineWidth = .8; c.stroke(); }
      else circle(c, 0, 0, 1.35, color);
    }
  }
  function lifeSprite(kind, part = 'body') {
    const key = `${kind}:${part}`; let sprite = lifeAtlas.get(key);
    if (sprite) return sprite;
    const surface = makeSurface(132, 132);
    if (!surface) return null;
    const c = surface.getContext('2d'); c.scale(3, 3); c.translate(22, 22); paintLifeCritter(c, kind, part);
    sprite = { surface, x: -22, y: -22, w: 44, h: 44 };
    if (lifeAtlas.size >= 48) lifeAtlas.delete(lifeAtlas.keys().next().value);
    lifeAtlas.set(key, sprite); warmMark(surface); return sprite;
  }
  function drawSceneLife(ctx, w, h, theme, time, reducedMotion, wasPainted = true) {
    if (!ctx || !(w > 0 && h > 0)) return false;
    const painter = root.BloomScenery;
    const plan = !reducedMotion && painter && painter.lifePlan ? painter.lifePlan(theme, time, false) : [];
    const visible = plan.some(visitor => visitor.opacity > .001);
    // An empty transparent layer needs no GPU clear. Clear once when the last visitor leaves, or when motion
    // is switched off, so a cached critter can never be left behind.
    if (!visible && !wasPainted) return false;
    ctx.save(); ctx.clearRect(0, 0, w, h);
    if (!visible) { ctx.restore(); return false; }
    const size = clamp(Math.min(w / 432, h / 768), .7, 1.65);
    for (const visitor of plan) {
      if (visitor.opacity <= .001) continue;
      ctx.save(); ctx.globalAlpha *= visitor.opacity;
      if (visitor.thread) { ctx.beginPath(); ctx.moveTo(visitor.thread.x * w, visitor.thread.y * h); ctx.lineTo(visitor.x * w, visitor.y * h); ctx.strokeStyle = '#b4c49d88'; ctx.lineWidth = .6; ctx.stroke(); }
      ctx.translate(visitor.x * w, visitor.y * h); ctx.rotate(visitor.turn || 0); ctx.scale(size * visitor.flip, size);
      const draw = part => { const sprite = lifeSprite(visitor.kind, part); if (sprite) blit(ctx, sprite); else paintLifeCritter(ctx, visitor.kind, part); };
      if (['butterfly', 'moth', 'bee', 'firefly', 'glowworm', 'bat'].includes(visitor.kind)) {
        const flap = visitor.kind === 'bat' ? .65 + Math.sin(visitor.age * 10) * .28 : .38 + Math.abs(Math.sin(visitor.age * 13)) * .62;
        for (const side of [-1, 1]) { ctx.save(); ctx.scale(side * flap, 1); draw('wing'); ctx.restore(); }
      }
      if (['gecko', 'salamander', 'minnow'].includes(visitor.kind)) { ctx.save(); ctx.rotate(Math.sin(visitor.age * 4) * .09); draw('tail'); ctx.restore(); }
      if (visitor.kind === 'worm') { const twitch = visitor.progress > .32 && visitor.progress < .57 ? Math.sin(visitor.age * 11) * .065 : 0; ctx.rotate(twitch); }
      draw(['gopher', 'mouse', 'gecko', 'salamander', 'seed-sprite'].includes(visitor.kind) && visitor.age % 3.6 < .13 ? 'blink' : 'body');
      ctx.restore();
    }
    ctx.restore(); return true;
  }

  // Koi lanes: translucent water ribbons whose streaks and chevrons travel
  // with the flow, plus a koi that swims each lane. Brightens while in use.
  function koiFish(ctx, x, y, angle, time, size, palette) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    const wag = Math.sin(time * 9) * .35;
    ctx.globalAlpha *= .92;
    ctx.save(); ctx.translate(-size * .9, 0); ctx.rotate(wag);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.quadraticCurveTo(-size * .5, -size * .55, -size * .75, -size * .42);
    ctx.quadraticCurveTo(-size * .55, 0, -size * .75, size * .42); ctx.quadraticCurveTo(-size * .5, size * .55, 0, 0);
    ctx.fillStyle = palette[0]; ctx.fill(); ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, 0, size, size * .38, 0, 0, TAU);
    const body = ctx.createLinearGradient(0, -size * .4, 0, size * .4);
    body.addColorStop(0, '#fffaf2'); body.addColorStop(.55, palette[1]); body.addColorStop(1, palette[0]);
    ctx.fillStyle = body; ctx.fill();
    ctx.fillStyle = palette[0];
    ctx.beginPath(); ctx.ellipse(size * .25, -size * .05, size * .32, size * .2, .3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(-size * .35, size * .08, size * .22, size * .15, -.4, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(size * .15, side * size * .42, size * .28, size * .1, side * .7 + wag * .4, 0, TAU); ctx.fill(); }
    circle(ctx, size * .72, -size * .14, size * .07, '#1b2a33');
    ctx.restore();
  }
  // Underground the water runs darker and pale cave fish swim it; in the Starseed Core the streams are light.
  const WATERS = {
    pond: { edge: '120,236,255', mid: '92,214,240', core: '160,246,255', fishes: [['#f0552f', '#ffb48a'], ['#f7a21b', '#ffe3a1'], ['#e8364f', '#ffd0d6'], ['#ffffff', '#ffe7c7']] },
    cave: { edge: '70,170,215', mid: '64,156,210', core: '130,214,240', fishes: [['#dfe9f3', '#f5f8fb'], ['#d6cfe6', '#f1ecf9']] },
    light: { edge: '255,214,130', mid: '255,196,110', core: '255,236,180', fishes: null }
  };
  function drawCurrents(ctx, currents, time, reducedMotion, theme) {
    if (!Array.isArray(currents) || !currents.length) return;
    const water = theme === 'depth-core' ? WATERS.light : scenery(theme) ? WATERS.cave : WATERS.pond, fishes = water.fishes;
    currents.forEach((lane, index) => {
      const L = lane.length, W = lane.width, ux = Math.cos(lane.angle), uy = Math.sin(lane.angle);
      const used = Number.isFinite(lane.lastUsed) ? clamp(1 - (time - lane.lastUsed) / .5, 0, 1) : 0;
      ctx.save(); ctx.translate(lane.x, lane.y); ctx.rotate(lane.angle);
      const ribbon = ctx.createLinearGradient(0, -W / 2, 0, W / 2);
      ribbon.addColorStop(0, `rgba(${water.edge},0)`); ribbon.addColorStop(.2, `rgba(${water.mid},${.30 + used * .2})`);
      ribbon.addColorStop(.5, `rgba(${water.core},${.38 + used * .25})`); ribbon.addColorStop(.8, `rgba(${water.mid},${.30 + used * .2})`); ribbon.addColorStop(1, `rgba(${water.edge},0)`);
      ctx.fillStyle = ribbon; roundRect(ctx, -L / 2, -W / 2, L, W, W / 2); ctx.fill();
      ctx.beginPath(); roundRect(ctx, -L / 2, -W / 2, L, W, W / 2); ctx.clip();
      const shift = reducedMotion ? 0 : (time * 70) % 36;
      ctx.lineCap = 'round';
      for (let row = -1; row <= 1; row++) {
        ctx.strokeStyle = `rgba(255,255,255,${.42 + used * .3})`; ctx.lineWidth = 1.4;
        ctx.setLineDash([12, 24]); ctx.lineDashOffset = -shift - row * 11;
        ctx.beginPath();
        for (let x = -L / 2; x <= L / 2; x += 8) { const y = row * W * .28 + Math.sin(x * .05 + time * 2 + row) * 2.2; if (x === -L / 2) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        ctx.stroke();
      }
      ctx.setLineDash([]);
      for (let x = -L / 2 + shift; x < L / 2; x += 36) {
        const fade = Math.min(1, (x + L / 2) / 30, (L / 2 - x) / 30);
        ctx.globalAlpha = .55 * fade; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.2;
        ctx.beginPath(); ctx.moveTo(x - 5, -6); ctx.lineTo(x + 2, 0); ctx.lineTo(x - 5, 6); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (!reducedMotion && fishes) {
        const along = ((time * 34 + index * 97) % (L + 60)) - L / 2 - 30;
        koiFish(ctx, along, Math.sin(time * 1.3 + index) * W * .18, Math.cos(time * 1.3 + index) * .12, time + index, Math.min(13, W * .24), fishes[index % fishes.length]);
      } else if (!reducedMotion) {
        for (let k = 0; k < 4; k++) {
          const along = ((time * 46 + k * L / 4 + index * 53) % L) - L / 2;
          sparkle(ctx, along, Math.sin(time * 2 + k * 1.7) * W * .22, 2.2 + Math.sin(time * 5 + k) * .6, '#fff6d8', time + k);
        }
      }
      ctx.restore();
      ctx.save(); ctx.globalAlpha = .5 + used * .5; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 1;
      ctx.translate(lane.x, lane.y); ctx.rotate(lane.angle); roundRect(ctx, -L / 2, -W / 2, L, W, W / 2); ctx.stroke(); ctx.restore();
    });
  }

  // The chain HUD for Rush and the levels: a sun fan of eight petals over the seed pod that fills from good shots,
  // and a multiplier badge by the pod. Everything with a gradient or a glow is painted once into a 3x sprite, so a
  // frame costs a few drawImage calls, one arc and one short label.
  const hudCache = new Map();
  // scale: how finely it is painted (3x by default; a soft full-board wash looks the same at 1x for a ninth of the cost).
  function hudSprite(key, w, h, paint, scale) {
    if (hudCache.has(key)) return hudCache.get(key);
    const k = scale || 3;
    let surface = null;
    if (typeof OffscreenCanvas !== 'undefined') surface = new OffscreenCanvas(Math.ceil(w * k), Math.ceil(h * k));
    else if (typeof document !== 'undefined' && document.createElement) { surface = document.createElement('canvas'); surface.width = Math.ceil(w * k); surface.height = Math.ceil(h * k); }
    const c = surface && surface.getContext('2d');
    const sprite = c ? { surface, w, h } : null;
    if (c) { c.scale(k, k); paint(c); painted++; warmMark(surface); }
    hudCache.set(key, sprite);
    return sprite;
  }
  // The fan's hub sits 3 px under the pod's center, so its top petal stays clear of the danger line's tag.
  // Its petals are 12 px long, big enough to read as the meter for Super Bloom; the danger line's tag sits at the
  // line's left end, so nothing covers the fan.
  const SUN = { x: 210, y: 501, inner: 22, outer: 34, half: 4.8, arc: Math.PI * 150 / 180, petals: 8 };
  // One fan petal, its base at the origin and its tip pointing up.
  function sunPetalPath(ctx, length, half) {
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-half * 1.25, -length * .22, -half * .95, -length * .82, 0, -length);
    ctx.bezierCurveTo(half * .95, -length * .82, half * 1.25, -length * .22, 0, 0); ctx.closePath();
  }
  function paintLitPetal(ctx, length, half) {
    ctx.save(); ctx.shadowColor = 'rgba(255,176,32,.75)'; ctx.shadowBlur = 4;
    sunPetalPath(ctx, length, half);
    const fill = ctx.createLinearGradient(0, 0, 0, -length);
    fill.addColorStop(0, '#f39a12'); fill.addColorStop(.45, '#ffc93a'); fill.addColorStop(1, '#fff1a6');
    ctx.fillStyle = fill; ctx.fill(); ctx.restore();
    sunPetalPath(ctx, length, half); ctx.lineWidth = .9; ctx.strokeStyle = '#c9770c'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, -length * .2); ctx.quadraticCurveTo(half * .18, -length * .55, 0, -length * .8);
    ctx.strokeStyle = 'rgba(255,253,232,.8)'; ctx.lineWidth = .8; ctx.lineCap = 'round'; ctx.stroke();
  }
  // An unlit petal is a soft cream shape with a gold rim, so the empty meter reads on bright and dark scenes alike.
  function paintEmptyPetal(ctx, length, half) {
    sunPetalPath(ctx, length, half); ctx.lineJoin = 'round';
    ctx.fillStyle = 'rgba(255,248,226,.62)'; ctx.fill();
    ctx.lineWidth = 2.2; ctx.strokeStyle = 'rgba(255,250,240,.9)'; ctx.stroke();
    ctx.lineWidth = 1.1; ctx.strokeStyle = '#c98a1a'; ctx.stroke();
  }
  const fanAngle = slot => -Math.PI / 2 - SUN.arc / 2 + slot * SUN.arc / (SUN.petals - 1);
  // The whole resting fan with its first `lit` petals lit, painted in the fan box's own coordinates.
  const FAN_BOX = { x: 164, y: 455, w: 92, h: 56 }, WHEEL_STEPS = 16;
  function paintFan(c, lit) {
    c.save(); c.translate(-FAN_BOX.x, -FAN_BOX.y);
    for (let i = 0; i < SUN.petals; i++) {
      c.globalAlpha = i < lit ? 1 : .8;
      drawSunPetal(c, null, fanAngle(i), 1, i < lit ? paintLitPetal : paintEmptyPetal);
    }
    c.restore();
  }
  // One step of the turning Super Bloom wheel: every petal lit, the ones entering and leaving the arc faded.
  function paintWheel(c, step) {
    c.save(); c.translate(-FAN_BOX.x, -FAN_BOX.y);
    for (let i = -1; i < SUN.petals; i++) {
      const slot = i + step / WHEEL_STEPS, edge = clamp(Math.min(slot + 1, SUN.petals - slot), 0, 1);
      if (edge <= 0) continue;
      c.globalAlpha = edge; drawSunPetal(c, null, fanAngle(slot), 1, paintLitPetal);
    }
    c.restore();
  }
  function litPetalSprite() {
    const length = SUN.outer - SUN.inner, half = SUN.half, pad = 5;
    return hudSprite('petal:lit', half * 2 + pad * 2, length + pad * 2, c => { c.translate(half + pad, length + pad); paintLitPetal(c, length, half); });
  }
  function drawSunPetal(ctx, sprite, angle, scale, paint) {
    const length = SUN.outer - SUN.inner, half = SUN.half;
    ctx.save(); ctx.translate(SUN.x + Math.cos(angle) * SUN.inner, SUN.y + Math.sin(angle) * SUN.inner);
    ctx.rotate(angle + Math.PI / 2); if (scale !== 1) ctx.scale(scale, scale);
    if (sprite) ctx.drawImage(sprite.surface, -sprite.w / 2, 5 - sprite.h, sprite.w, sprite.h);
    else paint(ctx, length, half);
    ctx.restore();
  }
  const BADGE = {
    1: { fill: '#fffaf0', edge: '#dcc48c', ink: '#7a5a22', ring: '#c9a24c' },
    2: { fill: '#5cb8ff', edge: '#1d6ad6', ink: '#ffffff', ring: '#2582e6' },
    3: { fill: '#a983ff', edge: '#6a46cc', ink: '#ffffff', ring: '#7550e0' },
    4: { fill: '#ff6f9a', edge: '#c92d63', ink: '#ffffff', ring: '#e2477c' },
    5: { fill: '#ffc93a', edge: '#d0820c', ink: '#6a3f00', ring: '#e59a12' }
  };
  const badgeSprite = mult => hudSprite('badge:' + mult, 44, 44, c => paintBadge(c, BADGE[mult], 17));
  function paintBadge(ctx, tint, r) {
    const c = r + 5;
    ctx.save(); ctx.shadowColor = 'rgba(40,60,70,.32)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 1.5;
    circle(ctx, c, c, r, tint.edge); ctx.restore();
    const face = ctx.createLinearGradient(0, c - r, 0, c + r);
    face.addColorStop(0, '#ffffff'); face.addColorStop(.18, tint.fill); face.addColorStop(1, tint.fill);
    circle(ctx, c, c - .6, r - 2.2, face);
    ctx.save(); ctx.globalAlpha = .45; ctx.beginPath(); ctx.ellipse(c - r * .28, c - r * .42, r * .4, r * .2, -.5, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.restore();
  }
  function drawChainHud(ctx, state, time, options) {
    if (state.status === 'lost' || state.status === 'won') return;
    const still = Boolean(options && options.reducedMotion);
    const superLeft = Math.max(0, Number(state.superBloom) || 0), sun = clamp(Number(state.sun) || 0, 0, 1);
    if (!state.scripted) {
      const lit = litPetalSprite();
      // During a Super Bloom the wheel turns: petals rise in on the left and sink out on the right, and the gold
      // drains back from the right as the six seconds run down. Otherwise it fills left to right, an eighth at a time.
      const turning = superLeft > 0 && !still;
      const filled = superLeft > 0 ? superLeft / 6 * SUN.petals : sun * SUN.petals;
      ctx.save();
      if (turning) {
        // The turning wheel is one of 16 cached steps; a wedge clip from the left end to the drain line hides the rest.
        const step = Math.floor(((time * 1.15) % 1) * WHEEL_STEPS) % WHEEL_STEPS;
        const wheel = hudSprite('wheel:' + step, FAN_BOX.w, FAN_BOX.h, c => paintWheel(c, step));
        ctx.beginPath(); ctx.moveTo(SUN.x, SUN.y); ctx.arc(SUN.x, SUN.y, 52, fanAngle(-1.6), fanAngle(Math.min(filled, SUN.petals + .6))); ctx.closePath(); ctx.clip();
        if (wheel) ctx.drawImage(wheel.surface, FAN_BOX.x, FAN_BOX.y, FAN_BOX.w, FAN_BOX.h);
        else { ctx.translate(FAN_BOX.x, FAN_BOX.y); paintWheel(ctx, step); }
      } else {
        // The resting fan is one sprite per number of lit petals; only the petal filling now and a fresh one are drawn on top.
        const whole = Math.min(SUN.petals, Math.floor(filled + 1e-9)), part = filled - whole;
        const fan = hudSprite('fan:' + whole, FAN_BOX.w, FAN_BOX.h, c => paintFan(c, whole));
        const breathe = state.superQueued && !still ? 1 + Math.sin(time * 4) * .03 : 1;
        if (breathe !== 1) { ctx.translate(SUN.x, SUN.y); ctx.scale(breathe, breathe); ctx.translate(-SUN.x, -SUN.y); }
        if (fan) ctx.drawImage(fan.surface, FAN_BOX.x, FAN_BOX.y, FAN_BOX.w, FAN_BOX.h);
        else { ctx.save(); ctx.translate(FAN_BOX.x, FAN_BOX.y); paintFan(ctx, whole); ctx.restore(); }
        if (part > 0 && whole < SUN.petals) {
          ctx.globalAlpha = .35 + .65 * part;
          drawSunPetal(ctx, lit, fanAngle(whole), .45 + .55 * part, paintLitPetal);
        }
        // The next petal to fill glows softly, so the meter invites the next good shot; when one is left it pulses faster.
        if (!still && superLeft <= 0 && !state.superQueued && whole < SUN.petals && part < .25) {
          const beat = .5 + .5 * Math.sin(time * (whole === SUN.petals - 1 ? 9 : 4.5));
          ctx.globalAlpha = .16 + .3 * beat; drawSunPetal(ctx, lit, fanAngle(whole), .92 + .08 * beat, paintLitPetal);
        }
        const since = time - (Number(state.sunAt) || -1);
        if (!still && whole > 0 && superLeft <= 0 && since >= 0 && since < .28) {
          const fresh = 1 - since / .28;
          ctx.globalAlpha = 1; drawSunPetal(ctx, lit, fanAngle(whole - 1), 1 + .35 * fresh * fresh, paintLitPetal);
        }
      }
      ctx.restore();
    }
    // The multiplier badge: hidden until a chain earns x2, its ring the time left to keep the chain going. During a
    // Super Bloom it shows the doubled value in gold, so 'double points' and the badge agree.
    const base = clamp(Math.round(Number(state.mult) || 1), 1, 5), doubled = superLeft > 0, shown = doubled ? base * 2 : base;
    if (shown < 2) return;
    const mult = doubled ? 5 : base, tint = BADGE[mult], r = 17, x = 352, y = 516;
    const since = time - (Number(state.multAt) || -1), pulse = !still && mult > 1 && since >= 0 && since < .2 ? 1.25 - .25 * (since / .2) : 1;
    const left = clamp((Number(state.comboLeft) || 0) / (Number(state.comboWindow) || 1.1), 0, 1);
    const badge = badgeSprite(mult);
    ctx.save(); ctx.translate(x, y); if (pulse !== 1) ctx.scale(pulse, pulse);
    ctx.beginPath(); ctx.arc(0, 0, r + 3.6, 0, TAU); ctx.strokeStyle = 'rgba(255,252,240,.7)'; ctx.lineWidth = 3.2; ctx.stroke();
    if (left > 0) {
      ctx.beginPath(); ctx.arc(0, 0, r + 3.6, -Math.PI / 2, -Math.PI / 2 + TAU * left);
      ctx.strokeStyle = tint.ring; ctx.lineWidth = 2.6; ctx.lineCap = 'round'; ctx.stroke();
    }
    if (badge) ctx.drawImage(badge.surface, -r - 5, -r - 5, badge.w, badge.h);
    else { ctx.save(); ctx.translate(-r - 5, -r - 5); paintBadge(ctx, tint, r); ctx.restore(); }
    ctx.font = `700 ${shown >= 10 ? 13 : 15}px Fredoka, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = tint.ink; ctx.fillText('×' + shown, 0, .5);
    ctx.restore();
    // From 15 in a row the chain's length shows in small type under the badge (it holds still, even as the badge pulses).
    // While a praise headline carries the same count ('Spectacular!' over '75 in a row'), the small one gives way.
    const chain = Math.floor(Number(state.combo) || 0), label = `${chain} in a row`;
    if (chain >= CHAIN_COUNT_FROM && !(state.floaters || []).some(f => f.kind === 'combo' && f.label === label)) {
      ctx.save(); ctx.font = '700 10px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,252,236,.95)'; ctx.strokeText(label, x, y + r + 12);
      ctx.fillStyle = tint.ring === BADGE[1].ring ? '#7a5a22' : tint.edge; ctx.fillText(label, x, y + r + 12);
      ctx.restore();
    }
  }
  const CHAIN_COUNT_FROM = 15;

  // A score pop. Its size grows with the chain multiplier; the type is set at 15 px and scaled, so the white
  // outline grows with it. Pops from a Super Bloom wear a gold rim.
  function drawPop(ctx, floater, reducedMotion) {
    // A pop can wait a beat (wait, seconds) so the bloom under it reads first; it never grows past full size, and
    // a chain adding to it (bumpAt) gives it a small nudge.
    const life = Math.max(0, floater.life), wait = Math.max(0, Number(floater.wait) || 0), duration = (floater.maxLife || .8) - wait;
    const age = duration - life;
    if (age < 0) return;
    const bump = Number.isFinite(floater.bumpAt) ? (floater.maxLife - life) - floater.bumpAt : Infinity;
    const scale = reducedMotion ? 1 : (Math.min(1, .45 + age * 8) - Math.max(0, age - .15) * .12) * (bump >= 0 && bump < .14 ? 1 + .12 * Math.sin(bump / .14 * Math.PI) : 1);
    const size = clamp(Number(floater.size) || 15, 8, 40);
    let grow = Math.max(.7, scale) * size / 15, px = floater.x, py = floater.y - (reducedMotion ? 0 : ease(Math.min(1, age / duration)) * 26), alpha = Math.min(1, life / .25);
    // A flying pop (app.js scorePop with Animations on) reads above its flower for about half a second, then swoops in
    // an arc into the score readout, shrinking as it goes; the app bumps the score as it lands.
    if (floater.fly && !reducedMotion) {
      const hold = Math.min(.5, duration * .55), q = clamp((age - hold) / Math.max(.05, duration - hold), 0, 1);
      py = floater.y - ease(Math.min(1, age / hold)) * 22;
      if (q > 0) {
        const e = q * q * (3 - 2 * q), sx = px, sy = py, tx = HARVEST_TO.x, ty = HARVEST_TO.y, cx = (sx + tx) / 2 - 30, cy = Math.min(sy, ty) - 40;
        px = (1 - e) * (1 - e) * sx + 2 * (1 - e) * e * cx + e * e * tx; py = (1 - e) * (1 - e) * sy + 2 * (1 - e) * e * cy + e * e * ty;
        grow *= 1 - .45 * e; alpha = q > .85 ? (1 - q) / .15 : 1;
        // The name under a guardian's vine stays readable: a pop passing over it is see-through there.
        if (floater.guard && py < 60) alpha *= .35;
      }
    }
    ctx.save(); ctx.translate(px, py);
    ctx.scale(grow, grow);
    ctx.globalAlpha = alpha; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '700 15px Fredoka, system-ui, sans-serif'; ctx.lineJoin = 'round';
    if (floater.golden) { ctx.lineWidth = 6.2; ctx.strokeStyle = '#ffd04a'; ctx.strokeText(floater.text, 0, 0); }
    ctx.lineWidth = floater.golden ? 3 : 3.4; ctx.strokeStyle = floater.golden ? '#fffbe8' : '#ffffff'; ctx.strokeText(floater.text, 0, 0);
    ctx.fillStyle = floater.color || '#e2477c'; ctx.fillText(floater.text, 0, 0);
    ctx.restore();
  }

  function sparkle(ctx, x, y, size, color, rotation) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rotation || 0);
    ctx.beginPath(); ctx.moveTo(0, -size); ctx.quadraticCurveTo(size * .16, -size * .13, size, 0);
    ctx.quadraticCurveTo(size * .15, size * .14, 0, size); ctx.quadraticCurveTo(-size * .16, size * .14, -size, 0);
    ctx.quadraticCurveTo(-size * .14, -size * .15, 0, -size);
    ctx.fillStyle = color; ctx.fill(); ctx.restore();
  }

  // Super Bloom is a fever, painted in the pieces' own colours rather than laid over them: the board's rim glows in a
  // band of all five flower colours that slowly travels round, and two ribbons in flower colours wave up through the
  // garden. No wash crosses the play area (a pale veil over a blue cave only greyed it), and the scene behind the board
  // gets its colour turned up through CSS (app.js sets body[data-fever]). It fades in over .35 s and out over the
  // last .6 s; with Animations off the rim shows still and the ribbons stay away.
  const FEVER_HUES = ['#ff4f8b', '#ffc81f', '#2fa2ff', '#9a6bff', '#ff6a1f'];
  // The travelling rim's gradients, one per step of its loop, made once per canvas instead of every frame.
  const FEVER_STEPS = 120, feverRims = new WeakMap();
  function feverRim(ctx, step) {
    let rims = feverRims.get(ctx);
    if (!rims) { rims = []; feverRims.set(ctx, rims); }
    if (rims[step]) return rims[step];
    const shift = step / FEVER_STEPS, rim = ctx.createLinearGradient(18, 18, 402, 542);
    const stops = FEVER_HUES.map((c, i) => [((i / FEVER_HUES.length) + shift) % 1, c]).sort((p, q) => p[0] - q[0]);
    rim.addColorStop(0, stops[stops.length - 1][1]);
    for (const [at, c] of stops) rim.addColorStop(at, c);
    rim.addColorStop(1, stops[0][1]);
    return (rims[step] = rim);
  }
  function drawGoldSky(ctx, state, time, still) {
    const left = Number(state.superBloom) || 0, fade = Math.min(1, (6 - left) / .35, left / .6);
    if (!(fade > 0)) return;
    ctx.save(); ctx.globalAlpha = fade;
    const rim = feverRim(ctx, still ? 0 : Math.floor(((time * .3) % 1) * FEVER_STEPS) % FEVER_STEPS);
    roundRect(ctx, 18, 18, 384, 524, 25); ctx.strokeStyle = rim; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,253,236,.9)'; ctx.lineWidth = 1.2; roundRect(ctx, 20.5, 20.5, 379, 519, 23); ctx.stroke();
    if (!still && feelQuality < 2) {
      ctx.save(); roundRect(ctx, 18, 18, 384, 524, 25); ctx.clip(); ctx.lineCap = 'round';
      for (let r = 0; r < 2; r++) {
        const y0 = 600 - ((time * 110 + r * 330) % 700), c = FEVER_HUES[(Math.floor(time * .5) + r * 2) % FEVER_HUES.length];
        ctx.beginPath();
        for (let x = 18; x <= 402; x += 16) { const y = y0 + Math.sin(x * .021 + time * 2.4 + r * 2) * 20 - (x - 210) * .12 * (r ? -1 : 1); x === 18 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); }
        ctx.globalAlpha = fade * .8; ctx.strokeStyle = c; ctx.lineWidth = 6.5; ctx.stroke();
        ctx.globalAlpha = fade * .75; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.6; ctx.stroke();
      }
      ctx.restore();
    }
    ctx.restore();
  }
  function drawAtmosphere(ctx, state, time, options) {
    const golden = state.mode === 'rush' && state.superBloom > 0; // its rim and ribbons are drawn on the board itself (draw)
    if (options.reducedMotion) return;
    ctx.save();
    const fever = state.feverTime > 0 && !golden;
    if (fever) {
      // Slow aurora-like color waves, never a flashing full-screen overlay.
      const wave = ctx.createLinearGradient(0, 130 + Math.sin(time * .9) * 80, 420, 430);
      wave.addColorStop(0, 'rgba(255,111,199,.19)'); wave.addColorStop(.35, 'rgba(137,150,255,.10)');
      wave.addColorStop(.7, 'rgba(102,240,223,.08)'); wave.addColorStop(1, 'rgba(255,232,106,.24)');
      ctx.fillStyle = wave; ctx.fillRect(15, 15, 390, 530);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2.5; ctx.globalAlpha = .6;
      ctx.shadowColor = '#fe7cef'; ctx.shadowBlur = 18;
      roundRect(ctx, 18, 18, 384, 524, 25); ctx.stroke(); ctx.shadowBlur = 0;
    }
    const count = fever || golden ? 24 : 10;
    for (let i = 0; i < count; i++) {
      const x = 22 + ((i * 61.13 + Math.sin(time * .3 + i) * 14) % 376 + 376) % 376;
      const y = 28 + ((i * 79.87 - time * (5 + i % 3)) % 485 + 485) % 485;
      ctx.globalAlpha = (fever || golden ? .55 : .23) * (.55 + Math.sin(time * 1.3 + i * 2) * .3);
      sparkle(ctx, x, y, fever || golden ? 3 + i % 3 : 2.1, golden ? i % 3 ? '#fff4c2' : '#ffd25a' : '#ffffff', i * .21);
    }
    ctx.restore();
  }

  // Keepsake shapes, shared by trails and bloom-burst particles.
  function sakuraPetal(ctx, size) {
    ctx.beginPath(); ctx.moveTo(0, size);
    ctx.bezierCurveTo(-size * .95, size * .2, -size * .8, -size * .85, -size * .28, -size);
    ctx.quadraticCurveTo(0, -size * .78, 0, -size * .66);
    ctx.quadraticCurveTo(0, -size * .78, size * .28, -size);
    ctx.bezierCurveTo(size * .8, -size * .85, size * .95, size * .2, 0, size);
  }
  function blossom(ctx, x, y, size, color, rotation) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rotation); ctx.fillStyle = color;
    for (let k = 0; k < 5; k++) { ctx.save(); ctx.rotate(k * TAU / 5); ctx.translate(0, -size * .52); ctx.scale(.62, .62); sakuraPetal(ctx, size * .8); ctx.fill(); ctx.restore(); }
    circle(ctx, 0, 0, size * .2, '#ffe9a8');
    ctx.restore();
  }
  function goldFlake(ctx, x, y, size, color, rotation) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(rotation);
    const glint = Math.abs(Math.cos(rotation * 1.7));
    ctx.scale(.45 + glint * .55, 1);
    ctx.beginPath(); ctx.moveTo(-size * .7, -size * .5); ctx.lineTo(size * .2, -size * .85); ctx.lineTo(size * .75, size * .25); ctx.lineTo(-size * .3, size * .8); ctx.closePath();
    ctx.fillStyle = color; ctx.fill();
    if (glint > .8) { ctx.globalAlpha *= (glint - .8) * 5; ctx.fillStyle = '#fffdf2'; ctx.fill(); }
    ctx.restore();
  }
  // A warm lit body inside a soft halo. Normal blending keeps it amber on the bright meadow
  // instead of washing out to white, and it still glows on the dark Moon sky.
  function fireflyGlow(ctx, x, y, size, color, blink) {
    ctx.save(); ctx.globalAlpha *= blink;
    const gr = size * 3.6, g = ctx.createRadialGradient(x, y, 0, x, y, gr);
    g.addColorStop(0, color + 'bb'); g.addColorStop(.35, color + '4d'); g.addColorStop(1, color + '00');
    ctx.fillStyle = g; ctx.fillRect(x - gr, y - gr, gr * 2, gr * 2);
    circle(ctx, x, y, size * .8, color); circle(ctx, x - size * .15, y - size * .15, size * .38, '#fffbe6');
    ctx.restore();
  }
  // Accents ride on real trail samples; a sample's own position picks its accent, so accents
  // stay put as the trail ages instead of flickering from frame to frame. The ribbon is one tapered path into
  // the seed's drawn head (hx, hy), and firefly glows come from a cached sprite.
  function drawKeepsakeTrail(ctx, ball, style, r, time, hot, hx, hy) {
    if (style.seed && style.seed.shape) { drawGrownTrail(ctx, ball, style, r, time, hot, Number.isFinite(hx) ? hx : ball.x, Number.isFinite(hy) ? hy : ball.y); return; }
    const trail = ball.trail, spec = style.trail, accents = spec.accents;
    cometTrail(ctx, trail, Number.isFinite(hx) ? hx : ball.x, Number.isFinite(hy) ? hy : ball.y, r * (hot ? 1 : .78), spec.ribbon, hot ? .62 : .45);
    for (let i = 0; i < trail.length; i++) {
      const p = trail[i], key = Math.abs(Math.round(p.x * 7.3 + p.y * 13.1));
      if (p.move || key % (hot ? 2 : 3)) continue;
      const f = (i + 1) / trail.length, size = r * (.55 + f * .75), color = accents[key % accents.length], spin = key * .37;
      ctx.save(); ctx.globalAlpha = Math.min(1, f * 1.15);
      if (spec.kind === 'blossoms') { ctx.translate(p.x, p.y); ctx.rotate(spin + time * 1.6); ctx.scale(.75, .75); sakuraPetal(ctx, size); ctx.fillStyle = color; ctx.fill(); }
      else if (spec.kind === 'fireflies') {
        const blink = .35 + .65 * Math.max(0, Math.sin(time * 9 + key)), fx = p.x + Math.sin(time * 3 + key) * 3, fy = p.y + Math.cos(time * 2.4 + key) * 3, s = size * .45;
        const glow = feelGlow('firefly|' + color, 10.8, [[0, color + 'bb'], [.35, color + '4d'], [1, color + '00']]);
        ctx.globalAlpha *= blink;
        if (glow) drawGlowSprite(ctx, glow, fx, fy, s / 3); else circle(ctx, fx, fy, s * 2, color + '33');
        circle(ctx, fx, fy, s * .8, color); circle(ctx, fx - s * .15, fy - s * .15, s * .38, '#fffbe6');
      }
      else if (spec.kind === 'flakes') goldFlake(ctx, p.x, p.y, size * .8, color, spin + time * 4);
      else if (spec.kind === 'stars') { ctx.globalAlpha *= .45 + .55 * Math.abs(Math.sin(time * 6 + key)); sparkle(ctx, p.x, p.y, size * 1.1, color, spin); }
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }
  // Grown seed styles: Dewdrop, Bramble Berry and Autumn Maple. Every piece (a seed body, a bead, a drop, a leaf, a
  // thorn, a berry, a maple wing) is painted once, gradients and all, into a 3x sprite at a reference size and then
  // only blitted, turned and scaled, so a frame full of trails and blooms costs drawImage calls, never a gradient or a
  // shadow. The set is small and fixed (three styles, a few colors each), so it lives outside the LRU atlas and never
  // repaints. In Node there is no canvas and the same paint functions draw plain paths in place.
  const GROWN_REF = 8, grownArt = new Map();
  function grownSprite(key, half, paint) {
    if (grownArt.has(key)) return grownArt.get(key);
    const px = Math.ceil(half * 6), surface = makeSurface(px, px), g = surface && surface.getContext('2d');
    let sprite = null;
    if (g) { g.scale(3, 3); g.translate(half, half); paint(g); sprite = { surface, x: -half, y: -half, w: px / 3, h: px / 3 }; painted++; }
    grownArt.set(key, sprite);
    return sprite;
  }
  // A clear water bead lit from the top left, with a bright caustic where the light comes through at the bottom.
  function paintBead(g, s, color) {
    const fill = g.createRadialGradient(-s * .35, -s * .4, s * .05, 0, 0, s);
    fill.addColorStop(0, '#ffffff'); fill.addColorStop(.45, color); fill.addColorStop(1, shade(color, .28));
    circle(g, 0, 0, s, fill, '#2f93c2', s * .12);
    g.beginPath(); g.arc(0, 0, s * .66, .35, 1.9); g.strokeStyle = '#ffffffb0'; g.lineWidth = s * .16; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.ellipse(-s * .34, -s * .38, s * .26, s * .17, -.6, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
  }
  // A drop, its tail drawn out to a point along +x (a flying drop leads with its round end, so it is turned to trail).
  function paintDrop(g, s, color) {
    g.beginPath(); g.moveTo(s * 1.15, 0);
    g.bezierCurveTo(s * .55, -s * .2, s * .15, -s * .62, -s * .3, -s * .58);
    g.arc(-s * .3, 0, s * .58, -Math.PI / 2, Math.PI / 2, true);
    g.bezierCurveTo(s * .15, s * .62, s * .55, s * .2, s * 1.15, 0); g.closePath();
    const fill = g.createLinearGradient(0, -s * .6, 0, s * .6);
    fill.addColorStop(0, '#ffffff'); fill.addColorStop(.5, color); fill.addColorStop(1, shade(color, .3));
    g.fillStyle = fill; g.fill(); g.lineWidth = s * .1; g.strokeStyle = '#2f93c2'; g.stroke();
    g.beginPath(); g.ellipse(-s * .38, -s * .2, s * .2, s * .12, -.3, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
  }
  // The Dewdrop seed: a fat water bead in the seed's own blue, with a sky reflection and a ring of light at its rim.
  function paintDewBody(g, r, look) {
    const R = r + 1.3, fill = g.createRadialGradient(-R * .3, -R * .35, R * .05, 0, 0, R);
    fill.addColorStop(0, look.core); fill.addColorStop(.35, look.light); fill.addColorStop(.8, look.base); fill.addColorStop(1, look.rim);
    circle(g, 0, 0, R, fill, look.rim, .7);
    g.beginPath(); g.arc(0, 0, R * .7, .3, 2.1); g.strokeStyle = '#ffffffc0'; g.lineWidth = R * .16; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.ellipse(-R * .32, -R * .36, R * .3, R * .19, -.6, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
    circle(g, R * .3, -R * .5, R * .08, '#ffffff');
  }
  // A blackberry: seven glossy drupelets, each lit from the top left, under a little green cap.
  const DRUPES = [[0, .05], [-.52, -.18], [.52, -.18], [-.5, .4], [.5, .4], [0, -.5], [0, .62]];
  function paintBerry(g, s, color, cap) {
    const d = s * .42;
    for (const [dx, dy] of DRUPES) {
      const x = dx * s, y = dy * s, fill = g.createRadialGradient(x - d * .35, y - d * .4, d * .05, x, y, d);
      fill.addColorStop(0, shade(color, -.55)); fill.addColorStop(.5, color); fill.addColorStop(1, shade(color, .35));
      circle(g, x, y, d, fill, shade(color, .5), s * .05);
      circle(g, x - d * .32, y - d * .34, d * .22, '#ffffffcc');
    }
    if (!cap) return;
    g.save(); g.translate(0, -s * .86);
    for (let k = 0; k < 5; k++) {
      g.save(); g.rotate(-1.2 + k * .6); g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(s * .16, -s * .18, 0, -s * .42); g.quadraticCurveTo(-s * .16, -s * .18, 0, 0);
      g.fillStyle = k % 2 ? '#4f9a4c' : '#62b65a'; g.fill(); g.restore();
    }
    g.restore();
  }
  // A bramble leaf pointing along +x: a serrated oval with a pale midrib.
  function paintBrambleLeaf(g, s, color) {
    g.beginPath(); g.moveTo(-s, 0);
    for (let k = 1; k <= 12; k++) {
      const u = k / 12, a = u * Math.PI, w = Math.sin(a) * s * .5 * (k % 2 ? 1 : .82);
      g.lineTo(-s + u * 2 * s, -w);
    }
    for (let k = 11; k >= 1; k--) {
      const u = k / 12, a = u * Math.PI, w = Math.sin(a) * s * .5 * (k % 2 ? 1 : .82);
      g.lineTo(-s + u * 2 * s, w);
    }
    g.closePath();
    const fill = g.createLinearGradient(0, -s * .5, 0, s * .5);
    fill.addColorStop(0, shade(color, -.25)); fill.addColorStop(1, shade(color, .2));
    g.fillStyle = fill; g.fill(); g.lineWidth = s * .08; g.strokeStyle = shade(color, .45); g.stroke();
    g.beginPath(); g.moveTo(-s * .9, 0); g.quadraticCurveTo(0, -s * .06, s * .85, 0); g.strokeStyle = '#e9ffd8b0'; g.lineWidth = s * .09; g.stroke();
  }
  // A thorn on the bramble stem, pointing along +x.
  function paintThorn(g, s) {
    g.beginPath(); g.moveTo(s, 0); g.quadraticCurveTo(-s * .1, -s * .1, -s * .5, -s * .5); g.lineTo(-s * .5, s * .5); g.quadraticCurveTo(-s * .1, s * .1, s, 0);
    g.fillStyle = '#9a4a33'; g.fill(); g.lineWidth = s * .12; g.strokeStyle = '#5e2a1d'; g.stroke();
  }
  // A five-lobed maple leaf, tip up, stem down: crisp points, a darker edge and veins to each lobe.
  const MAPLE = [[0, 1], [14, .62], [26, .45], [55, .95], [70, .6], [88, .42], [115, .62], [140, .35], [180, .2]];
  function paintMapleLeaf(g, s, color) {
    const points = MAPLE.concat(MAPLE.slice(1, -1).reverse().map(([a, r]) => [-a, r]));
    g.beginPath();
    points.forEach(([a, r], k) => { const t = a * Math.PI / 180, x = Math.sin(t) * r * s, y = -Math.cos(t) * r * s; if (k) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    const fill = g.createLinearGradient(-s, -s, s, s);
    fill.addColorStop(0, shade(color, -.2)); fill.addColorStop(1, shade(color, .18));
    g.fillStyle = fill; g.fill(); g.lineJoin = 'round'; g.lineWidth = s * .07; g.strokeStyle = shade(color, .42); g.stroke();
    g.beginPath(); g.moveTo(0, s * .2); g.lineTo(0, s * .78); g.strokeStyle = shade(color, .5); g.lineWidth = s * .09; g.lineCap = 'round'; g.stroke();
    g.beginPath();
    for (const a of [0, 55, -55, 115, -115]) { const t = a * Math.PI / 180; g.moveTo(0, s * .12); g.lineTo(Math.sin(t) * s * .7, -Math.cos(t) * s * .7); }
    g.strokeStyle = shade(color, -.35); g.lineWidth = s * .05; g.stroke();
  }
  // The samara's wing: a papery blade from the nut (at the origin) out along +x, straight along its top edge, rounded
  // below and at the tip like a real maple key, with veins fanning from the nut.
  function paintMapleWing(g, s) {
    g.beginPath(); g.moveTo(0, -s * .22);
    g.bezierCurveTo(s, -s * .42, s * 2.4, -s * .62, s * 3.15, -s * .5);
    g.bezierCurveTo(s * 3.65, -s * .38, s * 3.6, s * .55, s * 3, s * .82);
    g.bezierCurveTo(s * 2.3, s * 1.05, s * 1.3, s * .75, 0, s * .22); g.closePath();
    const fill = g.createLinearGradient(0, 0, s * 3.4, 0);
    fill.addColorStop(0, '#c4552af2'); fill.addColorStop(.3, '#e99a52ed'); fill.addColorStop(.75, '#f7cf90e6'); fill.addColorStop(1, '#fbe4b8e0');
    g.fillStyle = fill; g.fill(); g.lineJoin = 'round'; g.lineWidth = s * .08; g.strokeStyle = '#9a4c22'; g.stroke();
    g.beginPath(); g.moveTo(0, -s * .2); g.bezierCurveTo(s, -s * .38, s * 2.4, -s * .58, s * 3.12, -s * .47); g.strokeStyle = '#a8562a'; g.lineWidth = s * .13; g.lineCap = 'round'; g.stroke();
    g.beginPath();
    for (let k = 0; k < 6; k++) { g.moveTo(s * .25, -s * .12 + k * .05 * s); g.quadraticCurveTo(s * (1.3 + k * .2), -s * (.3 - k * .17), s * (2.6 + k * .1), -s * (.4 - k * .22)); }
    g.strokeStyle = '#b05a2a66'; g.lineWidth = s * .05; g.stroke();
  }
  // The samara's nut: a round, plump seed in the style's orange with a seam curling from where the wing joins.
  function paintMapleNut(g, R, look) {
    const fill = g.createRadialGradient(-R * .3, -R * .35, R * .05, 0, 0, R);
    fill.addColorStop(0, look.core); fill.addColorStop(.4, look.light); fill.addColorStop(.85, look.base); fill.addColorStop(1, look.rim);
    circle(g, 0, 0, R, fill, look.rim, .7);
    g.beginPath(); g.arc(R * .55, R * .05, R * .55, 2.2, 3.9); g.strokeStyle = shade(look.base, .3); g.lineWidth = R * .1; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.ellipse(-R * .32, -R * .36, R * .26, R * .16, -.6, 0, TAU); g.fillStyle = '#ffffffd0'; g.fill();
  }
  // The trail and burst pieces: [box padding over the reference size, paint]. One sprite per piece and color.
  const PIECES = {
    bead: [1.1, (g, c) => paintBead(g, GROWN_REF, c)], drop: [1.25, (g, c) => paintDrop(g, GROWN_REF, c)],
    berry: [1.5, (g, c) => paintBerry(g, GROWN_REF, c, false)], leaf: [1.15, (g, c) => paintBrambleLeaf(g, GROWN_REF, c)],
    thorn: [1.1, g => paintThorn(g, GROWN_REF)], maple: [1.1, (g, c) => paintMapleLeaf(g, GROWN_REF, c)]
  };
  function grownPiece(name, color) {
    const [pad, paint] = PIECES[name];
    return grownSprite(`${name}|${color || ''}`, GROWN_REF * pad, g => paint(g, color));
  }
  // Places a piece, `size` px across at reference 1, through one setTransform when the base transform is known.
  function placePiece(ctx, fast, name, color, x, y, turn, sx, sy) {
    const sprite = grownPiece(name, color);
    if (fast && sprite) { stamp(ctx, sprite, x, y, turn, sx, sy); return; }
    ctx.save(); ctx.translate(x, y); ctx.rotate(turn); ctx.scale(sx, sy);
    if (sprite) blit(ctx, sprite); else PIECES[name][1](ctx, color);
    ctx.restore();
  }
  function grownBody(look, r) {
    const R = r + 1.3, rk = Math.round(r * 10) / 10;
    return {
      R, wing: look.shape === 'samara' ? grownSprite(`samara|wing|${rk}`, R * 3.75, g => paintMapleWing(g, R)) : null,
      body: grownSprite(`${look.shape}|body|${look.base}|${rk}`, R * 1.35 + 1, g => paintGrownBody(g, r, look))
    };
  }
  function paintGrownBody(g, r, look) {
    const R = r + 1.3;
    if (look.shape === 'dew') paintDewBody(g, r, look); else if (look.shape === 'berry') paintBerry(g, R * .92, look.base, true); else paintMapleNut(g, R, look);
  }
  // The flying body. Each body fits its round hit circle; only the maple wing reaches past it, and it whirls.
  function drawGrownBody(ctx, style, x, y, r, time, still) {
    const look = style.seed, art = grownBody(look, r);
    ctx.save(); ctx.translate(x, y);
    if (look.shape === 'samara') {
      ctx.save(); ctx.rotate(still ? -2.3 : time * 13); ctx.globalAlpha *= .92;
      if (art.wing) blit(ctx, art.wing); else paintMapleWing(ctx, art.R);
      ctx.restore();
    }
    if (art.body) blit(ctx, art.body); else paintGrownBody(ctx, r, look);
    ctx.restore();
  }
  // The seed resting in the cup and the tray: a dew drop, a blackberry on its cap, a maple samara with its wing.
  function paintGrownSeed(g, r, look) {
    g.shadowColor = look.rim + '55'; g.shadowBlur = 8; g.shadowOffsetY = 2;
    if (look.shape === 'dew') {
      g.beginPath(); g.moveTo(0, -r * 1.2);
      g.bezierCurveTo(r * .42, -r * .62, r * .82, -r * .12, r * .82, r * .22);
      g.arc(0, r * .22, r * .82, 0, Math.PI);
      g.bezierCurveTo(-r * .82, -r * .12, -r * .42, -r * .62, 0, -r * 1.2); g.closePath();
      const fill = g.createRadialGradient(-r * .25, -r * .1, r * .05, 0, r * .2, r * 1.1);
      fill.addColorStop(0, look.core); fill.addColorStop(.4, look.light); fill.addColorStop(.85, look.base); fill.addColorStop(1, look.rim);
      g.fillStyle = fill; g.fill(); g.shadowColor = 'transparent'; g.lineWidth = .8; g.strokeStyle = look.rim; g.stroke();
      g.beginPath(); g.arc(0, r * .22, r * .56, .3, 2.2); g.strokeStyle = '#ffffffb8'; g.lineWidth = r * .14; g.lineCap = 'round'; g.stroke();
      g.beginPath(); g.ellipse(-r * .3, -r * .12, r * .16, r * .3, .35, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
    } else if (look.shape === 'berry') {
      g.beginPath(); g.ellipse(0, r * .1, r * .9, r * .95, 0, 0, TAU); g.fillStyle = look.base; g.fill(); g.shadowColor = 'transparent';
      g.save(); g.translate(0, r * .14); paintBerry(g, r * .9, look.base, true); g.restore();
      g.beginPath(); g.moveTo(0, -r * .7); g.quadraticCurveTo(r * .1, -r * 1.05, r * .32, -r * 1.2); g.strokeStyle = '#3f8a46'; g.lineWidth = 1; g.lineCap = 'round'; g.stroke();
    } else {
      g.save(); g.translate(-r * .4, r * .62); g.rotate(-.95);
      paintMapleWing(g, r * .62); g.shadowColor = 'transparent'; paintMapleNut(g, r * .62, look); g.restore();
    }
  }
  // Trails for the grown styles. A ribbon underneath (a thin stream of water, a bramble stem, the gust the leaves ride
  // on) and accents on real trail samples, picked by each sample's own position so they stay put as the trail ages.
  // On a struggling phone (quality 2) half as many accents, and the bramble's thorns only at full quality.
  const trailPiece = (kind, color, accents) => kind === 'beads' ? 'bead' : kind === 'leaves' ? 'maple' : color === accents[2] ? 'berry' : 'leaf';
  function drawGrownTrail(ctx, ball, style, r, time, hot, hx, hy) {
    const trail = ball.trail, spec = style.trail, kind = spec.kind, accents = spec.accents, n = trail.length, stem = kind === 'brambles';
    cometTrail(ctx, trail, hx, hy, r * (stem ? .4 : hot ? .95 : .72), spec.ribbon, stem ? .92 : kind === 'beads' ? .5 : .3);
    const every = (hot ? 2 : 3) * (feelQuality >= 2 ? 2 : 1), fast = readBase(ctx);
    if (fast) setFrame(0, 0, 0);
    for (let i = 0; i < n; i++) {
      const p = trail[i], q = trail[i + 1] || { x: hx, y: hy }, key = Math.abs(Math.round(p.x * 7.3 + p.y * 13.1));
      if (p.move || !Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
      const f = (i + 1) / n, along = Math.atan2(q.y - p.y, q.x - p.x) || 0, side = key % 2 ? 1 : -1, nx = Math.cos(along + side * Math.PI / 2), ny = Math.sin(along + side * Math.PI / 2);
      let name, color = null, x = p.x, y = p.y, turn = 0, tumble = 1, size;
      if (key % every) {
        // Between the leaves the bramble stem carries small thorns.
        if (!stem || feelQuality >= 1 || key % every !== 1) continue;
        name = 'thorn'; size = r * (.3 + f * .25); turn = along + side * 1.2; x += nx * r * .3; y += ny * r * .3;
      } else {
        color = accents[key % accents.length]; name = trailPiece(kind, color, accents);
        if (name === 'bead') { size = r * (.32 + f * .42); y += (1 - f) * 7; } // older beads have dripped a little further
        else if (name === 'berry') size = r * (.42 + f * .3);
        else if (name === 'leaf') { size = r * (.5 + f * .55); turn = along + side * .85; x += nx * r * .75; y += ny * r * .75; }
        else {
          // Maple leaves tumble (narrowing as a leaf turns edge-on) and drift down as the trail ages.
          size = r * (.6 + f * .6); turn = key * .37 + time * 2.4; tumble = .35 + .65 * Math.abs(Math.cos(time * 3.1 + key));
          x += Math.sin(time * 2 + key) * 2.5 * (1 - f); y += (1 - f) * 9;
        }
      }
      const scale = size / GROWN_REF;
      ctx.globalAlpha = Math.min(1, f * 1.15);
      placePiece(ctx, fast, name, color, x, y, turn, tumble * scale, scale);
    }
    if (fast) ctx.setTransform(BASE[0], BASE[1], BASE[2], BASE[3], BASE[4], BASE[5]);
    ctx.globalAlpha = 1;
  }
  // Bloom-burst particles for the grown styles: splashing drops and one ripple, hopping berries and bramble leaves,
  // tumbling maple leaves. drawParticle has already saved the context and set the fade.
  const burstPiece = particle => particle.kind === 'splash' ? 'drop' : particle.kind === 'maple' ? 'maple' : particle.leaf ? 'leaf' : 'berry';
  function drawGrownParticle(ctx, particle, size, color, f, still) {
    const x = particle.x, y = particle.y;
    if (particle.ripple) {
      const rr = size + ease(1 - f) * 30;
      ctx.globalAlpha = f * .7; ctx.lineWidth = .5 + f * 1.2; ctx.strokeStyle = color;
      ctx.beginPath(); ctx.ellipse(x, y + 4, rr, rr * .42, 0, 0, TAU); ctx.stroke();
      return;
    }
    const name = burstPiece(particle), scale = size / GROWN_REF * (name === 'maple' ? 1 : 1.15);
    let turn = particle.rotation || 0, sx = 1, sy = 1;
    if (name === 'drop') {
      // A drop stretches along its flight, more the faster it goes.
      const vx = particle.vx || 0, vy = particle.vy || 0, stretch = still ? 1 : 1 + Math.min(.9, Math.hypot(vx, vy) / 260);
      turn = (Math.atan2(vy, vx) || 0) + Math.PI; sx = stretch; sy = 1 / Math.sqrt(stretch);
    } else if (name !== 'berry') sx = still ? .8 : .35 + .65 * Math.abs(Math.cos(turn * .8));
    placePiece(ctx, false, name, color, x, y, turn, sx * scale, sy * scale);
  }
  // Paints every sprite a grown style needs, so the warm-up can do it during a level's intro.
  function warmGrown(style) {
    const look = style && style.seed;
    if (!look || !look.shape) return;
    for (const r of [5.5, 6]) grownBody(look, r);
    const spec = style.trail;
    for (const color of spec.accents) grownPiece(trailPiece(spec.kind, color, spec.accents), color);
    if (spec.kind === 'brambles') grownPiece('thorn', null);
    style.burst.colors.forEach((color, i) => grownPiece(burstPiece({ kind: style.burst.kind, leaf: style.burst.kind === 'berry' && i === 3 }), color));
  }
  // A soft colored halo under a seed, cached per color and size, in place of a per-frame shadow blur.
  function seedHalo(color, r, blur) {
    const R = r + 1.3 + blur, edge = (r + 1.3) / R;
    return feelGlow(`halo|${color}|${r}|${blur}`, R, [[0, color + '80'], [edge, color + '80'], [Math.min(.99, edge + 4 / R), color + '38'], [1, color + '00']]);
  }
  function seedStretch(ctx, ball, x, y, reducedMotion) {
    // Fresh off the pod the seed is stretched along its flight, then snaps round.
    const age = Number(ball.age);
    if (reducedMotion || !(age >= 0 && age < .08)) return;
    const s = 1 + .35 * (1 - age / .08);
    ctx.translate(x, y); ctx.rotate(Math.atan2(Number(ball.vy) || 0, Number(ball.vx) || 0)); ctx.scale(s, 1 / Math.sqrt(s)); ctx.translate(-x, -y);
  }
  function paintShotSeed(ctx, r, colors) {
    // The colored round boundary keeps the shot's size/type readable. Its inset almond is the same
    // seed the player loads, rather than an unrelated white bead; the incised seam survives phone scale.
    circle(ctx, 0, 0, r + 1.3, colors.base);
    circle(ctx, 0, 0, r + .94, null, colors.dark, .68);
    const seed = ctx.createRadialGradient(-r * .2, -r * .35, .1, 0, 0, r);
    seed.addColorStop(0, '#fffef1'); seed.addColorStop(.62, '#f2dda0'); seed.addColorStop(1, '#c8a465');
    ctx.save(); ctx.rotate(.05);
    ctx.beginPath(); ctx.ellipse(0, 0, r * .59, r * .81, 0, 0, TAU); ctx.fillStyle = seed; ctx.fill();
    ctx.strokeStyle = '#a98750'; ctx.lineWidth = .65; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * .14, -r * .54); ctx.quadraticCurveTo(-r * .2, -r * .03, r * .16, r * .53);
    ctx.strokeStyle = '#a8854ea6'; ctx.lineWidth = .65; ctx.stroke();
    ctx.beginPath(); ctx.ellipse(-r * .21, -r * .31, r * .13, r * .22, -.2, 0, TAU); ctx.fillStyle = '#ffffffb8'; ctx.fill();
    ctx.restore();
  }
  function shotSeedSprite(colors, r) {
    const edge = r + 2;
    return atlasSprite(`shot-seed:${colors.base}:${r}`, -edge, -edge, edge, edge, c => paintShotSeed(c, r, colors));
  }
  // Bloom Rank seed trails (rank.js unlocks): a wide comet in the trail's colours under the seed's own. Bands run the
  // colours along the tail from head to tip; Rainbow turns its hues as it flies; Sparkle trails shed twinkling stars
  // along the tail. One gradient per seed per frame, no blur. Skipped with Animations off, like every comet.
  function drawRankTrail(ctx, ball, look, time, x, y) {
    const trail = ball.trail || [], r = ball.r || 5.5;
    if (trail.length < 2 || !look || !look.colors) return;
    let start = 0;
    for (let i = trail.length - 1; i > 0; i--) if (trail[i].move) { start = i; break; }
    const tail = trail[start];
    if (!tail || !Number.isFinite(tail.x) || (tail.x === x && tail.y === y)) return;
    const colors = look.colors, rainbow = look.look === 'rainbow';
    ctx.save();
    let fill = colors[0];
    if (typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(x, y, tail.x, tail.y), n = rainbow ? colors.length : Math.min(2, colors.length), turn = rainbow ? Math.floor(((time * .6) % 1) * n) : 0;
      if (g && g.addColorStop) {
        for (let i = 0; i < n; i++) g.addColorStop(i / Math.max(1, n - 1), colors[(i + turn) % n]);
        fill = g;
      }
    }
    cometTrail(ctx, trail, x, y, r * 2.7, fill, .62);
    cometTrail(ctx, trail, x, y, r * 1.3, colors[2] || '#ffffff', .38);
    if (look.look === 'sparkle' && feelQuality < 2) {
      ctx.fillStyle = colors[2] || '#ffffff';
      for (let i = trail.length - 2, k = 0; i > start && k < 5; i -= 3, k++) {
        const p = trail[i], tw = .5 + .5 * Math.sin(time * 14 + i * 2.3), s = r * (.55 + tw * .45) * (1 - k * .12), off = Math.sin(i * 1.7) * r * 1.3;
        ctx.globalAlpha = (.95 - k * .16) * (.5 + tw * .5);
        ctx.beginPath(); ctx.moveTo(p.x + off, p.y - s); ctx.lineTo(p.x + off + s * .3, p.y - s * .3); ctx.lineTo(p.x + off + s, p.y); ctx.lineTo(p.x + off + s * .3, p.y + s * .3);
        ctx.lineTo(p.x + off, p.y + s); ctx.lineTo(p.x + off - s * .3, p.y + s * .3); ctx.lineTo(p.x + off - s, p.y); ctx.lineTo(p.x + off - s * .3, p.y - s * .3); ctx.closePath(); ctx.fill();
      }
    }
    ctx.globalAlpha = 1; ctx.restore();
  }
  // A Bloom Rank pod skin's pattern over the cup's rim (cup radius 19.5, mouth 14.7): ladybug spots, sunflower petals,
  // berry seeds, seashell ridges, little stars, or a rainbow ring. Still shapes only, so Animations off shows the same.
  // The skin's glow sprite key, gradient stops and shadow colour, made once per skin rather than every frame.
  const podSkinHalos = new Map();
  function podSkinHalo(skin) {
    let halo = podSkinHalos.get(skin.id);
    if (!halo) { const c = skin.colors[0]; halo = { key: `pod-halo|${skin.id}`, stops: [[0, c + '80'], [.62, c + '47'], [1, c + '00']], shadow: c + '99' }; podSkinHalos.set(skin.id, halo); }
    return halo;
  }
  const POD_SPOTS = [[-2.2, 17, 2.6], [-.9, 17.2, 2.4], [.5, 17, 2.6], [1.8, 17.1, 2.3], [3.1, 17, 2.5]];
  function drawPodSkin(ctx, skin, x, y, under) {
    const rim = skin.colors[0], inner = skin.colors[1], ink = skin.colors[2], look = skin.look;
    if (under) {
      if (look === 'petals') for (let i = 0; i < 12; i++) {
        const a = i * TAU / 12; ctx.save(); ctx.translate(x + Math.cos(a) * 21.5, y + Math.sin(a) * 21.5); ctx.rotate(a);
        ctx.beginPath(); ctx.ellipse(0, 0, 5.4, 3, 0, 0, TAU); ctx.fillStyle = rim; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = .8; ctx.stroke(); ctx.restore();
      }
      return;
    }
    if (look === 'rainbow') {
      for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x, y); ctx.arc(x, y, 19.5, i * TAU / 5 - Math.PI / 2, (i + 1) * TAU / 5 - Math.PI / 2); ctx.closePath(); ctx.fillStyle = skin.colors[i]; ctx.fill(); }
      circle(ctx, x, y, 19.5, null, '#ffffff', 1.5);
      return;
    }
    if (look === 'spots') for (let i = 0; i < POD_SPOTS.length; i++) { const spot = POD_SPOTS[i]; circle(ctx, x + Math.cos(spot[0]) * spot[1], y + Math.sin(spot[0]) * spot[1], spot[2], ink); }
    if (look === 'seeds') for (let i = 0; i < 10; i++) { const a = i * TAU / 10 + .3; ctx.beginPath(); ctx.ellipse(x + Math.cos(a) * 17, y + Math.sin(a) * 17, 1, 1.7, a, 0, TAU); ctx.fillStyle = inner; ctx.fill(); }
    if (look === 'ridges') { ctx.strokeStyle = ink; ctx.globalAlpha = .55; ctx.lineWidth = 1; for (let i = 0; i < 14; i++) { const a = i * TAU / 14; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 15.2, y + Math.sin(a) * 15.2); ctx.lineTo(x + Math.cos(a) * 19.2, y + Math.sin(a) * 19.2); ctx.stroke(); } ctx.globalAlpha = 1; }
    if (look === 'stars') { ctx.fillStyle = ink; for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + .4, px = x + Math.cos(a) * 17.1, py = y + Math.sin(a) * 17.1, s = i % 2 ? 1.8 : 2.4;
      ctx.beginPath(); ctx.moveTo(px, py - s); ctx.lineTo(px + s * .3, py - s * .3); ctx.lineTo(px + s, py); ctx.lineTo(px + s * .3, py + s * .3); ctx.lineTo(px, py + s); ctx.lineTo(px - s * .3, py + s * .3); ctx.lineTo(px - s, py); ctx.lineTo(px - s * .3, py - s * .3); ctx.closePath(); ctx.fill(); } }
  }
  const CHAIN_RIM = '#ffc93a';
  // Chain heat, shared by the hot seed trail and the HUD's combo meter: sunny gold at 8 in a row, then coral, rose
  // and finally violet from 40. t is 0..1 along that ramp; the colours are mixed in RGB so each step reads bright.
  const HEAT_STOPS = [[255, 201, 58], [255, 122, 69], [255, 61, 154], [155, 77, 255]];
  function heatColor(t, alpha = 1) {
    const x = clamp(Number(t) || 0, 0, 1) * (HEAT_STOPS.length - 1), i = Math.min(HEAT_STOPS.length - 2, Math.floor(x)), f = x - i;
    const a = HEAT_STOPS[i], b = HEAT_STOPS[i + 1], c = a.map((v, k) => Math.round(v + (b[k] - v) * f));
    return alpha >= 1 ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${alpha})`;
  }
  const heatOf = combo => clamp(((Number(combo) || 0) - 8) / 32, 0, 1);
  function drawProjectile(ctx, ball, index, time, reducedMotion, fever, style, rankTrail) {
    const offset = projectileOffset(ball), ox = offset.x, oy = offset.y;
    if (ball.power && POWER_TINT[ball.power]) {
      if (ox || oy) { ctx.save(); ctx.translate(ox, oy); drawPowerShot(ctx, ball, time, reducedMotion); ctx.restore(); }
      else drawPowerShot(ctx, ball, time, reducedMotion);
      return;
    }
    // A Bloom Rank trail runs under the seed's own comet (and under a seed style's trail, a hot chain or Super Bloom).
    if (rankTrail && !reducedMotion && !(feelQuality >= 1 && index >= 3)) drawRankTrail(ctx, ball, rankTrail, time, ball.x + ox, ball.y + oy);
    // A long chain (8 in a row) in Rush or a level: the seed wears a gold rim and its comet a wider glow and a longer,
    // brighter core, all in the flower's own color. The turning rainbow stays Super Bloom's alone.
    const warm = !(fever || ball.hot) && Boolean(ball.chainHot);
    if (style && style.seed) {
      drawStyledProjectile(ctx, ball, time, reducedMotion, fever, style, index);
      if (warm) chainRim(ctx, ball.x + ox, ball.y + oy, ball.r || 5.5);
      return;
    }
    const c = FLOWERS[ball.type] || FLOWERS[['coral', 'gold', 'lilac'][index % 3]];
    const r = ball.r || 5.5, trail = ball.trail || [], x = ball.x + ox, y = ball.y + oy, hot = Boolean(fever || ball.hot);
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // A comet: one tapered ribbon in the flower's color (a turning rainbow when the chain runs hot) and a bright
    // core along its last few samples. On a struggling phone only the first three seeds keep their tails.
    if (!reducedMotion && trail.length > 1 && !(feelQuality >= 1 && index >= 3)) {
      // The long chain's hot trail: a wide flame in the chain's heat colour (gold, then coral, rose and violet as the
      // chain grows) under the flower-coloured comet, with a few embers shed along it.
      const heat = warm ? heatColor(Number(ball.heat) || 0) : null;
      if (warm) { cometTrail(ctx, trail, x, y, r * 2.1, heat, .42); cometTrail(ctx, trail, x, y, r * 1.45, c.light, .5); }
      // Super Bloom's rainbow ribbon: a wide band a third of the way round the colour wheel under the turning hue.
      if (fever) cometTrail(ctx, trail, x, y, r * 1.7, `hsl(${(Math.round(time * 240) + 140) % 360},95%,64%)`, .4);
      cometTrail(ctx, trail, x, y, r * .95, hot ? `hsl(${Math.round(time * 240) % 360},95%,66%)` : c.base, warm ? .75 : .55);
      if (warm && feelQuality < 2) {
        ctx.fillStyle = heat;
        for (let i = trail.length - 3, k = 0; i > 0 && k < 4; i -= 3, k++) {
          const p = trail[i], wob = Math.sin(time * 19 + i * 1.7) * r * .9;
          ctx.globalAlpha = .75 - k * .16; ctx.beginPath(); ctx.arc(p.x + wob * .6, p.y - wob * .4 - k * 1.5, r * (.42 - k * .07), 0, TAU); ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      const start = Math.max(0, trail.length - (warm ? 11 : 7));
      ctx.beginPath(); ctx.moveTo(trail[start].x, trail[start].y);
      for (let i = start + 1; i < trail.length; i++) {
        if (trail[i].move) ctx.moveTo(trail[i].x, trail[i].y);
        else ctx.lineTo(trail[i].x, trail[i].y);
      }
      ctx.lineTo(x, y); ctx.strokeStyle = '#fffbe1'; ctx.lineWidth = r * (warm ? .72 : .55); ctx.globalAlpha = warm ? 1 : .8; ctx.stroke();
    }
    ctx.globalAlpha = 1;
    if (!reducedMotion) {
      const glow = feelGlow(`seed|${c.light}`, r * 4.2, [[0, c.light + 'aa'], [1, c.light + '00']]);
      ctx.globalCompositeOperation = 'lighter';
      if (glow) drawGlowSprite(ctx, glow, x, y); else circle(ctx, x, y, r * 2.4, c.light + '44');
      ctx.globalCompositeOperation = 'source-over';
    }
    const halo = reducedMotion ? null : seedHalo(c.base, r, fever ? 19 : 12);
    if (halo) drawGlowSprite(ctx, halo, x, y);
    else { ctx.shadowColor = c.base; ctx.shadowBlur = fever ? 19 : 12; }
    seedStretch(ctx, ball, x, y, reducedMotion);
    ctx.shadowBlur = 0;
    const body = shotSeedSprite(c, r);
    ctx.save(); ctx.translate(x, y);
    if (body) blit(ctx, body); else paintShotSeed(ctx, r, c);
    ctx.restore();
    if (fever && !reducedMotion) {
      ctx.globalAlpha = .85;
      sparkle(ctx, x, y, r * 1.95, '#fffce999', time + index);
    }
    if (warm) chainRim(ctx, x, y, r);
    ctx.restore();
  }
  // The long-chain seed's gold rim: still, so it shows the same with Animations off.
  function chainRim(ctx, x, y, r) {
    ctx.save(); ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(x, y, r + 1.7, 0, TAU); ctx.strokeStyle = CHAIN_RIM; ctx.lineWidth = 1.9; ctx.stroke();
    ctx.restore();
  }

  const styledGlow = (style, r, hot) => feelGlow(`styled|${style.id}|${hot ? 1 : 0}`, r * 4.4 * (hot ? 1.25 : 1), [[0, style.seed.light + 'cc'], [1, style.seed.light + '00']]);
  function drawStyledProjectile(ctx, ball, time, reducedMotion, fever, style, index) {
    const s = style.seed, r = ball.r || 5.5, hot = fever || ball.hot;
    const offset = projectileOffset(ball), x = ball.x + offset.x, y = ball.y + offset.y;
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (!reducedMotion && (ball.trail || []).length > 1 && !(feelQuality >= 1 && index >= 3)) drawKeepsakeTrail(ctx, ball, style, r, time, hot, x, y);
    if (!reducedMotion) {
      const pulse = style.id === 'firefly' ? 1 + Math.sin(time * 8) * .22 : 1, gr = r * 4.4 * (hot ? 1.25 : 1), glow = styledGlow(style, r, hot);
      ctx.globalCompositeOperation = 'lighter';
      if (glow) drawGlowSprite(ctx, glow, x, y, pulse); else circle(ctx, x, y, gr * .55 * pulse, s.light + '44');
      ctx.globalCompositeOperation = 'source-over';
    }
    const halo = reducedMotion ? null : seedHalo(s.base, r, hot ? 19 : 12);
    if (halo) drawGlowSprite(ctx, halo, x, y);
    else { ctx.shadowColor = s.base; ctx.shadowBlur = hot ? 19 : 12; }
    seedStretch(ctx, ball, x, y, reducedMotion);
    if (s.shape) {
      // A grown style's body is a cached sprite with its own light, so no shadow and no overlay circles.
      ctx.shadowBlur = 0; drawGrownBody(ctx, style, x, y, r, time, reducedMotion);
      if (hot && !reducedMotion) { ctx.globalAlpha = .85; sparkle(ctx, x, y, r * 1.95, '#ffffffaa', time); }
      ctx.restore(); return;
    }
    if (style.id === 'gilded') {
      // The gilded body is a cached metal sprite; in Node it falls back to the plain gradient.
      const key = `gilded|${r}`;
      let metal = feelSprites.get(key);
      if (metal === undefined) {
        const size = (r + 1.3) * 2 + 2, canvas = feelSurface(Math.ceil(size * 3), Math.ceil(size * 3));
        metal = null;
        if (canvas) {
          const g = canvas.getContext('2d'); g.scale(3, 3);
          const c = size / 2, fill = g.createLinearGradient(c - r, c - r, c + r, c + r);
          fill.addColorStop(0, s.core); fill.addColorStop(.45, s.light); fill.addColorStop(.7, s.base); fill.addColorStop(1, s.rim);
          circle(g, c, c, r + 1.3, fill); metal = { canvas, size };
        }
        feelSprites.set(key, metal);
      }
      if (metal) ctx.drawImage(metal.canvas, x - metal.size / 2, y - metal.size / 2, metal.size, metal.size);
      else {
        const fill = ctx.createLinearGradient(x - r, y - r, x + r, y + r);
        fill.addColorStop(0, s.core); fill.addColorStop(.45, s.light); fill.addColorStop(.7, s.base); fill.addColorStop(1, s.rim);
        circle(ctx, x, y, r + 1.3, fill);
      }
    } else circle(ctx, x, y, r + 1.3, s.base);
    ctx.shadowBlur = 0;
    if (style.id === 'sakura') blossom(ctx, x, y, r * 1.15, s.light, reducedMotion ? 0 : time * 3);
    else if (style.id === 'moonlit') { circle(ctx, x, y, r * .8, s.core); circle(ctx, x + r * .32, y - r * .12, r * .62, s.light); }
    else if (style.id !== 'gilded') circle(ctx, x, y, r * .74, s.core);
    circle(ctx, x - r * .25, y - r * .28, r * .25, '#ffffff');
    if (hot && !reducedMotion) { ctx.globalAlpha = .85; sparkle(ctx, x, y, r * 1.95, '#ffffffaa', time); }
    ctx.restore();
  }

  function drawGuide(ctx, state, balls, time, reducedMotion) {
    const point = state.guideTarget;
    if (!point || state.status !== 'flying' || !(state.guideCharge > 0)) return;
    const charge = clamp(state.guideCharge, 0, 1);
    ctx.save();
    const halo = ctx.createRadialGradient(point.x, point.y, 3, point.x, point.y, 47);
    halo.addColorStop(0, 'rgba(255,255,255,.52)'); halo.addColorStop(.5, 'rgba(130,247,235,.27)'); halo.addColorStop(1, 'rgba(122,238,226,0)');
    ctx.fillStyle = halo; circle(ctx, point.x, point.y, 47, halo);
    const nearest = balls.slice().sort((a, b) => Math.hypot(a.x - point.x, a.y - point.y) - Math.hypot(b.x - point.x, b.y - point.y)).slice(0, 3);
    for (const ball of nearest) {
      ctx.beginPath(); ctx.moveTo(ball.x, ball.y);
      ctx.quadraticCurveTo((ball.x + point.x) / 2 + (point.y - ball.y) * .14, (ball.y + point.y) / 2 - (point.x - ball.x) * .14, point.x, point.y);
      ctx.strokeStyle = 'rgba(255,255,255,.52)'; ctx.lineWidth = 1.2; ctx.stroke();
    }
    ctx.save(); ctx.translate(point.x, point.y); if (!reducedMotion) ctx.rotate(time * .6);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.5; ctx.shadowColor = '#18c6cd'; ctx.shadowBlur = 10;
    ctx.beginPath();
    for (let i = 0; i <= 72; i++) {
      const a = i / 72 * TAU, r = 15 + Math.cos(a * 6) * 3;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath(); ctx.stroke(); ctx.shadowBlur = 0; ctx.restore();
    ctx.beginPath(); ctx.arc(point.x, point.y, 24, -Math.PI / 2, -Math.PI / 2 + TAU * charge);
    ctx.strokeStyle = '#24bbc2'; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.stroke();
    sparkle(ctx, point.x, point.y, 6, '#ffffff', 0);
    ctx.restore();
  }

  const glowMote = hex => feelGlow('pglow|' + hex, 8, [[0, '#ffffff'], [.35, hex], [1, hex + '00']]);
  function drawParticle(ctx, particle, time, reducedMotion) {
    const f = clamp((particle.life == null ? 1 : particle.life) / (particle.maxLife || 1), 0, 1);
    if (!f) return;
    const size = particle.size || 2.5, color = particle.color || '#ffcd45';
    ctx.save(); ctx.globalAlpha = Math.min(1, f * 1.8);
    if (particle.kind === 'ring') {
      const q = 1 - f, rr = (particle.size || 14) + ease(q) * (particle.grow || 46);
      ctx.globalAlpha = f * .8; ctx.lineWidth = 1 + f * 4; ctx.strokeStyle = color;
      ctx.beginPath(); ctx.arc(particle.x, particle.y, rr, 0, TAU); ctx.stroke();
      ctx.restore(); return;
    }
    if (particle.kind === 'glow') {
      // A glow mote is one cached sprite per color, scaled and faded, never a gradient per frame.
      ctx.globalCompositeOperation = 'lighter';
      const gr = size * 3.2, hex = /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffcd45';
      const sprite = glowMote(hex);
      ctx.globalAlpha = f;
      if (sprite) drawGlowSprite(ctx, sprite, particle.x, particle.y, gr / 8);
      else { ctx.globalAlpha = f * .5; circle(ctx, particle.x, particle.y, gr * .5, hex); }
      ctx.restore(); return;
    }
    if (particle.kind === 'light') {
      // The finale's light: a warm glow on the flower that swells and fades, gilding it instead of bleaching the board.
      const q = 1 - f, rr = size + ease(q) * (particle.grow || 40), sprite = goldSprite();
      // It swells in after the impact's freeze, so the boss's squeezed face reads in the hero frame.
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .72 * f * f * Math.min(1, q / .15);
      if (sprite) dab(ctx, sprite, particle.x, particle.y, rr / 40); else circle(ctx, particle.x, particle.y, rr * .5, 'rgba(255,224,130,.5)');
      ctx.restore(); return;
    }
    if (particle.kind === 'podSpark') {
      // A refund: a seed of light arcs from the flower that fed the pod down to the slot it filled, trailing mint.
      const from = particle.from, to = particle.to;
      if (from && to) {
        const cx = (from.x + to.x) / 2, cy = (from.y + to.y) / 2 - 60, q = 1 - f;
        const at = t => { const u = 1 - t; return [u * u * from.x + 2 * u * t * cx + t * t * to.x, u * u * from.y + 2 * u * t * cy + t * t * to.y]; };
        ctx.globalAlpha = 1;
        for (let k = 4; k >= 1; k--) {
          const t = q - k * .07; if (t <= 0) continue;
          const [tx, ty] = at(t); ctx.globalAlpha = .55 * (1 - k / 5); circle(ctx, tx, ty, 3.4 - k * .45, '#7ff0cf');
        }
        const [hx, hy] = at(q), petal = FLOWERS[particle.type];
        ctx.globalAlpha = 1; circle(ctx, hx, hy, 3.4, petal ? petal.base : '#13a98f', '#ffffff', 1);
      }
      ctx.restore(); return;
    }
    if (particle.kind === 'firefly') {
      const blink = reducedMotion ? 1 : .3 + .7 * Math.max(0, Math.sin(time * 7 + (particle.phase || 0)));
      fireflyGlow(ctx, particle.x, particle.y, size, color, blink); ctx.restore(); return;
    }
    if (particle.kind === 'star') {
      if (!reducedMotion) ctx.globalAlpha *= .4 + .6 * Math.abs(Math.sin(time * 6 + (particle.phase || 0)));
      sparkle(ctx, particle.x, particle.y, size * 1.4, color, particle.rotation || 0); ctx.restore(); return;
    }
    if (particle.kind === 'streak') {
      // A chain step's light: thin rays that shoot out from the flower and fade, added in one 'lighter' pass.
      const q = 1 - f, inner = (particle.size || 12) + ease(q) * (particle.grow || 50) * .35, outer = (particle.size || 12) + ease(Math.min(1, q * 1.6)) * (particle.grow || 50);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = f * .9; ctx.strokeStyle = color; ctx.lineCap = 'round';
      const n = particle.rays || 8, rot = particle.rotation || 0;
      ctx.beginPath();
      for (let k = 0; k < n; k++) { const a = rot + k / n * TAU, c = Math.cos(a), s = Math.sin(a), long = k % 2 ? .72 : 1; ctx.moveTo(particle.x + c * inner, particle.y + s * inner); ctx.lineTo(particle.x + c * outer * long, particle.y + s * outer * long); }
      ctx.lineWidth = 1 + f * 2.6; ctx.stroke();
      ctx.restore(); return;
    }
    if (particle.kind === 'shape') { burstShape(ctx, particle, size, color, reducedMotion); ctx.restore(); return; }
    if (particle.kind === 'flake') { goldFlake(ctx, particle.x, particle.y, size, color, particle.rotation || 0); ctx.restore(); return; }
    if (particle.kind === 'splash' || particle.kind === 'berry' || particle.kind === 'maple') { drawGrownParticle(ctx, particle, size, color, f, reducedMotion); ctx.restore(); return; }
    if (particle.kind === 'blossom') {
      ctx.translate(particle.x, particle.y); ctx.rotate(particle.rotation || 0);
      ctx.scale(reducedMotion ? .8 : .45 + Math.abs(Math.cos((particle.rotation || 0) * .8)) * .55, 1);
      sakuraPetal(ctx, size); ctx.fillStyle = color; ctx.fill();
      ctx.strokeStyle = 'rgba(214,82,128,.35)'; ctx.lineWidth = .6; ctx.stroke();
      ctx.restore(); return;
    }
    if (particle.kind === 'spark') {
      const vx = particle.vx || 0, vy = particle.vy || 0;
      ctx.beginPath(); ctx.moveTo(particle.x, particle.y); ctx.lineTo(particle.x - vx * .035, particle.y - vy * .035);
      ctx.lineWidth = Math.max(.8, size * .6); ctx.strokeStyle = color; ctx.lineCap = 'round'; ctx.stroke();
      sparkle(ctx, particle.x, particle.y, size * .8, '#ffffff', particle.rotation || 0);
    } else if (particle.kind === 'pollen') {
      circle(ctx, particle.x, particle.y, size * 1.9, color + (color.length === 7 ? '33' : ''));
      circle(ctx, particle.x, particle.y, size * .72, '#fffbe3');
    } else {
      ctx.translate(particle.x, particle.y);
      ctx.rotate(reducedMotion ? 0 : typeof particle.rotation === 'number' ? particle.rotation : (particle.x + particle.y) * .04 + time);
      // The changing width is a tumbling petal catching air, driven by its spin.
      const tumble = reducedMotion ? .7 : .42 + Math.abs(Math.cos((particle.rotation || time) * .7)) * .58;
      ctx.scale(tumble, 1);
      ctx.beginPath(); ctx.moveTo(0, size); ctx.bezierCurveTo(-size * 1.3, size * .13, -size, -size * .9, 0, -size);
      ctx.bezierCurveTo(size * .9, -size * 1.2, size * 1.3, size * .1, 0, size);
      ctx.fillStyle = color; ctx.fill();
      ctx.beginPath(); ctx.moveTo(0, size * .58); ctx.quadraticCurveTo(-size * .15, 0, 0, -size * .65);
      ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.lineWidth = .65; ctx.stroke();
    }
    ctx.restore();
  }

  // A bloom's colour shape (app.js chainBurst): stars, hearts, drops, crystals or little blossoms, each a flat fill
  // with a soft darker edge and a white glint, so they read as cut paper rather than glow.
  function burstShape(ctx, p, size, color, still) {
    ctx.translate(p.x, p.y); ctx.rotate(still ? 0 : p.rotation || 0);
    const s = size;
    ctx.beginPath();
    if (p.shape === 'star') {
      for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? s * .45 : s * 1.15; k ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      ctx.closePath();
    } else if (p.shape === 'heart') {
      ctx.moveTo(0, s * .95); ctx.bezierCurveTo(-s * 1.4, -s * .05, -s * .7, -s * 1.15, 0, -s * .38); ctx.bezierCurveTo(s * .7, -s * 1.15, s * 1.4, -s * .05, 0, s * .95);
    } else if (p.shape === 'drop') {
      ctx.moveTo(0, -s * 1.15); ctx.quadraticCurveTo(s * .95, s * .05, s * .62, s * .5); ctx.arc(0, s * .38, s * .64, .2, Math.PI - .2); ctx.quadraticCurveTo(-s * .95, s * .05, 0, -s * 1.15);
    } else if (p.shape === 'gem') {
      ctx.moveTo(0, -s * 1.15); ctx.lineTo(s * .72, -s * .2); ctx.lineTo(0, s * 1.05); ctx.lineTo(-s * .72, -s * .2); ctx.closePath();
    } else {
      for (let k = 0; k < 5; k++) { const a = k * TAU / 5, cx = Math.cos(a) * s * .55, cy = Math.sin(a) * s * .55; ctx.moveTo(cx + s * .5, cy); ctx.arc(cx, cy, s * .5, 0, TAU); }
    }
    ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = .7; ctx.strokeStyle = 'rgba(70,30,60,.35)'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.beginPath(); ctx.arc(-s * .28, -s * .3, s * .22, 0, TAU); ctx.fill();
  }

  // Callout lettering: gold for numbers and the first praise word, then each bigger word in a new flower's color.
  const FACES = [
    { stops: ['#fff8ba', '#ffe984', '#ffc956', '#e99a4d'], under: '#be7e49' },
    { stops: ['#fff0f4', '#ffb0c8', '#ff6f9a', '#d93c6c'], under: '#a8284f' },
    { stops: ['#f7f0ff', '#d6c2ff', '#a983ff', '#7550e0'], under: '#523aa6' },
    { stops: ['#effaff', '#b4e2ff', '#5cb8ff', '#2582e6'], under: '#1c5fae' },
    { stops: ['#fff3e8', '#ffc59a', '#ff8a45', '#e2531a'], under: '#a63a12' },
    { stops: ['#fffbe0', '#ffe27a', '#ff9fc4', '#9e7bff'], under: '#7a4fb8' }
  ];
  function drawCallout(ctx, floater, reducedMotion) {
    // Stage pieces: a ribbon title, a trick stamp and the lost-life band.
    if (floater.kind === 'title') { drawTitle(ctx, floater, reducedMotion); return; }
    if (floater.kind === 'trick') { drawStamp(ctx, floater, reducedMotion); return; }
    if (floater.kind === 'life') { drawLifeBand(ctx, floater, reducedMotion); return; }
    if (floater.kind === 'mood') { drawMoodRibbon(ctx, floater, reducedMotion); return; }
    const life = Math.max(0, floater.life == null ? 1 : floater.life), duration = floater.maxLife || 1;
    const age = Math.max(0, duration - life), text = String(floater.text || '');
    const combo = floater.kind === 'combo' || /CHAIN|in bloom|BLOOM CHAIN/i.test(text);
    const bonus = floater.kind === 'bonus' || /BALLS/i.test(text);
    const wave = floater.kind === 'wave';
    const number = text.match(/[+]?\d+/)?.[0] || '';
    const praise = combo && floater.label != null, value = wave || praise ? text : number || text;
    const face = FACES[praise ? Math.max(0, Math.floor(Number(floater.tier) || 0)) % FACES.length : 0];
    const scale = reducedMotion ? 1 : .55 + .45 * (1 - Math.exp(-age * 12) * Math.cos(age * 22));
    const y = combo ? Math.max(118, floater.y) : floater.y;
    const fade = Math.min(1, life / .24) * (reducedMotion ? 1 : Math.min(1, age / .045));
    ctx.save(); ctx.translate(clamp(floater.x, 78, 342), y - (reducedMotion ? 0 : ease(age / duration) * 6));
    ctx.scale(scale, scale); ctx.globalAlpha = fade; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    let size = wave ? 36 : praise ? (value.length > 10 ? 34 : 40) : combo ? 43 : bonus ? 31 : 21;
    ctx.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
    // A long banner (a boss's name) shrinks to fit the board.
    const wide = wave ? Number(ctx.measureText(value).width) || 0 : 0;
    if (wide > 330) { size = Math.max(22, Math.floor(size * 330 / wide)); ctx.font = `700 ${size}px Fredoka, system-ui, sans-serif`; }
    // A restrained metallic relief gives the number the finish of a small trophy.
    const fill = ctx.createLinearGradient(0, -size * .5, 0, size * .5);
    face.stops.forEach((color, i) => fill.addColorStop([0, .3, .57, 1][i], color));
    ctx.lineJoin = 'round';
    // A banner gets a dark rim under its cream line, so gold lettering still reads on the gold sky and amber scenes.
    if (wave) { ctx.lineWidth = 7; ctx.strokeStyle = '#5a3412'; ctx.strokeText(value, 0, .8); }
    ctx.lineWidth = praise ? 3.2 : wave ? 3 : 2.1; ctx.strokeStyle = '#fffce5';
    ctx.shadowColor = 'rgba(53,53,89,.45)'; ctx.shadowBlur = 7; ctx.shadowOffsetY = 3;
    ctx.strokeText(value, 0, 0); ctx.fillStyle = face.under; ctx.fillText(value, 0, 1.7);
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0; ctx.fillStyle = fill; ctx.fillText(value, 0, 0);
    if (combo || bonus || wave) {
      const width = praise ? ctx.measureText(value).width : 0;
      ctx.font = `600 ${wave ? 14 : 13}px Fredoka, system-ui, sans-serif`;
      const label = wave || praise ? String(floater.label || '') : combo ? 'chain!' : 'extra seeds';
      ctx.shadowColor = 'rgba(255,255,255,.95)'; ctx.shadowBlur = 4;
      // A cream outline keeps the small line readable on the dark caves as well as the bright meadow.
      ctx.lineWidth = 3.4; ctx.strokeStyle = 'rgba(255,252,236,.92)'; ctx.strokeText(label, 0, size * .62);
      ctx.fillStyle = '#245866'; ctx.fillText(label, 0, size * .62);
      ctx.shadowBlur = 0;
      const offset = wave ? clamp(Math.min(wide, 330) / 2 + 16, 124, 182) : praise ? width / 2 + 14 : combo ? 49 : 43;
      ctx.globalAlpha *= .86;
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(side * (offset - 2), 13); ctx.quadraticCurveTo(side * (offset + 7), 0, side * offset, -12);
        ctx.strokeStyle = '#c49645'; ctx.lineWidth = 1.1; ctx.stroke();
        for (let i = 0; i < 3; i++) leaf(ctx, side * (offset + 2), 8 - i * 7, 7, 3, side * (.9 + i * .1), '#eac76e', '#cda150');
      }
      if (!reducedMotion && age < .52) {
        ctx.globalAlpha *= 1 - age / .52;
        sparkle(ctx, -offset - 7 - age * 10, -18 - age * 7, 3.1, '#fff9cf', .3);
        sparkle(ctx, offset + 10 + age * 10, -9 - age * 9, 2.6, '#fff9cf', -.2);
      }
    }
    ctx.restore();
  }

  // The stage: ribbon titles, trick stamps, the lost-life band, the level curtain, the harvest orbs and the
  // boss's health vine. Each piece is painted once into a 3x sprite and reused; without a canvas (in node) there
  // is no sprite and the same painter draws live paths instead.
  const stageCache = new Map();
  function stageSprite(key, w, h, paint, scale) {
    if (stageCache.has(key)) { const hit = stageCache.get(key); stageCache.delete(key); stageCache.set(key, hit); return hit; }
    const k = scale || 3, pw = Math.max(1, Math.ceil(w * k)), ph = Math.max(1, Math.ceil(h * k));
    let surface = null;
    if (typeof OffscreenCanvas !== 'undefined') surface = new OffscreenCanvas(pw, ph);
    else if (typeof document !== 'undefined' && document.createElement) { surface = document.createElement('canvas'); surface.width = pw; surface.height = ph; }
    if (!surface) return null;
    const c = surface.getContext('2d'); c.scale(k, k); paint(c); painted++; warmMark(surface);
    const sprite = { surface, w, h, k };
    if (stageCache.size >= 64) stageCache.delete(stageCache.keys().next().value);
    stageCache.set(key, sprite);
    return sprite;
  }
  // Lettering is only cached once the font has arrived, so a sprite never keeps a fallback face.
  // A face that has arrived stays arrived, so the check (a style lookup each call) runs only until it does.
  const fontsIn = new Set();
  function fontReady(font) {
    if (fontsIn.has(font)) return true;
    const fonts = typeof document !== 'undefined' && document.fonts;
    const ready = !fonts || typeof fonts.check !== 'function' || fonts.check(font);
    if (ready) fontsIn.add(font);
    return ready;
  }
  function measure(ctx, font, text) { ctx.font = font; return Number(ctx.measureText(String(text)).width) || 0; }
  function shade(hex, amount) {
    const n = parseInt(String(hex).slice(1), 16) || 0, to = amount < 0 ? 255 : 0, a = Math.min(1, Math.abs(amount));
    const ch = shift => Math.round(((n >> shift) & 255) * (1 - a) + to * a);
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  }
  const backOut = (k, s) => { k = clamp(k, 0, 1) - 1; return 1 + (s + 1) * k * k * k + s * k * k; };
  // Keeps a piece of width w on the board.
  const onBoard = (x, w) => w >= 376 ? 210 : clamp(Number(x) || 210, 22 + w / 2, 398 - w / 2);

  // Ribbon titles: 'Level 4' over the level's name, 'Wave 3 of 10', a boss's name card and 'Level 4 clear!'.
  // A cream band with an arched edge and a sprig of leaves at each end; a boss gets a berry band, dark leaves
  // and gold lettering.
  const TITLE = { big: { title: 26, label: 14, pad: 30, h: 58, bare: 40, min: 168, leaf: 1 }, small: { title: 18, label: 12, pad: 22, h: 42, bare: 30, min: 118, leaf: .72 } };
  function titleLayout(ctx, floater) {
    const look = floater.size === 'small' ? TITLE.small : TITLE.big, text = String(floater.text || ''), label = floater.label ? String(floater.label) : '';
    const tf = `700 ${look.title}px Fredoka, system-ui, sans-serif`, lf = `600 ${look.label}px Fredoka, system-ui, sans-serif`;
    ctx.save(); const wide = Math.max(measure(ctx, tf, text), label ? measure(ctx, lf, label) : 0); ctx.restore();
    const bw = Math.min(330, Math.max(look.min, wide + look.pad * 2)), bh = label ? look.h : look.bare, boss = Boolean(floater.boss);
    return { look, text, label, tf, lf, bw, bh, boss, w: Math.ceil(bw + 64 * look.leaf + 8), h: Math.ceil(bh + 40) };
  }
  function ribbonPath(c, hw, hh, sag, rr) {
    c.beginPath(); c.moveTo(-hw + rr, -hh);
    c.quadraticCurveTo(0, -hh - sag * 2, hw - rr, -hh); c.quadraticCurveTo(hw, -hh, hw, -hh + rr);
    c.lineTo(hw, hh - rr); c.quadraticCurveTo(hw, hh, hw - rr, hh);
    c.quadraticCurveTo(0, hh - sag * 2, -hw + rr, hh); c.quadraticCurveTo(-hw, hh, -hw, hh - rr);
    c.lineTo(-hw, -hh + rr); c.quadraticCurveTo(-hw, -hh, -hw + rr, -hh); c.closePath();
  }
  function paintTitle(c, L) {
    const hw = L.bw / 2, hh = L.bh / 2, s = L.look.leaf, boss = L.boss, sag = L.bh * .07, rr = Math.min(14, L.bh * .3);
    const greens = boss ? ['#2f6a3e', '#45844f', '#24512f'] : ['#47b462', '#7bd57b', '#36985a'], vein = boss ? '#183a22' : '#2a7744';
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    for (const side of [-1, 1]) {
      c.save(); c.translate(side * (hw - 7), 2); c.scale(s, s);
      c.beginPath(); c.moveTo(side * 2, -7); c.bezierCurveTo(side * 10, -19, side * 25, -17, side * 25, -9); c.bezierCurveTo(side * 25, -3, side * 18, -3, side * 18, -8);
      c.strokeStyle = greens[0]; c.lineWidth = 1.6; c.stroke();
      leaf(c, 0, 1, 23, 12, side * (Math.PI / 2 + .62), greens[2], vein);
      leaf(c, 0, 0, 29, 14, side * (Math.PI / 2 - .04), greens[0], vein);
      leaf(c, 0, -2, 21, 11, side * (Math.PI / 2 - .72), greens[1], vein);
      c.restore();
    }
    c.save(); c.shadowColor = boss ? 'rgba(46,8,44,.5)' : 'rgba(96,64,22,.34)'; c.shadowBlur = 9; c.shadowOffsetY = 3.5;
    ribbonPath(c, hw, hh, sag, rr);
    const band = c.createLinearGradient(0, -hh, 0, hh);
    if (boss) { band.addColorStop(0, '#94417f'); band.addColorStop(1, '#561f50'); } else { band.addColorStop(0, '#fffbf1'); band.addColorStop(1, '#f6e3b9'); }
    c.fillStyle = band; c.fill(); c.restore();
    ribbonPath(c, hw, hh, sag, rr); c.strokeStyle = boss ? '#f6c754' : '#d9ac5c'; c.lineWidth = 2.2; c.stroke();
    ribbonPath(c, hw - 3.6, hh - 3.6, sag, Math.max(2, rr - 3.6)); c.strokeStyle = boss ? 'rgba(255,214,120,.5)' : 'rgba(255,255,255,.85)'; c.lineWidth = 1.1; c.stroke();
    if (boss) {
      // Gold studs at the ends, like a storybook villain's title plate.
      for (const side of [-1, 1]) { circle(c, side * (hw - 9), 0, 3.4, '#ffd64f', '#a8701f', 1.1); circle(c, side * (hw - 9) - .9, -.9, 1.1, '#fff6c8'); }
    } else {
      blossom(c, -hw + 3, hh * .42, 7.5 * s, '#ff86ac', .4);
      blossom(c, hw - 3, hh * .42, 7.5 * s, '#a98bff', -.3);
    }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const ty = L.label ? -L.bh * .14 : 1, ly = L.bh * .25, size = L.look.title;
    c.font = L.tf;
    if (boss) {
      c.fillStyle = '#2a0a26'; c.fillText(L.text, 0, ty + 2);
      const gold = c.createLinearGradient(0, ty - size / 2, 0, ty + size / 2);
      gold.addColorStop(0, '#fffbe0'); gold.addColorStop(.45, '#ffe07a'); gold.addColorStop(1, '#f5a623');
      c.fillStyle = gold; c.fillText(L.text, 0, ty);
    } else {
      c.fillStyle = '#ffffff'; c.fillText(L.text, 0, ty + 1.4);
      c.fillStyle = '#1f5546'; c.fillText(L.text, 0, ty);
    }
    if (L.label) { c.font = L.lf; c.fillStyle = boss ? '#ffcbe3' : '#9c6a2c'; c.fillText(L.label, 0, ly); }
    c.restore();
  }
  // Layouts are measured once per callout and kept on it (as a hidden field, so copies of the floater stay plain).
  function layoutOf(ctx, floater, kind, make) {
    const held = floater.__layout;
    if (held && held.kind === kind && held.text === floater.text && held.label === floater.label) return held.value;
    const value = make(ctx, floater);
    try { Object.defineProperty(floater, '__layout', { value: { kind, text: floater.text, label: floater.label, value }, configurable: true, writable: true, enumerable: false }); } catch (error) { /* frozen: measure again next time */ }
    return value;
  }
  function drawTitle(ctx, floater, reducedMotion) {
    const life = Math.max(0, floater.life == null ? 1 : floater.life), duration = floater.maxLife || 1.2, age = Math.max(0, duration - life);
    const L = layoutOf(ctx, floater, 'title', titleLayout);
    let scale = 1, alpha = Math.min(1, life / .26);
    if (!reducedMotion) {
      // A boss's card slams down; every other title springs up and then floats.
      if (L.boss) { const k = clamp(age / .16, 0, 1); scale = 1 + .55 * (1 - k) * (1 - k); alpha *= Math.min(1, age / .07); }
      else { scale = age < .18 ? .3 + .7 * backOut(age / .18, 2.4) : 1; alpha *= Math.min(1, age / .05); }
    }
    ctx.save();
    // A boss's card holds its place under the boss instead of drifting up into it.
    const hold = L.boss ? age * 12 : 0;
    ctx.translate(onBoard(floater.x, L.w - 8), (Number(floater.y) || 210) + hold + (reducedMotion ? 0 : Math.sin(age * 3.4) * 1.6));
    if (!reducedMotion) ctx.rotate(Math.sin(age * 2.3 + .6) * .012);
    ctx.scale(scale, scale); ctx.globalAlpha *= alpha;
    const key = `title|${L.boss ? 'boss' : floater.size === 'small' ? 'small' : 'big'}|${L.text}|${L.label}`;
    const sprite = fontReady(L.tf) ? stageSprite(key, L.w, L.h, c => { c.translate(L.w / 2, L.h / 2); paintTitle(c, L); }) : null;
    if (sprite) ctx.drawImage(sprite.surface, -L.w / 2, -L.h / 2, L.w, L.h); else paintTitle(ctx, L);
    if (!reducedMotion && age < .75) {
      const k = age / .75, hw = L.bw / 2, hh = L.bh / 2;
      ctx.globalAlpha *= Math.sin(k * Math.PI);
      sparkle(ctx, -hw + 10 - k * 8, -hh - 6 - k * 10, 4.2, '#fffbe0', k * 2);
      sparkle(ctx, hw - 16 + k * 9, -hh - 2 - k * 12, 3.2, '#fffbe0', -k * 2);
      sparkle(ctx, hw - 4 + k * 6, hh + 4 + k * 6, 2.6, '#fffbe0', k);
    }
    ctx.restore();
  }

  // A guardian's mood change: a wide ribbon in the guardian's own colours with its emblem on a medallion at each
  // end, reading 'Crystal Heart is Shining!'. It unfurls with a small spring; with Animations off it is simply there.
  const MOOD = { title: 21, h: 44, pad: 50, min: 220, max: 380 };
  function moodLayout(ctx, floater) {
    const text = String(floater.text || ''), kind = BOSS_LOOKS[floater.bossKind] ? floater.bossKind : 'sunny';
    const tf = `700 ${MOOD.title}px Fredoka, system-ui, sans-serif`;
    ctx.save(); const wide = measure(ctx, tf, text); ctx.restore();
    let size = MOOD.title, bw = Math.max(MOOD.min, wide + MOOD.pad * 2);
    // A long name shrinks its lettering, so the ribbon never runs off a narrow board.
    if (bw > MOOD.max) { size = Math.max(14, Math.floor(MOOD.title * (MOOD.max - MOOD.pad * 2) / Math.max(1, wide))); bw = MOOD.max; }
    return { text, kind, look: BOSS_LOOKS[kind], tf: `700 ${size}px Fredoka, system-ui, sans-serif`, size, bw, bh: MOOD.h, w: Math.ceil(bw + 24), h: MOOD.h + 30 };
  }
  function paintMood(c, L) {
    const hw = L.bw / 2, hh = L.bh / 2, sag = L.bh * .07, rr = Math.min(14, L.bh * .3), look = L.look;
    c.save(); c.lineJoin = 'round'; c.lineCap = 'round';
    // Forked tails tucked behind the band's ends.
    for (const side of [-1, 1]) {
      c.beginPath(); c.moveTo(side * (hw - 18), -hh + 8); c.lineTo(side * (hw + 9), -hh + 4); c.lineTo(side * (hw + 2), 1); c.lineTo(side * (hw + 9), hh + 4); c.lineTo(side * (hw - 18), hh - 2); c.closePath();
      c.fillStyle = look.dark; c.fill();
    }
    c.save(); c.shadowColor = 'rgba(40,20,40,.38)'; c.shadowBlur = 9; c.shadowOffsetY = 3.5;
    ribbonPath(c, hw - 6, hh, sag, rr);
    const band = c.createLinearGradient(0, -hh, 0, hh);
    band.addColorStop(0, look.light); band.addColorStop(.55, look.base); band.addColorStop(1, look.dark);
    c.fillStyle = band; c.fill(); c.restore();
    ribbonPath(c, hw - 6, hh, sag, rr); c.strokeStyle = look.dark; c.lineWidth = 2.2; c.stroke();
    ribbonPath(c, hw - 9.6, hh - 3.6, sag, Math.max(2, rr - 3.6)); c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 1.1; c.stroke();
    // The guardian's emblem on a cream medallion at each end.
    for (const side of [-1, 1]) {
      const mx = side * (hw - 24);
      circle(c, mx, 0, 15.5, '#fffaf0', look.dark, 2);
      circle(c, mx, 0, 12.5, look.light);
      c.save(); c.translate(mx, 1); c.scale(1.15, 1.15); drawBossEmblem(c, { bossKind: L.kind }, 0, 0); c.restore();
    }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = L.tf;
    c.lineWidth = 4; c.strokeStyle = 'rgba(255,252,240,.95)'; c.strokeText(L.text, 0, 1);
    c.fillStyle = look.ink; c.fillText(L.text, 0, 1);
    c.restore();
  }
  function drawMoodRibbon(ctx, floater, reducedMotion) {
    const life = Math.max(0, floater.life == null ? 1 : floater.life), duration = floater.maxLife || 1.9, age = Math.max(0, duration - life);
    const L = layoutOf(ctx, floater, 'mood', moodLayout);
    let scale = 1, alpha = Math.min(1, life / .3);
    if (!reducedMotion) { scale = age < .22 ? .55 + .45 * backOut(age / .22, 2.2) : 1; alpha *= Math.min(1, age / .06); }
    ctx.save();
    ctx.translate(onBoard(floater.x, L.w - 8), Number(floater.y) || 230);
    if (scale !== 1) ctx.scale(scale, scale);
    ctx.globalAlpha *= alpha;
    const sprite = fontReady(L.tf) ? stageSprite(`mood|${L.kind}|${L.text}|${L.size}`, L.w, L.h, c => { c.translate(L.w / 2, L.h / 2); paintMood(c, L); }) : null;
    if (sprite) ctx.drawImage(sprite.surface, -L.w / 2, -L.h / 2, L.w, L.h); else paintMood(ctx, L);
    if (!reducedMotion && age < .7) {
      const k = age / .7, hw = L.bw / 2, hh = L.bh / 2;
      ctx.globalAlpha *= Math.sin(k * Math.PI);
      sparkle(ctx, -hw + 30 - k * 10, -hh - 4 - k * 10, 4, L.look.light, k * 2);
      sparkle(ctx, hw - 30 + k * 10, -hh - 2 - k * 12, 3.4, L.look.light, -k * 2);
    }
    ctx.restore();
  }

  // Trick stamps: a colored band stamped on at -6 degrees, a medallion with the trick's own mark, and the bonus
  // on a cream tag tucked under it.
  const STAMPS = { slam: ['#ff5d94', 'star'], hat: ['#a47dff', 'hat'], trick: ['#ffb534', 'swirl'], close: ['#3ccf9a', 'heart'], tunnel: ['#45adff', 'arch'], rebound: ['#ff7433', 'arrow'], bank: ['#7b8cff', 'chevrons'] };
  function stampLayout(ctx, floater) {
    const kind = STAMPS[floater.trick] ? floater.trick : 'trick', [color, glyph] = STAMPS[kind];
    const text = String(floater.text || ''), label = floater.label ? String(floater.label) : '';
    const tf = '700 19px Fredoka, system-ui, sans-serif', lf = '700 13px Fredoka, system-ui, sans-serif';
    ctx.save(); const tw = measure(ctx, tf, text), lw = label ? measure(ctx, lf, label) : 0; ctx.restore();
    const medal = 19, bw = Math.min(300, Math.max(112, tw + 36 + medal)), bh = 32;
    return { kind, color, glyph, text, label, tf, lf, lw, medal, bw, bh, w: Math.ceil(bw + medal + 22), h: 86 };
  }
  function stampGlyph(c, glyph, deep) {
    c.fillStyle = '#ffffff'; c.strokeStyle = '#ffffff'; c.lineCap = 'round'; c.lineJoin = 'round';
    if (glyph === 'star') {
      c.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 4.7 : 10.6; c.lineTo(Math.cos(a) * r, Math.sin(a) * r + .9); }
      c.closePath(); c.lineWidth = 1.8; c.fill(); c.stroke();
    } else if (glyph === 'hat') {
      roundRect(c, -6.6, -10.5, 13.2, 13, 2.2); c.fill();
      c.beginPath(); c.ellipse(0, 2.8, 11.2, 3.2, 0, 0, TAU); c.fill();
      c.fillStyle = deep; c.fillRect(-6.6, -1.9, 13.2, 2.9);
      circle(c, -3.6, -7.6, 1.1, 'rgba(255,255,255,.9)');
    } else if (glyph === 'swirl') {
      c.beginPath(); for (let i = 0; i <= 44; i++) { const t = i / 44, a = t * TAU * 1.8 - 1, r = .8 + t * 9.6; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
      c.lineWidth = 2.7; c.stroke();
    } else if (glyph === 'heart') {
      c.beginPath(); c.moveTo(0, 9.5); c.bezierCurveTo(-14, .5, -8.5, -11.5, 0, -4.2); c.bezierCurveTo(8.5, -11.5, 14, .5, 0, 9.5); c.fill();
      circle(c, -4.6, -4.2, 1.6, deep);
    } else if (glyph === 'arch') {
      c.beginPath(); c.moveTo(-10.5, 8.5); c.lineTo(-10.5, 0); c.arc(0, 0, 10.5, Math.PI, 0); c.lineTo(10.5, 8.5); c.lineTo(5, 8.5); c.lineTo(5, 0);
      c.arc(0, 0, 5, 0, Math.PI, true); c.lineTo(-5, 8.5); c.closePath(); c.fill();
    } else if (glyph === 'arrow') {
      c.beginPath(); c.moveTo(7.5, 9); c.lineTo(7.5, -1); c.arc(1.5, -1, 6, 0, Math.PI, true); c.lineTo(-4.5, 2.5); c.lineWidth = 3; c.stroke();
      c.beginPath(); c.moveTo(-9.5, 1.5); c.lineTo(.5, 1.5); c.lineTo(-4.5, 9.5); c.closePath(); c.fill();
    } else {
      c.beginPath(); c.moveTo(-8, -7.5); c.lineTo(-1.5, 0); c.lineTo(-8, 7.5); c.moveTo(.5, -7.5); c.lineTo(7, 0); c.lineTo(.5, 7.5);
      c.lineWidth = 3.2; c.stroke();
    }
  }
  // The bonus tag tucked under the band: painted live each frame (a plain shape and one line of text, no blur), so
  // the cached body serves every bonus a trick can pay.
  function paintStampTag(c, S) {
    if (!S.label) return;
    const deep = shade(S.color, .42), dark = shade(S.color, .2), hw = S.bw / 2, hh = S.bh / 2, w = S.lw + 18, x = hw - w - 10;
    c.save(); c.translate(S.medal / 2 - 2, 0); c.lineJoin = 'round';
    roundRect(c, x, hh - 6.5, w, 25, 9); c.fillStyle = 'rgba(40,30,60,.2)'; c.fill();
    roundRect(c, x, hh - 8, w, 25, 9); c.fillStyle = '#fffaf0'; c.fill(); c.strokeStyle = dark; c.lineWidth = 1.6; c.stroke();
    c.font = S.lf; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = deep; c.fillText(S.label, x + w / 2, hh + 8.5);
    c.restore();
  }
  function paintStamp(c, S, tag) {
    const deep = shade(S.color, .42), dark = shade(S.color, .2), hw = S.bw / 2, hh = S.bh / 2, mx = -hw, tx = S.medal / 2;
    if (tag !== false) paintStampTag(c, S);
    c.save(); c.translate(S.medal / 2 - 2, 0); c.lineJoin = 'round';
    c.save(); c.shadowColor = 'rgba(40,30,60,.35)'; c.shadowBlur = 7; c.shadowOffsetY = 3;
    roundRect(c, -hw, -hh, S.bw, S.bh, hh); c.fillStyle = S.color; c.fill(); c.restore();
    c.save(); roundRect(c, -hw, -hh, S.bw, S.bh, hh); c.clip();
    c.fillStyle = 'rgba(255,255,255,.24)'; c.fillRect(-hw, -hh, S.bw, S.bh * .36);
    c.fillStyle = 'rgba(40,10,40,.12)'; c.fillRect(-hw, hh * .3, S.bw, S.bh);
    c.restore();
    roundRect(c, -hw, -hh, S.bw, S.bh, hh); c.strokeStyle = '#ffffff'; c.lineWidth = 2.6; c.stroke();
    c.setLineDash([3.2, 3]); roundRect(c, -hw + 4.5, -hh + 4.5, S.bw - 9, S.bh - 9, hh - 4.5); c.strokeStyle = 'rgba(255,255,255,.62)'; c.lineWidth = 1.1; c.stroke(); c.setLineDash([]);
    c.save(); c.shadowColor = 'rgba(40,30,60,.35)'; c.shadowBlur = 6; c.shadowOffsetY = 2.5; circle(c, mx, 0, S.medal, dark); c.restore();
    circle(c, mx, 0, S.medal, null, '#ffffff', 2.8); circle(c, mx, 0, S.medal - 4.2, null, 'rgba(255,255,255,.5)', 1);
    c.save(); c.translate(mx, 0); stampGlyph(c, S.glyph, deep); c.restore();
    c.font = S.tf; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 3.6; c.strokeStyle = deep; c.strokeText(S.text, tx, .5); c.fillStyle = '#ffffff'; c.fillText(S.text, tx, 0);
    c.restore();
  }
  function drawStamp(ctx, floater, reducedMotion) {
    const life = Math.max(0, floater.life == null ? 1 : floater.life), duration = floater.maxLife || 1.1, age = Math.max(0, duration - life);
    const S = layoutOf(ctx, floater, 'stamp', stampLayout);
    // A stamp in the pod's lane (lane) is a little smaller and sits square, like a tag on the score. It drops onto
    // its place at its own size instead of shrinking down from a giant, so even mid-drop it never reaches over the
    // pod, the seed or the sun fan beside it, nor past the board's edge.
    const lane = Boolean(floater.lane), size = lane ? .8 : 1;
    let scale = 1, alpha = Math.min(1, life / .22), drop = 0;
    if (!reducedMotion) {
      // Stamped on: it drops from above the page, squashes once and lifts away as it fades.
      if (age < .11) { const k = age / .11; if (lane) drop = -18 * (1 - k * k); else scale = 1.75 - .75 * k * k; alpha *= k; }
      else if (age < .3) scale = 1 - .07 * Math.sin((age - .11) / .19 * Math.PI);
      if (life < .22) scale *= 1 + (1 - life / .22) * .08;
    }
    ctx.save(); ctx.translate(lane ? clamp(Number(floater.x) || 104, 22 + S.w * size / 2, 398 - S.w * size / 2) : onBoard(floater.x, S.w), (Number(floater.y) || 200) + drop);
    ctx.rotate((lane ? -3 : -6) * Math.PI / 180); ctx.scale(scale * size, scale * size);
    ctx.globalAlpha *= alpha;
    const key = `trick|${S.kind}|${S.text}`;
    const sprite = fontReady(S.tf) ? stageSprite(key, S.w, S.h, c => { c.translate(S.w / 2, S.h / 2); paintStamp(c, S, false); }) : null;
    if (sprite) { paintStampTag(ctx, S); ctx.drawImage(sprite.surface, -S.w / 2, -S.h / 2, S.w, S.h); } else paintStamp(ctx, S);
    if (!reducedMotion && age >= .1 && age < .38) {
      // Ink flicks out from the edge as it lands.
      // In the lane they stay tight to the stamp, clear of the pod.
      const k = (age - .1) / .28, rx = S.bw / 2 + (lane ? 4 + k * 8 : 18 + k * 16), ry = S.bh / 2 + (lane ? 6 + k * 8 : 12 + k * 14), fl = lane ? 6 : 9;
      ctx.globalAlpha *= 1 - k; ctx.strokeStyle = S.color; ctx.lineWidth = .8 + 2.4 * (1 - k); ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) { const a = i / 10 * TAU + .3, c = Math.cos(a), s = Math.sin(a); ctx.moveTo(c * rx, s * ry); ctx.lineTo(c * (rx + fl), s * (ry + fl * .78)); }
      ctx.stroke();
    }
    ctx.restore();
  }

  // The lost-life band: soft red, white lettering, a cracked heart, and a shudder as it lands.
  function paintLifeBand(c, L) {
    const hw = L.bw / 2, hh = L.bh / 2;
    c.save(); c.shadowColor = 'rgba(120,20,50,.35)'; c.shadowBlur = 7; c.shadowOffsetY = 3;
    roundRect(c, -hw, -hh, L.bw, L.bh, hh);
    const band = c.createLinearGradient(0, -hh, 0, hh); band.addColorStop(0, '#ff8a9c'); band.addColorStop(1, '#e8506e');
    c.fillStyle = band; c.fill(); c.restore();
    c.save(); roundRect(c, -hw, -hh, L.bw, L.bh, hh); c.clip(); c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(-hw, -hh, L.bw, L.bh * .34); c.restore();
    roundRect(c, -hw, -hh, L.bw, L.bh, hh); c.strokeStyle = '#ffffff'; c.lineWidth = 2.2; c.stroke();
    const hx = -hw + 18;
    c.beginPath(); c.moveTo(hx, 7); c.bezierCurveTo(hx - 11, 0, hx - 7, -9.5, hx, -3.6); c.bezierCurveTo(hx + 7, -9.5, hx + 11, 0, hx, 7);
    c.fillStyle = '#ffffff'; c.fill();
    c.beginPath(); c.moveTo(hx + .5, -3.4); c.lineTo(hx - 1.6, -.4); c.lineTo(hx + 1.4, 1.6); c.lineTo(hx - .4, 5.2);
    c.strokeStyle = '#e8506e'; c.lineWidth = 1.3; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke();
    c.font = L.tf; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    c.lineWidth = 3.2; c.strokeStyle = '#c23a5a'; c.strokeText(L.text, 9, .5); c.fillStyle = '#ffffff'; c.fillText(L.text, 9, 0);
  }
  function drawLifeBand(ctx, floater, reducedMotion) {
    const life = Math.max(0, floater.life == null ? 1 : floater.life), duration = floater.maxLife || 1.1, age = Math.max(0, duration - life);
    const L = layoutOf(ctx, floater, 'life', () => {
      const text = String(floater.text || ''), tf = '700 16px Fredoka, system-ui, sans-serif';
      ctx.save(); const tw = measure(ctx, tf, text); ctx.restore();
      const bw = Math.min(300, Math.max(124, tw + 54));
      return { text, tf, bw, bh: 30, w: Math.ceil(bw + 16), h: 46 };
    }), text = L.text, tf = L.tf;
    let scale = 1, dx = 0, alpha = Math.min(1, life / .25);
    if (!reducedMotion) { scale = age < .2 ? .55 + .45 * backOut(age / .2, 2) : 1; if (age < .4) dx = Math.sin(age * 58) * 5 * (1 - age / .4); alpha *= Math.min(1, age / .05); }
    ctx.save(); ctx.translate(onBoard(floater.x, L.w) + dx, Number(floater.y) || 380); ctx.scale(scale, scale); ctx.globalAlpha *= alpha;
    const sprite = fontReady(tf) ? stageSprite(`life|${text}`, L.w, L.h, c => { c.translate(L.w / 2, L.h / 2); paintLifeBand(c, L); }) : null;
    if (sprite) ctx.drawImage(sprite.surface, -L.w / 2, -L.h / 2, L.w, L.h); else paintLifeBand(ctx, L);
    ctx.restore();
  }

  // Everything the stage draws over the board: the boss's vine, the harvest, then the opening curtain on top.
  function drawStage(ctx, state, time, options) {
    const stage = state.stage, harvest = Array.isArray(state.harvest) ? state.harvest : null;
    if (!stage && !(harvest && harvest.length)) return;
    const still = Boolean(options && options.reducedMotion), cam = options && options.camera;
    ctx.save();
    // The vine and the harvest belong to the HUD, so they hold still while the camera leans in.
    if (!still && cam && Number(cam.zoom) > 1.001) {
      const z = Number(cam.zoom), fx = Number.isFinite(cam.fx) ? cam.fx : 210, fy = Number.isFinite(cam.fy) ? cam.fy : 280;
      ctx.translate(fx, fy); ctx.scale(1 / z, 1 / z); ctx.translate(-fx, -fy);
    }
    if (stage && stage.vine) drawBossVine(ctx, stage.vine, time, still, state.buds, !still && cam && Number(cam.zoom) > 1.001 ? cam : null);
    if (!still && harvest && harvest.length) drawHarvest(ctx, harvest);
    if (!still && stage && stage.glow > 0) {
      // Where the orbs land, the corner flares a little more with each one.
      const g = clamp(stage.glow, 0, 1), sprite = orbSprite(), gy = Math.max(6, HARVEST_TO.y);
      ctx.globalAlpha = g; glowAt(ctx, sprite, HARVEST_TO.x, gy, 34 + g * 60);
      sparkle(ctx, HARVEST_TO.x - 6, gy + 8, 4 + g * 9, '#ffffff', time * 2);
    }
    ctx.restore();
    if (!still && stage && typeof stage.introAt === 'number') drawCurtain(ctx, time - stage.introAt);
  }

  // Harvest orbs: each bloom's light lifts off its flower and arcs into the score at the top right, quicker as
  // it goes. They all share one glow sprite; the colored core is the flower's own.
  // Where the orbs fly: the board's top edge right under the score readout (the app gives the readout's place in
  // board space, above the board, so y is negative). They leave the board there and the app carries each one on to
  // the score as a spark on the page; the glow that sees them off sits just inside the edge. Returns the exit point.
  const HARVEST_TO = { x: 392, y: -6 };
  function setHarvestTarget(x, y) {
    if (Number.isFinite(x)) HARVEST_TO.x = clamp(x, 30, 390);
    if (Number.isFinite(y)) HARVEST_TO.y = clamp(y, -6, 10);
    return { x: HARVEST_TO.x, y: HARVEST_TO.y };
  }
  function orbSprite() {
    return stageSprite('orb', 32, 32, c => {
      const g = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      g.addColorStop(0, 'rgba(255,255,250,1)'); g.addColorStop(.2, 'rgba(255,248,200,.95)'); g.addColorStop(.48, 'rgba(255,214,112,.42)'); g.addColorStop(1, 'rgba(255,190,80,0)');
      c.fillStyle = g; c.fillRect(0, 0, 32, 32);
    });
  }
  function glowAt(ctx, sprite, x, y, d) {
    if (sprite) ctx.drawImage(sprite.surface, x - d / 2, y - d / 2, d, d);
    else circle(ctx, x, y, d * .28, 'rgba(255,240,180,.8)');
  }
  // Points along an orb's path go into reused scratch objects, so a full harvest allocates nothing per frame.
  const ORB_AT = { x: 0, y: 0 }, ORB_AHEAD = { x: 0, y: 0 }, TAIL = new Float64Array(24);
  function orbPoint(orb, u, out) {
    const p = u * u, q = 1 - p, x0 = orb.x, y0 = orb.y, i = orb.i || 0;
    const x1 = x0 + (HARVEST_TO.x - x0) * .15 + (i % 3 - 1) * 22, y1 = y0 * .45 - (i % 4) * 8;
    out.x = q * q * x0 + 2 * q * p * x1 + p * p * HARVEST_TO.x; out.y = q * q * y0 + 2 * q * p * y1 + p * p * HARVEST_TO.y;
    return out;
  }
  function cometTail(ctx, orb, u, tail, width, alpha) {
    for (let j = 0; j <= 5; j++) {
      const v = u - tail * (1 - j / 5), a = orbPoint(orb, v, ORB_AT), b = orbPoint(orb, v + .01, ORB_AHEAD);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, w = width * j / 5;
      TAIL[j * 4] = a.x - dy / len * w; TAIL[j * 4 + 1] = a.y + dx / len * w; TAIL[j * 4 + 2] = a.x + dy / len * w; TAIL[j * 4 + 3] = a.y - dx / len * w;
    }
    ctx.globalAlpha = alpha; ctx.beginPath(); ctx.moveTo(TAIL[0], TAIL[1]);
    for (let j = 1; j <= 5; j++) ctx.lineTo(TAIL[j * 4], TAIL[j * 4 + 1]);
    for (let j = 5; j >= 0; j--) ctx.lineTo(TAIL[j * 4 + 2], TAIL[j * 4 + 3]);
    ctx.closePath(); ctx.fill();
  }
  function drawHarvest(ctx, harvest) {
    const sprite = orbSprite();
    ctx.save(); ctx.lineCap = 'round';
    for (const orb of harvest) {
      const dur = orb.dur || .55, u = ((Number(orb.t) || 0) - (orb.delay || 0)) / dur, color = orb.color || '#ffd148';
      if (!(u >= -.3 && u < 1)) continue;
      if (u < 0) {
        // The light gathers on the flower before it lifts off.
        const k = 1 + u / .3; ctx.globalAlpha = k; glowAt(ctx, sprite, orb.x, orb.y, 10 + k * 22);
        circle(ctx, orb.x, orb.y, 1.5 + k * 3, color, '#ffffff', 1.2); continue;
      }
      const size = 6.2 * Math.min(1, .55 + u / .1 * .45) * (1 - .25 * u);
      // A comet tail in the flower's own color: one tapered shape along the path, a faint wide one under a brighter core.
      const tail = Math.min(u, .2);
      if (tail > .01) { ctx.fillStyle = color; cometTail(ctx, orb, u, tail, size * 1.25, .26); cometTail(ctx, orb, u, tail * .7, size * .62, .5); }
      const at = orbPoint(orb, u, ORB_AT);
      ctx.globalAlpha = 1; glowAt(ctx, sprite, at.x, at.y, size * 5.6);
      circle(ctx, at.x, at.y, size, color, '#ffffff', 1.5);
      circle(ctx, at.x - size * .25, at.y - size * .28, size * .38, '#ffffff');
    }
    ctx.restore();
  }

  // The guardian's name plate under its vine: a cream ribbon with notched tails in the guardian's own dark colour.
  const PLATE_SIDES = Object.freeze([-1, 1]);
  function namePlate(ctx, name, cx, cy, ink) {
    const w = (Number(ctx.measureText(name).width) || name.length * 7) + 26, h = 21, x = cx - w / 2, y = cy - h / 2;
    ctx.save();
    for (const side of PLATE_SIDES) {
      const ex = cx + side * (w / 2 + 9), ix = cx + side * (w / 2 - 6);
      ctx.beginPath(); ctx.moveTo(ix, y + 4); ctx.lineTo(ex, y + 4); ctx.lineTo(ex - side * 5, cy + 2.5); ctx.lineTo(ex, y + h + 1); ctx.lineTo(ix, y + h + 1); ctx.closePath();
      ctx.fillStyle = ink; ctx.fill();
    }
    ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, h / 2); else ctx.rect(x, y, w, h);
    ctx.fillStyle = '#fffaf0'; ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = ink; ctx.fillText(name, cx, cy + .5);
    ctx.restore();
  }
  // The boss's health vine across the top: one leaf per hit left. A lost leaf falls, a pale stretch of stem shows
  // the damage and shrinks, and a hit shakes the vine. Stems are cached once and cropped; leaves are cached per
  // hit count.
  const VINE = { x: 90, y: 18, w: 240, left: 56, top: -4, width: 308, height: 44 };
  const NAME_GHOST = .28; // how much of the guardian's name shows while a piece passes under it
  const nameFades = new WeakMap(); // vine -> { alpha, at }: the name's fade, kept off the game's own state
  // How much of the name to draw: NAME_GHOST while any open piece but the guardian overlaps the name's box (its own
  // ascent and descent, plus the 4 px stroke), eased over about a tenth of a second whatever the frame rate.
  function nameFade(ctx, vine, boss, buds, lean, time, still) {
    const m = ctx.measureText(vine.name), cx = VINE.x + VINE.w / 2, cy = VINE.y + 19;
    const up = Number.isFinite(m.actualBoundingBoxAscent) ? m.actualBoundingBoxAscent : 7, down = Number.isFinite(m.actualBoundingBoxDescent) ? m.actualBoundingBoxDescent : 8;
    const box = { l: cx - (Number(m.width) || 0) / 2 - 2, r: cx + (Number(m.width) || 0) / 2 + 2, t: cy - up - 2, b: cy + down + 2 };
    const z = lean ? Number(lean.zoom) : 1, fx = lean && Number.isFinite(lean.fx) ? lean.fx : 210, fy = lean && Number.isFinite(lean.fy) ? lean.fy : 280;
    const under = Array.isArray(buds) && buds.some(b => {
      if (!b || b === boss || b.bloomed || b.hidden || b.visible === false) return false;
      const x = fx + ((Number(b.x) || 0) - fx) * z, y = fy + ((Number(b.y) || 0) - fy) * z, r = (Number(b.r) || 0) * z;
      return Math.hypot(x - clamp(x, box.l, box.r), y - clamp(y, box.t, box.b)) < r;
    });
    const want = under ? NAME_GHOST : 1, fade = nameFades.get(vine);
    if (still || !fade) { nameFades.set(vine, { alpha: want, at: time }); return want; }
    const dt = clamp(time - fade.at, 0, .25);
    fade.alpha += (want - fade.alpha) * (1 - Math.exp(-12 * dt)); fade.at = time;
    return fade.alpha;
  }
  const vineY = x => VINE.y + Math.sin((x - VINE.x) / VINE.w * TAU * 1.5) * 1.6;
  function vineStem(c, from, to) {
    c.beginPath();
    for (let x = from; x <= to + .01; x += 6) { if (x === from) c.moveTo(x, vineY(x)); else c.lineTo(x, vineY(x)); }
  }
  function paintVineBase(c, type) {
    const tone = FLOWERS[type] || FLOWERS.coral;
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    c.save(); c.shadowColor = 'rgba(40,30,20,.28)'; c.shadowBlur = 5; c.shadowOffsetY = 2;
    roundRect(c, VINE.x - 30, VINE.y - 13, VINE.w + 54, 26, 13); c.fillStyle = 'rgba(255,248,228,.9)'; c.fill(); c.restore();
    roundRect(c, VINE.x - 30, VINE.y - 13, VINE.w + 54, 26, 13); c.strokeStyle = '#e2c287'; c.lineWidth = 1.4; c.stroke();
    roundRect(c, VINE.x - 27.5, VINE.y - 10.5, VINE.w + 49, 21, 10.5); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 1; c.stroke();
    vineStem(c, VINE.x, VINE.x + VINE.w); c.strokeStyle = 'rgba(120,96,58,.45)'; c.lineWidth = 3.2; c.stroke();
    vineStem(c, VINE.x, VINE.x + VINE.w); c.strokeStyle = '#c8b083'; c.lineWidth = 1.8; c.stroke();
    // A curl at the far end, and the boss's own little crowned bloom at the near end.
    const ex = VINE.x + VINE.w, ey = vineY(ex);
    c.beginPath(); c.moveTo(ex, ey); c.bezierCurveTo(ex + 8, ey - 2, ex + 13, ey - 9, ex + 8, ey - 11); c.bezierCurveTo(ex + 4, ey - 12, ex + 3, ey - 7, ex + 7, ey - 6);
    c.strokeStyle = '#4aa45c'; c.lineWidth = 1.6; c.stroke();
    const bx = VINE.x - 13, by = VINE.y;
    for (let i = 0; i < 6; i++) { const a = i * TAU / 6; circle(c, bx + Math.cos(a) * 5, by + Math.sin(a) * 5, 4.2, tone.base); }
    circle(c, bx, by, 4.6, tone.seed || '#fff3a0', tone.dark, 1.1);
    c.beginPath(); c.moveTo(bx - 5, by - 8); c.lineTo(bx - 6, by - 13); c.lineTo(bx - 2.5, by - 10.5); c.lineTo(bx, by - 14.5); c.lineTo(bx + 2.5, by - 10.5); c.lineTo(bx + 6, by - 13); c.lineTo(bx + 5, by - 8); c.closePath();
    c.fillStyle = '#ffd64f'; c.fill(); c.strokeStyle = '#a8701f'; c.lineWidth = 1; c.stroke();
    c.restore();
  }
  function paintVineStem(c, color, light) {
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    vineStem(c, VINE.x, VINE.x + VINE.w); c.strokeStyle = color; c.lineWidth = 4.4; c.stroke();
    c.translate(0, -1); vineStem(c, VINE.x, VINE.x + VINE.w); c.strokeStyle = light; c.lineWidth = 1.3; c.stroke();
    c.restore();
  }
  // At most 20 leaves, so a big guardian's every hit still shows: each leaf holds max/20 of its health, and the
  // leading leaf shrinks as it empties. Knots on the stem mark where its stages turn, and bloom once it passes them.
  const VINE_LEAVES = 20;
  const vineCount = max => Math.min(VINE_LEAVES, Math.max(1, max));
  const vineSlot = (i, n) => VINE.x + VINE.w * (i + .5) / n;
  const vineLeafSize = n => clamp(VINE.w / n * 1.15, 11, 18);
  function vineLeaf(c, i, n, size) {
    const length = vineLeafSize(n) * size, x = vineSlot(i, n), y = vineY(x);
    leaf(c, x, y, length, length * .6, i % 2 ? Math.PI - .8 : .8, i % 2 ? '#3fa957' : '#55c467', '#2a7744');
  }
  function paintVineLeaves(c, n, full, knots, type) {
    for (let i = 0; i < n; i++) {
      if (i >= full) { const x = vineSlot(i, n); circle(c, x, vineY(x), 1.7, '#a3845a'); continue; }
      vineLeaf(c, i, n, 1);
    }
    // A knot is a little brown burl on the stem; once passed, it opens into a flower of the guardian's color.
    const tone = FLOWERS[type] || FLOWERS.coral;
    for (const knot of knots) {
      const x = VINE.x + VINE.w * knot.at, y = vineY(x);
      if (knot.open) { blossom(c, x, y - .5, 9, tone.base, .3); circle(c, x, y - .5, 1.6, tone.dark); }
      else { circle(c, x, y, 3.6, '#8a6a3e', '#5b4426', 1.1); circle(c, x - 1, y - 1, 1.1, '#c7a675'); }
    }
  }
  let vineLeavesKey = '';
  function vinePiece(key, paint) {
    return stageSprite(key, VINE.width, VINE.height, c => { c.translate(-VINE.left, -VINE.top); paint(c); });
  }
  // Draws the board-x range [from, to] of a vine sprite (or paints it live, clipped, without one).
  function vineBlit(ctx, sprite, paint, from, to) {
    if (!(to > from)) return;
    if (sprite) {
      const k = sprite.k, sx = (from - VINE.left) * k, sw = (to - from) * k;
      ctx.drawImage(sprite.surface, sx, 0, sw, sprite.surface.height, from, VINE.top, to - from, sprite.surface.height / k);
      return;
    }
    ctx.save(); ctx.beginPath(); ctx.rect(from, VINE.top, to - from, VINE.height); ctx.clip(); paint(ctx); ctx.restore();
  }
  // lean: the camera when it leans in, so a piece is tested where it is drawn (the vine itself stays in screen space).
  function drawBossVine(ctx, vine, time, still, buds, lean) {
    const bud = vine.bud;
    if (!bud || vine.shownAt == null || time < vine.shownAt) return;
    let alpha = 1;
    if (bud.bloomed) { const after = time - (Number(bud.bloomAt) || time); if (after > .45) return; alpha = 1 - clamp(after / .45, 0, 1); }
    const max = Math.max(1, Math.round(Number(vine.max) || 1)), hp = bud.bloomed ? 0 : clamp(Math.round(Number(bud.hp) || 0), 0, max);
    const reveal = still ? 1 : ease((time - vine.shownAt) / .45), right = VINE.left + (VINE.width - 4) * reveal;
    const since = time - (Number(vine.shakeAt) || -100), shake = !still && since >= 0 && since < .2 ? Math.sin(since * 95) * 3 * (1 - since / .2) : 0;
    const xHp = VINE.x + VINE.w * hp / max, xLag = VINE.x + VINE.w * clamp(Math.max(hp, Number(vine.lag) || 0), 0, max) / max;
    ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(shake, 0);
    const type = FLOWERS[bud.type] ? bud.type : 'coral';
    const paintBase = c => paintVineBase(c, type), paintLag = c => paintVineStem(c, '#ffe58a', '#fffbe6'), paintLive = c => paintVineStem(c, '#3c9a50', '#9de58f');
    const n = vineCount(max), per = max / n, filled = (bud.bloomed ? 0 : clamp(Number(bud.hp) || 0, 0, max)) / per;
    const full = Math.floor(filled + 1e-9), part = filled - full;
    const knots = (Array.isArray(vine.tiers) ? vine.tiers : []).filter(t => t > 0 && t < max).map(t => ({ at: t / max, open: hp <= t }));
    const paintLeaves = c => paintVineLeaves(c, n, full, knots, type);
    vineBlit(ctx, vinePiece(`vine|base|${type}`, paintBase), paintBase, VINE.left, right);
    vineBlit(ctx, vinePiece('vine|lag', paintLag), paintLag, VINE.x - 3, Math.min(right, xLag + 2));
    vineBlit(ctx, vinePiece('vine|live', paintLive), paintLive, VINE.x - 3, Math.min(right, xHp + 2));
    // A boss only ever loses leaves, so the sprite for the count it just left is let go (up to 19 of them a fight).
    const leavesKey = `vine|leaves|${type}|${n}|${full}|${knots.map(k => k.open ? 1 : 0).join('')}`;
    if (vineLeavesKey !== leavesKey) { if (vineLeavesKey) stageCache.delete(vineLeavesKey); vineLeavesKey = leavesKey; }
    // Once it blooms only the leaf scars are left, for the .45 s the vine fades: painted live, not a new sprite at
    // the busiest moment of the level.
    vineBlit(ctx, bud.bloomed ? null : vinePiece(leavesKey, paintLeaves), paintLeaves, VINE.left, right);
    // The leading leaf, partly spent, shrinks with what is left of it (drawn live: one leaf).
    if (!bud.bloomed && part > .02 && full < n && vineSlot(full, n) <= right) vineLeaf(ctx, full, n, .35 + .65 * part);
    // Phase Bloom: the knot the guardian just passed pops open with a flash ring (drawn live for under half a second).
    const knotAt = Array.isArray(vine.knotAt) ? vine.knotAt : [];
    if (!still) knots.forEach((knot, j) => {
      const age = time - (Number.isFinite(knotAt[j]) ? knotAt[j] : -100);
      if (age < 0 || age > .45 || !knot.open) return;
      const x = VINE.x + VINE.w * knot.at, y = vineY(x), k = age / .45, pop = 1 + .55 * Math.sin(Math.PI * Math.min(1, k * 1.4));
      ctx.save(); ctx.globalAlpha *= 1 - k;
      ctx.beginPath(); ctx.arc(x, y, 6 + 20 * k, 0, TAU); ctx.strokeStyle = '#fff6ce'; ctx.lineWidth = .8 + 3 * (1 - k); ctx.stroke();
      ctx.translate(x, y - .5); ctx.scale(pop, pop); blossom(ctx, 0, 0, 9, (FLOWERS[type] || FLOWERS.coral).base, .3);
      ctx.restore();
    });
    // Lost leaves drop off and tumble away.
    const length = vineLeafSize(n);
    for (const fall of vine.fallen || []) {
      const age = time - fall.at;
      if (still || age < 0 || age > .9 || fall.i >= n) continue;
      const x0 = vineSlot(fall.i, n), spin = fall.spin || 1;
      ctx.save(); ctx.globalAlpha *= 1 - age / .9;
      leaf(ctx, x0 + spin * age * 24, vineY(x0) + age * 26 + age * age * 150, length, length * .6, (fall.i % 2 ? Math.PI - .8 : .8) + spin * age * 6, '#6cc274', '#2a7744');
      ctx.restore();
    }
    // The name waits while the boss's own card shows it, then comes in under the vine.
    const card = (Number(vine.cardUntil) || 0) - time, named = clamp((reveal - .6) / .4, 0, 1) * (card > 0 ? clamp(1 - card / .25, 0, 1) : 1);
    if (vine.name && named > 0) {
      ctx.font = '700 14px Fredoka, system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      // A piece passing under the name (the Starseed's top dome star, a bud dropping in) shows through it: the name fades
      // to a ghost while anything is there and eases back after, so a number on a star stays readable.
      ctx.globalAlpha *= named * nameFade(ctx, vine, bud, buds, lean, time, still);
      namePlate(ctx, vine.name, VINE.x + VINE.w / 2, VINE.y + 21, (FLOWERS[type] || FLOWERS.coral).dark);
    }
    ctx.restore();
  }

  // The opening curtain: two leafy borders, cached once, part off the top and bottom over .6 s.
  const CURTAIN = { top: 190, bottom: 300 };
  function paintCurtain(c, h, seed) {
    const rand = rng(seed), edge = h - 50;
    const body = c.createLinearGradient(0, 0, 0, edge);
    body.addColorStop(0, '#153d2b'); body.addColorStop(.7, '#1f5638'); body.addColorStop(1, '#286a42');
    c.fillStyle = body; c.fillRect(0, 0, 420, edge + 2);
    const tones = ['#1b4d34', '#235f3e', '#2c6f48', '#18462f', '#2f7a4d'];
    for (let i = 0; i < 100; i++) { const y = rand() * (edge + 4); leaf(c, rand() * 440 - 10, y, 18 + rand() * 20, 10 + rand() * 8, rand() * TAU, tones[y > edge * .6 && i % 3 === 0 ? 4 : i % 4], i % 6 === 0 ? '#1a4a31' : null); }
    c.save(); c.shadowColor = 'rgba(6,32,20,.55)'; c.shadowBlur = 10; c.shadowOffsetY = 7;
    for (let x = -8; x < 432; x += 12) leaf(c, x + rand() * 6, edge - 6, 27 + rand() * 13, 14 + rand() * 5, Math.PI + (rand() - .5) * .8, rand() < .5 ? '#27673f' : '#30774a', null);
    c.restore();
    const fronts = ['#3d8d53', '#4ea862', '#5cbb6b', '#46a05c'];
    for (let x = -4; x < 432; x += 17) leaf(c, x + rand() * 8, edge - 9 + rand() * 4, 19 + rand() * 14, 11 + rand() * 4, Math.PI + (rand() - .5) * 1.2, fronts[Math.floor(rand() * 4)], '#286a42');
    c.save(); c.lineCap = 'round'; c.lineJoin = 'round';
    const vy = x => edge - 11 + Math.sin(x * .045 + seed) * 4;
    c.beginPath(); for (let x = -10; x <= 430; x += 10) { if (x === -10) c.moveTo(x, vy(x)); else c.lineTo(x, vy(x)); }
    c.strokeStyle = '#5e4126'; c.lineWidth = 4.2; c.stroke(); c.strokeStyle = 'rgba(176,132,82,.8)'; c.lineWidth = 1.3; c.stroke();
    // Tendrils curl off the vine, and little flowers sit along it.
    for (let x = 30 + rand() * 20; x < 400; x += 70 + rand() * 40) {
      const y = vy(x), d = rand() < .5 ? 1 : -1;
      c.beginPath(); c.moveTo(x, y); c.bezierCurveTo(x + d * 6, y + 10, x + d * 16, y + 12, x + d * 15, y + 5); c.bezierCurveTo(x + d * 14, y + 1, x + d * 9, y + 3, x + d * 11, y + 6);
      c.strokeStyle = '#6cc070'; c.lineWidth = 1.4; c.stroke();
    }
    const petals = ['#ff86ac', '#ffd148', '#a98bff', '#6cc4ff', '#ff9a5c'];
    for (let i = 0, x = 16 + rand() * 12; x < 412; i++, x += 36 + rand() * 24) {
      leaf(c, x - 4, vy(x) + 1, 11, 6, Math.PI + .9, '#5cbb6b', null);
      blossom(c, x, vy(x) + 1, 7.5 + rand() * 3, petals[i % petals.length], rand() * TAU);
    }
    c.restore();
  }
  function curtainSprite(which) {
    const h = CURTAIN[which];
    return stageSprite(`curtain|${which}`, 420, h, c => paintCurtain(c, h, which === 'top' ? 11 : 29), 2);
  }
  function drawCurtain(ctx, age) {
    if (!(age >= 0 && age < .6)) return;
    const move = Math.pow(age / .6, 2.2);
    for (const which of ['top', 'bottom']) {
      const h = CURTAIN[which], sprite = curtainSprite(which);
      ctx.save();
      if (which === 'top') ctx.translate(0, -move * (h + 12));
      else { ctx.translate(0, 560 + move * (h + 12)); ctx.scale(1, -1); }
      if (sprite) ctx.drawImage(sprite.surface, 0, 0, 420, h); else paintCurtain(ctx, h, which === 'top' ? 11 : 29);
      ctx.restore();
    }
  }

  // Powerups, drawn like the rest of the board: flat shapes with a colored ink edge and one shade cut.
  // The same drawings serve the tray, the shelf, the launcher, the shot in flight and the gift bubbles.
  const POWER_TINT = { sunburst: '#ffb534', dandelion: '#cfe3f0', beeline: '#ffd23f', lullaby: '#b9a6ff' };
  // An arc from one angle to another that goes the way passing through a third.
  function arcVia(ctx, cx, cy, radius, from, to, via) {
    const turn = a => ((a % TAU) + TAU) % TAU;
    ctx.arc(cx, cy, radius, from, to, !(turn(via - from) < turn(to - from)));
  }
  function iconSun(ctx, r, time) {
    ctx.save(); ctx.rotate(time * .5);
    for (let i = 0; i < 10; i++) {
      const reach = r * (i % 2 ? .82 : 1);
      ctx.save(); ctx.rotate(i / 10 * TAU);
      ctx.beginPath(); ctx.moveTo(r * .46, -r * .17); ctx.quadraticCurveTo(reach * .8, -r * .09, reach, 0); ctx.quadraticCurveTo(reach * .8, r * .09, r * .46, r * .17); ctx.closePath();
      ctx.fillStyle = i % 2 ? '#ffc94a' : '#ffad2e'; ctx.fill(); ctx.lineWidth = r * .07; ctx.strokeStyle = '#d8732a'; ctx.lineJoin = 'round'; ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    circle(ctx, 0, 0, r * .56, '#ffd54a');
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, r * .56, 0, TAU); ctx.clip();
    circle(ctx, r * .2, r * .22, r * .5, '#ffc23c');
    ctx.restore();
    circle(ctx, 0, 0, r * .56, null, '#d8732a', r * .08);
    ctx.beginPath(); ctx.ellipse(-r * .24, -r * .27, r * .12, r * .07, -.6, 0, TAU); ctx.fillStyle = '#fffbe0'; ctx.fill();
    ctx.fillStyle = '#7a3f17';
    for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(side * r * .17, -r * .05, r * .055, r * .085, 0, 0, TAU); ctx.fill(); }
    ctx.beginPath(); ctx.arc(0, r * .05, r * .17, .2 * Math.PI, .8 * Math.PI); ctx.lineWidth = r * .065; ctx.lineCap = 'round'; ctx.strokeStyle = '#7a3f17'; ctx.stroke();
    ctx.globalAlpha *= .7; circle(ctx, -r * .31, r * .13, r * .08, '#ff8c78'); circle(ctx, r * .31, r * .13, r * .08, '#ff8c78');
  }
  function puff(ctx, x, y, size, spokes, tilt) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt || 0);
    ctx.lineCap = 'round';
    for (let i = 0; i < spokes; i++) {
      const a = i / spokes * TAU, ex = Math.cos(a) * size, ey = Math.sin(a) * size;
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(ex, ey); ctx.strokeStyle = '#b9cad6'; ctx.lineWidth = Math.max(.6, size * .05); ctx.stroke();
      circle(ctx, ex, ey, size * .16, '#ffffff', '#9fb5c6', Math.max(.5, size * .045));
    }
    ctx.restore();
  }
  function iconDandelion(ctx, r) {
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(r * .12, r * .98); ctx.quadraticCurveTo(r * .18, r * .45, 0, r * .05); ctx.strokeStyle = '#3f9e5e'; ctx.lineWidth = r * .11; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * .14, r * .72); ctx.quadraticCurveTo(r * .5, r * .55, r * .58, r * .7); ctx.quadraticCurveTo(r * .42, r * .82, r * .14, r * .72); ctx.fillStyle = '#5cc27a'; ctx.fill();
    ctx.lineWidth = r * .05; ctx.strokeStyle = '#2f8a4e'; ctx.stroke();
    circle(ctx, 0, -r * .2, r * .64, 'rgba(255,255,255,.92)', '#a9bfd0', r * .05);
    puff(ctx, 0, -r * .2, r * .52, 16, .1);
    circle(ctx, 0, -r * .2, r * .13, '#c08d4c', '#8d5f2c', r * .05);
    puff(ctx, r * .78, -r * .78, r * .16, 7, .4);
    puff(ctx, r * .92, -r * .44, r * .11, 6, 1.1);
  }
  function iconBee(ctx, r, time, flap) {
    const beat = flap == null ? .85 : flap;
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.save(); ctx.globalAlpha *= .9;
    for (const [x, y, w, h, a] of [[-r * .12, -r * .44, r * .3, r * .2, -.45], [r * .2, -r * .42, r * .24, r * .17, .3]]) {
      ctx.beginPath(); ctx.ellipse(x, y, w, h * beat, a, 0, TAU); ctx.fillStyle = 'rgba(226,246,255,.95)'; ctx.fill();
      ctx.lineWidth = r * .055; ctx.strokeStyle = '#7fb3d4'; ctx.stroke();
    }
    ctx.restore();
    ctx.beginPath(); ctx.moveTo(-r * .62, 0); ctx.lineTo(-r * .84, r * .04); ctx.lineTo(-r * .62, r * .12); ctx.fillStyle = '#3b2a1e'; ctx.fill();
    ctx.beginPath(); ctx.ellipse(-r * .06, r * .04, r * .6, r * .42, 0, 0, TAU); ctx.fillStyle = '#ffd23f'; ctx.fill();
    ctx.save(); ctx.clip();
    ctx.fillStyle = '#3b2a1e'; ctx.fillRect(-r * .3, -r * .5, r * .15, r); ctx.fillRect(r * .02, -r * .5, r * .15, r);
    ctx.fillStyle = '#f2b52c'; ctx.beginPath(); ctx.ellipse(r * .08, r * .3, r * .62, r * .2, 0, 0, TAU); ctx.fill();
    ctx.restore();
    ctx.beginPath(); ctx.ellipse(-r * .06, r * .04, r * .6, r * .42, 0, 0, TAU); ctx.lineWidth = r * .08; ctx.strokeStyle = '#7a4f12'; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r * .58, -r * .2); ctx.quadraticCurveTo(r * .7, -r * .62, r * .9, -r * .58); ctx.lineWidth = r * .05; ctx.strokeStyle = '#3b2a1e'; ctx.stroke();
    circle(ctx, r * .9, -r * .58, r * .05, '#3b2a1e');
    circle(ctx, r * .52, 0, r * .27, '#3b2a1e', '#24180f', r * .05);
    circle(ctx, r * .6, -r * .06, r * .09, '#ffffff'); circle(ctx, r * .62, -r * .05, r * .045, '#1b120b');
    circle(ctx, r * .44, r * .1, r * .05, '#ff8c9a');
  }
  function iconMoon(ctx, r, time) {
    const R = r * .66, cx = r * .42, cy = -r * .28, q = R * .82, d = Math.hypot(cx, cy);
    const a = (R * R - q * q + d * d) / (2 * d), h = Math.sqrt(Math.max(0, R * R - a * a));
    const px = a * cx / d, py = a * cy / d, ox = -cy / d * h, oy = cx / d * h;
    const p1 = [px + ox, py + oy], p2 = [px - ox, py - oy], away = Math.atan2(-cy, -cx);
    const shape = () => {
      ctx.beginPath();
      arcVia(ctx, 0, 0, R, Math.atan2(p1[1], p1[0]), Math.atan2(p2[1], p2[0]), away);
      arcVia(ctx, cx, cy, q, Math.atan2(p2[1] - cy, p2[0] - cx), Math.atan2(p1[1] - cy, p1[0] - cx), away);
      ctx.closePath();
    };
    shape(); ctx.fillStyle = '#c9b8ff'; ctx.fill();
    ctx.save(); shape(); ctx.clip(); circle(ctx, R * .28, R * .5, R * .9, '#ad98f2'); ctx.restore();
    shape(); ctx.lineWidth = r * .08; ctx.lineJoin = 'round'; ctx.strokeStyle = '#6a55c0'; ctx.stroke();
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(-R * .5, -R * .02, R * .14, .15 * Math.PI, .85 * Math.PI); ctx.lineWidth = r * .06; ctx.strokeStyle = '#4b3a8f'; ctx.stroke();
    ctx.globalAlpha *= .7; circle(ctx, -R * .36, R * .3, R * .1, '#ff9fc0'); ctx.globalAlpha /= .7;
    const z = (x, y, s) => { ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.lineTo(x + s, y + s); ctx.lineWidth = s * .55; ctx.strokeStyle = '#6a55c0'; ctx.stroke(); };
    const lift = time ? Math.sin(time * 2) * r * .04 : 0;
    z(r * .5, -r * .5 + lift, r * .13); z(r * .78, -r * .82 + lift, r * .09);
    sparkle(ctx, r * .78, r * .38, r * .12, '#fff3b0', .2);
  }
  function drawPowerIcon(ctx, id, x, y, r, time, flap) {
    if (!ctx || !POWER_TINT[id]) return;
    ctx.save(); ctx.translate(x, y);
    if (id === 'sunburst') iconSun(ctx, r, time || 0);
    else if (id === 'dandelion') iconDandelion(ctx, r);
    else if (id === 'beeline') iconBee(ctx, r, time || 0, flap);
    else iconMoon(ctx, r, time || 0);
    ctx.restore();
  }
  // A gift bubble with a ribbon bow, holding the powerup it gives. It glows so it reads on dark scenes.
  function drawGift(ctx, bud, time, still) {
    const r = bud.r || 14, wobble = still ? 0 : Math.sin(time * 3 + bud.x * .05) * .04;
    let pop = 1;
    if (!still && typeof bud.spawnAt === 'number') { const k = clamp((time - bud.spawnAt) / .5, 0, 1); pop = .4 + .6 * ease(k); }
    ctx.save(); ctx.translate(bud.x, bud.y); ctx.scale((1 + wobble) * pop, (1 - wobble) * pop);
    const glow = ctx.createRadialGradient(0, 0, r * .4, 0, 0, r * 2.1);
    glow.addColorStop(0, 'rgba(255,244,190,.5)'); glow.addColorStop(1, 'rgba(255,244,190,0)');
    ctx.fillStyle = glow; ctx.fillRect(-r * 2.1, -r * 2.1, r * 4.2, r * 4.2);
    const skin = ctx.createRadialGradient(-r * .3, -r * .35, r * .1, 0, 0, r);
    skin.addColorStop(0, 'rgba(255,255,255,.75)'); skin.addColorStop(.55, 'rgba(214,240,255,.42)'); skin.addColorStop(1, 'rgba(176,214,255,.6)');
    circle(ctx, 0, 0, r, skin);
    drawPowerIcon(ctx, bud.gift, 0, r * .06, r * .66, still ? 0 : time, .8);
    circle(ctx, 0, 0, r, null, '#ffffff', 2);
    circle(ctx, 0, 0, r + 1.3, null, '#6fa6cf', 1);
    ctx.beginPath(); ctx.arc(0, 0, r * .74, 3.6, 4.4); ctx.lineCap = 'round'; ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
    // The bow sits on top like a gift tag.
    ctx.translate(0, -r - 1); ctx.lineJoin = 'round';
    for (const side of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.bezierCurveTo(side * 9, -9, side * 11, 2, 0, 0); ctx.fillStyle = '#ff7aa6'; ctx.fill();
      ctx.lineWidth = 1.1; ctx.strokeStyle = '#c84f7c'; ctx.stroke();
    }
    circle(ctx, 0, 0, 2.4, '#ff9cbd', '#c84f7c', 1);
    ctx.restore();
    if (!still) sparkle(ctx, bud.x + Math.cos(time * 2) * (r + 6), bud.y + Math.sin(time * 2) * (r + 6), 2.6, '#fff8cf', time);
  }
  // A powered shot in flight: a spinning little sun, a bee on its dotted bee line, or a dandelion seed.
  function drawPowerShot(ctx, ball, time, reducedMotion) {
    const trail = ball.trail || [], tint = POWER_TINT[ball.power] || '#ffffff';
    ctx.save(); ctx.lineCap = 'round';
    if (!reducedMotion && trail.length > 1) {
      if (ball.power === 'beeline') {
        for (let i = 0; i < trail.length; i += 2) { ctx.globalAlpha = i / trail.length * .8; circle(ctx, trail[i].x, trail[i].y, 1.5, '#5b3d1c'); }
      } else {
        for (let i = 1; i < trail.length; i++) {
          if (trail[i].move) continue;
          const f = i / trail.length;
          ctx.beginPath(); ctx.moveTo(trail[i - 1].x, trail[i - 1].y); ctx.lineTo(trail[i].x, trail[i].y);
          ctx.strokeStyle = tint; ctx.lineWidth = 9 * f; ctx.globalAlpha = f * .45; ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    if (!reducedMotion) {
      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(ball.x, ball.y, 0, ball.x, ball.y, 26);
      glow.addColorStop(0, tint + '99'); glow.addColorStop(1, tint + '00');
      ctx.fillStyle = glow; ctx.fillRect(ball.x - 26, ball.y - 26, 52, 52);
      ctx.globalCompositeOperation = 'source-over';
    }
    if (ball.power === 'beeline') {
      ctx.translate(ball.x, ball.y);
      const heading = Math.atan2(ball.vy || 0, ball.vx || 1);
      // The bee always flies right side up, facing the way it is going.
      if (Math.cos(heading) < 0) { ctx.scale(-1, 1); ctx.rotate(Math.PI - heading); } else ctx.rotate(heading);
      drawPowerIcon(ctx, 'beeline', 0, 0, 12, time, reducedMotion ? .85 : .35 + Math.abs(Math.sin(time * 40)) * .65);
    } else if (ball.power === 'sunburst') drawPowerIcon(ctx, 'sunburst', ball.x, ball.y, 12, reducedMotion ? 0 : time * 3);
    else {
      const away = Math.atan2(-(ball.vy || -1), -(ball.vx || 0));
      ctx.beginPath(); ctx.moveTo(ball.x, ball.y); ctx.lineTo(ball.x + Math.cos(away) * 9, ball.y + Math.sin(away) * 9); ctx.strokeStyle = '#d9c7a4'; ctx.lineWidth = 1.2; ctx.stroke();
      puff(ctx, ball.x + Math.cos(away) * 10, ball.y + Math.sin(away) * 10, 6.5, 9, time);
      ctx.beginPath(); ctx.ellipse(ball.x, ball.y, 2.4, 4, away + Math.PI / 2, 0, TAU); ctx.fillStyle = '#c08d4c'; ctx.fill(); ctx.lineWidth = .9; ctx.strokeStyle = '#8d5f2c'; ctx.stroke();
    }
    ctx.restore();
  }
  // Lullaby: a soft dusk over the board, little z's over the dozing flowers and a moon that counts down.
  // The dusk goes under the flowers; the z's and the moon go over them.
  function drawLullaby(ctx, state, time, reducedMotion, buds, over) {
    const left = Number(state.lullaby) || 0;
    if (left <= 0) return;
    const fade = Math.min(1, left / .5) * Math.min(1, (6 - left) / .3 + .2);
    ctx.save();
    if (!over) { ctx.globalAlpha = .2 * fade; ctx.fillStyle = '#5b47b8'; ctx.fillRect(0, 0, 420, 560); ctx.restore(); return; }
    let shown = 0;
    for (const bud of buds) {
      if (bud.bloomed || bud.gift || bud.inert || bud.hidden || shown >= 12) continue;
      const first = bud.group ? buds.find(other => other.group === bud.group && !other.bloomed) : bud;
      if (first !== bud) continue;
      shown++;
      const rise = reducedMotion ? 0 : (time * 12 + bud.x * .7) % 18;
      ctx.globalAlpha = fade * (reducedMotion ? .9 : .45 + .55 * (1 - rise / 18));
      const s = 3.6, x = bud.x + (bud.r || 12) * .8, y = bud.y - (bud.r || 12) - 4 - rise;
      ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.lineTo(x + s, y + s);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = 3.4; ctx.strokeStyle = '#ffffff'; ctx.stroke();
      ctx.lineWidth = 1.7; ctx.strokeStyle = '#6a55c0'; ctx.stroke();
    }
    ctx.globalAlpha = fade;
    circle(ctx, 384, 38, 19, 'rgba(255,253,244,.94)', '#d9cdfa', 2);
    ctx.beginPath(); ctx.arc(384, 38, 19, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(left / 6, 0, 1)); ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.strokeStyle = '#8b74e6'; ctx.stroke();
    drawPowerIcon(ctx, 'lullaby', 384, 39, 13, reducedMotion ? 0 : time);
    ctx.restore();
  }

  function draw(ctx, state, time, options) {
    if (!ctx) return;
    state = state || {}; options = options || {}; time = Number(time) || 0;
    bossScene = state.bossState || null;
    const colors = PAPER[options.theme] || PAPER.meadow;
    ctx.save();
    const rush = state.mode === 'rush';
    // Seeds glide between resolved 120 Hz positions; the finale camera leans in, backdrop and all.
    feelOpts = options; frameAhead = Number(options.ahead) || 0;
    frameAlpha = typeof options.interpolation === 'number' && Number.isFinite(options.interpolation) ? clamp(options.interpolation, 0, 1) : null;
    feelQuality = Number(options.quality) || 0;
    const camera = options.camera;
    if (camera && camera.zoom > 1.001 && !options.reducedMotion) { ctx.translate(camera.fx, camera.fy); ctx.scale(camera.zoom, camera.zoom); ctx.translate(-camera.fx, -camera.fy); }
    if (options.backdrop !== false) drawGarden(ctx, 420, 560, options.theme, { mode: state.mode });
    if (!options.reducedMotion && options.backdrop !== false) drawAmbient(ctx, time, options.theme);
    drawBoardLight(ctx, options, light => {
      drawAtmosphere(light, state, time, options);
      if (rush && !options.reducedMotion) drawTempo(light, state, time);
    });
    // Super Bloom's rim and ribbons go straight onto the board at full resolution: through the board-light layer
    // (1x, faded at the edges) they came out as a pale grey veil.
    if (rush && state.superBloom > 0) drawGoldSky(ctx, state, time, options.reducedMotion);
    const shake = options.shake;
    if (shake && !options.reducedMotion) { ctx.translate(210 + shake.x, 280 + shake.y); ctx.rotate(shake.r || 0); ctx.translate(-210, -280); }

    const buds = Array.isArray(state.buds) ? state.buds : [];
    if (rush) drawRushBoundary(ctx, state, options.theme, time, options.reducedMotion);
    else {
      drawLivingFoliage(ctx, time, colors, options.reducedMotion);
      drawVines(ctx, buds, time, colors, options.reducedMotion);
    }
    drawCurrents(ctx, state.currents, time, options.reducedMotion, options.theme);
    if (scenery(options.theme)) drawBurrows(ctx, state.gates, time, options.reducedMotion, options.theme);
    else drawGates(ctx, state.gates, time, options.reducedMotion);
    findSpent(state, time);
    drawBriars(ctx, buds, time, rush ? Number(state.dangerY) || 448 : Infinity, options.reducedMotion);
    if (rush) drawBossSupports(ctx, state, time, Boolean(options.reducedMotion));
    if (rush && state.lullaby > 0) drawBoardLight(ctx, options, light => drawLullaby(light, state, time, options.reducedMotion, buds, false));
    if (rush) drawBossWarning(ctx, state, time, Boolean(options.reducedMotion));
    // Bloom rings are drawn under the flowers, never on top of aiming feedback.
    for (const bud of buds) {
      if (bud.hidden || bud.visible === false || bud.bossPart) continue;
      if (bud.bloomed && !bud.leaving && !options.reducedMotion && typeof bud.bloomAt === 'number') {
        const age = time - bud.bloomAt;
        if (age >= 0 && age < .85) {
          const c = FLOWERS[bud.type] || FLOWERS.coral;
          if (age < .16) {
            // A brief additive flash sells the instant of impact; a cached sprite per color, faded with alpha.
            // A big flower (a boss) gets a softer, tighter one, so its own crack and petals stay readable.
            const big = (bud.r || 13) > 18, f = 1 - age / .16, fr = (bud.r || 13) * (big ? 1.25 + (1 - f) * 1 : 1.4 + (1 - f) * 1.9), sprite = flashSprite(bud.type);
            ctx.save(); ctx.globalCompositeOperation = 'lighter';
            if (sprite) { ctx.globalAlpha *= f * (big ? .5 : 1); ctx.drawImage(sprite.surface, bud.x - fr, bud.y - fr, fr * 2, fr * 2); }
            else {
              const flash = ctx.createRadialGradient(bud.x, bud.y, 0, bud.x, bud.y, fr);
              flash.addColorStop(0, `rgba(255,255,240,${.9 * f})`); flash.addColorStop(.45, c.light + Math.round(f * 170).toString(16).padStart(2, '0'));
              flash.addColorStop(1, c.base + '00');
              ctx.fillStyle = flash; ctx.fillRect(bud.x - fr, bud.y - fr, fr * 2, fr * 2);
            }
            ctx.restore();
          }
          ctx.save(); ctx.globalAlpha = (1 - age / .85) * .56;
          const radius = (bud.r || 13) + ease(age / .85) * 37;
          circle(ctx, bud.x, bud.y, radius, null, c.base, 2.3 - age * 2);
          if (age > .1) circle(ctx, bud.x, bud.y, radius * .74, null, '#ffffff', 1.4);
          // Five sparkles ride the ring, white and the flower's light color alternating: one path and fill per color.
          for (let pass = 0; pass < 2; pass++) {
            ctx.beginPath();
            for (let i = pass; i < 5; i += 2) {
              const a = i * TAU / 5 + bud.x * .04 + age * .7;
              starPath(ctx, bud.x + Math.cos(a) * radius, bud.y + Math.sin(a) * radius, (1 - age / .85) * 3.7, a);
            }
            ctx.fillStyle = pass ? c.light : '#ffffff'; ctx.fill();
          }
          ctx.restore();
        }
      }
    }
    // The finale's light glows under the flowers, so it gilds the garden around the last bloom and never bleaches it.
    for (const particle of state.particles || []) if (particle.kind === 'light') drawParticle(ctx, particle, time, options.reducedMotion);
    const unfurling = pickUnfurls(buds, time, options), line = rush ? Number(state.dangerY) || 448 : Infinity;
    unfurlOptions.time = time; unfurlOptions.reducedMotion = Boolean(options.reducedMotion); unfurlOptions.quality = Number(options.quality) || 0;
    findTremble(state);
    // The level campaign's new pieces (foe-art.js) draw only on a wave that has them.
    const foeArt = rush && state.foeWave && root.BloomFoeArt ? root.BloomFoeArt : null, still = Boolean(options.reducedMotion), foeQuality = Number(options.quality) || 0;
    if (foeArt) foeArt.under(ctx, state, time, still, FOE_KIT, foeQuality);
    // A kit guardian's moves (foe-art.js kits) draw during its fight.
    const kitArt = rush && state.bossState && root.BloomFoeArt && root.BloomFoeArt.kits ? root.BloomFoeArt.kits : null;
    if (kitArt) kitArt.under(ctx, state, time, still, FOE_KIT, foeQuality);
    for (const bud of buds) {
      if (bud.hidden || bud.visible === false || bud.bossPart) continue;
      if (bud.gift) { if (!bud.bloomed) drawGift(ctx, bud, time, options.reducedMotion); continue; }
      // A spent flower fades away once its bloom has played, and one that has finished opening fades as it sinks to
      // the danger line, gone 26 px past it; a flower already gone costs nothing more than this.
      // The tutorial fades the last step's flowers out (bud.fade, 1 to 0 in real time) as the next card comes up.
      const sink = sinkAlpha(bud, time, line, options.reducedMotion);
      if (sink <= 0) continue;
      const effect = bossFlowerEffect(bud, time), age = typeof bud.bloomAt === 'number' ? time - bud.bloomAt : Infinity;
      // Every bloom takes the same .55 s, whether it unfurls petal by petal or crossfades (over budget).
      const openness = bud.bloomed ? (options.reducedMotion || typeof bud.bloomAt !== 'number' ? 1 : clamp(age / UNFURL, 0, 1)) : 0;
      const hp = Math.max(1, Number(bud.hp) || 1), maxHp = Math.max(hp, Number(bud.maxHp) || 1), radius = bud.r || 16;
      ctx.save();
      if (sink < 1) ctx.globalAlpha *= sink;
      // A wave tumbles in from above (stage sets enterAt): a ghost waits in place, then the bud drops onto it.
      // Only the drawing moves; the bud is already live where the ghost is.
      let entering = false;
      if (!options.reducedMotion && typeof bud.enterAt === 'number') {
        const span = Number(bud.enterDur) > 0 ? Number(bud.enterDur) : .4;
        if (!(typeof bud.spawnAt === 'number' && bud.spawnAt > bud.enterAt + span)) {
          const k = (time - bud.enterAt) / span;
          entering = true;
          if (k < 0) ctx.globalAlpha *= .25;
          else if (k < 1) {
            const drop = Number.isFinite(bud.enterDrop) ? bud.enterDrop : 48;
            ctx.translate(0, -drop * (1 - (bud.enterBounce ? easeBounce(k) : bloomBack(k, 1.4))));
            ctx.globalAlpha *= Math.min(1, .25 + k * 3);
          }
        }
      }
      // The group about to cross the line trembles.
      const shaking = trembles(bud);
      if (shaking && !options.reducedMotion) {
        const amp = 1.5 * (.45 + .55 * clamp((.8 - trembleTime) / .35, 0, 1));
        ctx.translate(Math.sin(time * 22 * TAU + (flowerVariants.get(bud) || 0) * 2.1) * amp, 0);
      }
      if (!options.reducedMotion && !(bud.boss && bossLook(bud)) && !bud.bloomed && typeof bud.hitAt === 'number') {
        const hitAge = time - bud.hitAt;
        if (hitAge >= 0 && hitAge < .25) {
          const squash = Math.sin(hitAge / .25 * Math.PI);
          ctx.translate(bud.x, bud.y); ctx.scale(1 + squash * .18, 1 - squash * .20); ctx.translate(-bud.x, -bud.y);
        }
      }
      // A guardian takes a hit with a small squash of its own (3%, over BOSS_SQUASH s), leaves, body, face and ring
      // together. Crystal Heart already squashes in her kit, so she is left out rather than squashed twice.
      const bossHit = !options.reducedMotion && bud.boss && !bud.bloomed && bossLook(bud) && typeof bud.hitAt === 'number' ? time - bud.hitAt : -1;
      if (bossHit >= 0 && bossHit < BOSS_SQUASH && bud.bossKind !== 'crystal') {
        const squash = Math.sin(bossHit / BOSS_SQUASH * Math.PI) * .03;
        ctx.translate(bud.x, bud.y); ctx.scale(1 + squash, 1 - squash); ctx.translate(-bud.x, -bud.y);
      }
      if (!bud.bloomed && hp > 1 && !bud.boss && !bud.geode) {
        for (let layer = 1; layer < hp; layer++) {
          const rr = radius + 2.5 + layer * 3;
          ctx.beginPath();
          for (let i = 0; i <= 48; i++) {
            const a = i / 48 * TAU, radial = rr + Math.cos(a * 8) * .9;
            const x = bud.x + Math.cos(a) * radial, y = bud.y + Math.sin(a) * radial;
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          ctx.closePath(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3.1; ctx.stroke();
          ctx.strokeStyle = layer === 1 ? '#24bcc7' : '#bc69e5'; ctx.lineWidth = 1.5; ctx.stroke();
        }
      }
      // A descending flower retains its drawn variation instead of changing
      // petal orientation whenever its position crosses a pixel boundary.
      variantOf(bud);
      if (!entering && !options.reducedMotion && typeof bud.spawnAt === 'number') {
        // A new Rush wave pops in with a little overshoot; only the drawing scales, never the hitbox.
        const k = (time - bud.spawnAt) / .42;
        if (k >= 0 && k < 1) {
          const back = 1 + 2.70158 * Math.pow(k - 1, 3) + 1.70158 * Math.pow(k - 1, 2);
          ctx.translate(bud.x, bud.y); ctx.scale(back, back); ctx.translate(-bud.x, -bud.y); ctx.globalAlpha *= Math.min(1, k * 3);
        }
      }
      if (!options.reducedMotion && !(bud.boss && bossLook(bud))) {
        // Visual-only life: buds nod on their stems, open flowers drift and breathe. Collision geometry is untouched.
        // A fresh bloom eases from the bud's quick nod into the flower's slow drift, and starts breathing only once open.
        const ph = (flowerVariants.get(bud) || 0) * 1.37, nod = Math.sin(time * 2.1 + ph) * .07;
        let sway = nod, breathe = 1;
        if (bud.bloomed) {
          sway = nod + (Math.sin(time * 1.1 + ph) * .05 - nod) * smooth(age / UNFURL);
          breathe = 1 + Math.sin(time * 1.7 + ph) * .035 * clamp((age - UNFURL) / .5, 0, 1);
          // A spent flower draws in a little as it fades, so it reads as leaving, not as a pale bud still to shoot.
          if (age > SPENT_HOLD && sink < 1) breathe *= .8 + .2 * spentAlpha(bud, time);
        }
        // The bud the aim line is locked on swells 6% (draw only; its hit circle never changes).
        else if (bud === lockTarget && options.showAim) breathe = 1 + .06 * easeBack(clamp((feelClock(time) - lockSince) / .16, 0, 1));
        ctx.translate(bud.x, bud.y); ctx.rotate(sway); ctx.scale(breathe, breathe); ctx.translate(-bud.x, -bud.y);
      }
      const crack = bossCrack(bud, age, options.reducedMotion), guardian = bud.boss && bossLook(bud);
      if (guardian && !bud.bloomed) drawGuardianPresence(ctx, bud, (bossLook(bud) || FLOWERS.coral).light || '#fff1b0', time, Boolean(options.reducedMotion));
      if (guardian && (!bud.bloomed || crack > 0)) { ctx.save(); guardianScale(ctx, bud, GUARDIAN.rear); }
      if (bud.boss && !bud.bloomed) drawBossLeaves(ctx, bud, time, options.reducedMotion);
      else if (crack > 0) { const a = ctx.globalAlpha; ctx.globalAlpha = a * crack; drawBossLeaves(ctx, bud, time, false); ctx.globalAlpha = a; }
      if (guardian && (!bud.bloomed || crack > 0)) ctx.restore();
      if (bud.briar && !bud.bloomed) drawThorns(ctx, bud);
      if (bud.boss && !bud.bloomed && bossLook(bud)) {
        ctx.save(); guardianScale(ctx, bud, guardianBody(bud));
        drawBossBody(ctx, bud, time, Boolean(options.reducedMotion));
        // And a FLASH-long white flare of its own body, under its face, fading out: the same cached sprite added once more.
        if (bossHit >= 0 && bossHit < FLASH) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha *= .6 * (1 - bossHit / FLASH); drawBossBody(ctx, bud, time, false); ctx.restore(); }
        ctx.restore();
      }
      else if (bud.puff) { if (!bud.bloomed) drawPuffcap(ctx, bud, time, options.reducedMotion); }
      else if (foeArt && !bud.bloomed && foeArt.has(bud)) foeArt.bud(ctx, bud, time, still, state, FOE_KIT, foeQuality);
      else if (bud.geode && !bud.bloomed) drawGeode(ctx, bud, time);
      else if (bud.gem && !bud.bloomed) drawGem(ctx, bud, time, options.reducedMotion);
      else if (bud.bloomed && unfurling.has(bud)) drawUnfurl(ctx, bud, age, unfurlOptions);
      else if (effect && effect.kind === 'puff') drawVeiledFlower(ctx, bud, radius, time, effect);
      else if (!options.reducedMotion && (bud.bloomed ? !bud.boss && age >= 0 && age < FLASH : time - bud.hitAt >= 0 && time - bud.hitAt < FLASH)) drawSilhouette(ctx, bud.x, bud.y, radius, bud.type, 1.08);
      else drawFlower(ctx, bud.x, bud.y, radius, bud.type, openness, time, flowerVariants.get(bud));
      if (bud === lockTarget && options.showAim && !bud.bloomed && !bud.boss) lockRim(ctx, bud, radius, Boolean(options.reducedMotion), time);
      drawIgnitedBud(ctx, bud, state, time, Boolean(options.reducedMotion));
      if (bud.briar && bud.bloomed && bud.regrowAt) drawRegrow(ctx, bud, time);
      if (bud.shield && !bud.bloomed) drawCup(ctx, bud);
      // Legacy authored flags must not invent shell armor on a controller whose actual defence is different.
      if (bud.shell && !bud.bloomed && (!bud.boss || !bossLook(bud) || bud.bossKind === 'fossil')) drawShell(ctx, bud);
      if (bud.boss && !bud.bloomed) { ctx.save(); if (guardian) guardianScale(ctx, bud, guardianBody(bud)); if (!(kitArt && kitArt.face(ctx, state, bud, time, still, FOE_KIT, foeQuality))) drawBossFace(ctx, bud, time, options.reducedMotion); drawBossRing(ctx, bud); drawBossGestures(ctx, bud, time, Boolean(options.reducedMotion)); ctx.restore(); drawBossDefense(ctx, bud, state, time, Boolean(options.reducedMotion)); }
      else if (crack > 0) { const a = ctx.globalAlpha; ctx.save(); if (guardian) guardianScale(ctx, bud, guardianBody(bud)); ctx.globalAlpha = a * crack; drawBossBody(ctx, bud, time, false); if (!(kitArt && kitArt.face(ctx, state, bud, time, still, FOE_KIT, foeQuality))) drawBossFace(ctx, bud, time, false); drawBossCrownFlying(ctx, bud, age); ctx.restore(); ctx.globalAlpha = a; }
      if (bud.relay && !bud.bloomed) drawRelayCrown(ctx, bud);
      if (!bud.bloomed && (bud.power || bud.burst || bud.kind === 'burst')) {
        ctx.save(); ctx.shadowColor = '#fff17a'; ctx.shadowBlur = options.reducedMotion ? 0 : 12;
        sparkle(ctx, bud.x, bud.y, (bud.r || 13) * .52, '#ffffff', -.1);
        ctx.restore();
      }
      if (!bud.bloomed && maxHp > 1 && !bud.boss) {
        for (let i = 0; i < Math.min(maxHp, 5); i++) {
          const x = bud.x + (i - (Math.min(maxHp, 5) - 1) / 2) * 5.5;
          circle(ctx, x, bud.y + radius + 9, 2, i < hp ? '#079aaa' : 'rgba(255,255,255,.28)', '#ffffff', .9);
        }
      }
      // Animations off: the trembling group shows a still red pip instead.
      if (shaking && options.reducedMotion) circle(ctx, bud.x, bud.y + radius + (maxHp > 1 && !bud.boss ? 17 : 10), 2.5, '#ff3d6e', '#ffffff', 1);
      ctx.restore();
      drawBossFlowerAccent(ctx, bud, effect);
    }
    // Flower-specific tells sit above the buds so their small marks cannot be buried by crowns or armor.
    if (rush) drawBossFlowerWarning(ctx, state, time, Boolean(options.reducedMotion));
    for (const bud of buds) if (bud.bossPart) drawBossTarget(ctx, bud, state, time, Boolean(options.reducedMotion), kitArt, foeQuality);
    if (foeArt) foeArt.over(ctx, state, time, still, FOE_KIT, foeQuality);
    if (kitArt) kitArt.over(ctx, state, time, still, FOE_KIT, foeQuality);
    drawFlares(ctx, buds, time, options, line);
    if (rush) drawLullaby(ctx, state, time, options.reducedMotion, buds, true);
    for (const bumper of state.bumpers || []) {
      // Kit pieces on the board (Crystal Heart's mirrors, Rootknot's snare) are drawn by their kit looks in foe-art.js.
      if (bumper.bossMirror || bumper.kitDrawn) continue;
      if (bumper.bossWall) drawRootWall(ctx, bumper);
      else if (bumper.kind === 'rock' && root.BloomScenery) root.BloomScenery.drawRock(ctx, bumper, options.theme);
      else drawBumper(ctx, bumper, options.selectedBumper === bumper.id, time, colors, options.reducedMotion);
    }
    if (rush) drawBossWarningLabel(ctx, state, time);
    if (options.showAim !== false && state.aim && (state.status !== 'flying' || options.showAim === true)) {
      const hollow = rush && Number(state.podSize) > 0 && Number.isFinite(state.pod) && state.pod < 1 && !(Number(state.superBloom) > 0);
      // Old Sunny's landed snooze Z naps the aim guide (spec 1.9): only its first 60 px show; his kit art adds the zz.
      const napping = rush && Number(state.aimNapUntil) > Number(state.time) && Array.isArray(state.aim) && state.aim.length > 1;
      drawAim(ctx, napping ? nappedAim(state.aim, 60) : state.aim, colors, time, state.nextType, options.reducedMotion, hollow);
      if (foeArt) foeArt.aim(ctx, state, time, still, FOE_KIT, foeQuality);
      if (kitArt) kitArt.aim(ctx, state, time, still, FOE_KIT, foeQuality);
    }
    drawLauncher(ctx, state, time, colors, options.keepsake, options.kick, options.reducedMotion, options.cosmetic && options.cosmetic.pod);

    const balls = Array.isArray(state.balls) ? state.balls : state.ball ? [state.ball] : [];
    if (rush) drawChainHud(ctx, state, time, options);
    for (const particle of state.particles || []) if (particle.kind !== 'light') drawParticle(ctx, particle, time, options.reducedMotion);
    if (!rush) drawGuide(ctx, state, balls, time, options.reducedMotion);
    drawChainLinks(ctx, state, time, options);
    const rankTrail = options.cosmetic && options.cosmetic.trail;
    balls.forEach((ball, index) => drawProjectile(ctx, ball, index, time, options.reducedMotion, state.feverTime > 0, options.keepsake, rankTrail));

    for (const floater of state.floaters || []) {
      if (floater.kind === 'pop') drawPop(ctx, floater, options.reducedMotion);
      else drawCallout(ctx, floater, options.reducedMotion);
    }
    drawStage(ctx, state, time, options);
    ctx.restore();
    if (options.flash > 0 && !options.reducedMotion) {
      drawBoardLight(ctx, options, light => {
        light.save(); light.globalCompositeOperation = 'lighter';
        const v = light.createRadialGradient(210, 280, 60, 210, 280, 380);
        v.addColorStop(0, `rgba(255,248,220,${options.flash * .28})`); v.addColorStop(1, `rgba(255,190,230,${options.flash * .12})`);
        light.fillStyle = v; light.fillRect(0, 0, 420, 560); light.restore();
      }, 'lighter');
    }
    const d = options.danger;
    if (options.vignette > 0 || d && (d.lastLife || d.redFlash > 0 || d.mintFlash > 0)) drawBoardLight(ctx, options, light => drawFeelOverlay(light, state, time, options));
    else drawFeelOverlay(ctx, state, time, options);
  }

  // Warm-up. Everything a level can need is painted ahead, in small slices the app runs while the level's intro plays,
  // so the first Super Bloom, trick, title, finale and bloom of each flower never pay for a paint on the frame they
  // appear. prewarm({ flowers: [{ type, r }], board: [{ x, y, r, type }], boss: { type, r, x, y, max }, callouts })
  // returns { step(ms) } which paints jobs until ms have passed and returns true once every job is done.
  const warmClock = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
  function warmCallout(ctx, floater) {
    if (!ctx || !floater) return;
    if (floater.kind === 'title') {
      const L = titleLayout(ctx, floater);
      if (fontReady(L.tf)) stageSprite(`title|${L.boss ? 'boss' : floater.size === 'small' ? 'small' : 'big'}|${L.text}|${L.label}`, L.w, L.h, c => { c.translate(L.w / 2, L.h / 2); paintTitle(c, L); });
    } else if (floater.kind === 'trick') {
      const S = stampLayout(ctx, floater);
      if (fontReady(S.tf)) stageSprite(`trick|${S.kind}|${S.text}`, S.w, S.h, c => { c.translate(S.w / 2, S.h / 2); paintStamp(c, S, false); });
    } else if (floater.kind === 'life') {
      const text = String(floater.text || ''), tf = '700 16px Fredoka, system-ui, sans-serif';
      ctx.save(); const tw = measure(ctx, tf, text); ctx.restore();
      const bw = Math.min(300, Math.max(124, tw + 54)), L = { text, tf, bw, bh: 30, w: Math.ceil(bw + 16), h: 46 };
      if (fontReady(tf)) stageSprite(`life|${text}`, L.w, L.h, c => { c.translate(L.w / 2, L.h / 2); paintLifeBand(c, L); });
    }
  }
  function prewarm(plan) {
    plan = plan || {};
    const jobs = [], scratch = makeSurface(4, 4), sctx = scratch && scratch.getContext('2d', { willReadFrequently: true }), add = fn => jobs.push(fn);
    let next = 0;
    add(() => { for (const r of [7.4, 8.4]) restingSeedSprite(r, plan.keepsake && plan.keepsake.seed); });
    // The worn style's glow and halo, plain and in Super Bloom, and a grown style's body, trail and bloom pieces.
    if (plan.keepsake && plan.keepsake.seed) add(() => { for (const hot of [false, true]) { styledGlow(plan.keepsake, 5.5, hot); seedHalo(plan.keepsake.seed.base, 5.5, hot ? 19 : 12); } warmGrown(plan.keepsake); });
    // The HUD: the gold sky and its band, the sun fan at every count, the turning wheel, the badges.
    add(() => hudSprite('sky:gold', 420, 560, paintGoldSky, 1)); add(() => hudSprite('sky:band', 420, 240, paintGoldBand, 1));
    add(litPetalSprite);
    for (let i = 0; i <= SUN.petals; i++) add(() => hudSprite('fan:' + i, FAN_BOX.w, FAN_BOX.h, c => paintFan(c, i)));
    for (let i = 0; i < WHEEL_STEPS; i++) add(() => hudSprite('wheel:' + i, FAN_BOX.w, FAN_BOX.h, c => paintWheel(c, i)));
    for (let m = 1; m <= 5; m++) add(() => badgeSprite(m));
    // Light: the finale's gold, each color's bloom flash and glow motes, the orbs, the veils and the curtains.
    add(goldSprite); add(headSprite); add(orbSprite);
    for (const type of Object.keys(FLOWERS)) { add(() => flashSprite(type)); add(() => glowMote(FLOWERS[type].base.slice(0, 7))); }
    // Each color's seed (its glow and its halo, plain and in Super Bloom) and the wilted ghost a lost life leaves.
    for (const type of Object.keys(FLOWERS)) {
      const c = FLOWERS[type];
      add(() => { feelGlow(`seed|${c.light}`, 5.5 * 4.2, [[0, c.light + 'aa'], [1, c.light + '00']]); seedHalo(c.base, 5.5, 12); seedHalo(c.base, 5.5, 19); shotSeedSprite(c, 5.5); });
      add(() => wiltSprite(type));
    }
    for (const hex of ['#ff5d94', '#ffd148', '#a47dff', '#45adff', '#ff7433']) add(() => glowMote(hex));
    for (const rgb of VEILS) add(() => veilSprite(rgb));
    add(() => curtainSprite('top')); add(() => curtainSprite('bottom'));
    // The level's new pieces (foe-art.js), one job each, and the guardian's kit.
    for (const item of plan.foes || []) add(() => { if (root.BloomFoeArt) root.BloomFoeArt.warm([item], FOE_KIT); });
    add(() => { trayBody(); for (const type of Object.keys(FLOWERS)) { glyphSprite(type); glyphDisc(type); } }); // the tray body and seed color glyphs (spec 1.11)
    if (plan.boss && plan.boss.bossKind) add(() => { if (root.BloomFoeArt && root.BloomFoeArt.kits) root.BloomFoeArt.kits.warm(plan.boss.bossKind, FOE_KIT); });
    // Lettering: titles, the boss's card, stamps and life bands (each only once its font is in).
    for (const floater of plan.callouts || []) add(() => warmCallout(sctx, floater));
    // The boss's vine.
    if (plan.boss && FLOWERS[plan.boss.type]) {
      const type = plan.boss.type, max = Math.max(1, Math.round(plan.boss.max || 1));
      if (BOSS_LOOKS[plan.boss.bossKind]) add(() => drawFlowerEffectMark(sctx, plan.boss.bossKind, 12, 12, 24));
      if (bossLook(plan.boss)) {
        add(() => bossPart(plan.boss, true)); add(() => bossPart(plan.boss, false));
        if (plan.boss.bossKind === 'puff') add(() => bossPart(plan.boss, false, 'bonnet'));
        const parts = { sunny: [['bubble', 18]], crystal: [['heart', 22]], lotus: [['lantern', 11]], geode: [['plate', 13]], core: [['satellite', 11]] }[plan.boss.bossKind] || [];
        for (const [role, r] of parts) for (const lit of [true, false]) for (const real of role === 'heart' ? [true, false] : [true]) add(() => bossTargetSprite(role, plan.boss.bossKind, r, lit, real));
      }
      add(() => vinePiece(`vine|base|${type}`, c => paintVineBase(c, type)));
      add(() => vinePiece('vine|lag', c => paintVineStem(c, '#ffe58a', '#fffbe6'))); add(() => vinePiece('vine|live', c => paintVineStem(c, '#3c9a50', '#9de58f')));
    }
    // Flowers: every sprite a bloom needs for each kind and size, then every frame of its unfurl sheets, and the
    // open flower in each of its seven variations (a wave that has not come down yet blooms into any of them; the
    // boss always wears the first).
    // The kinds on the board right now go first, each with its unfurl sheets right behind it, so the first blooms
    // of the level are ready soonest.
    const kinds = (plan.flowers || []).filter(f => FLOWERS[f.type] && Number(f.r) > 0);
    const onBoard = new Set((plan.board || []).map(bud => bud && `${bud.type}:${Number(bud.r) || 11}`));
    kinds.sort((a, b) => Number(onBoard.has(`${b.type}:${b.r}`)) - Number(onBoard.has(`${a.type}:${a.r}`)));
    if (plan.boss && FLOWERS[plan.boss.type]) kinds.push({ type: plan.boss.type, r: Number(plan.boss.r) || 24, boss: true });
    for (const { type, r, boss } of kinds) {
      add(() => {
        const set = spritesFor({ id: `warm:${type}:${r}` }, type, r);
        if (!set.ready) return;
        const frames = [];
        for (const [sheet, sprite] of [[set.sheet, set.outer], [set.innerSheet, set.innerPetal]]) {
          if (!sheet || !sprite) continue;
          for (let k = 1; k < sheet.frames; k++) frames.push(() => { sheetFrame(sheet, sprite, sheet.from + k * sheet.step); sheet.used = sheetClock; });
        }
        jobs.splice(next, 0, ...frames);
      });
      add(() => drawFlower(sctx, 0, 0, r, type, 0, 0, 0));
      for (let v = 0; v < (boss ? 1 : 7); v++) add(() => drawFlower(sctx, 0, 0, r, type, 1, 0, v));
    }
    // The flowers on the board now, resting open, as each one will look once it blooms.
    for (const bud of (plan.board || []).slice(0, 40)) {
      if (!bud || !FLOWERS[bud.type]) continue;
      add(() => drawFlower(sctx, Number(bud.x) || 0, Number(bud.y) || 0, Number(bud.r) || 11, bud.type, 1, 0, ((Math.floor(Number(bud.x) || 0) * 31 + Math.floor(Number(bud.y) || 0) * 17) % 7 + 7) % 7));
    }
    const dirty = new Set();
    // Each canvas a job painted into is drawn once into a single pixel of the target (the board, drawn over in full
    // on the next frame) at an alpha no one can see: that makes the browser rasterize it, and upload it where the
    // board lives on the GPU, now. Without a target the scratch canvas takes the draws. An unfurl sheet still being
    // baked frame by frame goes through the scratch canvas instead, read back at once so nothing keeps hold of its
    // pixels: each frame is rasterized as it is baked, and the next one bakes in place rather than into a copy.
    function dab1(ctx, surface) {
      ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = .004; ctx.shadowBlur = 0;
      try { ctx.drawImage(surface, 0, 0, 1, 1); } catch (error) { /* drawn when first needed */ }
      ctx.restore();
    }
    function touch(target) {
      if (!dirty.size) return;
      const ctx = target && typeof target.drawImage === 'function' ? target : sctx;
      for (const surface of dirty) {
        const sheet = sheetOf.get(surface);
        if (sheet && !sheetDone(sheet)) { if (sctx) { dab1(sctx, surface); try { sctx.getImageData(0, 0, 1, 1); } catch (error) { /* flushed when first drawn */ } } }
        else if (ctx) dab1(ctx, surface);
      }
      dirty.clear();
    }
    return {
      step(ms, target) {
        const budget = ms == null ? 3 : Number(ms);
        if (!(budget > 0) || !Number.isFinite(budget)) return next >= jobs.length;
        const end = warmClock() + budget;
        while (next < jobs.length && warmClock() < end) {
          warmDirty = dirty;
          try { jobs[next++](); } catch (error) { /* a sprite that cannot be painted ahead is painted when first drawn */ }
          warmDirty = null;
          touch(target);
          if (warmClock() >= end) break;
        }
        return next >= jobs.length;
      },
      get left() { return jobs.length - next; },
      get total() { return jobs.length; }
    };
  }

  // The toolbox foe-art.js draws with, so the new pieces share the atlas, the flowers and the palette.
  const FOE_KIT = Object.freeze({ atlasSprite, blit, drawFlower, circle, sparkle, starPath, roundRect, shade, FLOWERS, TAU, clamp, ease, smooth, easeBounce, easeBack,
    drawPuffcap, paintTargetPart, drawBossFace, BOSS_LOOKS, paintGlyph, GLYPH, budShift }); // paintGlyph and GLYPH: the Chroma Crystal wears its color's glyph
  root.BloomArt = { draw, guardianScale: GUARDIAN, drawSceneLife, drawFlower, drawGarden, drawMoon, koiFish, drawProjectile, drawParticle, drawSeed, drawPowerIcon, drawUnfurl, drawChainLinks,
    prewarm, setHarvestTarget, spentFlower, heatColor, heatOf, paints: () => painted, GLYPH, glyphSprite, glyphDisc, // the seed color glyphs, which qa/test-seed-art.cjs measures
    // Where a pod seed sits: slot 0 is the cup, 1-3 the tray beside it.
    podSlot: i => i >= 1 && i <= 3 ? { x: TRAY.slots[i - 1], y: TRAY.sy } : { x: 210, y: 498 } };
})(typeof window !== 'undefined' ? window : globalThis);
