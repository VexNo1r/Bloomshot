(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./foes.js'));
  else root.BloomBosses = factory(root.BloomFoes);
})(typeof globalThis !== 'undefined' ? globalThis : this, function (Foes) {
  'use strict';
  // Deterministic guardian encounters. All vulnerable parts are real seed colliders, all changes announce
  // their exact landing points, and no encounter changes the seed pod or needs a bought powerup.
  const TAU = Math.PI * 2, TELEGRAPH = 1.3;
  // Later guardians retain their critical windows and armor; their rings scale for the faster four-seed pod.
  const HEALTH = { sunny: 14, root: 16, puff: 22, crystal: 24, lotus: 32, fossil: 18, ember: 96, geode: 64, briar: 52, core: 104 };
  const TEXT = { sunny: 'Old Sunny is nodding off.', root: 'Root walls! Watch the holes.', puff: 'Puffcaps! Pop one beside her.',
    crystal: 'Three hearts. Follow the beating one.', lotus: 'Whirlpool! Watch the lantern.', fossil: 'Two locks. Wait for both gaps.',
    ember: 'Fire dive! Catch her bare.', geode: 'The crust is growing back.', briar: 'Cut the vines! Clear a whole patch.', core: 'The little stars are waking.' };
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const FLOWER_TIME = { sunny: 4, root: 4, puff: 4.5, crystal: 4.5, lotus: 2.5, fossil: 4.5, ember: 3, geode: 5, briar: 5, core: 4.5 };
  const FLOWER_TEXT = { sunny: 'Warmth swells the buds.', root: 'The roots are shrinking the buds.', puff: 'A soft spore veil is settling.', crystal: 'The buds are swaying sideways.', lotus: 'The lake is lifting the flowers.', fossil: 'Shells are closing around the buds.', ember: 'Marked flowers are catching fire.', geode: 'A crystal ring is growing.', briar: 'Thorns are taking a whole patch.', core: 'The flowers are making echoes.' };
  // The Ammonite Queen's mouth (and her lock) open QUEEN_GAP radians either side and her mouth turns QUEEN_SPIN a
  // second: open about 2.8 s a turn, back within 3.9 s. Flowers she turns to stone open as wide as Level 6's shells
  // (depths.js SHELLS) and turn .9 a second, so they are never shut longer than 3.9 s either.
  const QUEEN_GAP = Math.acos(.25), QUEEN_SPIN = .95, FOSSIL_FLOWER_GAP = 1.40;
  const flowerFields = ['r', 'shell', 'shellAngle', 'shellSpin', 'shellGap', 'briar', 'relay', 'bossFlameUntil', 'group'];
  // Guardian kits (the first five guardians): three tiers of moves, a mood per tier, and the hooks each kit uses. A guardian
  // without a kit plays exactly as before. Kits are defined at the end of this file, one block each.
  const KITS = Object.create(null), TIER_PACE = [1, .9, .8];
  const FIXED = new Set(['portal', 'pad', 'knot']);
  // Waiting to change mood: damage to the guardian (its body, its real heart, its lantern) is held.
  function held(s, bud) {
    if (!s.tierAt) return false;
    const waiting = s.shiftPending || (s.warning && s.warning.move === 'stage') || (s.tier < 2 && s.boss.hp <= s.tierAt[s.tier]);
    // By id, not identity: the bot asks about copies of the guardian.
    return Boolean(waiting && ((bud.boss && bud.id === s.boss.id) || (bud.bossPart === 'heart' && bud.real) || bud.bossPart === 'lantern'));
  }
  const STAGE_WARNING = TELEGRAPH;
  const open = b => !b.bloomed && !b.gift && !b.inert;
  function kit(kind, entry) { KITS[kind] = entry; if (entry.hp) HEALTH[kind] = entry.hp; }
  const kitOf = s => (s && KITS[s.kind]) || null;
  function active(game) { const s = game.bossState; return s && !s.boss.bloomed && !game.over ? s : null; }
  function plainFlower(p) { return p && !p.bloomed && !p.hidden && !p.boss && !p.bossPart && !p.gift && !p.puff && !p.geode && !p.gem && !p.bossEcho && !p.sunnySprout && !p.foe && !p.carried; }
  function safeFlower(game, p, seconds = 0) {
    return plainFlower(p) && !p.bossFlowerEffect && p.y + p.r + game.descentSpeed * (p.fall || 1) * seconds < game.dangerY - 100;
  }
  function flowerX(game, p) { return p.baseX + (p.sway ? Math.sin((game.time - game.waveStart) * p.swayW + p.swayPhase) * p.sway : 0); }
  function endFlowerEffect(game, s, record) {
    const p = record.bud, effect = p.bossFlowerEffect, thornGroup = p.group;
    if (record.echo) game.buds = game.buds.filter(b => b !== p);
    else {
      for (const [key, saved] of Object.entries(record.saved)) { if (saved.had) p[key] = saved.value; else delete p[key]; }
      if (effect && effect.kind === 'crystal') p.x = clamp(flowerX(game, p), 22 + p.r, 398 - p.r);
      if (record.health && !p.bloomed) { p.maxHp = record.health.maxHp; p.hp = Math.min(p.hp, record.health.hp); }
      if (effect && effect.kind === 'briar') {
        game.briarTimers?.delete(thornGroup); game.briarTimers?.delete(p.group); delete p.regrowAt; delete p.regrowSpan;
      }
    }
    delete p.bossFlowerEffect; s.flowerEffects.delete(p.id);
  }
  function clearFlowerEffects(game, s) {
    if (!s) return;
    for (const record of [...(s.flowerEffects?.values() || [])]) endFlowerEffect(game, s, record);
    s.flowerWarning = null;
    if (s.warning) { s.warning.flowerTargets = []; s.warning.targets = s.warning.targets.filter(t => !t.effect); }
  }
  function echoSpot(game, source, taken) {
    for (const [dx, dy] of [[42,-48],[-42,-48],[54,-74],[-54,-74],[0,-74]]) {
      const x = source.x + dx, y = source.y + dy, r = Math.max(8, Math.min(12, source.r));
      if (x-r<28 || x+r>392 || y-r<28 || y+r>=game.dangerY-100) continue;
      const clear = game.buds.every(p => p.bloomed || p.hidden || Math.hypot(p.x-x,p.y-y) > p.r+r+12);
      if (clear && taken.every(p=>Math.hypot(p.echoX-x,p.echoY-y)>p.echoR+r+12)) return { echoX:x,echoY:y,echoR:r };
    }
    return null;
  }
  function flowerTargets(game, s) {
    const kind=s.kind, activeCount=s.flowerEffects.size;
    if(activeCount || kind==='core' && s.echoesCreated>=4)return [];
    let buds=game.buds.filter(p=>safeFlower(game,p,TELEGRAPH)).sort((a,b)=>a.y-b.y || a.x-b.x);
    if(kind==='geode')buds=buds.filter(p=>!s.flowerUsed.has(p.id) && p.hp<3);
    if(kind==='fossil')buds=buds.filter(p=>!p.shell);
    if(kind==='briar'){
      // Thorns take three touching buds of one bunch (a bunch of three or fewer whole), its highest ones, so the patch has
      // time to grow back before it nears the line; they become their own patch.
      const patchOf=p=>{
        const mates=game.buds.filter(b=>b.group===p.group);
        if(mates.some(b=>b.briar))return null;
        const pool=mates.filter(b=>safeFlower(game,b,TELEGRAPH));
        if(mates.length<=3)return pool.length===mates.length?mates:null;
        const patch=[p];
        while(patch.length<3){
          const next=pool.filter(b=>!patch.includes(b)&&patch.some(q=>Math.hypot(q.x-b.x,q.y-b.y)<=q.r+b.r+8))
            .sort((a,b)=>a.y-b.y || Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0];
          if(!next)return null;patch.push(next);
        }
        return patch;
      };
      let patch=null;for(const p of buds){if(p.briar||p.relay)continue;patch=patchOf(p);if(patch)break;}
      buds=patch||[];
    }else buds=buds.slice(0,kind==='ember'?3:2);
    const targets=[];
    for(const p of buds){
      const target={id:p.id,x:p.x,y:p.y,r:p.r,role:kind==='ember'?'flame':'flower-effect',effect:kind};
      if(kind==='core'){const spot=echoSpot(game,p,targets);if(!spot || targets.length>=4-s.echoesCreated)continue;Object.assign(target,spot);}
      targets.push(target);
    }
    return targets;
  }
  function flowerWarning(game, s, w) {
    const targets=flowerTargets(game,s);w.flowerTargets=targets;
    w.flowerText=targets.length?FLOWER_TEXT[s.kind]:null;
    s.flowerWarning=targets.length?{kind:s.kind,text:FLOWER_TEXT[s.kind],at:w.at,until:w.until,targets}:null;
    w.targets.push(...targets);
  }
  function applyFlowerEffects(game, s, w) {
    const kind=s.kind;
    for(const t of w.flowerTargets || []){
      const p=game.buds.find(b=>b.id===t.id);if(!safeFlower(game,p))continue;
      if(kind==='core'){
        if(s.echoesCreated>=4 || game.buds.filter(b=>b.bossEcho&&!b.bloomed).length>=2)break;
        if(game.buds.some(b=>!b.bloomed&&!b.hidden&&Math.hypot(b.x-t.echoX,b.y-t.echoY)<b.r+t.echoR+8))continue;
        const id=s.boss.id+'-echo-'+s.serial++, echo={id,group:s.boss.id+'-echo-volley-'+s.action,
          x:t.echoX,y:t.echoY,baseX:t.echoX,startY:t.echoY,r:t.echoR,type:p.type,hp:1,maxHp:1,relay:false,
          fall:Math.min(1,p.fall||1),sway:0,hitAt:-100,bloomAt:-100,bloomed:false,spawnAt:game.time,
          bossEcho:true,bossEchoOf:p.id,bossSummon:true,bossSource:s.boss.id};
        echo.bossFlowerEffect={kind,at:game.time,until:game.time+FLOWER_TIME[kind]};game.buds.push(echo);
        s.flowerEffects.set(id,{bud:echo,echo:true});s.echoesCreated++;continue;
      }
      const record={bud:p,saved:Object.fromEntries(flowerFields.map(key=>[key,{had:Object.hasOwn(p,key),value:p[key]}]))};
      const effect=p.bossFlowerEffect={kind,at:game.time,until:game.time+FLOWER_TIME[kind]};
      if(kind==='sunny')p.r=Math.min(p.r*1.25,20,p.x-22,398-p.x);
      if(kind==='root')p.r=Math.max(8,p.r*.7);
      if(kind==='puff')effect.opacity=.4;
      if(kind==='crystal')effect.amplitude=16;
      if(kind==='lotus')effect.lift=12;
      if(kind==='fossil'){p.shell=true;p.shellAngle=Math.PI/2;p.shellSpin=.9;p.shellGap=FOSSIL_FLOWER_GAP;}
      if(kind==='ember')p.bossFlameUntil=s.age+FLOWER_TIME[kind];
      if(kind==='geode'){
        record.health={hp:p.hp,maxHp:p.maxHp};p.hp=Math.min(3,p.hp+1);p.maxHp=Math.max(p.maxHp,p.hp);s.flowerUsed.add(p.id);
      }
      if(kind==='briar'){p.briar=true;p.relay=false;if(game.buds.some(b=>b.group===p.group&&!(w.flowerTargets||[]).some(t=>t.id===b.id)))p.group=p.group+'~thorn';}
      s.flowerEffects.set(p.id,record);
    }
    s.flowerWarning=null;
  }
  function stepFlowerEffects(game,s,dt){
    for(const record of [...s.flowerEffects.values()]){
      const p=record.bud,e=p.bossFlowerEffect;if(!e){s.flowerEffects.delete(p.id);continue;}
      const wholeBriar=e.kind==='briar' && game.buds.some(b=>b.group===p.group&&!b.bloomed);
      if(!game.buds.includes(p) || p.bloomed&&!wholeBriar || p.y+p.r>=game.dangerY-100 || game.time>=e.until){
        if(e.kind==='briar'){const g=p.group;for(const other of [...s.flowerEffects.values()]){if(other.bud.group===g)endFlowerEffect(game,s,other);}}
        else endFlowerEffect(game,s,record);continue;
      }
      if(game.lullaby>0){e.until+=dt;e.at+=dt;if(e.kind==='ember')p.bossFlameUntil+=dt;}
      if(e.kind==='crystal'){
        const elapsed=game.time-e.at,duration=FLOWER_TIME.crystal,envelope=Math.sin(Math.PI*clamp(elapsed/duration,0,1));
        const edge=clamp((game.dangerY-100-p.y-p.r)/36,0,1);
        p.x=clamp(flowerX(game,p)+Math.sin(elapsed*2.6)*e.amplitude*envelope*edge,22+p.r,398-p.r);
      }
      if(e.kind==='lotus' && !(game.lullaby>0))p.y=Math.max(28+p.r,p.y-(game.descentSpeed*(p.fall||1)+e.lift)*dt);
    }
  }
  function part(game, role, x, y, r, hp, extra) {
    const s = game.bossState, boss = s.boss, id = boss.id + '-' + role + '-' + s.serial++;
    const p = { id, group: boss.group, bossId: boss.id, bossKind: s.kind, bossPart: role, x, y, baseX: x, startY: y, r,
      hp, maxHp: hp, type: boss.type, relay: false, fall: 0, sway: 0, visible: true, lit: true,
      hitAt: -100, bloomAt: -100, bloomed: false, spawnAt: game.time, ...extra };
    s.parts.push(p); game.buds.push(p); return p;
  }
  function init(game) {
    clearFlowerEffects(game,game.bossState);
    const boss = game.buds.find(b => b.boss && b.bossKind);
    game.bossState = null; game.bossWarning = null;
    if (!boss) return;
    const s = game.bossState = { kind: boss.bossKind, boss, age: 0, moveAge: 0, phase: 0, mode: 'open', vulnerable: true, weakspot: null,
      warning: null, parts: [], hazards: [], serial: 0, action: 0, next: 4, modeUntil: 0, hits: 0, crits: 0, guards: 0,
      heals: 0, summons: 0, lostLives: 0, patches: [], baseX: boss.baseX, baseY: boss.y, drift: 0, bob: 0, stunUntil: 0,
      flowerEffects:new Map(),flowerUsed:new Set(),flowerWarning:null,echoesCreated:0,
      tier: 0, cycle: 0, shiftPending: false, tierAt: null, carried: [], timers: [], lobs: [], kitAge: 0, lull: 0, hue: null };
    game.bossReached = true; game.bossDefeated = false;
    boss.bossWarning = null; boss.visible = true;
    boss.maxHp = boss.hp = Number.isInteger(boss.hp) && boss.hp > 0 ? boss.hp : HEALTH[s.kind];
    // A kit guardian changes mood at two thirds and one third of its health.
    if (KITS[s.kind]) s.tierAt = [Math.ceil(2 * boss.maxHp / 3), Math.ceil(boss.maxHp / 3)];
    if (s.kind === 'sunny') { s.mode = 'sleeping'; s.vulnerable = false; part(game, 'bubble', boss.x, boss.y + 46, 18, 1); }
    if (s.kind === 'crystal') { s.mode = 'split'; boss.hidden = true; boss.visible = false; for (let n = 0; n < 3; n++) part(game, 'heart', boss.x + (n - 1) * 64, boss.y, 22, 1, { real: n === 1, slot: n }); }
    if (s.kind === 'lotus') { part(game, 'lantern', boss.x + 40, boss.y + 8, 11, 1); s.weakspot = 'lantern'; }
    if (s.kind === 'fossil') { s.mode = 'lock-mouth'; boss.shell = true; boss.shellAngle = Math.PI / 2; boss.shellSpin = QUEEN_SPIN; boss.shellGap = QUEEN_GAP; s.shellBaseSpin=QUEEN_SPIN;s.lockAngle = Math.PI / 2; s.lockSpin=1.05;s.lockStage = 0; }
    if (s.kind === 'ember') { s.mode = 'flame'; s.vulnerable = false; }
    if (s.kind === 'geode') { s.mode = 'crust'; for (let n = 0; n < 4; n++) part(game, 'plate', boss.x, boss.y, 13, 2, { slot: n }); }
    if (s.kind === 'briar') { s.mode = 'skirt'; s.next = 2.2; }
    if (s.kind === 'core') { s.mode = 'domed'; s.vulnerable = false; for (let n = 0; n < 5; n++) part(game, 'satellite', boss.x, boss.y, 11, 2, { slot: n, lit: n < 3 }); }
    const k = kitOf(s); if (k && k.init) k.init(game, s);
    step(game, 0);
  }
  // Only presently visible, predictable motion. It does not reveal the next shuffle or unannounced attack.
  function offset(kind, t) {
    switch (kind) {
      case 'root': return { x: 70 * Math.pow(Math.sin(t * .5), 3), y: 0 };
      case 'puff': return { x: 44 * Math.sin(t * .65), y: 8 * Math.sin(t * 1.3) };
      case 'crystal': return { x: 32 * Math.sin(t * .7), y: 4 * Math.sin(t * 1.4) };
      case 'lotus': return { x: 60 * Math.sin(t * .75), y: 12 * Math.sin(t * 1.5) };
      case 'fossil': return { x: 55 * Math.sin(t * .55), y: 6 * Math.sin(t * 1.1) };
      case 'ember': return { x: 68 * Math.sin(t * .85), y: 14 * Math.sin(t * 1.7) };
      case 'geode': return { x: 72 * Math.sin(t * .6), y: 0 };
      case 'briar': return { x: 54 * Math.sin(t * .8), y: 9 * Math.sin(t * 1.6) };
      case 'core': return { x: 54 * Math.sin(t * .7), y: 12 * Math.sin(t * 1.4) };
      default: return { x: 36 * Math.sin(t * .4), y: 0 };
    }
  }
  function positions(s, seconds) {
    const boss = s.boss, future = s.age + seconds, moving = s.moveAge + Math.max(0, seconds - Math.max(0, s.stunUntil - s.age)), m = offset(s.kind, moving);
    const dive = s.kind === 'ember' && s.mode === 'dive' ? 44 * Math.sin(clamp((s.age - s.diveAt + seconds) / 2.4, 0, 1) * Math.PI) : 0;
    let x = clamp(s.baseX + m.x, 100, 320);
    if (s.kind==='fossil' && s.jetAt!=null) { const p=clamp((future-s.jetAt)/.9,0,1),e=p*p*(3-2*p);x=s.jetFrom+(s.jetTo-s.jetFrom)*e; }
    if (s.kind==='ember' && s.mode==='dive') { const p=clamp((future-s.diveAt)/2.4,0,1),e=p*p*(3-2*p);x=s.diveFrom+(s.diveTo-s.diveFrom)*e; }
    // A kit's own pieces run on its clock, which a Lullaby stops (s.lull is the Lullaby time left); a kit may lift its guardian (k.rise).
    const k = kitOf(s), clock = s.kitAge + Math.max(0, seconds - s.lull), rise = k && k.rise ? k.rise(s, clock) : 0;
    const y = Math.max(90, s.baseY + s.drift + seconds * s.fall + m.y + dive - rise);
    const map = new Map([[boss.id, { x, y, r: boss.r }]]);
    for (const p of s.parts) {
      let px = x, py = y;
      if (p.bossPart === 'bubble') py += 46;
      if (p.bossPart === 'lantern') { px += 40; py += 8; }
      if (p.bossPart === 'heart') {
        const progress = p.shuffleAt == null ? 1 : clamp((future - p.shuffleAt) / .8, 0, 1), eased = progress * progress * (3 - 2 * progress);
        const slot = p.fromSlot == null ? p.slot : p.fromSlot + (p.slot - p.fromSlot) * eased;
        px += (slot - 1) * 64; py += p.real ? 0 : 5 * Math.sin(future * 2 + p.slot);
      }
      if (p.bossPart === 'plate') { const a = p.slot * Math.PI / 2 + future * .18; px += Math.cos(a) * 39; py += Math.sin(a) * 39; }
      if (p.bossPart === 'satellite') { const a = p.slot * TAU / 5 + future * .34; px += Math.cos(a) * 56; py += Math.sin(a) * 56; }
      // Portals, pads and knots stay where they opened; a kit poses its own moving parts in closed form.
      if (FIXED.has(p.bossPart)) { px = p.baseX; py = p.startY; }
      const own = k && k.pose ? k.pose(s, p, x, y, clock) : null;
      map.set(p.id, own ? { x: own.x, y: own.y, r: p.r } : { x: px, y: py, r: p.r });
    }
    // Flowers a kit carries (Rootknot's carousel) are posed by the kit, so the bot's forecast matches the board.
    for (const p of s.carried) { const own = k && k.pose ? k.pose(s, p, x, y, clock) : null; if (own) map.set(p.id, { x: own.x, y: own.y, r: p.r }); }
    return map;
  }
  function predictVisible(game, seconds) {
    const s = active(game); if (!s) return new Map();
    // Stop leading across a warned transition. The player can see that a move is about to change.
    const horizon = s.warning ? Math.min(seconds, Math.max(0, s.warning.until - game.time)) : seconds;
    return positions(s, horizon);
  }
  function warning(game, move, text, targets) {
    const s = active(game); if (!s) return;
    const boss = s.boss, w = { kind: s.kind, name: boss.name, move, text, at: game.time, until: game.time + TELEGRAPH,
      x: boss.x, y: boss.y, targets };
    if (move !== 'stage') flowerWarning(game,s,w); else w.flowerTargets = [];
    s.warning = w; game.bossWarning = w; boss.bossWarning = w; game.event('bossWarning', { ...w });
  }
  function landing(game, desired, r = 32) {
    for (const x of [desired, desired < 210 ? 332 : 88, 210]) {
      const y = 70;
      if (game.buds.every(b => b.bloomed || b.hidden || Math.hypot(b.x - x, b.y - y) >= b.r + r + 10)) return { x, y, r, role: 'summon' };
    }
    return null;
  }
  function cluster(game, target, options = {}) {
    if (!target || game.buds.filter(b => !b.bloomed && b.bossSummon).length >= 12) return [];
    if (game.buds.some(b => !b.bloomed && !b.hidden && Math.hypot(b.x - target.x, b.y - target.y) < b.r + target.r + 5)) return [];
    const s = active(game), id = s.boss.id + '-spawn-' + s.serial++, group = id;
    const made = [[0, -16], [-20, 14], [20, 14]].map(([dx, dy], i) => ({ id: id + '-' + i, group, x: target.x + dx, y: target.y + dy,
      baseX: target.x + dx, startY: target.y + dy, r: 10, type: s.boss.type, hp: options.hp || 1, maxHp: options.hp || 1,
      relay: !options.briar && i === 0, briar: Boolean(options.briar), shield: Boolean(options.cup) && i > 0,
      fall: options.fast ? 1.3 : .85, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, spawnAt: game.time,
      bossSummon: true, bossSource: s.boss.id, healing: Boolean(options.briar) }));
    game.buds.push(...made); s.summons++; return made;
  }
  function sunnyTargets(game) {
    const s = active(game), targets = [], radius = 14;
    // The first guardian teaches a change of aim. Two visible one-hit sprouts arrive in the middle
    // of the board, rather than spending the whole short fight drifting harmlessly from the ceiling.
    for (const xs of [[146, 92, 178], [274, 328, 242]]) {
      let target = null;
      for (const y of [224, 260, 194]) {
        for (const x of xs) {
          const clear = game.buds.every(p => {
            if (p.bloomed || p.hidden) return true;
            const pose = p.boss || p.bossPart ? positions(s, TELEGRAPH).get(p.id) : null;
            const px = pose ? pose.x : p.x, py = pose ? pose.y : p.y + game.descentSpeed * (p.fall || 1) * TELEGRAPH;
            return Math.hypot(px - x, py - y) >= p.r + radius + 12;
          });
          if (clear && targets.every(p => Math.hypot(p.x - x, p.y - y) > radius * 2 + 20)) { target = { x, y, r: radius, role: 'sprout' }; break; }
        }
        if (target) break;
      }
      if (target) targets.push(target);
    }
    return targets;
  }
  function sunnyVolley(game, targets) {
    const s = active(game); if (!targets.length || game.buds.some(p => p.sunnySprout && !p.bloomed)) return;
    const id = s.boss.id + '-sprouts-' + s.serial++;
    // A missed pair costs one life in total. Five seconds of travel plus the 1.3-second tell lets a
    // new player see them, change aim and land two plain shots; no paid tool or banking is needed.
    for (const [i, t] of targets.entries()) game.buds.push({ id: id + '-' + i, group: id, x: t.x, y: t.y,
      baseX: t.x, startY: t.y, r: t.r, type: 'gold', hp: 1, maxHp: 1, relay: false,
      fall: (game.dangerY - t.y - t.r) / (5 * Math.max(1, game.descentSpeed)), sway: 0,
      hitAt: -100, bloomAt: -100, bloomed: false, spawnAt: game.time, bossSummon: true,
      bossSource: s.boss.id, sunnySprout: true });
    s.summons++;
  }
  // A kit guardian's next move: its tier-0 list turns with `action` (so the first move is the familiar one), later tiers
  // with their own `cycle`.
  function kitMove(s, k) { const list = k.moves[s.tier] || k.moves[0]; return list[(s.tier ? s.cycle : s.action) % list.length]; }
  function schedule(game) {
    const s = active(game), b = s.boss, k = kitOf(s);
    if (k && s.shiftPending) {
      // The opening the player earned (a dizzy Sunny, an open gutter) is paused for the warning, not lost.
      if (s.modeUntil > s.age) s.modeUntil += STAGE_WARNING;
      if (s.kind === 'lotus' && s.gutterUntil > s.age) s.gutterUntil += STAGE_WARNING;
      return warning(game, 'stage', k.stageText[s.tier + 1], [{ x: b.x, y: b.y, r: b.r + 14, role: 'stage' }]);
    }
    const move = k ? kitMove(s, k) : null;
    const plan = k && k.plan && k.plan[move] ? k.plan[move](game, s, b) : legacyPlan(game, s, move);
    // A kit move with nothing to do this time (no room to land, nothing to carry) rests briefly and moves on.
    if (!plan) { s.next = s.age + 1.5; if (s.tier) s.cycle++; else s.action++; return; }
    warning(game, plan.move || move, plan.text != null ? plan.text : (k && k.text && k.text[plan.move || move]) || TEXT[s.kind], plan.targets || []);
  }
  function legacyPlan(game, s, forced) {
    const b = s.boss, kind = s.kind, side = s.action % 2 ? 320 : 100;
    let move = kind, targets = [], text = TEXT[kind];
    const place = landing(game, side);
    if (['puff', 'briar'].includes(kind)) { if (place) targets.push(place); }
    if (kind === 'sunny') {
      move = forced || (s.action % 2 ? 'nap' : 'sprouts');
      text = move === 'nap' ? 'Old Sunny is nodding off.' : 'Quick sprouts! Pop both.';
      if (move === 'sprouts') targets = sunnyTargets(game);
    }
    if (kind === 'puff') { const p = positions(s, TELEGRAPH).get(b.id); targets.push({ x: clamp(p.x + (s.action % 2 ? -48 : 48), 50, 370), y: p.y, r: 12, role: 'puff' }); }
    if (kind === 'root') { targets = [{ x: 128, y: 326, r: 32, role: 'wall' }, { x: 292, y: 326, r: 32, role: 'wall' }, { x: s.action % 2 ? 128 : 292, y: b.y, r: b.r, role: 'hole' }]; }
    if (kind === 'crystal') {
      targets = [0, 1, 2].map(n => ({ x: clamp(b.x + (n - 1) * 64, 44, 376), y: b.y, r: 22, role: 'heart' }));
      if (b.hp < b.maxHp / 2) for (const x of [88,210,332]) {
        if (game.buds.every(p => p.bloomed || p.hidden || Math.hypot(p.x - x,p.y - 70) > p.r + 40)) targets.push({ x,y:70,r:32,role:'shard' });
      }
    }
    if (kind === 'lotus') targets = [{ x: 210, y: 305, r: 50, role: 'swirl' }];
    if (kind === 'fossil') { targets = [{ x: b.x, y: b.y, r: b.r + 12, role: 'lock' },{ x:s.action%2?128:292,y:b.y,r:b.r,role:'station' }]; }
    if (kind === 'ember') { const destination=s.action%2?128:292; targets = [{ x:(b.x+destination)/2,y:b.y+44,r:b.r,role:'dive' },{ x:destination,y:b.y,r:b.r,role:'alcove' }];
    }
    if (kind === 'geode') {
      targets = s.parts.filter(p => p.bossPart === 'plate' && p.bloomed && p.regrowAt <= game.time + TELEGRAPH).map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'plate' }));
      if (!targets.length) text = 'The king is tossing gems.';
      if (place) targets.push(place);
    }
    if (kind === 'core') {
      if (b.hp <= b.maxHp * .3) { move = 'supernova'; text = 'Supernova! Clear the falling stars.'; if (place) targets.push(place); }
      else {
        move = ['satellites', 'swirl', 'roots', 'thorns'][s.action % 4];
        text = { satellites: 'The little stars are waking.', swirl: 'The lake swirl is returning.', roots: 'Root walls are returning.', thorns: 'The thorns are returning.' }[move];
        targets = move === 'satellites' ? s.parts.filter(p => p.bloomed || (s.phase >= 1 && !p.lit)).map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'satellite' })) : move === 'swirl' ? [{ x: 210, y: 300, r: 50, role: 'swirl' }] : move === 'roots' ? [{ x: 126, y: 322, r: 30, role: 'wall' }, { x: 294, y: 322, r: 30, role: 'wall' }] : place ? [place] : [];
      }
    }
    return { move, text, targets };
  }
  function walls(game, targets) {
    const s = active(game); game.bumpers = game.bumpers.filter(b => !b.bossWall);
    targets.filter(t => t.role === 'wall').forEach((t, i) => { game.bumpers.push({ id: s.boss.id + '-wall-' + i, kind: 'rock', bossWall: true,
      x: t.x, y: t.y, baseX: t.x, length: 64, angle: i ? -.65 : .65, expires: s.age + 4.5 }); });
  }
  function whirlpool(game) {
    const s = active(game); game.currents = game.currents.filter(c => !c.bossSwirl);
    for (let i = 0; i < 8; i++) {
      const a = i * TAU / 8;
      game.currents.push({ id: s.boss.id + '-swirl-' + i, bossSwirl: true, x: 210 + Math.cos(a) * 42, y: 305 + Math.sin(a) * 42,
          length: 48, width: 30, angle: a + Math.PI / 2, ux:Math.cos(a+Math.PI/2),uy:Math.sin(a+Math.PI/2),turn: 4, expires: s.age + 5 });
    }
    for (const lane of game.currents.filter(c => !c.bossSwirl)) { lane.angle += Math.PI;lane.ux=Math.cos(lane.angle);lane.uy=Math.sin(lane.angle); }
  }
  function revive(p, game) {
    // A revived guard must be the same object in both the encounter and collision lists. Drops keep
    // boss parts, but reconnect defensively if an earlier board cleanup removed/replaced one.
    const index = game.buds.findIndex(b => b.id === p.id);
    if (index < 0) game.buds.push(p); else if (game.buds[index] !== p) game.buds[index] = p;
    p.bloomed = false; p.popped = false; p.hp = p.maxHp; p.bloomAt = -100; p.hitAt = -100; p.spawnAt = game.time; p.regrowAt = null;
    if (p.bossPart === 'satellite') p.lit = true;
  }
  function activate(game) {
    const s = active(game), b = s.boss, w = s.warning, k = kitOf(s); s.warning = null; b.bossWarning = game.bossWarning = null; s.action++;
    if (w.move === 'stage') return stage(game, s, k, w);
    applyFlowerEffects(game,s,w);
    if (k && s.tier) s.cycle++;
    // A kit move may name its own pause (in seconds, before the tier pace); otherwise the guardian's usual one.
    const own = k && k.act && k.act[w.move], pause = own ? own(game, s, w) : legacyAct(game, s, w);
    s.next = s.age + (Number.isFinite(pause) ? pause : s.kind === 'core' && s.phase === 2 ? 4 : s.kind==='core' && s.phase===1 ? 4.5 : s.kind === 'sunny' && w.move==='sprouts' ? 2.5 : s.kind === 'sunny' ? 10 : Math.max(5, 9 - Object.keys(HEALTH).indexOf(s.kind) * .25)) * (k ? TIER_PACE[s.tier] : 1);
    if (s.kind === 'sunny' && w.move === 'sprouts') s.next = Math.max(s.next, s.modeUntil + .8);
    // A mood change waiting behind this move comes next.
    if (s.shiftPending) s.next = Math.min(s.next, s.age);
    // A move that gave up (w.quiet: its spot was taken, or nothing was left to work with) rests without a start cue.
    if (!w.quiet) game.event('bossAbility', { kind: s.kind, move: w.move, act: 'start', name: b.name, x: b.x, y: b.y, targets: w.targets });
  }
  // Phase Bloom: the guardian changes mood, pauses a beat, and its next tier of moves begins. Whatever it was doing (a dizzy
  // Sunny, an open gutter, a burrowed Rootknot) carries on; that opening was paused while the change was announced.
  function stage(game, s, k, w) {
    const b = s.boss;
    s.tier++; s.cycle = 0; s.shiftPending = false; s.next = s.age + 1;
    game.event('bossStage', { kind: s.kind, stage: s.tier, mood: k.moods[s.tier], name: b.name, x: b.x, y: b.y });
    if (k.stage) k.stage(game, s);
  }
  function legacyAct(game, s, w) {
    const b = s.boss;
    if (s.kind === 'sunny') {
      if (w.move === 'nap') { s.mode = 'sleeping'; s.vulnerable = false; const bubble = s.parts.find(p => p.bossPart === 'bubble'); revive(bubble, game); }
      else { sunnyVolley(game, w.targets.filter(t=>t.role==='sprout')); }
    }
    if (s.kind === 'root') { walls(game, w.targets); s.mode = 'burrow'; b.hidden = true; b.visible = false; s.vulnerable = false; s.modeUntil = s.age + 1.5; s.station = w.targets.find(t => t.role === 'hole').x; }
    if (s.kind === 'puff') {
      s.mode = 'bonnet'; s.modeUntil = s.age + 3;
      const t = w.targets.find(t=>t.role==='summon'); if (t) { const babies = cluster(game, t, { cup: true }); if (babies.length) babies[0].puff = true; }
      // A nearby puffcap is an explicit opportunity to score two damage, never a hidden weakspot.
      if (!game.buds.some(p => p.puff && !p.bloomed && Math.hypot(p.x - b.x, p.y - b.y) < 70)) {
        const target = w.targets.find(t => t.role === 'puff'), x = target && target.x, y = target && target.y;
        if (target && game.buds.every(p => p.bloomed || Math.hypot(p.x - x, p.y - y) > p.r + 14)) game.buds.push({ id: b.id + '-puff-' + s.serial++, group: b.id + '-puff',
          x, y, baseX: x, startY: y, r: 12, hp: 1, maxHp: 1, type: 'lilac', puff: true, relay: false, fall: .8, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, bossSummon: true });
      }
    }
    if (s.kind === 'crystal') {
      s.mode = 'split'; s.parts.filter(p => p.bossPart === 'heart').forEach((p, i) => { p.fromSlot = p.slot; p.slot = (i + s.action) % 3; p.shuffleAt = s.age; p.real = i === 1; if (p.bloomed) revive(p, game); });
      if (b.hp < b.maxHp / 2) for (const t of w.targets.filter(t=>t.role==='shard')) { const shards=cluster(game,t,{hp:2,fast:true}); shards.forEach(p=>{p.bossShard=true;p.gem=true;p.relay=false;}); }
    }
    if (s.kind === 'lotus') { whirlpool(game); }
    if (s.kind === 'fossil') { s.lockAngle += Math.PI * .6;s.shellBaseSpin=-s.shellBaseSpin;b.shellSpin=s.shellBaseSpin;s.lockStage = 0; s.mode = 'jet'; s.jetAt=s.age;s.jetFrom=b.x;s.jetTo=w.targets.find(t=>t.role==='station').x;s.modeUntil=s.age+.9; }
    if (s.kind === 'ember') { s.mode = 'dive'; s.vulnerable = true; s.modeUntil = s.age + 2.4; s.diveAt = s.age;s.diveFrom=b.x;s.diveTo=w.targets.find(t=>t.role==='alcove').x;
      for (const t of w.targets.filter(t=>t.role==='flame')) { const p=game.buds.find(p=>p.id===t.id);if(p&&!p.bloomed) p.bossFlameUntil=s.age+3; } }
    if (s.kind === 'geode') { for (const p of s.parts.filter(p => p.bossPart === 'plate' && p.bloomed && p.regrowAt <= game.time)) revive(p, game); const t = w.targets.find(t => t.role === 'summon'); const gems = cluster(game, t); gems.forEach(p => { p.gem = true; p.relay = false; }); }
    if (s.kind === 'briar') {
      const made = cluster(game, w.targets.find(t=>t.role==='summon'), { briar: true }); if (made.length) s.patches.push({ group: made[0].group, healAt: s.age + 4, cut: false });
      s.mode = s.action % 2 ? 'sealed' : 'skirt'; s.modeUntil = s.age + 2.4;
    }
    if (s.kind === 'core') {
      if (w.move === 'satellites') for (const p of s.parts) { if(p.bloomed) revive(p,game); if(s.phase>=1) p.lit=true; }
      if (w.move === 'swirl') whirlpool(game);
      if (w.move === 'roots') walls(game, w.targets);
      if (w.move === 'thorns') cluster(game, w.targets.find(t=>t.role==='summon'), { briar: true });
      if (w.move === 'supernova') { s.mode = 'supernova'; s.vulnerable = true; s.phase = 2; for (const p of s.parts) { p.bloomed = true; p.lit = false; } cluster(game, w.targets.find(t=>t.role==='summon'), { hp: 2, fast: true }); }
    }
  }
  function endMode(game, s) {
    const b = s.boss;
    if (s.kind === 'sunny') { s.mode = 'cross'; s.vulnerable = true; }
    if (s.kind === 'root') {
      s.baseX = s.station - offset(s.kind, s.moveAge).x;
      b.x = s.station; b.hidden = false; b.visible = true; s.mode = 'emerging'; s.vulnerable = true;
    }
    if (s.kind === 'puff') s.mode = 'open';
    if (s.kind === 'crystal' && s.mode === 'stunned') s.mode = 'split';
    if (s.kind === 'fossil' && s.jetAt!=null) { s.baseX=s.jetTo-offset(s.kind,s.moveAge).x;b.x=s.jetTo;s.jetAt=null;s.mode=s.lockStage?'lock-plates':'lock-mouth'; }
    if (s.kind === 'ember') { s.baseX=s.diveTo-offset(s.kind,s.moveAge).x;b.x=s.diveTo;s.mode = 'flame'; s.vulnerable = false; }
    if (s.kind === 'briar') s.mode = 'skirt';
    s.modeUntil = 0;
  }
  function step(game, dt) {
    const s = active(game); if (!s) return;
    const b = s.boss; s.age += dt; s.fall = Number.isFinite(b.bossFall) ? b.bossFall : 4;
    s.lull = game.lullaby > 0 ? game.lullaby : 0; if (!s.lull) s.kitAge += dt;
    if (s.age >= s.stunUntil) { s.moveAge += dt; if (!(game.lullaby > 0)) s.drift += s.fall * dt; }
    const map = positions(s, 0), k = kitOf(s);
    for (const p of [b, ...s.parts]) { const pos = map.get(p.id); p.x = pos.x; p.y = pos.y; }
    for (const p of s.carried) { const pos = map.get(p.id); if (pos) { p.x = pos.x; p.y = pos.y; } }
    if (s.warning) for (const t of s.warning.targets) if (t.id) { const pos=map.get(t.id)||game.buds.find(p=>p.id===t.id);if(pos) Object.assign(t,{x:pos.x,y:pos.y,r:pos.r}); }
    stepFlowerEffects(game,s,dt);
    b.bossPhase = 1 - b.hp / b.maxHp; b.bossEnraged = b.hp <= b.maxHp / 2;
    if (s.modeUntil && s.age >= s.modeUntil) endMode(game, s);
    // A credited seed stops at a mood threshold; anything that crosses it (a power, an uncredited strike) shifts here.
    if (s.tierAt && s.tier < 2 && b.hp <= s.tierAt[s.tier] && !b.bloomed) s.shiftPending = true;
    if (s.shiftPending && !s.warning && !(game.lullaby > 0)) s.next = Math.min(s.next, s.age);
    if (s.kind === 'lotus') { const lantern = s.parts.find(p => p.bossPart === 'lantern'); if (lantern.bloomed && s.age >= s.gutterUntil) { revive(lantern, game); s.mode = 'open'; } s.vulnerable = lantern.bloomed; }
    // Let a well-aimed opening meet Sunny's cross-sprout tell before the short introductory fight ends.
    if (s.kind === 'sunny' && s.action === 0 && s.mode !== 'sleeping' && b.hp <= b.maxHp / 2) s.next = Math.min(s.next, s.age + .25);
    if (s.kind === 'fossil') { s.lockAngle += s.lockSpin * dt; if (s.lockUntil && s.age > s.lockUntil) { s.lockStage = 0;s.lockUntil=0;b.shellSpin=s.shellBaseSpin;s.mode = 'lock-mouth'; } }
    if (s.kind === 'core' && s.phase !== 2) {
      const lit = s.parts.filter(p => !p.bloomed && p.lit).length; s.vulnerable = lit < 3; s.mode = s.vulnerable ? 'exposed' : 'domed';
      if(s.phase===0&&b.hp<=b.maxHp*.6){s.phase=1;s.action=0;s.next=Math.min(s.next,s.age+.25);}
    }
    if (s.kind === 'briar') for (const patch of s.patches) {
      const buds = game.buds.filter(p => p.group === patch.group);
      if (!buds.length || buds.every(p => p.bloomed)) { if (!patch.cut) game.event('bossVineCut', { group: patch.group, kind: s.kind }); patch.cut = true; buds.forEach(p => { p.healing = false; }); }
      if (!patch.cut && s.age >= patch.healAt) { b.hp = Math.min(b.maxHp, b.hp + 1); patch.healAt = s.age + 4; s.heals++; game.event('bossHeal', { kind: s.kind, hp: b.hp, group: patch.group }); }
    }
    game.bumpers = game.bumpers.filter(p => !p.bossWall || p.expires > s.age);
    game.currents = game.currents.filter(p => !p.bossSwirl || p.expires > s.age);
    // Kit pieces on the board (a snare, mirrors, moon gates) carry kitUntil on the kit clock, so a Lullaby holds them too.
    if (game.bumpers.some(p => p.kitUntil != null)) game.bumpers = game.bumpers.filter(p => p.kitUntil == null || p.kitUntil > s.kitAge);
    if (game.gates.length) game.gates = game.gates.filter(g => !g.bossMoon || (g.kitUntil == null ? g.expires > s.age : g.kitUntil > s.kitAge));
    const lull = game.lullaby > 0;
    // Kit timers and lob flights run on the kit clock, so a Lullaby holds them exactly as it holds a warning.
    if (!lull) {
      if (s.lobs.length) s.lobs = s.lobs.filter(l => s.kitAge < l.t0 + l.T);
      while (s.timers.length) {
        const due = s.timers.findIndex(t => s.kitAge >= t.at); if (due < 0) break;
        const [t] = s.timers.splice(due, 1); runTimer(game, s, k, t);
        if (!active(game)) return;
      }
    }
    if (k && k.step) { k.step(game, s, dt); if (!active(game)) return; }
    // Ignited clusters visibly hurry for three seconds; Lullaby freezes them with every other flower.
    for (const p of game.buds) if (p.bossFlameUntil > s.age && !p.bloomed && !(game.lullaby > 0)) p.y += game.descentSpeed * (p.fall || 1) * .25 * dt;
    if (game.lullaby > 0) { s.next += dt; if (s.warning) s.warning.until += dt; if(s.flowerWarning)s.flowerWarning.until+=dt; }
    else if (s.warning && game.time >= s.warning.until) activate(game);
    // A clicked mouth is never erased by her jet: only the jet (the legacy move) waits for the click to run out.
    else if (!s.warning && s.age >= s.next && !(s.kind==='fossil' && s.lockStage===1 && (!k || !s.shiftPending && kitMove(s, k)==='fossil'))) schedule(game);
  }
  // Shared kit pieces: a timed action, a drawn lob flight, a quiet close, a landing check and a carried flower let go.
  function after(s, seconds, act, data) { const t = { at: s.kitAge + seconds, act, data }; s.timers.push(t); return t; }
  function runTimer(game, s, k, t) {
    const own = k && k.timer && k.timer[t.act];
    if (own) own(game, s, t.data); else if (t.act === 'close') close(game, s, t.data);
  }
  function lob(s, look, x0, y0, x1, y1, T, extra) { const l = { look, x0, y0, x1, y1, t0: s.kitAge, T, ...extra }; s.lobs.push(l); return l; }
  function close(game, s, p) {
    if (!p || p.bloomed) return;
    p.bloomed = p.popped = p.closed = true; p.bloomAt = game.time; p.closedAt = s.kitAge;
    game.buds = game.buds.filter(b => b !== p); s.parts = s.parts.filter(b => b !== p);
  }
  function clearSpot(game, x, y, r, skip) {
    return game.buds.every(b => b === skip || b.bloomed || b.hidden || b.ghost || Math.hypot(b.x - x, b.y - y) >= b.r + r + 6);
  }
  function release(game, p, fling) {
    p.x = p.baseX = clamp(p.x, 22 + p.r, 398 - p.r);
    if (fling) p.y = Math.min(p.y, game.dangerY - 70);
    p.carried = null; const s = game.bossState; if (s) s.carried = s.carried.filter(b => b !== p);
  }
  function shellOpen(angle, hit) { return hit.nx * Math.cos(angle) + hit.ny * Math.sin(angle) >= Math.cos(QUEEN_GAP); }
  function burns(game, bud, seed) {
    const s=active(game),yes=Boolean(s && s.kind==='ember' && bud===s.boss && s.mode==='flame' && !(seed.gateHops>0) && !['beeline','sunburst'].includes(seed.power));
    const k=yes?kitOf(s):null; if(k && k.burned) k.burned(game,s,seed); return yes; // Cinder Catch: a kit sees each burned seed (Ember kit)
  }
  function canHit(game, bud, hit = {}, seed = {}) {
    const s = active(game); if (!s || !(bud.boss || bud.bossPart)) return true;
    if (bud.hidden || bud.bloomed) return false;
    if (seed.power === 'beeline' || seed.power === 'sunburst') return true;
    // While a guardian's mood change is pending or announced, seeds glance off it (powers still land); its attackers
    // (a portal, a pad) can still be shot.
    if (held(s, bud)) return false;
    const k = kitOf(s), own = k && k.canHit ? k.canHit(game, s, bud, hit, seed) : undefined;
    if (own !== undefined) return own;
    if (bud.bossPart) return bud.bossPart !== 'heart' || bud.real;
    switch (s.kind) {
      case 'sunny': return s.mode !== 'sleeping';
      case 'root': return s.mode !== 'burrow';
      case 'puff': return s.mode !== 'bonnet' || hit.ny < .25;
      case 'crystal': return false;
      case 'lotus': return s.mode === 'gutter' || hit.ny < .25;
      case 'fossil': {
        const mouth = shellOpen(bud.shellAngle + bud.shellSpin * (hit.time || 0), hit);
        return mouth && (s.lockStage === 0 || shellOpen(s.lockAngle + s.lockSpin * (hit.time || 0), hit));
      }
      case 'ember': return s.mode === 'dive' || (seed.gateHops || hit.gateHops || 0) > 0;
      case 'geode': {
        const angle = Math.atan2(hit.ny || 0, hit.nx || 0), slot = ((Math.round((angle - (s.age + (hit.time || 0)) * .18) / (Math.PI / 2)) % 4) + 4) % 4;
        const plate = s.parts.find(p => p.bossPart === 'plate' && p.slot === slot); return !plate || plate.bloomed;
      }
      case 'briar': return s.mode !== 'sealed' && (hit.ny < .45 || s.patches.every(p => p.cut));
      case 'core': return s.vulnerable;
      default: return true;
    }
  }
  // The one place a kit guardian's damage is held or clamped, so no return path can skip it. A credited seed or chain
  // cannot carry it past a mood threshold: the hit that reaches it stops there, and until the new mood is announced,
  // credited hits on its body, real heart or lantern are turned away before they do anything. Powers and uncredited
  // strikes are never held.
  function resolve(game, bud, chain) {
    const s = active(game); if (!s || !(bud.boss || bud.bossPart)) return baseResolve(game, bud, chain);
    const seed = game.striker || {}, power = Boolean((game.powerBoss && game.powerBoss.boss === bud) || game.powerPart || seed.power);
    const k = kitOf(s), credited = Boolean(Foes && Foes.credited(game, chain));
    if (k && k.before) k.before(game, s, bud, chain);
    if (!power && credited && held(s, bud)) {
      if (!chain) { s.guards++; game.event('bossGuard', { kind: s.kind, bud, mode: 'stage' }); }
      return { blocked: true };
    }
    let result = baseResolve(game, bud, chain);
    if (result.blocked) return result;
    if (k && k.damage) result = k.damage(game, s, bud, chain, result) || result;
    if (!power && credited && s.tierAt && s.tier < 2 && result.target === s.boss) {
      const th = s.tierAt[s.tier], hp = s.boss.hp, damage = Math.min(result.damage || 1, hp - th);
      if (damage !== (result.damage || 1)) result = { ...result, damage };
      if (hp - damage <= th) { s.shiftPending = true; if (!s.warning) s.next = Math.min(s.next, s.age); }
    }
    return result;
  }
  function baseResolve(game, bud, chain) {
    const s = active(game); if (!s || !(bud.boss || bud.bossPart)) return { target: bud, damage: 1 };
    if (game.powerBoss && game.powerBoss.boss===bud) return {target:bud,damage:1};
    // Uncredited strike() is also used by authored scripts and event-boundary QA fixtures.
    // Actual seed impacts carry striker; their armor, weakspots and critical hits use the rules below.
    if (bud.boss && !chain && !game.striker) return { target: bud, damage: 1 };
    const seed = game.striker || {}, hit = seed.bossContact || { nx: Math.cos(bud.impactAngle || 0), ny: Math.sin(bud.impactAngle || 0) };
    if (chain && game.due && game.due.via === 'puff' && bud.boss && s.kind==='puff') return { target: bud, damage: 2 };
    const k = kitOf(s), own = k && k.resolve ? k.resolve(game, s, bud, chain, seed, hit) : null;
    if (own) return own;
    if (chain && game.due && game.due.by != null && !['sun','boss'].includes(game.due.via) && !canHit(game, bud, hit, seed)) return { blocked: true };
    if (!chain && !canHit(game, bud, hit, seed)) { s.guards++; game.event('bossGuard', { kind: s.kind, bud, mode: s.mode }); return { blocked: true }; }
    if (bud.bossPart === 'heart') { s.stunUntil = s.age + .8; s.modeUntil = s.stunUntil; s.mode = 'stunned'; return game.powerPart ? {blocked:true} : { target: s.boss, damage: 1 }; }
    if (bud.bossPart === 'lantern') { s.gutterUntil = s.age + 5; s.mode = 'gutter'; bud.bloomed = true; bud.bloomAt = game.time;
      if(game.powerPart)return {blocked:true};
      s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: 3 }); return { target: s.boss, damage: 3 }; }
    if (bud.boss && seed.power) return {target:bud,damage:1}; // Bee Line/Sunburst keep their stated three/four-ring effect
    if (bud.boss && s.kind === 'fossil' && s.lockStage === 0 && !chain && !seed.power) {
      // The mouth stays clicked for a full outer-ring revolution plus a reaction margin. A station jet
      // cannot erase that earned click while the player is waiting for the second opening.
      s.lockStage = 1;s.lockUntil = s.age + TAU/s.lockSpin + 1.2;s.mode = 'lock-plates';bud.shellAngle=Math.atan2(hit.ny,hit.nx);bud.shellSpin=0;
      // A click cancels only her jet's warning (a kit's pearl, petrify, hatch or stage warning stays up).
      if(s.warning && s.warning.move==='fossil'){s.warning=null;s.flowerWarning=null;game.bossWarning=null;bud.bossWarning=null;}
      game.event('bossLock', { kind: s.kind, stage: 1 }); return { blocked: true, feed: true };
    }
    let damage = 1;
    if (bud.boss && s.kind === 'sunny' && s.mode === 'dizzy') damage = 2;
    if (bud.boss && s.kind === 'fossil' && s.lockStage === 1) damage = 2;
    if (bud.boss && s.kind === 'ember' && (seed.gateHops || 0) > 0) damage = 3;
    if (bud.boss && s.kind === 'ember' && s.mode === 'dive') damage = 2;
    if (bud.boss && s.kind === 'geode') damage = 2; // the exposed amethyst rewards the shot through a broken plate
    if (bud.boss && s.kind === 'core' && s.phase === 2) damage = 2;
    if (damage > 1) { s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage }); }
    s.hits++; return { target: bud, damage };
  }
  function bloomed(game, bud) {
    const s = game.bossState; if (!s) return;
    if(bud.bossFlowerEffect?.kind==='briar' && game.briarTimers?.has(bud.group)){
      // A temporary thorn spell must have a real regrowth opportunity before its safe-line cutoff.
      // Its two-second visible clock is local to this converted patch, never the authored briars.
      const at=Math.min(game.briarTimers.get(bud.group),game.time+2);
      game.briarTimers.set(bud.group,at);
      for(const p of game.buds.filter(p=>p.group===bud.group)){p.regrowAt=at;p.regrowSpan=2;}
    }
    if (bud.boss) { game.bossDefeated = true; cleanup(game); return; }
    const k = kitOf(s); if (k && k.bloomed && k.bloomed(game, s, bud)) return;
    if (bud.bossPart === 'bubble') {
      s.mode = 'dizzy'; s.vulnerable = true; s.modeUntil = s.age + 6;
      s.next = s.action === 0 ? Math.min(s.next, s.age + 1) : s.age + 8;
      game.event('bossPhase', { kind: s.kind, mode: s.mode });
    }
    if (bud.bossPart === 'plate') bud.regrowAt = game.time + 8;
    if (bud.bossPart === 'satellite') bud.lit = false;
  }
  function breach(game) {
    const s=active(game);if(!s)return;
    clearFlowerEffects(game,s);
    s.drift=0;s.baseY=s.boss.startY;s.lostLives++;
    // Reconnect the whole visible encounter immediately, before this tick's seed collisions.
    const map=positions(s,0);for(const p of [s.boss,...s.parts]){const at=map.get(p.id);p.x=at.x;p.y=at.y;}
  }
  function cleanup(game) {
    const s = game.bossState; if (!s) return;
    clearFlowerEffects(game,s);
    s.warning = null; game.bossWarning = null; s.boss.bossWarning = null;
    game.bumpers = game.bumpers.filter(p => !p.bossWall); game.currents = game.currents.filter(p => !p.bossSwirl);
    for(const p of game.buds) p.bossFlameUntil=0;
    const k = kitOf(s); if (k && k.cleanup) k.cleanup(game, s);
    if (game.gates.length) game.gates = game.gates.filter(g => !g.bossMoon);
    for (const p of [...s.carried]) release(game, p, false);
    s.carried = []; s.timers = []; s.lobs = []; s.ink = null; s.tide = null; s.hue = null;
    game.dangerY = 448; game.aimNapUntil = 0;
    if (s.kind === 'crystal' && s.boss.bloomed) {
      const heart = s.parts.find(p => p.real); if (heart) { s.boss.x = heart.x; s.boss.y = heart.y; }
      s.boss.hidden = false; s.boss.visible = true;
    }
    s.parts.forEach(p => { p.hidden = false; if (s.boss.bloomed) { p.bloomed = true; p.bloomAt = game.time; } });
  }
  function targets(game) {
    const s = active(game); if (!s) return [];
    const result = [];
    for (const p of s.parts.filter(p => !p.bloomed && !p.hidden && p.visible)) {
      if (p.bossPart === 'heart' && !p.real || p.inert || p.decoy || p.closed) continue;
      const priority = p.bossPart === 'bubble' ? 95 : p.bossPart === 'lantern' ? 65 : p.bossPart === 'satellite' && s.mode === 'domed' ? 85 : p.bossPart === 'plate' ? 25 : 45;
      result.push({ bud: p, priority, reason: p.bossPart });
    }
    if (!s.boss.hidden) result.push({ bud: s.boss, priority: s.vulnerable ? 45 : 0, reason: s.mode });
    if (s.kind === 'puff') for (const p of game.buds.filter(p => p.puff && !p.bloomed && !p.bossPart && Math.hypot(p.x - s.boss.x, p.y - s.boss.y) < 74)) result.push({ bud: p, priority: 75, reason: 'puff' });
    if (s.kind === 'briar') for (const p of game.buds.filter(p => p.healing && !p.bloomed)) result.push({ bud: p, priority: 60, reason: 'healing-vine' });
    const k = kitOf(s); if (k && k.targets) k.targets(game, s, result);
    return result;
  }
  // ── Guardian kits ──
  // kit(kind, { hp, moods: [3], stageText: [null, t1, t2], text: {move}, moves: [tier0[], tier1[], tier2[]],
  //   plan: {move(game, s, b) -> {move?, text?, targets} | null}, act: {move(game, s, w) -> pause seconds?},
  //   timer: {act(game, s, data)}, pose(s, p, bx, by, future) -> {x, y} | null, step(game, s, dt), init(game, s),
  //   stage(game, s), canHit(game, s, bud, hit, seed) -> bool | undefined, before(game, s, bud, chain) (runs before the hold),
  //   resolve(game, s, bud, chain, seed, hit) -> result | null (inside the raw resolve, after the power and puff-chain lines),
  //   damage(game, s, bud, chain, result) -> result, bloomed(game, s, bud) -> true when handled, targets(game, s, list), cleanup(game, s) })
  // A move without a plan or act runs the guardian's original code. Shared helpers: part, after, lob, close, clearSpot,
  // release, positions, sunnyTargets, sunnyVolley, cluster, legacyPlan, legacyAct, open, Foes. Times are on the kit clock
  // s.kitAge (stopped by a Lullaby); a kit bumper or moon gate with kitUntil (and expires: Infinity) leaves at that time.

  // ── Old Sunny (Level 1, `sunny`) ──
  // The first guardian, so every attack is slow, shown and answerable with one plain seed. Sleepy (tier 0) plays his
  // original pair: a sprout volley (the art draws it dropping out of little sun portals) and a nap in his bubble. Cranky
  // (tier 1) yawns real portals open: each drops a sprout at once and spits a second one 1.6 s later unless it is shot
  // shut first ("Shut!", +1 sun), and closes by itself at 3 s. His nap bubble now takes two hits. Wide awake (tier 2)
  // adds a snooze Z that drifts down to the launcher: popping it makes him dizzy for 3 s (double damage); if it gets
  // there, the aim guide naps for 2.5 s (the seed pod is never touched). Portals and the Z are one-hit parts; all their
  // timing and motion is on the kit clock, so a Lullaby holds them.
  const SUNNY = { portalUp: 34, portalR: 16, spitAt: 1.6, closeAt: 3, sproutR: 14, zR: 13, zSpeed: 60, zSway: 30, zLand: { x: 210, y: 430 }, zSide: 30, zDrop: 22, nap: 2.5, dizzy: 3 };
  // Where the snooze Z is u of the way along its lazy path: a straight drift to the launcher with two slow side sways.
  function sunnyZ(p, clock) {
    const dx = p.to.x - p.from.x, dy = p.to.y - p.from.y, u = clamp((clock - p.born) * SUNNY.zSpeed / p.len, 0, 1);
    const w = -(p.side || 1) * SUNNY.zSway * Math.sin(4 * Math.PI * u);
    return { x: p.from.x + dx * u - dy / p.len * w, y: p.from.y + dy * u + dx / p.len * w, u };
  }
  // A spot clear of every open piece, now and (ahead) once a tell has run: flowers fall and the guardian drifts.
  function sunnyClear(game, s, x, y, r, pad, ahead, skip) {
    const later = ahead ? positions(s, TELEGRAPH) : null;
    return game.buds.every(p => {
      if (p === skip || !open(p) || p.hidden) return true;
      if (Math.hypot(p.x - x, p.y - y) < p.r + r + pad) return false;
      if (!later) return true;
      const pose = p.boss || p.bossPart ? later.get(p.id) : null;
      return Math.hypot((pose ? pose.x : p.x) - x, (pose ? pose.y : p.y + game.descentSpeed * (p.fall || 1) * TELEGRAPH) - y) >= p.r + r + pad;
    });
  }
  // One sprout dropped from a portal's mouth, with the volley's fall (five seconds to the line) and markings.
  function sunnySprout(game, s, id, group, x, y) {
    const r = SUNNY.sproutR, sprout = { id, group, x, y, baseX: x, startY: y, r, type: 'gold', hp: 1, maxHp: 1, relay: false,
      fall: (game.dangerY - y - r) / (5 * Math.max(1, game.descentSpeed)), sway: 0, hitAt: -100, bloomAt: -100, bloomed: false,
      spawnAt: game.time, bossSummon: true, bossSource: s.boss.id, sunnySprout: true };
    game.buds.push(sprout); return sprout;
  }
  kit('sunny', {
    hp: 40,
    moods: ['Sleepy', 'Cranky', 'Wide awake'],
    stageText: [null, 'Old Sunny is cranky now!', 'Old Sunny is wide awake!'],
    text: { yawn: 'Big yawn! Shut the sun portals.', snooze: 'A snooze Z! Pop it before it lands.' },
    // Each new mood opens with its new move (stage() starts every mood's list from the top).
    moves: [['sprouts', 'nap'], ['yawn', 'nap'], ['snooze', 'yawn', 'nap']],
    init(game, s) { s.portals = []; },
    plan: {
      // The volley's two sprout spots, each with a sun portal just above it (dropped where a piece is in the way).
      yawn(game, s) {
        const sprouts = sunnyTargets(game); if (!sprouts.length) return null;
        const portals = sprouts.map(t => ({ x: t.x, y: t.y - SUNNY.portalUp, r: SUNNY.portalR, role: 'portal' }))
          .filter(m => sunnyClear(game, s, m.x, m.y, 0, 20, true));
        // The volley holds while earlier sprouts (a volley's or a spit's) still fall, so the tell shows only what will drop.
        if (game.buds.some(p => p.sunnySprout && !p.bloomed)) return portals.length ? { targets: portals } : null;
        return { targets: [...sprouts, ...portals] };
      },
      // The Z leaves from beside his face (never over his nap bubble) and lands just above the launcher.
      snooze(game, s, b) {
        if (s.parts.some(p => p.bossPart === 'z' && !p.bloomed)) return null;
        const at = positions(s, TELEGRAPH).get(b.id), side = at.x > 210 ? -1 : 1;
        return { targets: [{ x: at.x + side * SUNNY.zSide, y: at.y + SUNNY.zDrop, r: 16, role: 'z', side }, { x: SUNNY.zLand.x, y: SUNNY.zLand.y, r: 20, role: 'zland' }] };
      }
    },
    act: {
      yawn(game, s, w) {
        // Portals open first, so the volley's own sprouts never count as something in their way.
        // The plan already looked ahead to this moment, so only what stands there now can stop a portal; the start ring
        // (sent after this, from the same warning) then marks only the portals that open.
        const marks = w.targets.filter(t => t.role === 'portal' && sunnyClear(game, s, t.x, t.y, 0, 20, false));
        w.targets = w.targets.filter(t => t.role !== 'portal' || marks.includes(t));
        sunnyVolley(game, w.targets.filter(t => t.role === 'sprout'));
        const portals = marks.map(t => part(game, 'portal', t.x, t.y, SUNNY.portalR, 1, { born: s.kitAge, sunBonus: 1 }));
        if (portals.length) { s.portals.push(...portals); after(s, SUNNY.spitAt, 'spit', portals); for (const p of portals) after(s, SUNNY.closeAt, 'close', p); }
        // Like the volley, a yawn never cuts short a dizzy window the player earned: the next move waits for it.
        return Math.max(2.5, (s.modeUntil + .8 - s.age) / TIER_PACE[s.tier]);
      },
      // The Z leaves from the spot its tell marked (a Lullaby may have moved him since) and first sways away from him.
      snooze(game, s, w) {
        const t = w.targets.find(t => t.role === 'z'), from = { x: t.x, y: t.y }, to = { ...SUNNY.zLand };
        part(game, 'z', from.x, from.y, SUNNY.zR, 1, { born: s.kitAge, from, to, side: t.side || 1, len: Math.hypot(to.x - from.x, to.y - from.y) });
      },
      // From Cranky on, his nap bubble takes two hits.
      nap(game, s, w) { const bubble = s.parts.find(p => p.bossPart === 'bubble'); if (bubble && s.tier) bubble.maxHp = 2; return legacyAct(game, s, w); }
    },
    timer: {
      // Each portal still open spits its second sprout; a pair spat together is one life, like the volley.
      spit(game, s, portals) {
        const live = portals.filter(p => !p.bloomed && !p.closed); if (!live.length) return;
        const group = `${s.boss.id}-spit-${s.serial++}`;
        let spat = 0;
        live.forEach((p, i) => {
          // A piece sitting right under its mouth stops that portal spitting.
          const x = p.x, y = p.y + SUNNY.portalUp; if (!sunnyClear(game, s, x, y, SUNNY.sproutR, 0, false, p)) return;
          sunnySprout(game, s, `${group}-${i}`, group, x, y); p.spitAt = s.kitAge; spat++;
          game.event('bossAbility', { kind: s.kind, move: 'yawn', act: 'spit', x: p.x, y: p.y });
        });
        if (spat) s.summons++;
      }
    },
    pose(s, p, bx, by, clock) { return p.bossPart === 'z' ? sunnyZ(p, clock) : null; },
    step(game, s) {
      // A Z that reaches the launcher closes and naps the aim guide (presentation only; the pod is never touched).
      for (const p of s.parts) if (p.bossPart === 'z' && !p.bloomed && sunnyZ(p, s.kitAge).u >= 1) {
        close(game, s, p); game.aimNapUntil = game.time + SUNNY.nap;
        game.event('bossAbility', { kind: s.kind, move: 'snooze', act: 'nap', x: p.x, y: p.y });
      }
      // Shut portals leave the board once their bloom has played; the art keeps a closing portal for half a second.
      if (s.parts.some(p => p.bossPart === 'portal' && p.bloomed && game.time - p.bloomAt > 1)) {
        const gone = new Set(s.parts.filter(p => p.bossPart === 'portal' && p.bloomed && game.time - p.bloomAt > 1));
        s.parts = s.parts.filter(p => !gone.has(p)); game.buds = game.buds.filter(p => !gone.has(p));
      }
      if (s.portals.length) s.portals = s.portals.filter(p => !(p.closed || p.bloomed) || s.kitAge - (p.closed ? p.closedAt : p.shutAt) < .6);
    },
    bloomed(game, s, bud) {
      if (bud.bossPart === 'portal') {
        // Shut: its spit is off (the timer skips a bloomed portal), and a credited shut pays one more sun (sunBonus).
        bud.shutAt = s.kitAge;
        game.event('bossAbility', { kind: s.kind, move: 'yawn', act: 'shut', x: bud.x, y: bud.y });
        return true;
      }
      if (bud.bossPart === 'z') {
        // Popped: the jolt wakes him (his nap bubble goes too) and leaves him dizzy, so seeds land double.
        s.mode = 'dizzy'; s.vulnerable = true; s.modeUntil = Math.max(s.modeUntil, s.age + SUNNY.dizzy);
        const bubble = s.parts.find(p => p.bossPart === 'bubble'), woke = Boolean(bubble && !bubble.bloomed);
        if (woke) { bubble.bloomed = bubble.popped = true; bubble.bloomAt = game.time; }
        game.event('bossPhase', { kind: s.kind, mode: s.mode });
        game.event('bossAbility', { kind: s.kind, move: 'snooze', act: 'zpop', x: bud.x, y: bud.y, bubble: woke ? { x: bubble.x, y: bubble.y } : null });
        return true;
      }
      return false;
    },
    // The bot: a portal about to spit outranks the sprouts' escorts, the Z more so; the bubble (95) still comes first.
    targets(game, s, list) {
      const spitting = new Set(); for (const t of s.timers) if (t.act === 'spit') for (const p of t.data) spitting.add(p);
      for (const t of list) {
        if (t.bud.bossPart === 'portal' && spitting.has(t.bud)) t.priority = 70;
        if (t.bud.bossPart === 'z') t.priority = 80;
      }
    },
    cleanup(game, s) { s.portals = []; }
  });

  // ── Rootknot (Level 2, `root`) ──
  // A grumpy old root who fights from under the soil, out of three holes on his row (x 128, 210 and 292). Grumpy, he
  // burrows behind two root walls as he always has, and every other move he also lobs a live Rolypoly out of an empty
  // hole: bump it up into him and it bowls him over for three. Tangled, he lobs two, and grabs a clump of falling flowers
  // into a Root Carousel: a knot of roots that spins them round a 30 px ring while the whole ring keeps sinking like a
  // summoned cluster. Snap the knot (two hits) and every flower it carries blooms for you in a cascade; leave it, and when
  // its spin ends (or the ring nears the line) it flings them outward, falling faster for two seconds. Furious, he adds
  // the Root Snare: a thorny root across one side of the launcher's fan for four seconds, on the side with more to aim at.
  // Every motion is closed form on the kit clock (a Lullaby stops it all), so the carousel, its fling and the lobs are
  // exactly where the bot's forecast (positions) says they will be.
  const ROOT = { holes: [128, 210, 292], land: [100, 70], lobT: .6, lobH: 48, stagger: .18, tossCap: 4, ring: 30, gather: .25,
    spin: 1.6, spinFor: [3.5, 3.5, 7], sink: .85, out: 40, throwT: .3, hurry: 1.3, hurryFor: 2, knotHp: 2, knotR: 10,
    snare: { x: [145.3, 274.7], y: 405.65, length: 82, angle: .6109, life: 4, wither: .3 } };
  const rootSmooth = p => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
  // The soil line of his row, where the holes are (the art draws them there too).
  const rootRow = b => b.y + b.r * .7;
  // The hole he comes up from: 292, 128, 210 in turn (the first move's is still 292).
  const rootStation = s => ROOT.holes[[2, 0, 1][s.action % 3]];
  // Room for a piece of radius r at (x, y): inside the board above the safe line, clear of every open bud (as clearSpot)
  // and clear of every rock and wall, including the walls this move is about to raise.
  function rootRoom(game, x, y, r, walls = []) {
    if (x - r < 23 || x + r > 397 || y - r < 30 || y + r > game.dangerY - 100 || !clearSpot(game, x, y, r)) return false;
    for (const w of [...game.bumpers, ...walls]) {
      const ux = Math.cos(w.angle || 0), uy = Math.sin(w.angle || 0), half = (w.length || 0) / 2;
      const along = clamp((x - w.x) * ux + (y - w.y) * uy, -half, half);
      if (Math.hypot(x - w.x - ux * along, y - w.y - uy * along) < r + 12) return false;
    }
    return true;
  }
  // The burrow (walls and the station hole) plus up to `count` toss marks: the empty holes nearest the middle first (ties
  // go left), each landing 100 px below his row (clear of the move's words under him), else 70 px, else that hole stays
  // quiet.
  function rootBurrowPlan(game, s, b, move, count) {
    const plan = legacyPlan(game, s, 'root'), station = rootStation(s);
    for (const t of plan.targets) if (t.role === 'hole') t.x = station;
    plan.move = move;
    if (!count) return plan;
    const walls = plan.targets.filter(t => t.role === 'wall').map((t, i) => ({ x: t.x, y: t.y, length: 64, angle: i ? -.65 : .65 }));
    const alive = game.buds.filter(p => p.rootToss && !p.bloomed).length, want = Math.min(count, ROOT.tossCap - alive);
    const sources = ROOT.holes.filter(x => x !== station).sort((p, q) => Math.abs(p - 210) - Math.abs(q - 210) || p - q);
    let tosses = 0;
    for (const x of sources) {
      if (tosses >= want) break;
      const y = ROOT.land.map(dy => b.y + dy).find(y => rootRoom(game, x, y, 14, walls));
      if (y == null) continue;
      plan.targets.push({ x, y, r: 14, role: 'toss', fromX: x, move }); tosses++;
    }
    plan.text = tosses > 1 ? 'Rootknot is tossing rolypolies!' : tosses ? 'Rootknot is tossing a rolypoly!' : TEXT.root;
    return plan;
  }
  function rootBurrow(game, s, w) {
    // The walls replace the last ones; a snare still standing stays.
    const snares = game.bumpers.filter(p => p.bossSnare);
    legacyAct(game, s, w);
    for (const p of snares) if (!game.bumpers.includes(p)) game.bumpers.push(p);
    w.targets.filter(t => t.role === 'toss').forEach((t, i) => { if (i) after(s, ROOT.stagger * i, 'toss', t); else rootToss(game, s, t); });
  }
  // A rolypoly pops out of a hole on a drawn arc; it becomes a real piece only when it lands (lobs are pictures).
  function rootToss(game, s, t) {
    const y0 = rootRow(s.boss);
    lob(s, 'rolypoly', t.fromX, y0, t.x, t.y, ROOT.lobT, { h: ROOT.lobH, move: t.move });
    after(s, ROOT.lobT, 'land', t);
    game.event('bossAbility', { kind: s.kind, move: t.move, act: 'toss', x: t.fromX, y: y0 });
  }
  // The flowers a carousel would take: the biggest clump (centres within 46 px of one flower) of plain open flowers in
  // the middle band, at most the 4 nearest that flower; ties keep the earliest. Fewer than 2 is no carousel.
  function rootClump(game) {
    const list = game.buds.filter(p => plainFlower(p) && open(p) && p.y >= 140 && p.y <= 300 && p.x >= 63 && p.x <= 357);
    let best = null, anchor = null;
    for (const p of list) {
      const near = list.filter(q => Math.hypot(q.x - p.x, q.y - p.y) <= 46);
      if (!best || near.length > best.length) { best = near; anchor = p; }
    }
    if (!best || best.length < 2) return null;
    return best.slice().sort((p, q) => Math.hypot(p.x - anchor.x, p.y - anchor.y) - Math.hypot(q.x - anchor.x, q.y - anchor.y)).slice(0, 4);
  }
  const rootKnot = s => s.parts.find(p => p.bossPart === 'knot' && !p.bloomed && !p.closed) || null;
  const rootRiders = (s, knot) => s.carried.filter(p => p.carried && p.carried.knot === knot.id);
  // Where a carried flower is at kit time `clock`: it slides onto the ring in .25 s (evenly spaced), then turns at 1.6
  // rad/s round a centre sinking at .85 x the descent; at `until` it is thrown 40 px outward over .3 s.
  function rootRing(c, clock) {
    const u = Math.max(0, clock - c.t0), e = rootSmooth(u / ROOT.gather), rad = c.d0 + (ROOT.ring - c.d0) * e;
    const a = c.a0 + (c.aT - c.a0) * e + ROOT.spin * Math.max(0, u - ROOT.gather), cy = c.cy + c.sink * u;
    return { x: c.cx + rad * Math.cos(a), y: cy + rad * Math.sin(a), a };
  }
  function rootPose(s, p, bx, by, clock) {
    if (p.bossPart === 'knot') return { x: p.cx, y: p.cy + p.sink * clamp(clock - p.born, 0, p.until - p.born) };
    const c = p.carried; if (!c || c.knot == null) return null;
    const ring = rootRing(c, Math.min(clock, c.until));
    if (clock <= c.until) return ring;
    const e = rootSmooth((clock - c.until) / ROOT.throwT);
    return { x: clamp(ring.x + Math.cos(ring.a) * ROOT.out * e, 22 + p.r, 398 - p.r), y: clamp(ring.y + Math.sin(ring.a) * ROOT.out * e, 30 + p.r, c.floor) };
  }
  // Where his own seedlings come up when the board has no clump: the first ring spot (the middle, then the sides, then
  // higher and lower) well clear of where he will be as the tell ends, its three seedlings clear now and after the tell.
  const ROOT_SEEDLING_SPOTS = [[210, 210], [120, 200], [300, 200], [210, 150], [120, 260], [300, 260], [210, 270], [120, 140], [300, 140]];
  function rootSeedlingPlan(game, s) {
    const q = positions(s, TELEGRAPH).get(s.boss.id), r = 10;
    for (const [cx, cy] of ROOT_SEEDLING_SPOTS) {
      if (q && Math.hypot(cx - q.x, cy - q.y) < s.boss.r + ROOT.ring + r + 20) continue;
      const marks = [0, 1, 2].map(k => { const a = -Math.PI / 2 + TAU * k / 3; return { x: cx + ROOT.ring * Math.cos(a), y: cy + ROOT.ring * Math.sin(a), r, role: 'seedling' }; });
      if (marks.every(m => sunnyClear(game, s, m.x, m.y, r, 6, true))) return { targets: [{ x: cx, y: cy, r: 40, role: 'knot' }, ...marks] };
    }
    return null;
  }
  function rootCarousel(game, s, w) {
    const seedlings = w.targets.filter(t => t.role === 'seedling');
    if (seedlings.length) {
      // His own seedlings pop up on the ring where the tell showed them (a piece drifting onto a spot: a short rest).
      if (rootKnot(s) || !seedlings.every(t => clearSpot(game, t.x, t.y, t.r, s.boss))) { w.targets = []; w.quiet = true; return 1.5; }
      const knot = w.targets.find(t => t.role === 'knot'), group = `${s.boss.id}-seedling-${s.serial++}`;
      const made = seedlings.map((t, i) => ({ id: `${group}-${i}`, group, x: t.x, y: t.y, baseX: t.x, startY: t.y, r: t.r, type: s.boss.type, hp: 1, maxHp: 1,
        relay: false, fall: .85, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, spawnAt: game.time, bossSummon: true, bossSource: s.boss.id, rootSeedling: true }));
      game.buds.push(...made); s.summons++;
      w.targets = [knot, ...made.map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'carried' }))];
      game.event('bossAbility', { kind: s.kind, move: 'carousel', act: 'sprout', x: knot.x, y: knot.y, marks: made.map(p => ({ x: p.x, y: p.y })) });
    }
    const riders = w.targets.filter(t => t.role === 'carried').map(t => game.buds.find(p => p.id === t.id)).filter(p => p && plainFlower(p) && open(p));
    // Shot down to one flower during the warning (or another ring still turning): nothing to carry, a short rest.
    if (riders.length < 2 || rootKnot(s)) { w.targets = []; w.quiet = true; return 1.5; }
    const cx = riders.reduce((n, p) => n + p.x, 0) / riders.length, cy = riders.reduce((n, p) => n + p.y, 0) / riders.length;
    const sink = game.descentSpeed * ROOT.sink, floor = game.dangerY - 70;
    // It lets go when its spin ends, or as soon as the ring's bottom would pass 70 px above the line.
    const early = sink > 0 ? (floor - ROOT.ring - 12 - cy) / sink : Infinity, spin = Math.max(ROOT.gather, Math.min(ROOT.spinFor[s.tier], early));
    const knot = part(game, 'knot', cx, cy, ROOT.knotR, ROOT.knotHp, { born: s.kitAge, cx, cy, sink, until: s.kitAge + spin, creaks: 0 });
    riders.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
    const first = Math.atan2(riders[0].y - cy, riders[0].x - cx);
    riders.forEach((p, k) => {
      p.carried = { knot: knot.id, cx, cy, sink, floor, t0: s.kitAge, until: knot.until, a0: Math.atan2(p.y - cy, p.x - cx), aT: first + TAU * k / riders.length, d0: Math.hypot(p.x - cx, p.y - cy) };
      s.carried.push(p);
    });
  }
  // The knot lets go: its flowers fly outward on the pose above, then fall faster for a while.
  function rootFling(game, s, knot) {
    const riders = rootRiders(s, knot).filter(p => !p.bloomed);
    for (const p of riders) p.carried.until = Math.min(p.carried.until, s.kitAge);
    close(game, s, knot); knot.flungAt = s.kitAge;
    after(s, ROOT.throwT, 'release', riders.map(p => p.id));
    game.event('bossAbility', { kind: s.kind, move: 'carousel', act: 'fling', x: knot.x, y: knot.y, n: riders.length });
  }
  function rootSnarePlan(game) {
    // The side of the fan (35 to 75 degrees up from the launcher) with more open pieces to aim at; ties go left.
    let left = 0, right = 0;
    for (const p of game.buds) {
      if (!open(p) || p.hidden) continue;
      const dx = p.x - 210, dy = 498 - p.y, a = Math.atan2(dy, Math.abs(dx)) * 180 / Math.PI;
      if (dy <= 0 || a < 35 || a > 75) continue;
      if (dx < 0) left++; else if (dx > 0) right++;
    }
    const side = right > left ? 1 : 0;
    return { targets: [{ x: ROOT.snare.x[side], y: ROOT.snare.y, r: 42, role: 'snare', side }] };
  }
  kit('root', {
    hp: 40,
    moods: ['Grumpy', 'Tangled', 'Furious'],
    stageText: [null, 'Rootknot is tangling up!', 'Rootknot is furious!'],
    text: { toss: 'Rootknot is tossing a rolypoly!', toss2: 'Rootknot is tossing rolypolies!', carousel: 'Root carousel! Snap the knot.', snare: 'A root snare blocks one side!' },
    // Each new mood opens with its new move (stage() starts every mood's list from the top).
    moves: [['root', 'toss'], ['carousel', 'toss2'], ['snare', 'carousel', 'toss2']],
    plan: {
      root: (game, s, b) => rootBurrowPlan(game, s, b, 'root', 0),
      toss: (game, s, b) => rootBurrowPlan(game, s, b, 'toss', 1),
      toss2: (game, s, b) => rootBurrowPlan(game, s, b, 'toss2', 2),
      carousel(game, s, b) {
        // Decided now, so the warning is true. With no clump to take he roots up three seedlings of his own to spin; with
        // no room for those either (or a ring still turning) he tosses two instead.
        if (rootKnot(s) || s.carried.length) return rootBurrowPlan(game, s, b, 'toss2', 2);
        const clump = rootClump(game);
        if (!clump) return rootSeedlingPlan(game, s) || rootBurrowPlan(game, s, b, 'toss2', 2);
        const cx = clump.reduce((n, p) => n + p.x, 0) / clump.length, cy = clump.reduce((n, p) => n + p.y, 0) / clump.length;
        return { targets: [{ x: cx, y: cy, r: 40, role: 'knot' }, ...clump.map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'carried' }))] };
      },
      snare: game => rootSnarePlan(game)
    },
    act: {
      root: rootBurrow, toss: rootBurrow, toss2: rootBurrow, carousel: rootCarousel,
      snare(game, s, w) {
        const t = w.targets.find(t => t.role === 'snare'), left = !t.side, sn = ROOT.snare;
        game.bumpers = game.bumpers.filter(p => !p.bossSnare);
        // A rock wall on the kit clock; kitDrawn: the kit's art draws it as a thorny root.
        game.bumpers.push({ id: s.boss.id + '-snare', kind: 'rock', bossWall: true, bossSnare: true, kitDrawn: true, x: t.x, y: sn.y, baseX: t.x,
          length: sn.length, angle: left ? -sn.angle : sn.angle, kitAt: s.kitAge, kitUntil: s.kitAge + sn.life, expires: Infinity });
        // It withers through its last .3 s (the sound with it) and is gone at four seconds.
        after(s, sn.life - sn.wither, 'wither', { x: t.x, y: sn.y });
      }
    },
    timer: {
      toss: rootToss,
      land(game, s, t) {
        // Lands where it was shown, or a little aside if a flower has drifted onto the spot; with no room it bounces off.
        const spot = [[t.x, t.y], [t.x - 18, t.y], [t.x + 18, t.y], [t.x, t.y - 18]].find(([x, y]) => rootRoom(game, x, y, 12));
        if (!spot) { game.event('foe', { kind: 'rolypoly:bump', x: t.x, y: t.y, nx: 0, ny: -1 }); return; }
        const [bud] = Foes.make('rolypoly', ['rolypoly', spot[0], spot[1], {}], s.boss.id + '-toss', s.serial++, null, null);
        if (!bud) return;
        Object.assign(bud, { fall: .85, bossSummon: true, bossSource: s.boss.id, rootToss: true, kitLandAt: s.kitAge, hitAt: -100, bloomAt: -100, bloomed: false, spawnAt: game.time - 1 });
        Foes.place(game, bud);
        game.event('foe', { kind: 'rolypoly:land', bud, x: bud.x, y: bud.y });
        game.event('bossAbility', { kind: s.kind, move: t.move, act: 'land', x: bud.x, y: bud.y });
      },
      release(game, s, ids) {
        for (const id of ids) {
          const p = s.carried.find(b => b.id === id); if (!p) continue;
          release(game, p, true);
          // Thrown flowers fall 1.3x as fast for two seconds: ignoring the knot costs something.
          if (!p.bloomed) { if (p.kitHurry == null) { p.kitHurry = p.fall || 1; p.fall = p.kitHurry * ROOT.hurry; } after(s, ROOT.hurryFor, 'calm', p.id); }
        }
      },
      calm(game, s, id) { const p = game.buds.find(b => b.id === id); if (p && p.kitHurry != null) { p.fall = p.kitHurry; delete p.kitHurry; } },
      wither(game, s, at) { game.event('bossAbility', { kind: s.kind, move: 'snare', act: 'wither', x: at.x, y: at.y }); }
    },
    pose: rootPose,
    step(game, s) {
      // The carousel's tell follows the flowers it is about to take.
      const w = s.warning;
      if (w && w.move === 'carousel') {
        const riders = w.targets.filter(t => t.role === 'carried'), mark = w.targets.find(t => t.role === 'knot');
        if (mark && riders.length) { mark.x = riders.reduce((n, t) => n + t.x, 0) / riders.length; mark.y = riders.reduce((n, t) => n + t.y, 0) / riders.length; }
      }
      // A carried flower shot off the ring, or gone with its group over the line, is let go.
      for (const p of [...s.carried]) if (p.bloomed || !game.buds.includes(p)) release(game, p, false);
      const knot = rootKnot(s); if (!knot) return;
      const riders = rootRiders(s, knot);
      if (!riders.length) { close(game, s, knot); return; }
      // The knot is the ring's centre: it lets go at the end of its spin, or once the ring's bottom nears the line.
      if (s.kitAge >= knot.until || knot.y + ROOT.ring + 12 > game.dangerY - 70) { rootFling(game, s, knot); return; }
      // A soft creak every quarter turn.
      const turned = Math.floor(ROOT.spin * Math.max(0, s.kitAge - knot.born - ROOT.gather) / (Math.PI / 2));
      if (turned > knot.creaks) { knot.creaks = turned; game.event('bossAbility', { kind: s.kind, move: 'carousel', act: 'creak', x: knot.x, y: knot.y, n: turned }); }
    },
    // Bowled over: a rolypoly's roll into him (not while he is underground) deals three.
    resolve(game, s, bud, chain) {
      if (!(chain && game.due && game.due.via === 'roll' && bud === s.boss && s.mode !== 'burrow' && !bud.hidden)) return null;
      s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: 3, via: 'roll' });
      return { target: bud, damage: 3 };
    },
    bloomed(game, s, bud) {
      if (bud.carried) { release(game, bud, false); return true; }
      if (bud.bossPart !== 'knot') return false;
      // Snap! Every flower still on the ring blooms in a cascade, credited to whoever snapped the knot.
      const riders = rootRiders(s, bud).filter(p => !p.bloomed), by = game.striker ? game.striker.id : game.due && game.due.by != null ? game.due.by : null;
      bud.snappedAt = game.time; bud.ends = riders.map(p => ({ x: p.x, y: p.y, type: p.type })); // game time: the burst plays out in a Lullaby too
      riders.forEach((p, k) => { release(game, p, false); game.pending.push(game._linkBy(p.id, game.time + .08 * k, bud, 'knot', by, true)); });
      game.event('bossAbility', { kind: s.kind, move: 'carousel', act: 'snap', x: bud.x, y: bud.y, n: riders.length });
      return true;
    },
    // The bot: a knot with flowers on it is worth snapping now.
    targets(game, s, list) { for (const t of list) if (t.bud.bossPart === 'knot') { t.priority = 60 + 10 * rootRiders(s, t.bud).length; t.reason = 'knot'; } },
    cleanup(game) { for (const p of game.buds) if (p.kitHurry != null) { p.fall = p.kitHurry; delete p.kitHurry; } }
  });

  // ── Mother Morel (Level 3, `puff`) ──
  // A grand, motherly morel who dances with her spores. Graceful (tier 0) plays her original bonnet (she pulls her cap
  // down, so only seeds from above land, and drops a cupped bunch and a puffcap beside her; it now alternates sides) and
  // the spore waltz: a puffcap partner twirls round her at MOREL.R px, inside a puffcap's 74 px reach, a turn every 2π s,
  // for MOREL.dance s. Popping it sets the puffcap chain off into her: two damage and "Waltz pop!". Tricky (tier 1) adds
  // the fakeout: she lobs three caps along shown arcs to three marks below her, one real spotted puffcap and two striped
  // fibcaps that sneeze when a seed is aimed at them. Stormy (tier 2) brings ink rain (three lanes of falling ink drops
  // for MOREL.rain s; each drop gulps a plain seed) and the painted waltz: three partners, and MOREL.paintAt s in a stripe
  // wipe paints two of them into fibcap decoys. Only the spotty one is real; a seed aimed at a painted one makes it
  // sneeze and slams her bonnet shut. Every pose, flight and drip is on the kit clock (a Lullaby holds them all), and
  // every choice comes from hash01.
  const MOREL = { R: 58, spin: 1, capR: 12, dance: 8, paintAt: 2.3, toss: 64, tossT: .9, tossAt: [40, 90, 140], lane: 60,
    rain: 4, drip: .8, stagger: .27, dropGap: 8, bonnet: 2, gone: 1 };
  // A dancing partner's pose: a closed-form orbit round her pose of the moment.
  const morelOrbit = (p, bx, by, clock) => Foes.orbitAt(bx, by, MOREL.R, MOREL.spin, p.a0, clock - p.born);
  // Where her partners would open (a0 each), round where she will be when the tell ends.
  function morelMarks(s, starts) {
    const q = positions(s, TELEGRAPH).get(s.boss.id);
    return starts.map(a0 => { const at = Foes.orbitAt(q.x, q.y, MOREL.R, MOREL.spin, a0, 0); return { x: at.x, y: at.y, r: 14, role: 'waltz' }; });
  }
  // A partner joins the dance (a one-hit puffcap part) and twirls home quietly after MOREL.dance s.
  function morelPartner(game, s, a0, extra) {
    const b = s.boss, at = Foes.orbitAt(b.x, b.y, MOREL.R, MOREL.spin, a0, 0);
    const p = part(game, 'waltz', at.x, at.y, MOREL.capR, 1, { born: s.kitAge, a0, puff: true, type: 'lilac', ...extra });
    s.partners.push(p); after(s, MOREL.dance, 'close', p); return p;
  }
  // One drop of ink rain from the cloud over lane k: an inkdrop with no cap, its own group, falling as an inkcap's does.
  function morelDrop(game, s, k) {
    const b = s.boss, x = s.ink.lanes[k], y = b.y + b.r + MOREL.dropGap;
    const [drop] = Foes.make('inkdrop', ['inkdrop', x, y, {}], `${b.id}-ink-${s.serial++}`, null);
    if (!drop) return;
    drop.lane = k; Foes.place(game, drop); s.ink.last[k] = s.kitAge;
    game.event('foe', { kind: 'inkcap:drip', bud: drop, x, y, n: k });
  }
  // The fakeout's marks: below where she stands as she tosses, each clear of every piece now and as the caps land
  // (`ahead` s from now). They are checked again as she tosses, so the warning only ever shows spots that get a cap.
  function morelTossMarks(game, s) {
    const q = positions(s, TELEGRAPH).get(s.boss.id);
    return MOREL.tossAt.map(deg => {
      const a = deg * Math.PI / 180;
      return { x: clamp(q.x + MOREL.toss * Math.cos(a), 34, 386), y: Math.min(q.y + MOREL.toss * Math.sin(a), game.dangerY - 120), r: MOREL.capR, role: 'fakeout' };
    }).filter(m => morelClear(game, s, m, TELEGRAPH + MOREL.tossT));
  }
  function morelClear(game, s, m, ahead) {
    const later = positions(s, ahead);
    return game.buds.every(p => {
      if (!open(p) || p.hidden || p.ghost || p.boss) return true;
      const pose = p.bossPart ? later.get(p.id) : null, gap = p.r + m.r + 6;
      if (Math.hypot(p.x - m.x, p.y - m.y) < gap) return false;
      return Math.hypot((pose ? pose.x : p.x) - m.x, (pose ? pose.y : p.y + game.descentSpeed * (p.fall || 1) * ahead) - m.y) >= gap;
    });
  }
  kit('puff', {
    hp: 78,
    moods: ['Graceful', 'Tricky', 'Stormy'],
    stageText: [null, 'Mother Morel gets tricky!', 'Mother Morel brings the rain!'],
    text: { waltz: 'Spore waltz! Pop her dancing cap.', fakeout: 'Which cap is real? Find the spots!', ink: 'Ink rain! Mind the drips.',
      fibwaltz: 'Watch the paint! Pop the spotty cap.' },
    // Each new mood opens with its new move (stage() starts every mood's list from the top).
    moves: [['puff', 'waltz'], ['fakeout', 'waltz', 'puff'], ['ink', 'fibwaltz', 'puff']],
    init(game, s) { s.partners = []; s.puffs = 0; },
    plan: {
      // Her original bonnet, its bunch and puffcap swapping sides each time (the first is the familiar right-hand one).
      // A partner still dancing past the tell is already the puffcap beside her, so no second one is marked.
      puff(game, s) {
        const action = s.action; s.action = s.puffs; let plan;
        try { plan = legacyPlan(game, s, 'puff'); } finally { s.action = action; }
        if (plan && s.partners.some(p => p.puff && !p.bloomed && !p.closed && p.born + MOREL.dance > s.kitAge + TELEGRAPH)) plan.targets = plan.targets.filter(t => t.role !== 'puff');
        return plan;
      },
      waltz(game, s) { if (s.parts.some(p => p.bossPart === 'waltz' && !p.bloomed)) return null; return { targets: morelMarks(s, [0]) }; },
      fibwaltz(game, s) { if (s.parts.some(p => (p.bossPart === 'waltz' || p.bossPart === 'fibwaltz') && !p.bloomed)) return null; return { targets: morelMarks(s, [0, 1, 2].map(i => i * TAU / 3)) }; },
      fakeout(game, s) {
        const marks = morelTossMarks(game, s); if (!marks.length) return null;
        // Which mark gets the real puffcap is fixed by the guardian and the move count, never by chance.
        marks[Math.floor(Foes.hash01(s.boss.id, s.action) * marks.length)].real = true;
        return { targets: marks };
      },
      ink(game, s) {
        if (s.ink && s.ink.until > s.kitAge) return null;
        const q = positions(s, TELEGRAPH).get(s.boss.id);
        return { targets: [-1, 0, 1].map(k => ({ x: clamp(q.x + k * MOREL.lane, 40, 380), y: 300, r: 18, role: 'ink' })) };
      }
    },
    act: {
      puff(game, s, w) { s.puffs++; return legacyAct(game, s, w); },
      // The partners open where she actually is (a tick from the forecast mark); the start ring shows those spots.
      waltz(game, s, w) { const p = morelPartner(game, s, 0); w.targets = [{ x: p.x, y: p.y, r: 14, role: 'waltz' }]; },
      fibwaltz(game, s, w) {
        // The partner that stays real is chosen now; the art shows the wipe coming over the other two.
        const real = Math.floor(Foes.hash01(s.boss.id, s.action) * 3), parts = [0, 1, 2].map(i => morelPartner(game, s, i * TAU / 3, { painting: i !== real }));
        w.targets = parts.map(p => ({ x: p.x, y: p.y, r: 14, role: 'waltz' })); after(s, MOREL.paintAt, 'paint', parts);
      },
      fakeout(game, s, w) {
        // Only spots still clear get a cap (written back, so the start ring shows exactly those); if the real one's spot
        // filled up, the real cap goes to another, still by hash01.
        const b = s.boss, marks = w.targets.filter(t => t.role === 'fakeout' && morelClear(game, s, t, MOREL.tossT));
        w.targets = marks; if (!marks.length) return;
        if (!marks.some(m => m.real)) marks[Math.floor(Foes.hash01(b.id, s.action) * marks.length)].real = true;
        marks.forEach((m, i) => lob(s, m.real ? 'puffcap' : 'fibcap', b.x, b.y, m.x, m.y, MOREL.tossT, { real: Boolean(m.real), turn: i % 2 ? -1 : 1 }));
        after(s, MOREL.tossT, 'land', marks);
      },
      ink(game, s, w) {
        const b = s.boss, lanes = w.targets.filter(t => t.role === 'ink').map(t => t.x);
        s.ink = { lanes, t0: s.kitAge, until: s.kitAge + MOREL.rain, made: lanes.map(() => 0), last: lanes.map(() => -9) };
        game.event('bossAbility', { kind: s.kind, move: 'ink', act: 'ink', x: b.x, y: b.y, lanes });
      }
    },
    timer: {
      // The caps land where they were shown going: the spotted one a real puffcap, the striped ones fibcaps. A mark a
      // piece has fallen onto meanwhile gets nothing (she was planned around, so she never blocks one).
      land(game, s, marks) {
        const b = s.boss, kept = []; let real = null;
        for (const m of marks) {
          if (!clearSpot(game, m.x, m.y, m.r, b)) continue;
          const id = `${b.id}-fake-${s.serial++}`;
          if (m.real) {
            real = { id, group: id, x: m.x, y: m.y, baseX: m.x, startY: m.y, r: m.r, hp: 1, maxHp: 1, type: 'lilac', puff: true, relay: false,
              fall: .8, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, bossSummon: true, bossSource: b.id };
            game.buds.push(real);
          } else {
            const [fake] = Foes.make('fibcap', ['fibcap', m.x, m.y, {}], id, null); if (!fake) continue;
            fake.bossSummon = true; fake.bossSource = b.id; Foes.place(game, fake);
            game.event('foe', { kind: 'fibcap:land', bud: fake, x: m.x, y: m.y });
          }
          kept.push(m);
        }
        if (!kept.length) return;
        s.summons++;
        game.event('bossAbility', { kind: s.kind, move: 'fakeout', act: 'land', x: real ? real.x : kept[0].x, y: real ? real.y : kept[0].y, marks: kept.map(m => ({ x: m.x, y: m.y, real: Boolean(m.real) })) });
      },
      // The wipe ends: every partner still dancing but the real one is painted into a striped decoy.
      paint(game, s, parts) {
        let painted = 0;
        for (const p of parts) {
          if (p.bloomed || p.closed) continue;
          // The real one only twinkles (art), so the player can find the spots.
          if (!p.painting) { p.spottedAt = s.kitAge; continue; }
          p.bossPart = 'fibwaltz'; p.puff = false; p.decoy = p.inert = true; p.paintedAt = s.kitAge; painted++;
        }
        if (painted) game.event('bossAbility', { kind: s.kind, move: 'fibwaltz', act: 'paint', x: s.boss.x, y: s.boss.y });
      }
    },
    pose(s, p, bx, by, clock) {
      if (p.bossPart !== 'waltz' && p.bossPart !== 'fibwaltz') return null;
      // A popped partner stays where it burst while its burst plays.
      if (p.bloomed) return { x: p.x, y: p.y };
      const at = morelOrbit(p, bx, by, clock); return { x: at.x, y: at.y };
    },
    step(game, s) {
      // Ink rain: lane k drips at t0 + stagger k + drip n until the rain stops (nothing drips while the kit clock waits).
      const ink = s.ink;
      if (ink) {
        for (let k = 0; k < ink.lanes.length; k++) {
          for (let at = ink.t0 + MOREL.stagger * k + MOREL.drip * ink.made[k]; at < ink.until - 1e-9 && s.kitAge >= at - 1e-9; at = ink.t0 + MOREL.stagger * k + MOREL.drip * ink.made[k]) {
            morelDrop(game, s, k); ink.made[k]++;
          }
        }
        // The clouds stay a moment after the last drop so the art can blow them away.
        if (s.kitAge >= ink.until + .6) s.ink = null;
      }
      // Partners that were popped leave the board once their burst has played; the art keeps the rest a moment longer.
      if (s.parts.some(p => (p.bossPart === 'waltz' || p.bossPart === 'fibwaltz') && p.bloomed && game.time - p.bloomAt > MOREL.gone)) {
        const gone = new Set(s.parts.filter(p => (p.bossPart === 'waltz' || p.bossPart === 'fibwaltz') && p.bloomed && game.time - p.bloomAt > MOREL.gone));
        s.parts = s.parts.filter(p => !gone.has(p)); game.buds = game.buds.filter(p => !gone.has(p));
      }
      if (s.partners.length) s.partners = s.partners.filter(p => p.closed ? s.kitAge - p.closedAt < .6 : !p.bloomed || game.time - p.bloomAt < 1.2);
    },
    // A painted partner is a decoy: a seed aimed at it makes it sneeze (the gust scatters nearby buds) and slams her
    // bonnet shut for MOREL.bonnet s, and it does her no harm. A chain, a power or a script just pops it quietly.
    resolve(game, s, bud, chain, seed) {
      if (bud.bossPart !== 'fibwaltz') return null;
      if (Foes.direct(game, chain, Foes.credited(game, chain), seed)) {
        game._pop(bud, 'fibcap:sneeze'); Foes.FOES.fibcap.sneeze(game, bud.x, bud.y);
        s.mode = 'bonnet'; s.modeUntil = Math.max(s.modeUntil, s.age + MOREL.bonnet);
      } else game._pop(bud, 'fibcap:pop');
      return { blocked: true };
    },
    // A chain set off by a waltz partner (its links carry `waltz`) is the critical: "Waltz pop!".
    damage(game, s, bud, chain, result) {
      if (chain && game.due && game.due.waltz && bud === s.boss && result.target === s.boss && result.damage > 1) {
        s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: result.damage, via: 'waltz' });
      }
      return result;
    },
    // The bot: a dancing partner is worth chasing (it also counts as a puffcap); painted ones are decoys (never listed).
    targets(game, s, list) { for (const t of list) if (t.bud.bossPart === 'waltz') t.priority = 75; },
    cleanup(game, s) { s.partners = []; }
  });

  // ── Crystal Heart (Level 4, `crystal`) ──
  // The free levels' wall: three glass hearts, and only one of them is real. The two fakes are glass decoys: a seed's
  // touch shatters one (no damage) into two fast coral shards that tumble out and fall, and it re-forms in its slot
  // 2 s later on the kit clock, so popping both fakes needs two aimed pops and buys under 2 s of a bare heart. Powers
  // and credited chains never pop a fake; an uncredited strike pops it quietly, so a script's strike loop still ends.
  //   Calm (tier 0): today's shuffle.
  //   Shining (tier 1): the shuffle, then Mirror Shards: two glass blades low on the board (y 356, clear of the sliding
  //     rock at 304, or lower once she has sunk near them; too near the line, she rests instead) that hold still for
  //     .8 s, then turn .7 rad over .2 s, every second for 6 s. A seed that banks off
  //     one and reaches the real heart within 1.2 s lands double: "Mirror shot!" (the mood clamp still applies).
  //   Racing (tier 2): Heartbeat Hues (a shuffle, then the real heart takes only one color, always one of the next three
  //     seeds, until her next move) alternating with the mirrors.
  const CRYSTAL = { mirrorX: [120, 300], mirrorY: 356, mirrorLength: 56, mirrorLife: 6, hold: .8, every: 1, turn: .7,
    reform: 2, shardCap: 6, shardR: 9, bank: 1.2, huePause: 4.5 };
  const crystalHearts = s => s.parts.filter(p => p.bossPart === 'heart');
  // Wherever a heart's `real` is set (the opening, every shuffle), its fakes become inert glass decoys.
  function crystalMark(s) { for (const p of crystalHearts(s)) p.decoy = p.inert = !p.real; }
  // Two fast coral shards tumble out of a shattered fake, never more than six loose at once. They are ghosts to the
  // seed that shattered it until it has flown clear, so its own rebound never blooms one for free.
  function crystalShards(game, s, heart, seed) {
    const loose = game.buds.filter(p => p.bossShard && !p.bloomed).length, made = [], r = CRYSTAL.shardR;
    const group = s.boss.id + '-shards-' + s.serial++;
    for (const [i, dx] of [-14, 14].entries()) {
      if (loose + made.length >= CRYSTAL.shardCap) break;
      const x = clamp(heart.x + dx, 22 + r, 398 - r), y = Math.min(heart.y + 26, game.dangerY - 70);
      if (!clearSpot(game, x, y, r, heart)) continue;
      const p = { id: group + '-' + i, group, x, y, baseX: x, startY: y, r, type: 'coral', hp: 1, maxHp: 1, relay: false, fall: 1.5, sway: 0,
        hitAt: -100, bloomAt: -100, bloomed: false, spawnAt: game.time, gem: true, bossShard: true, bossSummon: true, bossSource: s.boss.id,
        shardFrom: { x: heart.x, y: heart.y } };
      if (seed && seed.id != null) { p.ghost = true; p.ghostSeed = seed.id; }
      game.buds.push(p); made.push(p);
    }
    if (made.length) s.summons++;
    return made;
  }
  // The pair of mirrors: one each side of the launcher's line, angled in, turning in opposite directions.
  function crystalMirrors(game, s, y = CRYSTAL.mirrorY) {
    game.bumpers = game.bumpers.filter(m => !m.bossMirror);
    CRYSTAL.mirrorX.forEach((x, i) => {
      const angle = i ? -.6 : .6;
      game.bumpers.push({ id: s.boss.id + '-mirror-' + i, kind: 'rock', bossWall: true, bossMirror: true, x, y, baseX: x,
        length: CRYSTAL.mirrorLength, angle0: angle, angle, dir: i ? -1 : 1, t0: s.kitAge, kitUntil: s.kitAge + CRYSTAL.mirrorLife,
        expires: Infinity, turns: 0, lead: i === 0, flashAt: null, flashSeen: null });
    });
  }
  // A mirror's angle at kit time t: still for .8 s of every second, then a .2 s smoothstep turn of .7 rad.
  function mirrorAngle(m, t) {
    const u = (t - m.t0) / CRYSTAL.every, k = Math.floor(u);
    return m.angle0 + m.dir * CRYSTAL.turn * (k + Foes.smooth((u - k - CRYSTAL.hold) / (CRYSTAL.every - CRYSTAL.hold)));
  }
  kit('crystal', {
    hp: 50,
    moods: ['Calm', 'Shining', 'Racing'],
    stageText: [null, 'Crystal Heart is shining!', 'Crystal Heart is racing!'],
    text: { mirrors: 'Mirror shards! Bank a seed off one.', hues: 'The heart wants one color!' },
    moves: [['crystal'], ['crystal', 'mirrors'], ['hues', 'mirrors']],
    init(game, s) { crystalMark(s); },
    plan: {
      // The blades' row: y 356, or lower if the sinking guardian and hearts would reach their sweep before they go. Too
      // near the line for that, and she rests instead.
      mirrors(game, s) {
        let low = -Infinity;
        for (let t = 0; t <= TELEGRAPH + CRYSTAL.mirrorLife + 1e-9; t += .25) {
          const at = positions(s, t);
          for (const p of [s.boss, ...crystalHearts(s)]) { const q = at.get(p.id); low = Math.max(low, (q ? q.y : p.y) + p.r); }
        }
        const y = Math.max(CRYSTAL.mirrorY, low + CRYSTAL.mirrorLength / 2 + 8);
        if (y > game.dangerY - 40) return null;
        return { targets: CRYSTAL.mirrorX.map(x => ({ x, y, r: 30, role: 'mirror' })) };
      },
      // Today's shuffle (with its shard clusters below half health), under its own name.
      hues(game, s) { return { ...legacyPlan(game, s, 'crystal'), move: 'hues', text: null }; }
    },
    act: {
      crystal(game, s, w) { s.hue = null; legacyAct(game, s, w); crystalMark(s); },
      mirrors(game, s, w) {
        const t = w.targets.find(q => q.role === 'mirror'), y = t ? t.y : CRYSTAL.mirrorY;
        s.hue = null; crystalMirrors(game, s, y);
        game.event('bossAbility', { kind: s.kind, move: 'mirrors', act: 'mirror', x: 210, y });
      },
      hues(game, s, w) {
        legacyAct(game, s, w); crystalMark(s);
        s.hue = typeof game.typeAhead === 'function' ? game.typeAhead(Math.floor(Foes.hash01(s.boss.id, s.action) * 3)) : null;
        // The start event carries the wanted color on a `hue` target (its sound and its effects read it).
        const real = crystalHearts(s).find(p => p.real);
        if (s.hue && real) w.targets = [...w.targets, { x: real.x, y: real.y, r: real.r + 8, role: 'hue', type: s.hue }];
        return CRYSTAL.huePause / TIER_PACE[s.tier];
      }
    },
    timer: {
      // A shattered fake grows back in its slot, unless a shuffle has already revived it (or popped it again since).
      reform(game, s, data) {
        const p = s.parts.find(q => q.id === data.id);
        if (!p || !p.popped || p.popSerial !== data.serial || s.boss.bloomed) return;
        revive(p, game); p.decoy = p.inert = !p.real;
        game.event('bossAbility', { kind: s.kind, move: 'heart', act: 'reform', x: p.x, y: p.y });
      }
    },
    step(game, s) {
      for (const m of game.bumpers) {
        if (!m.bossMirror) continue;
        m.angle = mirrorAngle(m, s.kitAge);
        const turns = Math.max(0, Math.floor((s.kitAge - m.t0) / CRYSTAL.every - CRYSTAL.hold + 1e-9) + 1);
        if (turns > m.turns) { m.turns = turns; if (m.lead) game.event('bossAbility', { kind: s.kind, move: 'mirrors', act: 'turn', x: 210, y: m.y, n: turns }); }
        // rush.js stamps flashAt when a seed banks off a mirror; the glint and its ping follow here.
        if (m.flashAt != null && m.flashAt !== m.flashSeen) { m.flashSeen = m.flashAt; game.event('bossAbility', { kind: s.kind, move: 'mirrors', act: 'bank', x: m.x, y: m.y }); }
      }
      // A shard turns solid once the seed that shattered its heart has flown clear (or is gone).
      for (const p of game.buds) {
        if (p.ghostSeed == null) continue;
        const ball = game.balls && game.balls.find(b => b.id === p.ghostSeed);
        if (!ball || Math.hypot(ball.x - p.x, ball.y - p.y) > p.r + 30) { p.ghost = false; p.ghostSeed = null; }
      }
    },
    // The bot's view (and the app's finale check): a fake can be touched (it shatters), the real heart only by the
    // wanted color while the hues are up.
    canHit(game, s, bud, hit, seed) {
      if (bud.bossPart !== 'heart') return undefined;
      return !(bud.real && s.hue && seed.type && !hit.chain && !seed.power && seed.type !== s.hue);
    },
    resolve(game, s, bud, chain, seed) {
      if (bud.bossPart !== 'heart') return null;
      if (!bud.real) {
        if (Foes.isPower(game, seed) || (chain && Foes.credited(game, true))) return { blocked: true };
        bud.popX = bud.x; bud.popY = bud.y; bud.popSerial = (bud.popSerial || 0) + 1;
        game._pop(bud, 'crystal:fake');
        if (Foes.credited(game, chain)) {
          crystalShards(game, s, bud, seed);
          game.event('bossAbility', { kind: s.kind, move: 'heart', act: 'fake', x: bud.x, y: bud.y });
        }
        after(s, CRYSTAL.reform, 'reform', { id: bud.id, serial: bud.popSerial });
        return { blocked: true };
      }
      if (s.hue && !chain && !Foes.isPower(game, seed) && seed.type && seed.type !== s.hue) {
        s.guards++; game.event('bossGuard', { kind: s.kind, bud, mode: 'hue' }); return { blocked: true };
      }
      return null;
    },
    // Mirror shot: a seed that banked off a mirror within 1.2 s lands double on the real heart.
    damage(game, s, bud, chain, result) {
      const seed = game.striker;
      if (chain || !seed || bud.bossPart !== 'heart' || !bud.real || result.target !== s.boss || seed.power || game.powerPart) return result;
      if (seed.mirrorAt == null || !(game.time - seed.mirrorAt <= CRYSTAL.bank)) return result;
      s.crits++;
      game.event('bossCritical', { kind: s.kind, bud, damage: 2, via: 'mirror' });
      game.event('bossAbility', { kind: s.kind, move: 'mirrors', act: 'shot', x: bud.x, y: bud.y });
      return { ...result, damage: 2 };
    },
    // The practice bot: while the hues are up, a seed of the wanted color makes the real heart the shot to take.
    targets(game, s, list) {
      if (!s.hue || game.nextType !== s.hue) return;
      for (const t of list) if (t.bud.bossPart === 'heart' && t.bud.real) t.priority = Math.max(t.priority, 75);
    },
    cleanup(game, s) { s.hue = null; for (const p of game.buds) if (p.ghostSeed != null) { p.ghost = false; p.ghostSeed = null; } }
  });

  // ── Lantern Lily (Level 5, `lotus`) ──
  // A moonlit lotus on the lake, guarding her lantern. Every move is shown before it lands and answered with a plain seed.
  //   Dreamy (tier 0): her whirlpool as always, then a Moon Gate: a low moon on the water (X, 388) and a high moon in the
  //     sky (X, 52) for 5 s. A straight shot into the low moon drops out of the high one onto her top; a seed that goes in
  //     with no touch yet and within 1.6 s of launch is a Moon shot (two damage, "Moon shot!"), any other a plain hit.
  //   Glowing (tier 1): the whirlpool, Lily Pads, the moon gate. Two lily pads open low on the lake (110 and 310, y 384)
  //     and each sends up a Moon Jelly at +.9 s and +2.1 s, then sinks at +2.6 s. Shooting a pad shut ("Shut!") stops its
  //     jellies and pays one more sun, like Sunny's portals.
  //   Moonlit (tier 2): her Glowworm Lantern and the Rising Tide in turn. The lantern hops off its stem and crawls off as
  //     the head of a glowworm (at 300, 70 px below her, else 100): hit the head and the light runs down the worm and the
  //     lantern flies home spent, exactly as if it were shot: three damage and her gutter open for 5 s. Left alone for
  //     7 s, the worm puffs away and the lantern floats back lit. The tide lifts the danger line up to 28 px for 5 s (it
  //     rises over .6 s and falls over .8 s), but never to within 18 px of a piece that would cost a life: clear the
  //     lowest buds.
  // Pads, jellies, moons and the tide all run on the kit clock, so a Lullaby holds them.
  const LILY = { moonY: [388, 52], moonR: 18, moonLife: 5, moonAge: 1.6, padX: [110, 310], padY: 384, padR: 16, jellyY: 354,
    release: [.9, 2.1], padClose: 2.6, wormX: 300, wormDrop: [70, 100], wormGaps: [0, 21, 41, 61, 81], puffback: 7, gutter: 5,
    tideMax: 28, tideRoom: 18, tideMin: 6, rise: .6, hold: 5, fall: .8 };
  const lilyLantern = s => s.parts.find(p => p.bossPart === 'lantern') || null;
  // The tide's height at kit time u after it began: a smoothstep rise over .6 s, 5 s held, a smoothstep fall over .8 s.
  function lilyTideEnv(u) {
    if (u < LILY.rise) return Foes.smooth(u / LILY.rise);
    const fallAt = LILY.rise + LILY.hold;
    return u < fallAt ? 1 : 1 - Foes.smooth((u - fallAt) / LILY.fall);
  }
  // How far the line may rise if it starts now and is fully up `ahead` s from now: the lowest piece that would cost a life
  // (plain buds, foes that breach for a life, and Lily herself; never jellies, inert pieces or her own parts), forecast
  // `ahead` s on, must stay 18 px above it. At most 28 px; under 6 px it does not rise at all (null).
  function lilyTideOffset(game, s, ahead) {
    let low = -Infinity; const at = positions(s, ahead), out = { x: 0, y: 0, r: 0, flags: 0 };
    for (const p of game.buds) {
      if (p.bloomed || p.hidden || p.gift || p.puff || p.carried || (p.bossPart && !p.boss)) continue;
      let bottom;
      if (p === s.boss) { const pose = at.get(p.id); bottom = pose.y + p.r; }
      else if (p.foe) {
        if (Foes.breach(game, p) !== 'life') continue;
        const e = Foes.entryOf(p);
        if (e && e.predict) { Foes.predict(game, p, ahead, out); bottom = out.y + (out.r || p.r); }
        else bottom = p.y + p.r + game.descentSpeed * (p.fall || 1) * ahead;
      } else bottom = p.y + p.r + game.descentSpeed * (p.fall || 1) * ahead;
      if (bottom > low) low = bottom;
    }
    const offset = Math.min(LILY.tideMax, 448 - LILY.tideRoom - low);
    return offset >= LILY.tideMin ? offset : null;
  }
  // Room for the glowworm's five pieces (head at x, beads trailing right) at height y, and high enough that it puffs
  // back before any piece reaches the line: LILY.puffback s of sinking at a third of the wave's pace (foes.js WORM.sink
  // .35) plus its one 26 px turn, under the head's 11 px radius.
  const lilyWormRoom = (game, x, y) => y + 11 + 26 + game.descentSpeed * .35 * LILY.puffback < 448
    && LILY.wormGaps.every((off, k) => clearSpot(game, x + off, y, k ? 9 : 11));
  const lilyWormLive = s => Boolean(s.worm && !s.worm.done);
  function lilyTidePlan(game, s) {
    const offset = lilyTideOffset(game, s, TELEGRAPH + LILY.rise); if (offset == null) return null;
    return { move: 'tide', targets: [{ x: 210, y: 448 - offset, r: 30, role: 'tide', offset }] };
  }
  // The lantern home: a lantern link on her (the worm's head bloomed) puts it back on its stem spent and opens her gutter
  // for 5 s, as a lantern hit does; the lantern is marked bloomed, so the usual step revives it and ends the gutter on time.
  function lilyHome(game, s) {
    const lantern = lilyLantern(s);
    s.gutterUntil = s.age + LILY.gutter; s.mode = 'gutter';
    if (lantern) { lantern.hidden = false; lantern.visible = true; lantern.bloomed = true; lantern.bloomAt = game.time; }
  }
  kit('lotus', {
    hp: 100,
    moods: ['Dreamy', 'Glowing', 'Moonlit'],
    stageText: [null, 'Lantern Lily is glowing!', 'Lantern Lily calls the moon!'],
    text: { reflect: 'Moon gate! Aim low to hit high.', jellies: 'Lily pads! Shut them or catch the jellies.',
      worm: 'Her lantern is a glowworm! Hit the head.', tide: 'Rising tide! The line creeps up.' },
    // Each new mood opens with its new move (stage() starts every mood's list from the top).
    moves: [['lotus', 'reflect'], ['jellies', 'reflect', 'lotus'], ['worm', 'tide']],
    init(game, s) { s.pads = []; s.worm = null; s.flight = null; },
    plan: {
      reflect(game, s, b) {
        const X = clamp(b.x, 100, 320);
        return { targets: [{ x: X, y: LILY.moonY[0], r: 22, role: 'moonIn' }, { x: X, y: LILY.moonY[1], r: 22, role: 'moonOut' }] };
      },
      jellies() { return { targets: LILY.padX.map(x => ({ x, y: LILY.padY, r: 18, role: 'pad' })) }; },
      // The worm needs her lantern on its stem and room for all five pieces; otherwise the tide comes instead.
      worm(game, s, b) {
        const lantern = lilyLantern(s), x = LILY.wormX;
        const y = lantern && !lantern.hidden && !lilyWormLive(s) ? LILY.wormDrop.map(dy => b.y + dy).find(y => lilyWormRoom(game, x, y)) : null;
        if (y == null) return lilyTidePlan(game, s);
        return { targets: [{ x, y, r: 13, role: 'worm', from: lantern ? { x: lantern.x, y: lantern.y } : null }, ...LILY.wormGaps.slice(1).map(off => ({ x: x + off, y, r: 9, role: 'wormBody' }))] };
      },
      tide: lilyTidePlan
    },
    act: {
      reflect(game, s, w) {
        const b = s.boss, low = w.targets.find(t => t.role === 'moonIn'), X = low ? low.x : clamp(b.x, 100, 320), [y0, y1] = LILY.moonY;
        game.gates = game.gates.filter(g => !g.bossMoon);
        const life = { bossMoon: true, kitDrawn: true, kitAt: s.kitAge, kitUntil: s.kitAge + LILY.moonLife, expires: Infinity, lastUsed: -100 };
        // The low moon faces the launcher (as a level's tunnel does), so a straight shot leaves the high one straight down.
        game.gates.push({ id: b.id + '-moon-in', pair: b.id + '-moon-out', x: X, y: y0, r: LILY.moonR, angle: Math.atan2(y0 - 498, X - 210), moonLow: true, ...life },
          { id: b.id + '-moon-out', pair: b.id + '-moon-in', x: X, y: y1, r: LILY.moonR, angle: Math.PI / 2, ...life });
        after(s, LILY.moonLife - .4, 'wane', { x: X });
      },
      jellies(game, s, w) {
        // Only the pads that really open (a piece now on a spot holds that one back) keep their start ring.
        w.targets = w.targets.filter(t => t.role === 'pad' && clearSpot(game, t.x, t.y, LILY.padR));
        const pads = w.targets.map(t => part(game, 'pad', t.x, t.y, LILY.padR, 1, { born: s.kitAge, sunBonus: 1, releases: [] }));
        if (!pads.length) return 1.5;
        s.pads.push(...pads);
        for (const at of LILY.release) after(s, at, 'release', pads);
        for (const p of pads) after(s, LILY.padClose, 'close', p);
      },
      worm(game, s, w) {
        const t = w.targets.find(t => t.role === 'worm'), lantern = lilyLantern(s);
        if (!t || !lantern || lantern.hidden || lilyWormLive(s)) { w.targets = []; w.quiet = true; return 1.5; }
        // Where it was shown, or the other height if a piece has drifted in; with no room the lantern stays home.
        const y = [t.y, ...LILY.wormDrop.map(dy => s.boss.y + dy)].find(y => lilyWormRoom(game, t.x, y));
        if (y == null) { w.targets = []; w.quiet = true; return 1.5; }
        if (y !== t.y) w.targets = w.targets.map(p => ({ ...p, y }));
        const G = `${s.boss.id}-worm-${s.serial++}`, pieces = Foes.make('glowworm', ['glowworm', t.x, y, { dir: -1 }], G, null, null, null);
        pieces[0].bossLantern = true;
        for (const p of pieces) { p.bossSummon = true; p.bossSource = s.boss.id; Foes.place(game, p); }
        s.worm = { G, at: s.kitAge, from: { x: lantern.x, y: lantern.y }, head: pieces[0].id, done: false };
        lantern.hidden = true; lantern.visible = false; s.summons++;
        after(s, LILY.puffback, 'puffback', s.worm);
        game.event('foe', { kind: 'glowworm:spawn', bud: pieces[0], x: pieces[0].x, y: pieces[0].y });
      },
      tide(game, s, w) {
        const t = w.targets.find(t => t.role === 'tide');
        // Clamped once, now, looking over the .6 s rise; never higher than the warning showed.
        const now = lilyTideOffset(game, s, LILY.rise), offset = now == null ? null : Math.min(now, t ? t.offset : now);
        if (offset == null) { w.targets = []; w.quiet = true; return 1.5; }
        w.targets = [{ ...(t || { x: 210, r: 30, role: 'tide' }), y: 448 - offset, offset }];
        s.tide = { t0: s.kitAge, offset };
        after(s, LILY.rise + LILY.hold, 'recede', null);
        game.event('bossAbility', { kind: s.kind, move: 'tide', act: 'rise', x: 210, y: 448 - offset });
      }
    },
    timer: {
      // Each pad still open sends up a jelly from its bud (a piece sitting on the spot holds that one back).
      release(game, s, pads) {
        let sent = 0;
        for (const p of pads) {
          if (p.bloomed || p.closed || !clearSpot(game, p.x, LILY.jellyY, 11, p)) continue;
          const [jelly] = Foes.make('jelly', ['jelly', p.x, LILY.jellyY, {}], `${s.boss.id}-jelly-${s.serial++}`, null, null, null);
          if (!jelly) continue;
          jelly.bossSummon = true; jelly.bossSource = s.boss.id; Foes.place(game, jelly);
          p.releases.push(s.kitAge); sent++;
          game.event('foe', { kind: 'jelly:spawn', bud: jelly, x: p.x, y: LILY.jellyY });
          game.event('bossAbility', { kind: s.kind, move: 'jellies', act: 'release', x: p.x, y: p.y });
        }
        if (sent) s.summons++;
      },
      // Left alone, the worm puffs away and the lantern floats home; once its head has bloomed there is nothing to do.
      puffback(game, s, worm) {
        if (worm.done) return;
        worm.done = true;
        const head = game.buds.find(p => p.id === worm.head), at = head ? { x: head.x, y: head.y } : worm.from;
        for (const p of game.buds.slice()) if (!p.bloomed && String(p.id).startsWith(worm.G + '-')) game._pop(p, 'glowworm:puff');
        const lantern = lilyLantern(s); if (lantern) { lantern.hidden = false; lantern.visible = true; }
        s.flight = { from: at, at: s.kitAge, why: 'puffback' };
        game.event('bossAbility', { kind: s.kind, move: 'worm', act: 'puffback', x: at.x, y: at.y });
      },
      recede(game, s) { if (s.tide) game.event('bossAbility', { kind: s.kind, move: 'tide', act: 'recede', x: 210, y: game.dangerY }); },
      wane(game, s, at) { if (game.gates.some(g => g.bossMoon)) game.event('bossAbility', { kind: s.kind, move: 'reflect', act: 'wane', x: at.x, y: LILY.moonY[1] }); }
    },
    step(game, s) {
      // The tide follows its envelope on the kit clock, and settles back to 448 when it is done.
      if (s.tide) {
        const u = s.kitAge - s.tide.t0;
        if (u >= LILY.rise + LILY.hold + LILY.fall) { s.tide = null; game.dangerY = 448; }
        else game.dangerY = 448 - s.tide.offset * lilyTideEnv(u);
      }
      // Shut pads leave the board once their bloom has played; the art keeps a closing pad for .6 s.
      if (s.parts.some(p => p.bossPart === 'pad' && p.bloomed && game.time - p.bloomAt > 1)) {
        const gone = new Set(s.parts.filter(p => p.bossPart === 'pad' && p.bloomed && game.time - p.bloomAt > 1));
        s.parts = s.parts.filter(p => !gone.has(p)); game.buds = game.buds.filter(p => !gone.has(p));
      }
      if (s.pads.length) s.pads = s.pads.filter(p => !(p.closed || p.bloomed) || s.kitAge - (p.closed ? p.closedAt : p.shutAt) < .6);
      if (s.flight && s.kitAge - s.flight.at > 1) s.flight = null;
    },
    // The worm's head bloomed: the light runs home along a lantern link (credited to whoever earned the head).
    before(game, s, bud, chain) { if (chain && bud === s.boss && game.due && game.due.via === 'lantern') lilyHome(game, s); },
    resolve(game, s, bud, chain) {
      if (!(chain && bud === s.boss && game.due && game.due.via === 'lantern')) return null;
      if (!Foes.credited(game, true)) return { target: bud, damage: 1 };
      s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: 3, via: 'lantern' });
      return { target: bud, damage: 3 };
    },
    // Moon shot: a seed that went into the low moon untouched, early in its flight, and lands on her with no touch since.
    damage(game, s, bud, chain, result) {
      const seed = game.striker;
      if (chain || !seed || bud !== s.boss || result.target !== s.boss || seed.power || game.powerPart || game.powerBoss) return result;
      if (!seed.moonShot || seed.touches) return result;
      s.crits++;
      game.event('bossCritical', { kind: s.kind, bud, damage: 2, via: 'moon' });
      game.event('bossAbility', { kind: s.kind, move: 'reflect', act: 'shot', x: bud.x, y: bud.y });
      return { ...result, damage: 2 };
    },
    bloomed(game, s, bud) {
      if (bud.bossPart === 'pad') {
        // Shut: its jellies are off (the timer skips a bloomed pad), and a credited shut pays one more sun (sunBonus).
        bud.shutAt = s.kitAge;
        game.event('bossAbility', { kind: s.kind, move: 'jellies', act: 'shut', x: bud.x, y: bud.y });
        return true;
      }
      if (bud.bossLantern && s.worm && s.worm.head === bud.id && !s.worm.done && !s.boss.bloomed) {
        const by = game.striker ? game.striker.id : game.due && game.due.by != null ? game.due.by : null;
        s.worm.done = true; s.flight = { from: { x: bud.x, y: bud.y }, at: s.kitAge, why: 'home' };
        game.pending.push(game._linkBy(s.boss.id, game.time + .1, bud, 'lantern', by));
        game.event('bossAbility', { kind: s.kind, move: 'worm', act: 'home', x: bud.x, y: bud.y });
        return true;
      }
      return false;
    },
    // The bot: a pad with a jelly still to send outranks most escorts; her lantern on the worm's head is the lantern shot.
    targets(game, s, list) {
      const due = new Set(); for (const t of s.timers) if (t.act === 'release') for (const p of t.data) due.add(p);
      for (const t of list) if (t.bud.bossPart === 'pad') { t.priority = due.has(t.bud) ? 70 : 35; t.reason = 'pad'; }
      const head = s.worm && !s.worm.done && game.buds.find(p => p.id === s.worm.head && !p.bloomed && !p.hidden);
      if (head) list.push({ bud: head, priority: 65, reason: 'lantern' });
    },
    cleanup(game, s) {
      s.pads = []; s.flight = null; if (s.worm) s.worm.done = true;
      const lantern = lilyLantern(s); if (lantern) lantern.visible = true;
    }
  });

  // ── Ammonite Queen (Level 6, `fossil`) ──
  // A regal, very old ammonite who rules the fossil beds from inside her coiled shell. Regal (tier 0) plays her
  // original two locks (click the mouth, then a seed through both gaps lands double) and, new, the Pearl Volley: she
  // lobs three pearls along shown arcs to three marks below her; each lands as a one-hit bud armoured in a turning shell,
  // and a seed that meets one in the air is a "Pearl catch!" (it blooms there, +1 sun and a bonus). Stony (tier 1) opens
  // with Petrify: three plain buds turn to stone slabs for FOSSIL.stoneLife s (out of play, angled so a straight shot at
  // a slab's face banks toward her), and a seed that banks off a slab and gets through her gaps within FOSSIL.bank s is a
  // "Fossil bank!" for three. Brooding (tier 2) spins her lock ring at FOSSIL.lockS3 rad/s, petrifies four, and opens by
  // laying an amber egg that hatches an Amberkeeper (foes.js). Every move she makes also lifts her up to FOSSIL.lift px
  // (never above where she started), so a long fight sinks her only slowly. Lobs, lifts, stones and the egg all
  // run on the kit clock (a Lullaby holds them) and every choice is fixed by the board and hash01.
  const FOSSIL = { lockS3: 1.4, lift: 36, liftT: .9, pearlR: 9, pearlT: 1.05, pearlH: 56, pearlDist: 78, pearlAt: [35, 90, 145], pearlSpin: 1.25,
    pearlFall: .4, pearlPay: 250, stones: [0, 3, 4], stoneLife: 5, stoneLen: 18, bed: [[96, 248], [324, 248], [156, 284], [264, 284]], bedFall: .5, bank: 1.2, bankDamage: 3,
    eggT: 1.1, eggH: 64, eggDist: 84, eggAt: [90, 35, 145, 10, 170], keeperR: 13 };
  // A mark clear of every open piece now and `ahead` s from now (flowers fall; she and her parts follow her forecast).
  // Unlike Morel's rule, her own body counts: once she has sunk near the marks' floor (dangerY - 190), a mark below her
  // would land on her.
  function fossilClear(game, s, m, ahead) {
    const later = positions(s, ahead);
    return game.buds.every(p => {
      if (!open(p) || p.hidden || p.ghost) return true;
      const pose = p.boss || p.bossPart ? later.get(p.id) : null, gap = p.r + m.r + 6;
      if (Math.hypot(p.x - m.x, p.y - m.y) < gap) return false;
      return Math.hypot((pose ? pose.x : p.x) - m.x, (pose ? pose.y : p.y + game.descentSpeed * (p.fall || 1) * ahead) - m.y) >= gap;
    });
  }
  // Marks round where she will be when the tell ends, `dist` px out at each angle (degrees, 90 is straight down).
  function fossilMarks(game, s, degs, dist, r, role, ahead) {
    const q = positions(s, TELEGRAPH).get(s.boss.id);
    return degs.map(deg => {
      const a = deg * Math.PI / 180;
      return { x: clamp(q.x + dist * Math.cos(a), 34 + r, 386 - r), y: Math.min(q.y + dist * Math.sin(a), game.dangerY - 190), r, role };
    }).filter(m => fossilClear(game, s, m, ahead));
  }
  // The buds Petrify would take: safe plain flowers outside the shell spell and the amber, lowest first on each side, left
  // and right in turn.
  function fossilStoneTargets(game, s, count) {
    const spell = new Set(flowerTargets(game, s).map(t => t.id));
    const ok = game.buds.filter(p => safeFlower(game, p, TELEGRAPH + FOSSIL.stoneLife) && !p.amberBy && !p.stoned && !spell.has(p.id));
    const order = (a, b) => b.y - a.y || (a.id < b.id ? -1 : 1), left = ok.filter(p => p.x < 210).sort(order), right = ok.filter(p => p.x >= 210).sort(order), picks = [];
    for (let k = 0; picks.length < count && (left.length || right.length); k++) { const side = (k % 2 ? right : left).length ? (k % 2 ? right : left) : (k % 2 ? left : right); picks.push(side.shift()); }
    return picks;
  }
  // A slab's angle: its face turned to send a straight shot from the launcher on to where she is now.
  function fossilFace(game, x, y, q) {
    const lx = game.launcher.x - x, ly = game.launcher.y - y, ll = Math.hypot(lx, ly) || 1, qx = q.x - x, qy = q.y - y, ql = Math.hypot(qx, qy) || 1;
    return Math.atan2(ly / ll + qy / ql, lx / ll + qx / ql) + Math.PI / 2;
  }
  function fossilRise(game, s) {
    const by = Math.min(FOSSIL.lift, Math.max(0, s.drift - (s.rise ? s.rise.by : 0)));
    if (s.rise) return;
    if (by < 1) return;
    s.rise = { at: s.kitAge, by }; after(s, FOSSIL.liftT, 'risen', s.rise);
  }
  kit('fossil', {
    hp: 32,
    moods: ['Regal', 'Stony', 'Brooding'],
    stageText: [null, 'The Ammonite Queen grows stony!', 'The Ammonite Queen is brooding!'],
    text: { pearls: 'Pearl volley! Catch one in the air.', petrify: 'Stone buds! Bank a seed off a slab.', hatch: 'An amber egg! Break the keeper.' },
    moves: [['fossil', 'pearls'], ['petrify', 'fossil', 'pearls'], ['hatch', 'pearls', 'petrify', 'fossil']],
    init(game, s) { s.rise = null; s.pearls = 0; },
    stage(game, s) { if (s.tier === 2) s.lockSpin = FOSSIL.lockS3; },
    rise(s, clock) { const r = s.rise; return r ? r.by * Foes.smooth((clock - r.at) / FOSSIL.liftT) : 0; },
    plan: {
      pearls(game, s) {
        if (s.parts.some(p => p.bossPart === 'pearl' && !p.bloomed)) return null;
        const marks = fossilMarks(game, s, FOSSIL.pearlAt, FOSSIL.pearlDist, 11, 'pearl', TELEGRAPH + FOSSIL.pearlT);
        return marks.length ? { targets: marks } : null;
      },
      petrify(game, s) {
        // Each slab's angle is fixed now from where she will be when the tell ends, so the ghost slab the tell draws is the slab.
        const want = FOSSIL.stones[s.tier], q = positions(s, TELEGRAPH).get(s.boss.id), sink = game.descentSpeed * TELEGRAPH;
        const picks = fossilStoneTargets(game, s, want).map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r + 6, role: 'stone', angle: fossilFace(game, p.x, p.y + sink * (p.fall || 1), q) }));
        // An empty bed is topped up: slabs rise from the seabed with a bud asleep inside each (they thaw into plain buds).
        for (const [x, y] of FOSSIL.bed) {
          if (picks.length >= want) break;
          const m = { x, y, r: 17, role: 'stone', bed: true, angle: fossilFace(game, x, y, q) };
          if (picks.every(t => Math.hypot(t.x - x, t.y - y) > t.r + m.r + 6) && fossilClear(game, s, m, TELEGRAPH + FOSSIL.stoneLife)) picks.push(m);
        }
        return picks.length >= 2 ? { targets: picks } : null;
      },
      hatch(game, s) {
        if (game.buds.some(p => p.foe === 'amberkeeper' && p.bossSource === s.boss.id && !p.bloomed)) return null;
        // Straight below her if that is clear, else down to one side, else level beside her (the first clear of FOSSIL.eggAt).
        const [m] = fossilMarks(game, s, FOSSIL.eggAt, FOSSIL.eggDist, FOSSIL.keeperR, 'egg', TELEGRAPH + FOSSIL.eggT);
        return m ? { targets: [m] } : null;
      }
    },
    act: {
      fossil(game, s, w) { legacyAct(game, s, w); fossilRise(game, s); },
      pearls(game, s, w) {
        fossilRise(game, s);
        const b = s.boss, marks = w.targets.filter(t => t.role === 'pearl' && fossilClear(game, s, t, FOSSIL.pearlT));
        w.targets = [...marks, ...w.targets.filter(t => t.role !== 'pearl')]; if (!marks.length) { w.quiet = true; return; }
        const flying = marks.map((m, i) => part(game, 'pearl', b.x, b.y, FOSSIL.pearlR, 1, { t0: s.kitAge, T: FOSSIL.pearlT, x0: b.x, y0: b.y, x1: m.x, y1: m.y, h: FOSSIL.pearlH, slot: i, sunBonus: 1, type: 'lilac' }));
        s.pearls++; after(s, FOSSIL.pearlT, 'pearl', flying);
      },
      petrify(game, s, w) {
        fossilRise(game, s);
        const b = s.boss, made = [];
        for (const t of w.targets.filter(t => t.role === 'stone')) {
          if (t.bed) {
            // A bare-bed slab: a fossil bud asleep in stone; it falls with the board and thaws into a plain one-hit bud.
            if (!fossilClear(game, s, t, 0)) continue;
            const id = `${b.id}-bed-${s.serial++}`;
            game.buds.push({ id, group: id, x: t.x, y: t.y, baseX: t.x, startY: t.y, r: 11, hp: 1, maxHp: 1, type: ['gold', 'coral', 'lilac', 'sky', 'poppy'][Math.floor(Foes.hash01(id, 1) * 5)],
              relay: false, fall: FOSSIL.bedFall, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, spawnAt: game.time, bossSummon: true, bossSource: b.id, fossilBed: true });
            t.id = id;
          }
          const p = game.buds.find(q => q.id === t.id);
          if (!p || p.bloomed || p.hidden || p.amberBy || p.bossFlowerEffect || p.stoned) continue;
          p.hidden = true; p.stoned = b.id;
          game.bumpers.push({ id: b.id + '-stone-' + s.serial++, kind: 'rock', bossWall: true, bossMirror: true, bossStone: true, kitDrawn: true, x: p.x, y: p.y, baseX: p.x,
            length: FOSSIL.stoneLen, angle: t.angle ?? fossilFace(game, p.x, p.y, b), host: p.id, r: p.r, type: p.type, t0: s.kitAge, kitUntil: s.kitAge + FOSSIL.stoneLife, expires: Infinity, flashAt: null, flashSeen: null });
          made.push(p.id);
        }
        if (!made.length) { w.quiet = true; return; }
        after(s, FOSSIL.stoneLife, 'thaw', made);
        game.event('bossAbility', { kind: s.kind, move: 'petrify', act: 'stone', x: b.x, y: b.y, ids: made });
      },
      hatch(game, s, w) {
        fossilRise(game, s);
        const b = s.boss, m = w.targets.find(t => t.role === 'egg');
        if (!m || !fossilClear(game, s, m, FOSSIL.eggT)) { w.quiet = true; return; }
        lob(s, 'egg', b.x, b.y, m.x, m.y, FOSSIL.eggT, { h: FOSSIL.eggH }); after(s, FOSSIL.eggT, 'hatch', m);
      }
    },
    timer: {
      risen(game, s, r) { if (s.rise !== r) return; s.drift = Math.max(0, s.drift - r.by); s.rise = null; },
      pearl(game, s, flying) {
        const b = s.boss, landed = [];
        for (const p of flying) {
          if (p.bloomed) continue;
          close(game, s, p);
          if (!clearSpot(game, p.x1, p.y1, 11, b)) continue;
          const id = `${b.id}-pearl-${s.serial++}`;
          game.buds.push({ id, group: id, x: p.x1, y: p.y1, baseX: p.x1, startY: p.y1, r: 11, hp: 1, maxHp: 1, type: 'lilac', relay: false, fall: FOSSIL.pearlFall, sway: 0,
            shell: true, shellAngle: Foes.hash01(id, 0) * TAU, shellSpin: FOSSIL.pearlSpin * (p.slot % 2 ? -1 : 1), hitAt: -100, bloomed: false, bloomAt: -100, spawnAt: game.time,
            bossSummon: true, bossSource: b.id, pearl: true });
          landed.push({ x: p.x1, y: p.y1 });
        }
        if (landed.length) { s.summons++; game.event('bossAbility', { kind: s.kind, move: 'pearls', act: 'land', x: landed[0].x, y: landed[0].y, marks: landed }); }
      },
      thaw(game, s, ids) {
        const woke = [];
        for (const id of ids) { const p = game.buds.find(q => q.id === id); if (p && p.stoned) { p.hidden = false; p.stoned = null; woke.push({ id: p.id, x: p.x, y: p.y, r: p.r }); } }
        if (woke.length) game.event('bossAbility', { kind: s.kind, move: 'petrify', act: 'thaw', x: s.boss.x, y: s.boss.y, n: woke.length, marks: woke });
      },
      hatch(game, s, m) {
        const b = s.boss;
        if (!clearSpot(game, m.x, m.y, m.r, b)) return;
        const [keeper] = Foes.make('amberkeeper', ['amberkeeper', m.x, m.y, {}], `${b.id}-egg-${s.serial++}`, 0);
        if (!keeper) return;
        keeper.bossSummon = true; keeper.bossSource = b.id; Foes.place(game, keeper); s.summons++;
        game.event('foe', { kind: 'amberkeeper:hatch', bud: keeper, x: m.x, y: m.y });
        game.event('bossAbility', { kind: s.kind, move: 'hatch', act: 'hatch', x: m.x, y: m.y });
      }
    },
    pose(s, p, bx, by, clock) {
      if (p.bossPart !== 'pearl') return null;
      if (p.bloomed) return { x: p.x, y: p.y };
      const at = Foes.lobAt(p.x0, p.y0, p.x1, p.y1, p.T, clock - p.t0, p.h); return { x: at.x, y: at.y };
    },
    step(game, s) {
      for (const m of game.bumpers) {
        if (!m.bossStone) continue;
        const host = game.buds.find(p => p.id === m.host);
        if (!host || host.bloomed) { m.kitUntil = Math.min(m.kitUntil, s.kitAge); if (host) { host.hidden = false; host.stoned = null; } continue; }
        m.x = m.baseX = host.x; m.y = host.y;
        if (m.flashAt != null && m.flashAt !== m.flashSeen) { m.flashSeen = m.flashAt; game.event('bossAbility', { kind: s.kind, move: 'petrify', act: 'clack', x: m.x, y: m.y }); }
      }
    },
    resolve(game, s, bud, chain, seed, hit) {
      if (bud.bossPart === 'pearl') {
        bud.caught = Foes.direct(game, chain, Foes.credited(game, chain), seed);
        return { target: bud, damage: 1 };
      }
      // Fossil bank: a seed that banked off a slab in the last FOSSIL.bank s and gets through her gaps lands for three.
      if (bud !== s.boss || chain || !game.striker || seed.power || game.powerPart || seed.mirrorAt == null || game.time - seed.mirrorAt > FOSSIL.bank) return null;
      if (!canHit(game, bud, hit, seed)) return null;
      s.hits++; s.crits++;
      game.event('bossCritical', { kind: s.kind, bud, damage: FOSSIL.bankDamage, via: 'fossil' });
      game.event('bossAbility', { kind: s.kind, move: 'petrify', act: 'bank', x: bud.x, y: bud.y });
      return { target: bud, damage: FOSSIL.bankDamage };
    },
    bloomed(game, s, bud) {
      if (bud.bossPart !== 'pearl') return false;
      if (bud.caught) {
        const bonus = Math.round(FOSSIL.pearlPay * game.tempo); game.score += bonus;
        game.event('bossAbility', { kind: s.kind, move: 'pearls', act: 'catch', x: bud.x, y: bud.y, bonus });
      }
      return true;
    },
    targets(game, s, list) {
      for (const t of list) if (t.bud.bossPart === 'pearl') t.priority = 70;
      for (const p of game.buds) if ((p.pearl || p.fossilBed) && !p.bloomed && !p.hidden && p.bossSource === s.boss.id) list.push({ bud: p, priority: 55, reason: p.pearl ? 'pearl' : 'bed' });
    },
    cleanup(game, s) { s.rise = null; for (const p of game.buds) if (p.stoned) { p.hidden = false; p.stoned = null; } }
  });

  // ── Ember Rose (Level 7, `ember`) ──
  const EMBER = { alcove: [128, 292], ringR: 18, ringTop: 52, ringLow: 372, ringLife: 6, hide: .45, cinderR: 9, cinderAge: .4, spit: [30, 18],
    cinderFall: 42, cinderSway: 14, cinderW: 2.4, cinderCap: 4, coalY: 404, coalLen: 26, coalLife: 4, coalCap: 3,
    shove: 16, room: 70, clicks: [.43, .86], ole: 1.2, oleDamage: 2, trio: [-48, 0, 48], trioDrop: 128, trioSway: 26,
    rocket: 3, ring: 3, tunnel: 1, lift: 1, petalGap: 58 };
  const emberSmooth = p => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
  const emberRings = game => (game.gates || []).filter(g => g.bossRing);
  // A seed whose last tunnel hop was one of her rings (both mouths are stamped with the hop's time).
  const emberRingShot = (game, seed) => (seed.gateHops || 0) > 0 && emberRings(game).some(g => g.lastUsed === seed.gateAt);
  function emberCinderPose(p, clock) {
    const u = clock - p.born, k = emberSmooth(u / EMBER.cinderAge), sx = p.x0 + p.side * EMBER.spit[0], sy = p.y0 + EMBER.spit[1];
    if (u < EMBER.cinderAge) return { x: p.x0 + (sx - p.x0) * k, y: p.y0 + (sy - p.y0) * k };
    const v = u - EMBER.cinderAge;
    return { x: clamp(sx + EMBER.cinderSway * Math.sin(EMBER.cinderW * v), 22 + p.r, 398 - p.r), y: sy + EMBER.cinderFall * v };
  }
  kit('ember', {
    hp: 78,
    moods: ['Flickering', 'Dancing', 'Blazing'],
    stageText: [null, 'Ember Rose wants to dance!', 'Ember Rose is blazing!'],
    text: { rings: 'Fire rings! Shoot through to reach her.', stomp: 'Clack, clack, clack... STOMP!', barrage: 'Whizzbangs! Light one under her.' },
    moves: [['ember', 'rings'], ['stomp', 'rings', 'ember'], ['barrage', 'stomp', 'rings']],
    init(game, s) { s.cinders = 0; },
    // The boss wave's hint (depths.js: 'Tunnel hits count triple.') is only true while Flickering; each new mood says what reaches her now.
    stage(game, s) { game.waveHint = ['', 'Fire rings hit triple now. Tunnels hit once.', 'Tunnels too hot! Use fire rings, Olé or rockets.'][s.tier] || game.waveHint; },
    plan: {
      rings(game, s, b) {
        const at = positions(s, TELEGRAPH).get(b.id), to = at.x < 210 ? EMBER.alcove[1] : EMBER.alcove[0];
        // Ring A keeps clear of the launcher's petal (the leaf at y 350 reaches y 373), so the way in is never blocked by it.
        let ax = clamp(at.x, 140, 280); const petal = (game.bumpers || []).find(r => r.id === 'petal');
        if (petal && Math.abs(petal.y - EMBER.ringLow) < 60 && Math.abs(ax - petal.x) < EMBER.petalGap) ax = petal.x + (ax < petal.x ? -1 : 1) * EMBER.petalGap;
        const a = { x: ax, y: EMBER.ringLow, r: EMBER.ringR, role: 'ringA' };
        return { targets: [a, { x: to, y: EMBER.ringTop, r: EMBER.ringR, role: 'ringB' }] };
      },
      stomp(game, s, b) {
        // Three castanet clicks on the kit clock (0, .43, .86 s), then the stomp at the tell's end (1.3 s).
        [0, ...EMBER.clicks].forEach((t, i) => after(s, t, 'click', { n: i + 1 }));
        const at = positions(s, TELEGRAPH).get(b.id); return { targets: [{ x: at.x, y: at.y, r: b.r + 18, role: 'stomp' }] };
      },
      barrage(game, s, b) {
        const at = positions(s, TELEGRAPH).get(b.id), y = Math.min(at.y + EMBER.trioDrop, 300 - 12);
        const spots = EMBER.trio.map(dx => ({ x: clamp(at.x + dx, 60, 360), y, r: 14, role: 'whizz' })).filter(t => clearSpot(game, t.x, t.y, 20));
        return spots.length ? { targets: spots } : null;
      }
    },
    act: {
      rings(game, s, w) {
        const b = s.boss, A = w.targets.find(t => t.role === 'ringA'), B = w.targets.find(t => t.role === 'ringB');
        game.gates = game.gates.filter(g => !g.bossRing);
        const life = { bossMoon: true, bossRing: true, kitDrawn: true, kitAt: s.kitAge, kitUntil: s.kitAge + EMBER.ringLife, expires: Infinity, lastUsed: -100 };
        game.gates.push({ id: b.id + '-ring-a', pair: b.id + '-ring-b', x: A.x, y: A.y, r: EMBER.ringR, angle: Math.atan2(A.y - 498, A.x - 210), ...life },
          { id: b.id + '-ring-b', pair: b.id + '-ring-a', x: B.x, y: B.y, r: EMBER.ringR, angle: Math.PI / 2, ...life });
        s.ringFrom = { x: b.x, y: b.y }; // the art's teleport dive flies from here into ring A
        s.mode = 'ring'; s.vulnerable = false; b.hidden = true; b.visible = false;
        after(s, EMBER.hide, 'land', { x: B.x });
      },
      stomp(game, s, w) {
        const b = s.boss, line = game.dangerY - EMBER.room;
        let n = 0;
        // Lowest first, so each flower stops a spacing (a.r + b.r + 1) above whatever already sits below it.
        const list = game.buds.filter(p => open(p) && !p.hidden && !p.ghost).sort((p, q) => q.y - p.y || (p.id < q.id ? -1 : 1));
        for (const p of list) {
          if (p.boss || p.bossPart || p.carried || (p.foe && Foes && Foes.owns(p))) continue;
          let y = Math.min(p.y + EMBER.shove, line - p.r);
          for (const q of list) {
            if (q === p || q.y <= p.y) continue;
            const dx = Math.abs(q.x - p.x), gap = p.r + q.r + 1;
            if (dx < gap) y = Math.min(y, q.y - Math.sqrt(gap * gap - dx * dx));
          }
          if (y > p.y) { p.y = y; n++; }
        }
        s.mode = 'ole'; s.vulnerable = true; s.modeUntil = s.stunUntil = s.age + EMBER.ole; s.diveTo = b.x;
        game.event('bossAbility', { kind: s.kind, move: 'stomp', act: 'stomp', x: b.x, y: b.y, n });
      },
      barrage(game, s, w) {
        const group = `${s.boss.id}-barrage-${s.serial++}`;
        w.targets.filter(t => t.role === 'whizz' && clearSpot(game, t.x, t.y, 14)).forEach((t, i) => {
          const [bud] = Foes.make('whizzbang', ['whizzbang', t.x, t.y, { sway: EMBER.trioSway }], group, i, null, null);
          if (!bud) return;
          bud.group = group; bud.swayPhase = TAU * Foes.hash01(group, 7); bud.bossSummon = true; bud.bossSource = s.boss.id;
          Foes.place(game, bud);
        });
        s.summons++;
      }
    },
    timer: {
      click(game, s, t) { game.event('bossAbility', { kind: s.kind, move: 'stomp', act: 'click', n: t.n, x: s.boss.x, y: s.boss.y }); },
      land(game, s, t) {
        const b = s.boss;
        s.baseX = t.x - offset(s.kind, s.moveAge).x; s.drift = Math.max(0, s.drift - 400 * EMBER.lift); s.baseY = b.startY;
        b.hidden = false; b.visible = true; s.mode = 'flame'; s.vulnerable = false;
        const map = positions(s, 0).get(b.id); b.x = map.x; b.y = map.y;
        game.event('bossAbility', { kind: s.kind, move: 'rings', act: 'land', x: b.x, y: b.y });
      }
    },
    pose(s, p, bx, by, clock) { return p.bossPart === 'cinder' ? emberCinderPose(p, clock) : null; },
    step(game, s, dt) {
      // Olé and the legacy dive are timed on s.age; a Lullaby holds them as it holds the kit clock.
      if (game.lullaby > 0 && (s.mode === 'ole' || s.mode === 'dive')) { s.modeUntil += dt; if (s.mode === 'ole') s.stunUntil += dt; else s.diveAt += dt; }
      // A mood change announced mid-Olé moves its end (schedule); she stays stunned to the end, so she never drifts and snaps back.
      if (s.mode === 'ole' && s.stunUntil < s.modeUntil) s.stunUntil = s.modeUntil;
      for (const p of s.parts) {
        if (p.bossPart !== 'cinder' || p.bloomed) continue;
        if (p.ghost && s.kitAge - p.born >= EMBER.cinderAge) p.ghost = false;
        if (p.y + p.r < EMBER.coalY - 6) continue;
        close(game, s, p);
        // A coal never plugs a tunnel mouth: it rolls off to the near side, or goes out if there is no room.
        const onMouth = x => (game.gates || []).find(g => Math.abs(g.y - EMBER.coalY) < g.r + 8 && Math.abs(g.x - x) < g.r + EMBER.coalLen / 2 + 4);
        let x = p.x; const g = onMouth(x);
        if (g) x = g.x + (p.x < g.x ? -1 : 1) * (g.r + EMBER.coalLen / 2 + 4);
        const out = x < 28 + EMBER.coalLen / 2 || x > 392 - EMBER.coalLen / 2 || Boolean(onMouth(x));
        if (!out) {
          const coals = game.bumpers.filter(r => r.bossCoal);
          if (coals.length >= EMBER.coalCap) game.bumpers = game.bumpers.filter(r => r !== coals[0]);
          game.bumpers.push({ id: `${s.boss.id}-coal-${s.serial++}`, kind: 'rock', bossWall: true, bossCoal: true, kitDrawn: true, x, y: EMBER.coalY, baseX: x,
            length: EMBER.coalLen, angle: 0, kitAt: s.kitAge, kitUntil: s.kitAge + EMBER.coalLife, expires: Infinity });
        }
        game.event('bossAbility', { kind: s.kind, move: 'cinder', act: 'coal', x: out ? p.x : x, y: EMBER.coalY, out });
      }
      if (s.parts.some(p => p.bossPart === 'cinder' && p.bloomed && game.time - p.bloomAt > 1)) {
        const gone = new Set(s.parts.filter(p => p.bossPart === 'cinder' && p.bloomed && game.time - p.bloomAt > 1));
        s.parts = s.parts.filter(p => !gone.has(p)); game.buds = game.buds.filter(p => !gone.has(p));
      }
    },
    burned(game, s, seed) {
      if (s.parts.filter(p => p.bossPart === 'cinder' && !p.bloomed).length >= EMBER.cinderCap) return;
      const b = s.boss, side = (seed.x || b.x) < b.x ? -1 : 1, x0 = clamp(seed.x || b.x, 40, 380), y0 = seed.y || b.y + b.r;
      part(game, 'cinder', x0, y0, EMBER.cinderR, 1, { born: s.kitAge, x0, y0, side, ghost: true, sunBonus: 1, type: 'gold' });
      s.cinders++;
    },
    canHit(game, s, bud, hit, seed) {
      if (bud.id !== s.boss.id) return undefined;
      if (s.mode === 'ole' || s.mode === 'dive') return true;
      if (s.tier >= 2 && (seed.gateHops || hit.gateHops || 0) > 0 && !(seed.ring || emberRingShot(game, seed))) return false;
      return undefined;
    },
    resolve(game, s, bud, chain, seed) {
      if (chain && game.due && game.due.via === 'whizz' && bud === s.boss && !bud.hidden) {
        s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: EMBER.rocket, via: 'whizz' }); return { target: bud, damage: EMBER.rocket };
      }
      if (!s.tier || bud !== s.boss || chain || !game.striker || seed.power) return null;
      if (emberRingShot(game, seed)) { s.crits++; s.hits++; game.event('bossCritical', { kind: s.kind, bud, damage: EMBER.ring, via: 'ring' }); return { target: bud, damage: EMBER.ring }; }
      if (s.mode === 'ole') { s.crits++; s.hits++; game.event('bossCritical', { kind: s.kind, bud, damage: EMBER.oleDamage, via: 'ole' }); return { target: bud, damage: EMBER.oleDamage }; }
      if (s.mode === 'dive') return null;
      if ((seed.gateHops || 0) > 0 && s.tier < 2) { s.hits++; return { target: bud, damage: EMBER.tunnel }; }
      return null;
    },
    bloomed(game, s, bud) {
      if (bud.bossPart !== 'cinder') return false;
      game.event('bossAbility', { kind: s.kind, move: 'cinder', act: 'catch', x: bud.x, y: bud.y });
      return true;
    },
    targets(game, s, list) {
      for (const t of list) {
        if (t.bud.bossPart === 'cinder') { t.priority = 55 + Math.round(40 * clamp((t.bud.y - 200) / 200, 0, 1)); t.reason = 'cinder'; }
        if (t.bud.id === s.boss.id && s.mode === 'ole') t.priority = 85;
      }
    },
    cleanup(game, s) { game.bumpers = game.bumpers.filter(r => !r.bossCoal); s.boss.hidden = false; s.boss.visible = true; }
  });

  // ── Geode King (Level 8, `geode`) ──
  // A stout old king of the mine: a rough grey crust of four plates round a glowing amethyst heart, a crown of crystal
  // points, and a miner's lantern on his crown. The crust is his own as always (a seed through a broken plate's quarter
  // lands double). Every move but the Magnet Heart regrows the plates that are due, exactly as his old move did: due
  // GEODE.regrow[tier] s after they break (8 s while Proud, at once after), and each mood makes them tougher
  // (GEODE.plateHp). Every move heaves him up GEODE.lift px, or back up to GEODE.deep px under where he started if he has
  // sunk lower (never above his start), so a long fight never sinks him onto the shoulders or the line, and a grumpier
  // king moves sooner (GEODE.pause).
  //   Proud (tier 0): his old toss (the crust grows back, three gems land at the top), then, new, the Pyrite Toss: he
  //     lobs a handful of gems along a drawn arc to the top of the board, and GEODE.pyrites[tier] of them are pyrite,
  //     fool's gold: square, brassy, sly. A seed's own touch crumbles a pyrite and glues his newest broken plate back on
  //     ("Fool's gold!"); powers and uncredited strikes crumble it quietly; a credited chain passes it by. It never
  //     costs a life and it fades at the line.
  //   Grumbly (tier 1): opens with the Gem Lob: a big gem lobbed on a shown arc (GEODE.lobT s) at one of the launcher's
  //     shoulders. A seed that meets it in the air is a "Nice catch!" (it blooms there: +1 sun and a bonus). If it lands
  //     it is a burr: a spiky GEODE.burrLen px bumper on that shoulder for GEODE.burrLife s that turns seeds aimed through
  //     it back down, until a seed knocks it off ("Knocked off!").
  //   Magnetic (tier 2): opens with the Magnet Heart: his heart becomes a Lodestone (foes.js fields/pull, the same field):
  //     he plants his feet for GEODE.magLife s and a ring of GEODE.magR px shows round him with a needle of light spinning
  //     on his rim. Seeds that fly through the ring on the needle's side curl in toward the needle's tip; one that lands
  //     where his crust is broken is a "Magnet shot!" for GEODE.magCrit. Loose gems within GEODE.gemPull px when the tell
  //     ends fly into him and each glues a broken plate back (pop them during the tell). Two gems lob at once from now on.
  // Lobs, timers, the field, pyrite falls and burrs all run on the kit clock (a Lullaby holds them); every choice comes
  // from the board, s.cycle and hash01.
  const GEODE = { hp: 88, lift: 24, deep: 150, liftT: .8, gemR: 10, gemFall: .85, tossT: .9, tossH: 46, toss: [[0, -16], [-20, 14], [20, 14], [0, 40]],
    pyrites: [1, 1, 2], tossN: [3, 4, 4], lobT: 2.2, lobH: 72, lobR: 10, shoulders: [[150, 404], [270, 404]], burrLen: 30, burrLife: 6,
    catchPay: 300, knockPay: 150, plateHp: [2, 3, 3], regrow: [8, 0, 0], magR: 100, magW: 34, magJaw: 1.3, magSpin: 1.6, magLife: 6, magCrit: 3, magCurl: .5, gemPull: 140, magRest: .4, pause: [null, 4.75, 4.25] };
  // A grumpier king moves sooner (seconds between moves, after the tier pace; tier 0 keeps his old 7.25 s).
  const geodePause = s => GEODE.pause[s.tier] == null ? undefined : GEODE.pause[s.tier] / TIER_PACE[s.tier];
  const geodePlates = s => s.parts.filter(p => p.bossPart === 'plate');
  // The plates due back by the end of a tell, as warning targets (the old move's own marks).
  const geodeDue = (game, s) => geodePlates(s).filter(p => p.bloomed && p.regrowAt <= game.time + TELEGRAPH).map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'plate' }));
  function geodeRegrow(game, s) { for (const p of geodePlates(s)) if (p.bloomed && p.regrowAt <= game.time) revive(p, game); }
  // Glue the most recently broken plate back on (pyrite, a pulled gem). Returns it, or null when the crust is whole.
  function geodeGlue(game, s) {
    const p = geodePlates(s).filter(q => q.bloomed).sort((a, b) => b.bloomAt - a.bloomAt || a.slot - b.slot)[0];
    if (!p) return null;
    revive(p, game); return p;
  }
  function geodeRise(game, s) {
    if (s.rise) return;
    // A slow fight sinks him faster than GEODE.lift a move, so past GEODE.deep the heave takes him back up to it.
    const by = Math.min(Math.max(GEODE.lift, s.drift - GEODE.deep), Math.max(0, s.drift));
    if (by < 1) return;
    s.rise = { at: s.kitAge, by }; after(s, GEODE.liftT, 'risen', s.rise);
  }
  // Where a toss lands: the old move's landing spot (y 70), on the side away from where he will be when it lands (so
  // his own crust never takes a spot), one mark per piece.
  function geodeTossMarks(game, s) {
    const at = positions(s, TELEGRAPH + GEODE.tossT).get(s.boss.id), place = landing(game, at.x < 210 ? 320 : 100, 32), n = GEODE.tossN[s.tier];
    if (!place) return [];
    const pick = Math.floor(Foes.hash01(s.boss.id, s.action * 7 + s.tier) * n);
    return GEODE.toss.slice(0, n).map(([dx, dy], i) => ({ x: clamp(place.x + dx, 34, 386), y: place.y + dy, r: GEODE.gemR, role: 'toss',
      pyrite: (i - pick + n) % n < GEODE.pyrites[s.tier] })).filter(m => clearSpot(game, m.x, m.y, m.r + 4));
  }
  kit('geode', {
    hp: GEODE.hp,
    moods: ['Proud', 'Grumbly', 'Magnetic'],
    stageText: [null, 'The Geode King grumbles!', 'The Geode King turns magnetic!'],
    text: { pyrite: "Fool's gold! Pop only the sparkly gems.", lob: 'Gem lob! Catch them before they land.', magnet: 'Magnet heart! Shoot when the needle finds a gap.' },
    moves: [['geode', 'pyrite'], ['lob', 'pyrite', 'geode'], ['magnet', 'lob', 'pyrite', 'geode']],
    init(game, s) { s.rise = null; s.magnet = null; },
    // The crust thickens with each mood: every plate takes GEODE.plateHp[tier] (a whole one gains a ring now).
    stage(game, s) { for (const p of geodePlates(s)) { p.maxHp = GEODE.plateHp[s.tier]; if (!p.bloomed) p.hp = Math.min(p.maxHp, p.hp + 1); } },
    rise(s, clock) { const r = s.rise; return r ? r.by * Foes.smooth((clock - r.at) / GEODE.liftT) : 0; },
    plan: {
      pyrite(game, s) {
        const marks = geodeTossMarks(game, s), plates = geodeDue(game, s);
        if (!marks.length && !plates.length) return null;
        return { targets: [...plates, ...marks], text: marks.length ? null : TEXT.geode };
      },
      lob(game, s) {
        const busy = side => game.bumpers.some(m => m.bossBurr && m.side === side) || s.parts.some(p => p.bossPart === 'lobgem' && !p.bloomed && p.side === side);
        const sides = (s.tier >= 2 ? [0, 1] : [s.cycle % 2]).filter(i => !busy(i));
        if (!sides.length) return null;
        const marks = sides.map(i => ({ x: GEODE.shoulders[i][0], y: GEODE.shoulders[i][1], r: 16, role: 'shoulder', side: i }));
        return { targets: [...geodeDue(game, s), ...marks] };
      },
      magnet(game, s) {
        // His crust is not regrown for this move: the gems he pulls in glue the broken plates back instead. With no
        // gap there is nothing to shoot through (his plates are iron while it pulls), so he rests and moves on.
        const at = positions(s, TELEGRAPH).get(s.boss.id), broken = geodePlates(s).filter(p => p.bloomed).length;
        if (s.magnet || !broken) return null;
        // Only loose sparkly gems fly in (popping them during the tell is the answer); fool's gold left alone stays put.
        const pulls = game.buds.filter(p => p.gem && !p.bossPart && !p.bloomed && !p.hidden && !p.ghost && !p.inert && Math.hypot(p.x - at.x, p.y - at.y) <= GEODE.gemPull)
          .sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y) || (a.id < b.id ? -1 : 1)).slice(0, broken);
        return { targets: [{ x: at.x, y: at.y, r: GEODE.magR, role: 'magnet' }, ...pulls.map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'pull' }))] };
      }
    },
    act: {
      geode(game, s, w) { legacyAct(game, s, w); geodeRise(game, s); return geodePause(s); },
      pyrite(game, s, w) {
        geodeRegrow(game, s); geodeRise(game, s);
        const b = s.boss, marks = w.targets.filter(t => t.role === 'toss' && clearSpot(game, t.x, t.y, t.r + 4));
        if (!marks.length) return geodePause(s);
        for (const m of marks) lob(s, m.pyrite ? 'pyrite' : 'gem', b.x, b.y, m.x, m.y, GEODE.tossT, { h: GEODE.tossH });
        after(s, GEODE.tossT, 'toss', marks);
        return geodePause(s);
      },
      lob(game, s, w) {
        geodeRegrow(game, s); geodeRise(game, s);
        const b = s.boss, marks = w.targets.filter(t => t.role === 'shoulder');
        marks.forEach((m, i) => part(game, 'lobgem', b.x, b.y + b.r, GEODE.lobR, 1, { t0: s.kitAge, T: GEODE.lobT, x0: b.x, y0: b.y + b.r, x1: m.x, y1: m.y, h: GEODE.lobH,
          side: m.side, sunBonus: 1, type: ['sky', 'coral', 'gold', 'lilac', 'poppy'][(s.serial + i) % 5] }));
        after(s, GEODE.lobT, 'land', s.parts.filter(p => p.bossPart === 'lobgem' && p.t0 === s.kitAge));
        return geodePause(s);
      },
      magnet(game, s, w) {
        const b = s.boss, pulled = [];
        for (const t of w.targets.filter(t => t.role === 'pull')) {
          const p = game.buds.find(q => q.id === t.id);
          if (!p || p.bloomed) continue;
          if (p.bossPart) close(game, s, p); else { p.bloomed = p.popped = true; p.bloomAt = game.time; game.buds = game.buds.filter(q => q !== p); }
          const plate = geodeGlue(game, s); pulled.push({ x: t.x, y: t.y, plate: plate && plate.id });
        }
        // He plants his feet while his heart pulls (s.stunUntil holds his sway and his sinking; the field stays put).
        s.stunUntil = s.age + 1e9; s.magnet = { id: b.id, x: b.x, y: b.y, vy: 0, r: b.r, R: GEODE.magR, W: GEODE.magW, jaw: GEODE.magJaw,
          mid: Math.PI / 2, spin: GEODE.magSpin * (s.cycle % 2 ? -1 : 1), amp: 0, w: 0, ph: 0, t: 0, hold: 0, until: GEODE.magLife, t0: s.kitAge, boss: true };
        after(s, GEODE.magLife, 'unmagnet', s.magnet);
        if (pulled.length) game.event('bossAbility', { kind: s.kind, move: 'magnet', act: 'pull', x: b.x, y: b.y, marks: pulled });
        return (GEODE.magLife + GEODE.magRest) / TIER_PACE[s.tier];
      }
    },
    timer: {
      risen(game, s, r) { if (s.rise !== r) return; s.drift = Math.max(0, s.drift - r.by); s.rise = null; },
      toss(game, s, marks) {
        const b = s.boss, made = [], group = `${b.id}-toss-${s.serial++}`;
        for (const [i, m] of marks.entries()) {
          if (!clearSpot(game, m.x, m.y, m.r, b)) continue;
          if (m.pyrite) { made.push(part(game, 'pyrite', m.x, m.y, m.r, 1, { decoy: true, inert: true, pyrite: true, type: 'gold', t0: s.kitAge, sink: game.descentSpeed * GEODE.gemFall }));
            continue; }
          const p = { id: `${group}-${i}`, group, x: m.x, y: m.y, baseX: m.x, startY: m.y, r: m.r, type: ['sky', 'coral', 'lilac', 'poppy'][i % 4], hp: 1, maxHp: 1, relay: false,
            gem: true, shield: false, fall: GEODE.gemFall, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, spawnAt: game.time, bossSummon: true, bossSource: b.id };
          game.buds.push(p); made.push(p);
        }
        if (made.length) { s.summons++; game.event('bossAbility', { kind: s.kind, move: 'pyrite', act: 'land', x: marks[0].x, y: marks[0].y, n: made.length, fools: made.filter(p => p.pyrite).length }); }
      },
      land(game, s, flying) {
        for (const p of flying) {
          if (p.bloomed) continue;
          close(game, s, p);
          const x = p.x1, y = p.y1, angle = Math.atan2(y - game.launcher.y, x - game.launcher.x) + Math.PI / 2;
          game.bumpers.push({ id: `${s.boss.id}-burr-${s.serial++}`, kind: 'rock', bossWall: true, bossMirror: true, bossBurr: true, kitDrawn: true, x, y, baseX: x,
            length: GEODE.burrLen, angle, side: p.side, type: p.type, t0: s.kitAge, kitUntil: s.kitAge + GEODE.burrLife, expires: Infinity, flashAt: null, flashSeen: null });
          game.event('bossAbility', { kind: s.kind, move: 'lob', act: 'land', x, y, side: p.side });
        }
      },
      unmagnet(game, s, m) { if (s.magnet !== m) return; s.magnet = null; s.stunUntil = s.age; game.event('bossAbility', { kind: s.kind, move: 'magnet', act: 'end', x: s.boss.x, y: s.boss.y }); }
    },
    pose(s, p, bx, by, clock) {
      if (p.bossPart === 'lobgem') { if (p.bloomed) return { x: p.x, y: p.y }; const at = Foes.lobAt(p.x0, p.y0, p.x1, p.y1, p.T, clock - p.t0, p.h); return { x: at.x, y: at.y }; }
      if (p.bossPart === 'pyrite') return { x: p.baseX, y: p.startY + p.sink * Math.max(0, clock - p.t0) };
      return null;
    },
    step(game, s) {
      const m = s.magnet;
      if (m) { m.x = s.boss.x; m.y = s.boss.y; m.t = s.kitAge - m.t0; m.hold = s.lull; }
      // A seed that banks off a burr knocks it off the shoulder.
      for (const burr of game.bumpers) {
        if (!burr.bossBurr || burr.flashAt == null || burr.flashAt === burr.flashSeen) continue;
        burr.flashSeen = burr.flashAt; burr.kitUntil = s.kitAge;
        const bonus = Math.round(GEODE.knockPay * game.tempo); game.score += bonus;
        game.event('bossAbility', { kind: s.kind, move: 'lob', act: 'knock', x: burr.x, y: burr.y, bonus });
      }
      // Fool's gold fades at the line; it never costs a life.
      for (const p of s.parts) if (p.bossPart === 'pyrite' && !p.bloomed && p.y + p.r >= game.dangerY - 2) { close(game, s, p); game.event('bossAbility', { kind: s.kind, move: 'pyrite', act: 'fade', x: p.x, y: p.y }); }
    },
    // While his heart pulls, his plates are iron: a seed (a credited chain too) glances off them; powers still land.
    canHit(game, s, bud, hit, seed) { return bud.bossPart === 'plate' && s.magnet && !Foes.isPower(game, seed) ? false : undefined; },
    resolve(game, s, bud, chain, seed) {
      if (bud.bossPart === 'plate' && s.magnet && !game.striker && !(chain && Foes.credited(game, chain))) return { target: bud, damage: 1 }; // uncredited: plain
      if (bud.bossPart === 'lobgem') { bud.caught = Foes.direct(game, chain, Foes.credited(game, chain), seed); return { target: bud, damage: 1 }; }
      if (bud.bossPart !== 'pyrite') return null;
      const credited = Foes.credited(game, chain);
      if (chain && credited) return { blocked: true };
      close(game, s, bud);
      const fooled = Foes.direct(game, chain, credited, seed), plate = fooled ? geodeGlue(game, s) : null;
      game.event('bossAbility', { kind: s.kind, move: 'pyrite', act: fooled ? 'fool' : 'crumble', x: bud.x, y: bud.y, plate: plate && plate.id });
      return { blocked: true };
    },
    // Magnet shot: a seed his field curled in the last GEODE.magCurl s that lands through his broken crust.
    damage(game, s, bud, chain, result) {
      const seed = game.striker;
      if (chain || !seed || bud !== s.boss || result.target !== s.boss || Foes.isPower(game, seed) || seed.pullBy !== s.boss.id || !(game.time - seed.pullAt <= GEODE.magCurl)) return result;
      s.crits++;
      game.event('bossCritical', { kind: s.kind, bud, damage: GEODE.magCrit, via: 'magnet' });
      game.event('bossAbility', { kind: s.kind, move: 'magnet', act: 'shot', x: bud.x, y: bud.y });
      return { ...result, damage: GEODE.magCrit };
    },
    bloomed(game, s, bud) {
      // A broken plate is due back GEODE.regrow[tier] s after it breaks (8 s while Proud, at once later); it returns at his next move.
      if (bud.bossPart === 'plate') { bud.regrowAt = game.time + GEODE.regrow[s.tier]; return true; }
      if (bud.bossPart !== 'lobgem') return false;
      if (bud.caught) {
        const bonus = Math.round(GEODE.catchPay * game.tempo); game.score += bonus;
        game.event('bossAbility', { kind: s.kind, move: 'lob', act: 'catch', x: bud.x, y: bud.y, bonus });
      }
      return true;
    },
    targets(game, s, list) { for (const t of list) if (t.bud.bossPart === 'lobgem') t.priority = 70; },
    cleanup(game, s) {
      s.rise = null; s.magnet = null; s.stunUntil = 0;
      for (const p of [...s.parts]) if (p.bossPart === 'pyrite' || p.bossPart === 'lobgem') close(game, s, p);
    }
  });

  // ── Thornmother (Level 9, `briar`) ──
  // A rose guardian in a thorny skirt. Prickly, she plants her heart-vine patches as she always has (her skirt turns
  // shots from below until a patch is cut), and every other move she casts a Bramble Reel: dotted thorn vines creep out
  // to the nearest plain flowers for the 1.3 s tell, then reel them in to dock round her skirt, where each one heals her
  // +1 every 4 s (two drinks, at most +6 a reel) before she lets them drop. Blooming a docked flower snips its vine.
  // Smitten, she opens on Sweetheart Vines: a pair of Sweetheart Roses on a vine that heals her +1 every 4 s until they
  // bloom. Kiss them (both hit within the blush) and she is Lovestruck for 2.5 s: her skirt falls open and every seed on
  // her lands double. Wild, she opens on the Vine Lasso: five thorny knots slither from her skirt toward the launcher
  // side with more to aim at (70 px/s, wiggling). Plain knots turn seeds away; the pink bow (second from the head)
  // unties it (+1 sun). If the head arrives, the lasso wraps that side in a two-piece thorn arch for 4 s (y < 430).
  // Everything moves in closed form on the kit clock, so a Lullaby holds it all and the bot's forecast is the board.
  const THORN = {
    reel: { max: 3, top: 120, low: 330, reach: 230, slots: [[-46, 30], [0, 44], [46, 30]], T: 1.1, every: 4, cap: 6, drinks: 2, budR: 10, budHp: 2, high: 260, floor: 70 },
    sweet: { r: 36, gap: 48, every: 4, cap: 6, love: 2.5, damage: 2, lift: 160, fall: .7 },
    lasso: { knots: 5, bow: 1, gap: 22, r: 9, speed: 70, wig: 14, w: 4.2, phase: 1.6, drop: 10, R: 118, arch: [36, 58, 80], life: 4, wither: .3, crawl: 2.6, yank: 60 },
    pause: { reel: 6.5, sweet: 6.5, lasso: 6 }, float: .5
  };
  const thornEase = p => { p = clamp(p, 0, 1); return p * p * (3 - 2 * p); };
  // The arch's three corners on a side (0 left, 1 right): R px from the launcher at 36, 58 and 80 degrees up.
  const thornArch = side => THORN.lasso.arch.map(d => { const a = d * Math.PI / 180; return { x: 210 + (side ? 1 : -1) * THORN.lasso.R * Math.cos(a), y: 498 - THORN.lasso.R * Math.sin(a) }; });
  // A lasso knot at kit time `clock`: the head starts (knots - 1) x gap px down its line and crawls at speed px/s; knot k
  // trails k x gap behind, swaying wig px across the line (a wave running back down the rope), till the head arrives.
  function thornKnot(p, clock) {
    const L = THORN.lasso, t = Math.max(0, clock - p.born), head = Math.min(p.len, (L.knots - 1) * L.gap + L.speed * t), a = Math.max(0, head - p.k * L.gap);
    const w = L.wig * Math.sin(L.w * t - p.k * L.phase) * clamp(a / 40, 0, 1);
    return { x: p.sx + p.ux * a - p.uy * w, y: p.sy + p.uy * a + p.ux * w };
  }
  const thornReeled = s => s.carried.filter(p => p.carried && p.carried.reel && !p.bloomed);
  const thornLasso = s => s.parts.filter(p => p.bossPart === 'lasso' && !p.bloomed && !p.closed);
  // Her float (a kiss lifts her THORN.sweet.lift px, an untie THORN.lasso.yank px): the drift is committed at once and the
  // kit's rise (read by positions()) eases her pose up over THORN.float s of kit time, so the bot, the art and a Lullaby agree.
  // A breach (which resets her drift) ends the float: it is keyed to s.lostLives.
  const thornFloat = (s, clock) => { const f = s.float; return f && f.lives === s.lostLives ? f.by * (1 - thornEase((clock - f.at) / THORN.float)) : 0; };
  function thornLift(s, px) {
    const lift = Math.min(px, s.drift);
    if (!(lift > 0)) return;
    const left = thornFloat(s, s.kitAge);
    s.drift -= lift; s.float = { at: s.kitAge, by: left + lift, lives: s.lostLives };
  }
  function thornUntie(game, s, by) {
    for (const p of thornLasso(s)) if (p !== by) close(game, s, p);
    const l = s.lasso; s.lasso = null;
    if (l && by) { thornLift(s, THORN.lasso.yank); game.event('bossAbility', { kind: s.kind, move: 'lasso', act: 'untie', x: by.x, y: by.y, side: l.side }); }
  }
  kit('briar', {
    hp: 85,
    moods: ['Prickly', 'Smitten', 'Wild'],
    stageText: [null, 'Thornmother is in love!', 'Thornmother is running wild!'],
    text: { reel: 'Bramble reel! Snip the flowers off her vines.', sweet: 'Sweethearts! Hit both together to win her heart.', lasso: 'Vine lasso! Shoot the pink bow to untie it.' },
    moves: [['briar', 'reel'], ['sweet', 'briar', 'reel'], ['lasso', 'briar', 'sweet', 'reel']],
    init(game, s) { s.reel = null; s.vines = []; s.lasso = null; s.float = null; },
    // Negative while she floats: the drift is already committed, so her pose starts where she was and eases up to it.
    rise(s, clock) { const up = thornFloat(s, clock); return up ? -up : 0; },
    plan: {
      reel(game, s, b) {
        const R = THORN.reel;
        const at = positions(s, TELEGRAPH).get(b.id);
        // One reel at a time, and only while she is high enough that a full drink keeps the docked flowers off the line.
        if (s.reel || at.y > R.high) return legacyPlan(game, s, 'briar');
        const skip = new Set(flowerTargets(game, s).map(t => t.id));
        const near = p => Math.hypot(p.x - at.x, p.y - at.y);
        const list = game.buds.filter(p => plainFlower(p) && open(p) && !p.bossSummon && !p.briar && !p.healing && !p.regrowAt && !p.bossFlowerEffect && !skip.has(p.id)
          && p.y >= R.top && p.y <= R.low && near(p) <= R.reach).sort((p, q) => near(p) - near(q) || (p.id < q.id ? -1 : 1)).slice(0, R.max);
        if (list.length) return { targets: list.map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'reel' })) };
        // Nothing to reel: three rosebuds of her own sprout on her vines, already docked (the tell marks their slots).
        return { targets: R.slots.map(([ox, oy], k) => ({ x: at.x + ox, y: at.y + oy, r: R.budR, role: 'bud', slot: k })) };
      },
      sweet(game, s, b) {
        if (s.vines.some(v => !v.cut)) return thornReelOrPatch(game, s, b);
        const place = landing(game, s.action % 2 ? 320 : 100, THORN.sweet.r), g = THORN.sweet.gap / 2;
        if (!place) return null;
        return { targets: [{ x: place.x, y: place.y, r: THORN.sweet.r, role: 'sweet' }, { x: place.x - g, y: place.y, r: 11, role: 'rose' }, { x: place.x + g, y: place.y, r: 11, role: 'rose' }] };
      },
      lasso(game, s, b) {
        if (s.lasso || game.bumpers.some(p => p.bossArch)) return null;
        const side = rootSnarePlan(game).targets[0].side, at = positions(s, TELEGRAPH).get(b.id), corner = thornArch(side)[1];
        // From her skirt; when she is too low for a 2.6 s crawl, she flings it higher, straight above her, so it always crawls.
        const L = THORN.lasso, need = (L.knots - 1) * L.gap + L.speed * L.crawl, sx = at.x, dx = sx - corner.x;
        const sy = Math.min(at.y + b.r + L.drop, corner.y - Math.sqrt(Math.max(0, need * need - dx * dx)));
        return { targets: [{ x: sx, y: sy, r: 14, role: 'lasso', side, sx, sy, ex: corner.x, ey: corner.y }, { x: corner.x, y: corner.y, r: 30, role: 'arch', side }] };
      }
    },
    act: {
      // Her old patch move, untouched, except that an earned Lovestruck outlasts it (the legacy act would reset her mode).
      briar(game, s, w) {
        const love = s.mode === 'smitten' && s.modeUntil > s.age ? s.modeUntil : 0;
        legacyAct(game, s, w);
        if (love) { s.mode = 'smitten'; s.modeUntil = love; }
      },
      reel(game, s, w) {
        if (s.reel) { w.targets = []; w.quiet = true; return 1.5; }
        const marks = w.targets.filter(t => t.role === 'bud'), group = `${s.boss.id}-rosebud-${s.serial++}`, at = positions(s, 0).get(s.boss.id);
        const own = marks.map(t => ({ id: `${group}-${t.slot}`, group, x: at.x + THORN.reel.slots[t.slot][0], y: at.y + THORN.reel.slots[t.slot][1], r: THORN.reel.budR, type: 'coral',
          hp: THORN.reel.budHp, maxHp: THORN.reel.budHp, relay: false, fall: .85, sway: 0, hitAt: -100, bloomed: false, bloomAt: -100, spawnAt: game.time, bossSummon: true, bossSource: s.boss.id, thornBud: true, thornSlot: t.slot }));
        if (own.length) { for (const p of own) { p.baseX = p.x; p.startY = p.y; } game.buds.push(...own); s.summons++; }
        const buds = own.length ? own : w.targets.filter(t => t.role === 'reel').map(t => game.buds.find(p => p.id === t.id)).filter(p => p && plainFlower(p) && open(p));
        if (!buds.length) { w.targets = []; w.quiet = true; return 1.5; }
        buds.sort((p, q) => p.x - q.x || (p.id < q.id ? -1 : 1));
        const slots = buds.length === 1 ? [1] : buds.length === 2 ? [0, 2] : [0, 1, 2];
        buds.forEach((p, k) => { p.carried = { reel: true, x0: p.x, y0: p.y, t0: own.length ? s.kitAge - THORN.reel.T : s.kitAge, slot: own.length ? p.thornSlot : slots[k] }; s.carried.push(p); });
        if (own.length) game.event('bossAbility', { kind: s.kind, move: 'reel', act: 'sprout', x: at.x, y: at.y + 40, marks: own.map(p => ({ x: p.x, y: p.y })) });
        s.reel = { next: s.kitAge + THORN.reel.T + THORN.reel.every, healed: 0, drinks: 0 };
        return THORN.pause.reel;
      },
      sweet(game, s, w) {
        const mid = w.targets.find(t => t.role === 'sweet'), roses = w.targets.filter(t => t.role === 'rose');
        if (!mid || !roses.every(t => clearSpot(game, t.x, t.y, t.r, s.boss))) { w.targets = []; w.quiet = true; return 1.5; }
        const group = `${s.boss.id}-sweet-${s.serial++}`, buds = Foes.make('sweetheart', ['sweetheart', mid.x, mid.y, { dx: THORN.sweet.gap }], group, null, null, null);
        for (const p of buds) { Object.assign(p, { fall: THORN.sweet.fall, bossSummon: true, bossSource: s.boss.id, hitAt: -100, bloomAt: -100, bloomed: false, spawnAt: game.time }); Foes.place(game, p); }
        s.vines.push({ group, next: s.kitAge + THORN.sweet.every, healed: 0, cut: false });
        s.summons++;
        return THORN.pause.sweet;
      },
      lasso(game, s, w) {
        const t = w.targets.find(t => t.role === 'lasso'), L = THORN.lasso;
        if (!t || s.lasso) { w.targets = []; w.quiet = true; return 1.5; }
        const len = Math.hypot(t.ex - t.sx, t.ey - t.sy), ux = (t.ex - t.sx) / len, uy = (t.ey - t.sy) / len, id = `${s.boss.id}-lasso-${s.serial++}`;
        for (let k = 0; k < L.knots; k++) part(game, 'lasso', t.sx, t.sy, L.r, 1, { lasso: id, k, bow: k === L.bow, born: s.kitAge, sx: t.sx, sy: t.sy, ux, uy, len,
          side: t.side, sunBonus: k === L.bow ? 1 : 0, type: k === L.bow ? 'coral' : s.boss.type });
        s.lasso = { id, side: t.side, born: s.kitAge, until: s.kitAge + Math.max(0, len - (L.knots - 1) * L.gap) / L.speed };
        return THORN.pause.lasso;
      }
    },
    timer: {
      wither(game, s, at) { game.event('bossAbility', { kind: s.kind, move: 'lasso', act: 'wither', x: at.x, y: at.y }); }
    },
    pose(s, p, bx, by, clock) {
      const c = p.carried;
      if (c && c.reel) { const [ox, oy] = THORN.reel.slots[c.slot], e = thornEase((clock - c.t0) / THORN.reel.T); return { x: c.x0 + (bx + ox - c.x0) * e, y: c.y0 + (by + oy - c.y0) * e }; }
      return p.bossPart === 'lasso' ? thornKnot(p, clock) : null;
    },
    step(game, s, dt) {
      const b = s.boss, w = s.warning;
      // Her own rosebuds' marks ride with her through the tell, where they will sprout as it ends.
      if (w && w.move === 'reel') { const at = positions(s, Math.max(0, w.until - game.time)).get(b.id); for (const t of w.targets) if (t.role === 'bud') { t.x = at.x + THORN.reel.slots[t.slot][0]; t.y = at.y + THORN.reel.slots[t.slot][1]; } }
      // Lovestruck is timed on s.age like her legacy seal; a Lullaby holds it as it holds the kit clock.
      if (game.lullaby > 0 && s.mode === 'smitten') s.modeUntil += dt;
      // A docked flower shot off its vine, or gone over the line, is let go.
      for (const p of [...s.carried]) if (p.carried && p.carried.reel && (p.bloomed || !game.buds.includes(p))) release(game, p, false);
      const r = s.reel;
      if (r) {
        const docked = thornReeled(s);
        if (!docked.length) s.reel = null;
        else if (docked.some(p => p.y + p.r > game.dangerY - THORN.reel.floor)) {
          for (const p of docked) release(game, p, false);
          s.reel = null; game.event('bossAbility', { kind: s.kind, move: 'reel', act: 'drop', x: b.x, y: b.y + 40, n: docked.length });
        } else if (s.kitAge >= r.next) {
          const n = Math.min(docked.length, THORN.reel.cap - r.healed);
          if (n > 0) { b.hp = Math.min(b.maxHp, b.hp + n); r.healed += n; s.heals += n; game.event('bossHeal', { kind: s.kind, hp: b.hp, n, move: 'reel' });
            game.event('bossAbility', { kind: s.kind, move: 'reel', act: 'drink', x: b.x, y: b.y, n }); }
          r.drinks++; r.next += THORN.reel.every;
          if (r.drinks >= THORN.reel.drinks || r.healed >= THORN.reel.cap) {
            for (const p of docked) release(game, p, false);
            s.reel = null; game.event('bossAbility', { kind: s.kind, move: 'reel', act: 'drop', x: b.x, y: b.y + 40, n: docked.length });
          }
        }
      }
      // Sweetheart vines heal until their pair blooms (or leaves the board).
      for (const v of s.vines) {
        if (v.cut) continue;
        const roses = game.buds.filter(p => p.group === v.group);
        if (!roses.length || roses.every(p => p.bloomed)) { v.cut = true; continue; }
        if (s.kitAge >= v.next) {
          v.next += THORN.sweet.every;
          if (v.healed < THORN.sweet.cap) { v.healed++; b.hp = Math.min(b.maxHp, b.hp + 1); s.heals++; game.event('bossHeal', { kind: s.kind, hp: b.hp, group: v.group, move: 'sweet' }); }
        }
      }
      if (s.vines.length > 4) s.vines = s.vines.filter(v => !v.cut);
      // The lasso: the head arrives and the rope wraps that side in a thorn arch for 4 s.
      const l = s.lasso;
      if (l && s.kitAge >= l.until - 1e-9) {
        const [p0, p1, p2] = thornArch(l.side), L = THORN.lasso;
        thornUntie(game, s, null);
        game.bumpers = game.bumpers.filter(p => !p.bossArch);
        [[p0, p1], [p1, p2]].forEach(([a, c], i) => game.bumpers.push({ id: `${b.id}-arch-${i}`, kind: 'rock', bossWall: true, bossArch: true, kitDrawn: true,
          x: (a.x + c.x) / 2, y: (a.y + c.y) / 2, baseX: (a.x + c.x) / 2, length: Math.hypot(c.x - a.x, c.y - a.y), angle: Math.atan2(c.y - a.y, c.x - a.x),
          side: l.side, kitAt: s.kitAge, kitUntil: s.kitAge + L.life, expires: Infinity }));
        after(s, L.life - L.wither, 'wither', { x: p1.x, y: p1.y });
        game.event('bossAbility', { kind: s.kind, move: 'lasso', act: 'wrap', x: p1.x, y: p1.y, side: l.side });
      }
      // An untied knot stays a moment for its burst, then goes.
      if (s.parts.some(p => p.bossPart === 'lasso' && p.bloomed && game.time - p.bloomAt > 1)) {
        const gone = new Set(s.parts.filter(p => p.bossPart === 'lasso' && p.bloomed && game.time - p.bloomAt > 1));
        s.parts = s.parts.filter(p => !gone.has(p)); game.buds = game.buds.filter(p => !gone.has(p));
      }
    },
    canHit(game, s, bud, hit, seed) {
      if (bud.bossPart === 'lasso') return Boolean(bud.bow || (seed && seed.power));
      if (bud.id === s.boss.id && s.mode === 'smitten') return true;
      return undefined;
    },
    resolve(game, s, bud, chain, seed) {
      if (bud !== s.boss || s.mode !== 'smitten' || chain || !game.striker || seed.power) return null;
      s.crits++; s.hits++; game.event('bossCritical', { kind: s.kind, bud, damage: THORN.sweet.damage, via: 'heart' });
      return { target: bud, damage: THORN.sweet.damage };
    },
    bloomed(game, s, bud) {
      if (bud.carried && bud.carried.reel) { release(game, bud, false); game.event('bossAbility', { kind: s.kind, move: 'reel', act: 'snip', x: bud.x, y: bud.y }); return true; }
      if (bud.bossPart === 'lasso') { thornUntie(game, s, bud); return true; }
      if (bud.foe === 'sweetheart' && bud.bossSource === s.boss.id) {
        const v = s.vines.find(v => v.group === bud.group);
        if (v && !v.cut) {
          v.cut = true;
          if (bud.kiss) {
            // Swept off her feet: she floats up THORN.sweet.lift px on a puff of hearts (thornLift; rise eases her up).
            s.mode = 'smitten'; s.modeUntil = s.age + THORN.sweet.love; s.vulnerable = true; s.swoonFrom = s.boss.y; s.swoonAt = s.kitAge; thornLift(s, THORN.sweet.lift);
            game.event('bossAbility', { kind: s.kind, move: 'sweet', act: 'kiss', x: s.boss.x, y: s.boss.y, cupid: Boolean(bud.kiss.cupid) });
          } else game.event('bossAbility', { kind: s.kind, move: 'sweet', act: 'cut', x: bud.x, y: bud.y });
        }
      }
      return false;
    },
    targets(game, s, list) {
      for (const t of list) {
        if (t.bud.bossPart === 'lasso') { t.priority = t.bud.bow ? 95 : 0; t.reason = t.bud.bow ? 'bow' : 'knot'; }
        if (t.bud.id === s.boss.id && s.mode === 'smitten') { t.priority = 85; t.reason = 'smitten'; }
      }
      for (const p of s.carried) if (p.carried && p.carried.reel && !p.bloomed) list.push({ bud: p, priority: 70, reason: 'reel' });
      for (const p of game.buds) if (p.foe === 'sweetheart' && p.bossSource === s.boss.id && !p.bloomed) list.push({ bud: p, priority: 55, reason: 'sweet' });
    },
    // Her vines end with her: the defeat cascade then blooms a live pair plainly, with no "cut" cue over her finale.
    cleanup(game, s) { game.bumpers = game.bumpers.filter(p => !p.bossArch); s.reel = null; s.lasso = null; s.float = null; for (const v of s.vines) v.cut = true; }
  });
  // Smitten with a pair still on its vine: she reels instead (or plants a patch when there is nothing to reel).
  function thornReelOrPatch(game, s, b) { const plan = KITS.briar.plan.reel(game, s, b); if (!plan.move) plan.move = 'reel'; return plan; }

  // ── The Starseed (Level 10, `core`) ──
  // The finale: a star-seed in a dome of five satellite stars (three lit hold the dome). Every mood borrows the other
  // guardians' tricks, tinted star-gold. Wishful (tier 0) opens on her old star relight and then replays one guardian at
  // a time, each with a "lent star": a one-hit gold piece in that guardian's costume, lent by one of her dark stars. Shoot
  // the lent star and the trick stops (+1 sun) and that star stays dark; miss it and the trick runs its course and the
  // star flies home lit. The replays: Lantern Lily's swirl (a star rides the whirlpool), Old Sunny's portal (shoot it
  // shut), Mother Morel's waltz (a puffcap partner: pop it beside her for a 2-hit "Waltz pop!" through the dome) and
  // Crystal Heart's glass (three glass stars shuffle; the gold one is real: 2 hits through the dome). Dazzling (tier 1)
  // opens on the Constellation Dome: all five stars relight with numbers 1-5 round a pentagram; break them in order (one
  // hit each, a bell each) to draw the star and the fifth is a Shooting star (3 hits, through the dome); an aimed seed
  // on a star out of turn glances off, as on a Wishing Star. Then fused pairs, one lent star each: Pearl Portal (Ammonite
  // x Sunny: shelled pearls), Firework Star (Ember x Morel: a fused partner to hit before it bursts), Gem Lob (Geode x
  // Crystal: catch the gold gem in the air before it lands as a burr) and Star Lasso (Thornmother x Rootknot: a knot
  // crawling to the launcher inside a thorn carousel; if it arrives, a thorn arch grows on that side). Radiant (tier 2)
  // opens on Starfall: three comets streak down dotted lines; catch one and it chains every piece along the rest of its
  // line, miss it and a two-hit fallen star lands. Her old Supernova is kept as the finisher (once, at 15% health).
  // Everything she adds runs on the kit clock in closed form, so a Lullaby holds it and the bot's forecast is the board.
  const STAR = {
    hp: 145, fall: 4.5, lift: 160, liftT: 1.2, nova: .15, lendR: 12, life: 5, maxLent: 2,
    pause: { swirl: 6.5, portal: 6.5, waltz: 6.5, glass: 6.5, dome: 7, pearl: 6.5, rocket: 6.5, gem: 6.5, lasso: 6.5, starfall: 6.5, supernova: 5 },
    swirl: { x: 210, y: 305, R: 42, spin: 1.3 },
    portal: { y: 84, r: 16, drop: 34, spit: [1.6, 3.2], close: 4.4 },
    glass: { dy: 80, gap: 56, wait: .3, swap: .8, arc: 22, damage: 2 },
    dome: { order: [0, 2, 4, 1, 3], damage: 3, delay: .3 },
    pearl: { spit: [1.2, 2.6], close: 3.6, r: 12, spin: 1.4, T: 7 },
    rocket: { R: 58, spin: -1.1, fuse: 4, damage: 3 },
    gem: { T: 1.5, h: 70, xs: [120, 210, 300], y: 392, r: 12, life: 6, len: 40, damage: 2 },
    lasso: { speed: 70, R: 24, spin: 2.4, arch: [36, 58, 80], ring: 118, life: 4, guardR: 9 },
    starfall: { lanes: [86, 210, 334], y0: 46, y1: [300, 270, 300], lean: 44, T: 2.4, gap: .5, links: 6, hop: .05, reach: 14, budR: 12, budHp: 2 }
  };
  const starSats = s => s.parts.filter(p => p.bossPart === 'satellite');
  const starLent = s => s.parts.filter(p => p.lent && !p.bloomed && !p.closed);
  const starOpen = (s, role) => s.parts.filter(p => p.bossPart === role && !p.bloomed && !p.closed);
  // A star she can lend: a dark one (unlit or broken) not already out. With none dark, she lends her own (no lender).
  function starLender(s) {
    const dark = starSats(s).filter(p => (p.bloomed || !p.lit) && !p.lending);
    return dark.length ? dark[s.action % dark.length] : null;
  }
  // A lent star: a one-hit gold piece in a guardian's costume. Shot, it breaks (+1 sun; its star stays dark). Missed, it
  // flies home after `life` s (timer 'home') and relights its star.
  function starLend(game, s, role, x, y, life, extra) {
    const lender = starLender(s);
    const p = part(game, role, x, y, STAR.lendR, 1, { born: s.kitAge, lent: true, lit: false, lender: lender ? lender.id : null, sunBonus: 1, type: 'gold', ...extra });
    if (lender) lender.lending = p.id;
    if (life != null) after(s, life, 'home', p);
    return p;
  }
  // A plain kit piece (fakes, guards, comets): never lit, so it never holds the dome.
  const starPiece = (game, s, role, x, y, r, hp, extra) => part(game, role, x, y, r, hp, { born: s.kitAge, lit: false, type: 'gold', ...extra });
  // A hit she takes from one of her own tricks turned against her (a rocket, the real glass star, a shooting star): a
  // credited link to her body .3 s later that lands `damage` through the dome ("Rocket!", "Found it!", "Shooting star!").
  function starStrike(game, s, from, damage, why) {
    const by = game.scripted ? null : game.striker ? game.striker.id : game.due && game.due.by != null ? game.due.by : null;
    if (by == null) return;
    const item = game._linkBy(s.boss.id, game.time + STAR.dome.delay, from, 'star', by);
    item.star = damage; item.why = why; game.pending.push(item);
  }
  // Every lent star's lender back home lit (the dome counts it again) or, when it was answered, left dark.
  function starHome(game, s, p, lit) {
    const lender = p.lender && starSats(s).find(q => q.id === p.lender);
    if (!lender) return null;
    lender.lending = null;
    // revive clears neither the dome number nor the decoy flag: a star flying home comes back plain.
    if (lit && (lender.bloomed || !lender.lit)) { revive(lender, game); lender.pip = 0; lender.decoy = false; if (s.dome) lender.hp = 1; }
    return lender;
  }
  // The heave: every mood change lifts her (up to STAR.lift px of her drift) over STAR.liftT s on the kit clock.
  function starRise(s) {
    if (s.rise) return;
    const by = Math.min(STAR.lift, Math.max(0, s.drift));
    if (by >= 1) { s.rise = { at: s.kitAge, by }; after(s, STAR.liftT, 'risen', s.rise); }
  }
  // The finisher: her old Supernova, once, when she is down to STAR.nova of her health in her last mood.
  function starNova(game, s, b) {
    if (s.tier < 2 || s.phase === 2 || b.hp > Math.ceil(STAR.nova * b.maxHp)) return null;
    const place = landing(game, s.action % 2 ? 320 : 100);
    return { move: 'supernova', text: 'Supernova! Clear the falling stars.', targets: place ? [place] : [] };
  }
  const starBusy = s => starLent(s).length >= STAR.maxLent;
  // A glass star's slot (0..2, eased through a swap) and its pose under her.
  function starGlass(p, bx, by, clock) {
    const G = STAR.glass, e = Foes.smooth((clock - p.born - G.wait) / G.swap), slot = p.from + (p.to - p.from) * e;
    return { x: bx + (slot - 1) * G.gap, y: by + G.dy - Math.sign(p.to - p.from) * G.arc * Math.sin(Math.PI * e) };
  }
  // A comet's pose: a straight streak from (x0, y0) to (x1, y1) over STAR.starfall.T s.
  function starCometAt(p, clock) {
    const u = clamp((clock - p.born) / STAR.starfall.T, 0, 1);
    return { x: p.x0 + (p.x1 - p.x0) * u, y: p.y0 + (p.y1 - p.y0) * u, u };
  }
  // The lasso knot: from where she was to its arrival point at STAR.lasso.speed px/s; its two thorns orbit it.
  function starKnot(p, clock) {
    const t = Math.min(p.len, STAR.lasso.speed * Math.max(0, clock - p.born));
    return { x: p.x0 + p.ux * t, y: p.y0 + p.uy * t };
  }
  // The thorn arch on side 0 (left) or 1 (right): R px from the launcher at 36, 58 and 80 degrees up (all above y 430).
  const starArch = side => STAR.lasso.arch.map(d => { const a = d * Math.PI / 180; return { x: 210 + (side ? 1 : -1) * STAR.lasso.ring * Math.cos(a), y: 498 - STAR.lasso.ring * Math.sin(a) }; });
  // The comet lines: three lanes from the top, leaning in toward the middle, ending y1 (at most 120 px above the line).
  function starLines(game, s) {
    const F = STAR.starfall, flip = Foes.hash01(s.boss.id, s.action) < .5 ? -1 : 1;
    return F.lanes.map((x0, k) => { const lean = x0 < 210 ? F.lean : x0 > 210 ? -F.lean : flip * F.lean;
      return { x: x0, y: F.y0, x0, y0: F.y0, x1: x0 + lean, y1: Math.min(F.y1[k], game.dangerY - 120 - F.budR), r: 11, role: 'comet', k }; });
  }
  // A caught comet chains the pieces along the rest of its line (nearest first, STAR.starfall.links at most).
  function starCometChain(game, s, p) {
    const F = STAR.starfall, dx = p.x1 - p.x, dy = p.y1 - p.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
    const queued = new Set(game.pending.map(item => item.id));
    const near = game.buds.filter(o => !o.bloomed && !o.hidden && !o.ghost && !o.gift && !o.boss && !o.bossPart && !queued.has(o.id) && (!o.inert || Foes.chainable(o)))
      .map(o => ({ o, t: (o.x - p.x) * ux + (o.y - p.y) * uy, d: Math.abs(-(o.x - p.x) * uy + (o.y - p.y) * ux) }))
      .filter(c => c.t >= -c.o.r && c.t <= len + 40 && c.d <= c.o.r + F.reach)
      .sort((a, b) => a.t - b.t || (a.o.id < b.o.id ? -1 : 1)).slice(0, F.links);
    const by = game.striker ? game.striker.id : game.due && game.due.by != null ? game.due.by : null;
    let from = p;
    near.forEach((c, k) => { game.pending.push(game._linkBy(c.o.id, game.time + F.hop * (k + 1), from, 'comet', by)); from = c.o; });
    return near.length;
  }
  // Only the dome star whose number is next is worth a seed: the bot leaves the rest (they turn seeds away).
  function starPips(s) { const dome = s.dome; for (const p of starSats(s)) p.decoy = Boolean(dome && p.pip && !p.bloomed && p.pip !== dome.next); }
  // A dome star's number (1-5) for the action that raises the dome: round the pentagram from a hashed first star.
  function starPipOf(s, action, slot) {
    const first = Math.floor(Foes.hash01(s.boss.id, action * 5) * 5);
    return STAR.dome.order.findIndex(d => (first + d) % 5 === slot) + 1;
  }
  // Ends a dome: the numbers come off her stars.
  function starDomeEnd(s) { s.dome = null; for (const p of starSats(s)) { p.pip = 0; p.decoy = false; } }
  kit('core', {
    hp: STAR.hp,
    moods: ['Wishful', 'Dazzling', 'Radiant'],
    stageText: [null, 'The Starseed is dazzling!', 'The Starseed is radiant!'],
    text: { swirl: 'Lake swirl! Shoot the star that rides it.', portal: 'Sun portal! Shoot it shut.', waltz: 'Star waltz! Pop the dancing cap.',
      glass: 'Three glass stars. Find the gold one!', dome: 'Star dome! Break the stars in number order.',
      pearl: 'Pearl portal! Shut it before it spits.', rocket: 'Firework star! Hit it before it bursts.',
      gem: 'Gem lob! Catch the gold gem in the air.', lasso: 'Star lasso! Shoot the knot between the thorns.',
      starfall: 'Starfall! Catch a comet as it falls.' },
    // Wishful replays one guardian at a time after her old relight; Dazzling fuses them in pairs; Radiant adds Starfall.
    moves: [['satellites', 'swirl', 'portal', 'waltz', 'glass'], ['dome', 'pearl', 'rocket', 'gem', 'lasso'],
      ['starfall', 'dome', 'rocket', 'lasso', 'starfall', 'gem', 'pearl']],
    init(game, s) { s.boss.bossFall = STAR.fall; s.rise = null; s.dome = null; },
    stage(game, s) {
      // Her old 60% relight belongs to the legacy fight: from Dazzling on, the dome move replaces it.
      s.phase = Math.max(s.phase, 1); starRise(s);
    },
    rise(s, clock) { const r = s.rise; return r ? r.by * Foes.smooth((clock - r.at) / STAR.liftT) : 0; },
    plan: {
      // Her old relight (the legacy move, kept first): every broken star is marked; her own pieces are never touched.
      satellites(game, s) {
        return { move: 'satellites', text: TEXT.core, targets: starSats(s).filter(p => p.bloomed || (s.phase >= 1 && !p.lit)).map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'satellite' })) };
      },
      swirl(game, s, b) { return starNova(game, s, b) || (starBusy(s) ? null : { targets: [{ x: STAR.swirl.x, y: STAR.swirl.y, r: 50, role: 'swirl' }] }); },
      portal(game, s, b) { return starNova(game, s, b) || starPortalPlan(game, s, 'portal'); },
      pearl(game, s, b) { return starNova(game, s, b) || starPortalPlan(game, s, 'pearl'); },
      waltz(game, s, b) {
        const nova = starNova(game, s, b); if (nova) return nova;
        if (starBusy(s) || starOpen(s, 'waltz').length) return null;
        return { targets: morelMarks(s, [0]).map(t => ({ ...t, role: 'waltz' })) };
      },
      rocket(game, s, b) {
        const nova = starNova(game, s, b); if (nova) return nova;
        if (starBusy(s) || starOpen(s, 'rocket').length) return null;
        const q = positions(s, TELEGRAPH).get(b.id), at = Foes.orbitAt(q.x, q.y, STAR.rocket.R, STAR.rocket.spin, Math.PI, 0);
        return { targets: [{ x: at.x, y: at.y, r: 14, role: 'rocket' }] };
      },
      glass(game, s, b) {
        const nova = starNova(game, s, b); if (nova) return nova;
        if (starBusy(s) || starOpen(s, 'glass').length) return null;
        const q = positions(s, TELEGRAPH).get(b.id), real = Math.floor(Foes.hash01(b.id, s.action * 3 + 1) * 3);
        return { targets: [0, 1, 2].map(k => ({ x: q.x + (k - 1) * STAR.glass.gap, y: q.y + STAR.glass.dy, r: STAR.lendR, role: 'glass', slot: k, real: k === real })) };
      },
      gem(game, s, b) {
        const nova = starNova(game, s, b); if (nova) return nova;
        if (starBusy(s) || starOpen(s, 'gem').length) return null;
        const G = STAR.gem, real = Math.floor(Foes.hash01(b.id, s.action * 3 + 2) * 3);
        return { targets: G.xs.map((x, k) => ({ x, y: G.y, r: G.r, role: 'gem', slot: k, real: k === real })) };
      },
      lasso(game, s, b) {
        const nova = starNova(game, s, b); if (nova) return nova;
        if (starBusy(s) || starOpen(s, 'knot').length) return null;
        const side = s.cycle % 2, [, mid] = starArch(side);
        return { targets: [...starArch(side).map(c => ({ x: c.x, y: c.y, r: 10, role: 'arch' })), { x: mid.x, y: mid.y, r: 14, role: 'knot', side }] };
      },
      dome(game, s, b) {
        const nova = starNova(game, s, b); if (nova) return nova;
        // After her Supernova there is no dome to raise: she rains comets instead.
        if (s.phase === 2) return { move: 'starfall', targets: starLines(game, s) };
        // Each star's number rides on its target, so the tell can show them (the act counts one more action).
        return { targets: starSats(s).map(p => ({ id: p.id, x: p.x, y: p.y, r: p.r, role: 'satellite', pip: starPipOf(s, s.action + 1, p.slot) })) };
      },
      starfall(game, s, b) { return starNova(game, s, b) || { targets: starLines(game, s) }; }
    },
    act: {
      satellites(game, s) { for (const p of starSats(s)) { if (p.bloomed) revive(p, game); if (s.phase >= 1) p.lit = true; } },
      // Lantern Lily's whirlpool (her old swirl), and a lent star riding round it.
      swirl(game, s) {
        whirlpool(game);
        const at = Foes.orbitAt(STAR.swirl.x, STAR.swirl.y, STAR.swirl.R, STAR.swirl.spin, -Math.PI / 2, 0);
        starLend(game, s, 'swirlstar', at.x, at.y, STAR.life, { a0: -Math.PI / 2, move: 'swirl' });
        return STAR.pause.swirl;
      },
      portal(game, s, w) { starPortal(game, s, w, false); return STAR.pause.portal; },
      pearl(game, s, w) { starPortal(game, s, w, true); return STAR.pause.pearl; },
      // Mother Morel's waltz: the partner is a puffcap (popped beside her, its puff reaches her: "Waltz pop!", 2 hits), and
      // she drops a cupped cluster as Morel did.
      waltz(game, s, w) {
        const t = w.targets.find(t => t.role === 'waltz'), place = landing(game, s.action % 2 ? 320 : 100);
        starLend(game, s, 'waltz', t.x, t.y, STAR.life, { a0: 0, puff: true, type: 'lilac', move: 'waltz' });
        if (place) cluster(game, place, { cup: true });
        return STAR.pause.waltz;
      },
      rocket(game, s, w) {
        const t = w.targets.find(t => t.role === 'rocket'), p = starLend(game, s, 'rocket', t.x, t.y, null, { a0: Math.PI, move: 'rocket' });
        after(s, STAR.rocket.fuse, 'fuse', p);
        return STAR.pause.rocket;
      },
      // Crystal Heart's shuffle: the gold star is real (lent); the two glass ones turn seeds away.
      glass(game, s, w) {
        const turn = 1 + Math.floor(Foes.hash01(s.boss.id, s.action * 3) * 2);
        for (const t of w.targets.filter(t => t.role === 'glass')) {
          const extra = { from: t.slot, to: (t.slot + turn) % 3, move: 'glass' };
          if (t.real) starLend(game, s, 'glass', t.x, t.y, STAR.life, { ...extra, real: true });
          else starPiece(game, s, 'glass', t.x, t.y, STAR.lendR, 1, { ...extra, decoy: true, real: false, type: 'sky' });
        }
        return STAR.pause.glass;
      },
      // The Geode King's lob: three gems arc to the launcher's shoulders; only the gold one is real. Catch it in the air.
      gem(game, s, w) {
        const b = s.boss, G = STAR.gem;
        for (const t of w.targets.filter(t => t.role === 'gem')) {
          const extra = { x0: b.x, y0: b.y + b.r, x1: t.x, y1: t.y, move: 'gem' };
          if (t.real) starLend(game, s, 'gem', b.x, b.y + b.r, null, { ...extra, real: true });
          else starPiece(game, s, 'gem', b.x, b.y + b.r, G.r, 1, { ...extra, decoy: true, real: false, type: 'coral' });
        }
        after(s, G.T, 'land');
        return STAR.pause.gem;
      },
      lasso(game, s, w) {
        const b = s.boss, t = w.targets.find(t => t.role === 'knot'), L = STAR.lasso;
        const dx = t.x - b.x, dy = t.y - b.y, len = Math.hypot(dx, dy) || 1;
        const knot = starLend(game, s, 'knot', b.x, b.y, null, { x0: b.x, y0: b.y, ux: dx / len, uy: dy / len, len, side: t.side, move: 'lasso' });
        for (const k of [0, 1]) starPiece(game, s, 'thorn', b.x, b.y, L.guardR, 1, { knot: knot.id, a0: k * Math.PI, decoy: true, type: 'coral', move: 'lasso' });
        after(s, len / L.speed, 'arrive', knot);
        return STAR.pause.lasso;
      },
      dome(game, s) {
        s.dome = { next: 1, rings: 0 };
        for (const p of starSats(s)) {
          if (p.bloomed) revive(p, game);
          p.lit = true; p.hp = 1; p.pip = starPipOf(s, s.action, p.slot);
        }
        starPips(s);
        return STAR.pause.dome;
      },
      starfall(game, s, w) {
        w.targets.filter(t => t.role === 'comet').forEach((t, k) => after(s, k * STAR.starfall.gap, 'comet', t));
        return STAR.pause.starfall;
      },
      // Her old Supernova (legacy act); her own pieces go first, quietly.
      supernova(game, s, w) {
        for (const p of [...s.parts]) if (p.bossPart !== 'satellite') { if (p.lent) starHome(game, s, p, false); close(game, s, p); }
        starDomeEnd(s); legacyAct(game, s, w);
        return STAR.pause.supernova;
      }
    },
    timer: {
      risen(game, s, r) { if (s.rise !== r) return; s.drift = Math.max(0, s.drift - r.by); s.rise = null; },
      // A lent star nobody shot flies home lit (its trick has had its time).
      home(game, s, p) {
        if (!p || p.bloomed || p.closed) return;
        const lender = starHome(game, s, p, true);
        for (const q of s.parts.filter(q => q.move === p.move && !q.lent && !q.bloomed && q.bossPart === p.bossPart)) close(game, s, q);
        close(game, s, p);
        game.event('bossAbility', { kind: s.kind, move: p.move, act: 'home', x: lender ? lender.x : s.boss.x, y: lender ? lender.y : s.boss.y });
      },
      spit(game, s, p) {
        if (!p || p.bloomed || p.closed) return;
        starSpit(game, s, p);
      },
      fuse(game, s, p) {
        if (!p || p.bloomed || p.closed) return;
        // The cinders fall from under her, clear of her ring of stars (56 px out).
        const spot = { x: clamp(p.x, 40, 380), y: Math.min(s.boss.y + 104, game.dangerY - 140), r: 20 };
        cluster(game, spot, { fast: true });
        game.event('bossAbility', { kind: s.kind, move: 'rocket', act: 'burst', x: p.x, y: p.y });
        const lender = starHome(game, s, p, true); close(game, s, p);
        if (lender) game.event('bossAbility', { kind: s.kind, move: 'rocket', act: 'home', x: lender.x, y: lender.y });
      },
      land(game, s) {
        const G = STAR.gem;
        for (const p of starOpen(s, 'gem')) {
          if (p.real) {
            // A rock wall on the kit clock (kitDrawn: the kit's art draws it as a gem burr), as Rootknot's snare.
            game.bumpers.push({ id: `${s.boss.id}-burr-${s.serial++}`, kind: 'rock', bossWall: true, burr: true, kitDrawn: true, x: p.x1, y: p.y1, baseX: p.x1, length: G.len, angle: 0, expires: Infinity, kitUntil: s.kitAge + G.life });
            game.event('bossAbility', { kind: s.kind, move: 'gem', act: 'land', x: p.x1, y: p.y1 });
            const lender = starHome(game, s, p, true);
            if (lender) game.event('bossAbility', { kind: s.kind, move: 'gem', act: 'home', x: lender.x, y: lender.y });
          }
          close(game, s, p);
        }
      },
      arrive(game, s, knot) {
        if (!knot || knot.bloomed || knot.closed) return;
        const L = STAR.lasso, c = starArch(knot.side);
        // Two rock walls on the kit clock along the arch (kitDrawn: the kit's art draws them as one thorn arch).
        for (let i = 0; i < 2; i++) {
          const a = c[i], z = c[i + 1];
          game.bumpers.push({ id: `${s.boss.id}-arch-${s.serial++}`, kind: 'rock', bossWall: true, thorn: true, kitDrawn: true, x: (a.x + z.x) / 2, y: (a.y + z.y) / 2, baseX: (a.x + z.x) / 2,
            length: Math.hypot(z.x - a.x, z.y - a.y), angle: Math.atan2(z.y - a.y, z.x - a.x), expires: Infinity, kitUntil: s.kitAge + L.life });
        }
        game.event('bossAbility', { kind: s.kind, move: 'lasso', act: 'arch', x: knot.x, y: knot.y, side: knot.side });
        for (const q of s.parts.filter(q => q.knot === knot.id)) close(game, s, q);
        const lender = starHome(game, s, knot, true); close(game, s, knot);
        if (lender) game.event('bossAbility', { kind: s.kind, move: 'lasso', act: 'home', x: lender.x, y: lender.y });
      },
      comet(game, s, t) {
        const p = starPiece(game, s, 'comet', t.x0, t.y0, t.r, 1, { x0: t.x0, y0: t.y0, x1: t.x1, y1: t.y1, k: t.k, type: 'gold' });
        after(s, STAR.starfall.T, 'fallen', p);
        game.event('bossAbility', { kind: s.kind, move: 'starfall', act: 'streak', x: t.x0, y: t.y0, n: t.k });
      },
      // A comet nobody caught lands at the end of its line as a two-hit fallen star.
      fallen(game, s, p) {
        if (!p || p.bloomed || p.closed) return;
        const F = STAR.starfall; close(game, s, p);
        if (!clearSpot(game, p.x1, p.y1, F.budR)) return;
        const id = `${s.boss.id}-fallen-${s.serial++}`;
        game.buds.push({ id, group: id, x: p.x1, y: p.y1, baseX: p.x1, startY: p.y1, r: F.budR, type: 'gold', hp: F.budHp, maxHp: F.budHp, relay: false,
          fall: .9, sway: 0, hitAt: -100, bloomAt: -100, bloomed: false, spawnAt: game.time, bossSummon: true, bossSource: s.boss.id, fallenStar: true });
        s.summons++;
        game.event('bossAbility', { kind: s.kind, move: 'starfall', act: 'land', x: p.x1, y: p.y1 });
      }
    },
    pose(s, p, bx, by, clock) {
      switch (p.bossPart) {
        case 'swirlstar': { const a = Foes.orbitAt(STAR.swirl.x, STAR.swirl.y, STAR.swirl.R, STAR.swirl.spin, p.a0, clock - p.born); return { x: a.x, y: a.y }; }
        case 'waltz': { if (p.bloomed) return { x: p.x, y: p.y }; const a = morelOrbit(p, bx, by, clock); return { x: a.x, y: a.y }; }
        case 'rocket': { const a = Foes.orbitAt(bx, by, STAR.rocket.R, STAR.rocket.spin, p.a0, clock - p.born); return { x: a.x, y: a.y }; }
        case 'glass': return starGlass(p, bx, by, clock);
        case 'gem': { const l = Foes.lobAt(p.x0, p.y0, p.x1, p.y1, STAR.gem.T, clock - p.born, STAR.gem.h); return { x: l.x, y: l.y }; }
        case 'knot': return starKnot(p, clock);
        case 'thorn': {
          const knot = s.parts.find(q => q.id === p.knot); if (!knot) return null;
          const c = starKnot(knot, clock), a = Foes.orbitAt(c.x, c.y, STAR.lasso.R, STAR.lasso.spin, p.a0, clock - p.born); return { x: a.x, y: a.y };
        }
        case 'comet': return starCometAt(p, clock);
        default: return null;
      }
    },
    step(game, s) {
      // Her pieces that were shot leave the board once their burst has played (her stars stay: they relight).
      if (s.parts.some(p => p.bossPart !== 'satellite' && p.bloomed && game.time - p.bloomAt > 1)) {
        const gone = new Set(s.parts.filter(p => p.bossPart !== 'satellite' && p.bloomed && game.time - p.bloomAt > 1));
        s.parts = s.parts.filter(p => !gone.has(p)); game.buds = game.buds.filter(p => !gone.has(p));
      }
      starPips(s);
    },
    // The glass and gem fakes, the lasso's thorns and a dome star out of turn turn seeds away (powers break them), as a
    // Wishing Star does.
    canHit(game, s, bud, hit, seed) {
      if (Foes.isPower(game, seed)) return undefined; // no power is ever turned away (bosses.js exempts only two)
      if (bud.decoy && bud.bossPart !== 'satellite') return false;
      if (bud.bossPart === 'satellite' && s.dome && bud.pip && bud.pip !== s.dome.next) return false;
      return undefined;
    },
    resolve(game, s, bud, chain) {
      // A fake (a glass star, a coral gem, a thorn) pays nothing, whatever breaks it: it pops.
      if (bud.decoy && bud.bossPart && bud.bossPart !== 'satellite') { game._pop(bud, 'core:pop'); return { blocked: true }; }
      const due = chain && game.due;
      // Her own tricks turned on her: a rocket, the real glass star, a shooting star (through the dome).
      if (due && due.star && bud === s.boss) {
        s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: due.star, via: due.why });
        return { target: bud, damage: due.star };
      }
      // A waltz partner popped beside her: its puff reaches her through the dome ("Waltz pop!").
      if (due && due.waltz && bud === s.boss) {
        s.crits++; game.event('bossCritical', { kind: s.kind, bud, damage: 2, via: 'waltz' });
        return { target: bud, damage: 2 };
      }
      return null;
    },
    bloomed(game, s, bud) {
      if (bud.lent) {
        // Answered: the trick stops and its star stays dark.
        starHome(game, s, bud, false);
        const move = bud.move;
        game.event('bossAbility', { kind: s.kind, move, act: 'answer', x: bud.x, y: bud.y });
        if (move === 'swirl') game.currents = game.currents.filter(c => !c.bossSwirl);
        if (move === 'glass') { for (const q of starOpen(s, 'glass')) close(game, s, q); starStrike(game, s, bud, STAR.glass.damage, 'glass'); }
        if (move === 'rocket') starStrike(game, s, bud, STAR.rocket.damage, 'rocket');
        if (move === 'gem') starStrike(game, s, bud, STAR.gem.damage, 'gem');
        if (move === 'lasso') for (const q of s.parts.filter(q => q.knot === bud.id)) close(game, s, q);
        return false;
      }
      if (bud.bossPart === 'comet') {
        const n = starCometChain(game, s, bud);
        game.event('bossAbility', { kind: s.kind, move: 'starfall', act: 'catch', x: bud.x, y: bud.y, n });
        return false;
      }
      if (bud.bossPart === 'satellite' && s.dome && bud.pip) {
        const dome = s.dome, credited = !game.scripted && (game.due ? game.due.by != null : Boolean(game.striker)), power = Foes.isPower(game, game.striker) || Boolean(game.due && ['sun', 'boss'].includes(game.due.via));
        if (bud.pip === dome.next && credited && !power) {
          dome.rings++;
          game.event('bossAbility', { kind: s.kind, move: 'dome', act: 'ring', x: bud.x, y: bud.y, n: bud.pip, rings: dome.rings });
        }
        let next = 0; for (const p of starSats(s)) if (p.pip && !p.bloomed && p !== bud && (!next || p.pip < next)) next = p.pip;
        dome.next = next;
        if (dome.rings === 5) {
          game.event('bossAbility', { kind: s.kind, move: 'dome', act: 'shoot', x: bud.x, y: bud.y });
          starStrike(game, s, bud, STAR.dome.damage, 'shooting');
        }
        if (!next) starDomeEnd(s); else starPips(s);
      }
      return false;
    },
    // The bot: a lent star or a falling comet outranks most escorts; the dome's next star is the way in.
    targets(game, s, list) {
      for (const t of list) {
        if (t.bud.lent) { t.priority = 75; t.reason = 'lent'; }
        else if (t.bud.bossPart === 'comet') { t.priority = 70; t.reason = 'comet'; }
        else if (t.bud.bossPart === 'satellite' && s.dome && t.bud.pip === s.dome.next) { t.priority = 90; t.reason = 'pip'; }
      }
    },
    cleanup(game, s) {
      for (const p of s.parts) if (p.bossPart === 'satellite') { p.lending = null; p.pip = 0; p.decoy = false; }
      s.dome = null; s.rise = null;
    }
  });
  // Old Sunny's portal, opened by a lent star: a sprout drops at once and another at each spit unless it is shot shut.
  // The pearl portal (with the Ammonite Queen) spits shelled pearls instead: a turning shell, open toward the launcher.
  function starPortalPlan(game, s, move) {
    if (starBusy(s) || starOpen(s, 'portal').length) return null;
    const P = STAR.portal, place = landing(game, s.action % 2 ? 320 : 100);
    if (!place) return null;
    return { targets: [{ x: place.x, y: P.y, r: P.r, role: 'portal' }, { x: place.x, y: P.y + P.drop, r: move === 'pearl' ? STAR.pearl.r : SUNNY.sproutR, role: move === 'pearl' ? 'pearl' : 'sprout' }] };
  }
  function starPortal(game, s, w, pearl) {
    const t = w.targets.find(t => t.role === 'portal');
    if (!t) return;
    const p = starLend(game, s, 'portal', t.x, t.y, pearl ? STAR.pearl.close : STAR.portal.close, { pearly: pearl, move: pearl ? 'pearl' : 'portal', spits: 0 });
    if (!pearl) starSpit(game, s, p);
    for (const at of pearl ? STAR.pearl.spit : STAR.portal.spit) after(s, at, 'spit', p);
  }
  function starSpit(game, s, p) {
    const x = p.x, y = p.y + STAR.portal.drop, id = `${p.id}-${p.spits++}`;
    if (!clearSpot(game, x, y, p.pearly ? STAR.pearl.r : SUNNY.sproutR)) return;
    if (p.pearly) {
      const P = STAR.pearl;
      game.buds.push({ id, group: id, x, y, baseX: x, startY: y, r: P.r, type: 'lilac', hp: 1, maxHp: 1, relay: false, shell: true, shellAngle: Math.PI / 2,
        shellSpin: P.spin * (p.spits % 2 ? -1 : 1), fall: (game.dangerY - y - P.r) / (P.T * Math.max(1, game.descentSpeed)), sway: 0, hitAt: -100, bloomAt: -100,
        bloomed: false, spawnAt: game.time, bossSummon: true, bossSource: s.boss.id, pearl: true });
      s.summons++;
    } else { sunnySprout(game, s, id, id, x, y); s.summons++; }
    game.event('bossAbility', { kind: s.kind, move: p.move, act: 'spit', x, y, first: p.spits === 1 });
  }

  return { init, step, canHit, burns, resolve, bloomed, breach, cleanup, predictVisible, targets, health: HEALTH, telegraph: TELEGRAPH, kits: KITS };
});
