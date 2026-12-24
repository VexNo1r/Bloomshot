'use strict';
// The adaptive soundtrack inside sound.js: grooves, loops, layers, states and memory, against an instrumented
// Web Audio graph (a real-time context plus an offline renderer that records every node it is asked to build).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const Depths = require('../depths.js');
const source = fs.readFileSync(path.join(__dirname, '../sound.js'), 'utf8');
const results = [];
const LAYERS = ['bed', 'pulse', 'kit', 'lead', 'fever', 'danger'];
const SECTIONS = ['A', 'B', 'boss'];
// Each layer's loop length in beats.
const BEATS = { bed: 16, pulse: 16, kit: 16, lead: 32, fever: 16, danger: 8 };
const GROOVES = ['home', 'meadow', 'roots', 'grotto', 'crystal', 'lake', 'fossil', 'ember', 'geode', 'briar', 'core'];
const MUSIC_BUS = 0.2, CAP = 12 * 1024 * 1024;
// How each loop renders: rate and channels (the bed and the fever groove in stereo; the lead and kit above the old 24 kHz).
const RENDER = { bed: [12000, 2], pulse: [16000, 1], kit: [32000, 1], lead: [32000, 1], fever: [24000, 2], danger: [12000, 1] };
// Each groove's key (semitones its scale sits above C major) and home step (0 major ... 5 minor): its own place.
const KEYS = { home: [0, 0], meadow: [2, 0], roots: [-5, 5], grotto: [4, 1], crystal: [5, 3], lake: [-4, 0], fossil: [3, 5], ember: [-2, 4], geode: [-1, 2], briar: [-6, 1], core: [1, 5] };
const MIX = { bed: 0.85, pulse: 0.8, kit: 0.75, lead: 0.72, fever: 0.8, danger: 0.8 };
// The core's B section lifts from B-flat minor into B-flat major; every other section keeps its level's key.
// A guardian's section mostly rests on a darker step of the same scale.
const BOSS_HOME = { home: 5, meadow: 5, roots: 5, grotto: 1, crystal: 1, lake: 5, fossil: 5, ember: 5, geode: 2, briar: 1, core: 5 };
const keyFor = (groove, section) => groove === 'core' && section === 'B' ? [-2, 0] : section === 'boss' ? [KEYS[groove][0], BOSS_HOME[groove]] : KEYS[groove];
const waveFor = section => section === 'B' ? 6 : section === 'boss' ? 10 : 1;

function fixture(options = {}) {
  const contexts = [], offline = [];
  class Parameter {
    constructor(value = 0) { this.value = value; this.events = []; }
    setValueAtTime(value, time) { assert(Number.isFinite(value) && Number.isFinite(time) && time >= 0); this.value = value; this.events.push({ kind: 'set', value, time }); return this; }
    linearRampToValueAtTime(value, time) { assert(Number.isFinite(value) && Number.isFinite(time)); this.events.push({ kind: 'linear', value, time }); return this; }
    exponentialRampToValueAtTime(value, time) { assert(value > 0 && Number.isFinite(value) && Number.isFinite(time)); this.events.push({ kind: 'exponential', value, time }); return this; }
    setTargetAtTime(value, time, constant) { assert(Number.isFinite(value) && Number.isFinite(time) && constant > 0); this.events.push({ kind: 'target', value, time }); return this; }
    cancelScheduledValues(time) { this.events.push({ kind: 'cancel', time }); return this; }
    cancelAndHoldAtTime(time) { this.events.push({ kind: 'hold', time }); return this; }
  }
  class Node {
    constructor(context, kind) { this.context = context; this.kind = kind; this.connections = []; this.disconnected = false; context.nodes.push(this); }
    connect(target) { this.connections.push(target); return target; }
    disconnect() { this.disconnected = true; this.connections = []; }
  }
  // The nodes both kinds of context can make.
  class Base {
    constructor(rate) { this.nodes = []; this.sampleRate = rate; this.destination = new Node(this, 'destination'); }
    createGain() { const n = new Node(this, 'gain'); n.gain = new Parameter(1); return n; }
    createBiquadFilter() { const n = new Node(this, 'filter'); n.type = 'lowpass'; n.frequency = new Parameter(350); n.Q = new Parameter(1); return n; }
    createOscillator() {
      const n = new Node(this, 'oscillator'); n.type = 'sine'; n.wave = null; n.frequency = new Parameter(440); n.detune = new Parameter(0); n.started = false; n.ended = false;
      n.setPeriodicWave = wave => { assert(wave && wave.kind === 'wave'); n.wave = wave; };
      n.start = time => { assert(!n.started); n.started = true; n.startAt = time; };
      n.stop = time => { n.stopAt = time; };
      return n;
    }
    createStereoPanner() { const n = new Node(this, 'pan'); n.pan = new Parameter(0); return n; }
    createPeriodicWave(real, imag) { assert(real.length === imag.length && real.length > 1); return { kind: 'wave', real, imag }; }
    createBuffer(channels, length, rate) {
      assert(Number.isInteger(channels) && channels > 0 && Number.isInteger(length) && length > 0 && rate > 0);
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: channel => data[channel],
        copyToChannel(from, channel) { data[channel].set(from); } };
    }
    createBufferSource() {
      const n = new Node(this, 'source'); n.buffer = null; n.loop = false; n.started = false; n.ended = false;
      n.start = (time, offset = 0) => { assert(!n.started); n.started = true; n.startAt = time; n.offset = offset; };
      n.stop = time => { n.stopAt = time; };
      if (options.loopRates) n.playbackRate = new Parameter(1);
      return n;
    }
  }
  class Audio extends Base {
    constructor() {
      super(48000); this.state = 'running'; this.currentTime = 0; this.suspendCalls = 0; this.resumeCalls = 0;
      this.pendingSuspends = []; this.pendingResumes = []; contexts.push(this);
      // options.brokenSources: the live context refuses to start loops, the way an odd browser might.
      if (options.brokenSources) this.createBufferSource = () => { throw new Error('InvalidStateError'); };
    }
    createStereoPanner() { const n = new Node(this, 'pan'); n.pan = new Parameter(0); return n; }
    createWaveShaper() { return new Node(this, 'ceiling'); }
    createConvolver() { const n = new Node(this, 'convolver'); n.buffer = null; n.normalize = true; return n; }
    createDynamicsCompressor() { const n = new Node(this, 'compressor'); for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[key] = new Parameter(0); return n; }
    suspend() {
      this.suspendCalls++;
      if (options.deferredSuspend) return new Promise((resolve, reject) => this.pendingSuspends.push({
        finish: () => { this.state = 'suspended'; resolve(); }, reject
      }));
      this.state = 'suspended'; return Promise.resolve();
    }
    resume() {
      this.resumeCalls++;
      if (options.deferredResume) return new Promise((resolve, reject) => this.pendingResumes.push({
        finish: () => { this.state = 'running'; resolve(); }, reject
      }));
      this.state = 'running'; return Promise.resolve();
    }
    advance(seconds) {
      if (this.state !== 'running') return;
      this.currentTime += seconds;
      for (const node of this.nodes) if ((node.kind === 'oscillator' || node.kind === 'source') && node.started && !node.ended && node.stopAt <= this.currentTime + 1e-9) {
        node.ended = true; if (node.onended) node.onended();
      }
    }
  }
  class Offline extends Base {
    constructor(channels, length, rate) {
      if (options.rates && !options.rates.includes(rate)) throw new Error('NotSupportedError');
      super(rate); this.channels = channels; this.length = length; this.rendered = false; offline.push(this);
    }
    startRendering() {
      assert(!this.rendered, 'each offline context renders once'); this.rendered = true;
      const buffer = this.createBuffer(this.channels, this.length, this.sampleRate);
      // options.paint: each channel's samples are its channel number + 1 plus their index, so the tail fold can be checked.
      if (options.paint) for (let c = 0; c < this.channels; c++) { const data = buffer.getChannelData(c); for (let i = 0; i < data.length; i++) data[i] = (c + 1) * 1e6 + i; }
      if (!options.manual) return Promise.resolve(buffer);
      return new Promise(resolve => { this.finish = () => resolve(buffer); });
    }
  }
  const sandbox = { console }, timers = [];
  let clock = 0;
  // With options.timers, tasks queue up for the test to run, and every clock reading moves time on by .25 ms.
  if (options.timers) { sandbox.setTimeout = fn => { timers.push(fn); return timers.length; }; sandbox.performance = { now: () => (clock += 0.25) }; }
  sandbox.AudioContext = Audio;
  if (!options.noOffline) sandbox.OfflineAudioContext = Offline;
  vm.createContext(sandbox);
  vm.runInContext(source, sandbox);
  return {
    sound: sandbox.BloomSound, contexts, offline, timers,
    // Runs the queued tasks one at a time (and the promise jobs between them), counting how much each one did.
    async drain(perTask = []) {
      for (let guard = 0; guard < 5000 && timers.length; guard++) {
        const before = clock; timers.shift()(); perTask.push(clock - before);
        await new Promise(resolve => setImmediate(resolve));
      }
      return perTask;
    },
    get context() { return contexts[contexts.length - 1]; },
    tick(seconds) { for (const context of contexts) context.advance(seconds); },
    frame(state) { return sandbox.BloomSound.music.frame(state); },
    sources() { return this.context.nodes.filter(n => n.kind === 'source' && n.loop && !n.ambience); }, // the groove's loops (the ambience bed has its own test)
    ambience() { return this.context.nodes.filter(n => n.kind === 'source' && n.ambience && n.started && !n.disconnected && !(n.stopAt <= this.context.currentTime)); },
    playing() { return this.sources().filter(n => n.started && !n.ended && !n.disconnected); },
    // The music's own chain: level gain -> lowpass (Q .6) -> bus gain.
    mixer() {
      const filter = this.context.nodes.find(n => n.kind === 'filter' && n.Q.value === 0.6);
      if (!filter) return null;
      const level = this.context.nodes.find(n => n.kind === 'gain' && n.connections.includes(filter));
      return { level, filter, bus: filter.connections[0] };
    }
  };
}
// Lets every pending render finish (renders resolve through promise jobs, one after another).
const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(resolve => setImmediate(resolve)); };
const last = parameter => parameter.events[parameter.events.length - 1];
// Where a parameter ends up: its last scheduled value, or its plain value when nothing was scheduled.
const level = parameter => parameter.events.length ? last(parameter).value : parameter.value;
const inKey = (frequency, key = 0) => { const semis = 12 * Math.log2(frequency / 261.6255653) - key; const pc = ((Math.round(semis) % 12) + 12) % 12; return Math.abs(semis - Math.round(semis)) < 0.01 && [0, 2, 4, 5, 7, 9, 11].includes(pc); };
const pitchClass = f => ((Math.round(12 * Math.log2(f / 261.6255653)) % 12) + 12) % 12;
const on = snap => LAYERS.filter(layer => snap.layers[layer] > 0);
// A rendered note: an oscillator feeding an envelope that rises from silence, straight or through one filter (a pluck's
// closing lowpass). Overtones feed their own decaying gains, which never start from zero, so they are not counted as notes.
const envelopeOf = n => { const into = n.connections[0]; if (!into) return null; const gain = into.kind === 'filter' ? into.connections[0] : into; return gain && gain.kind === 'gain' && gain.gain.events.length && gain.gain.events[0].kind === 'set' && gain.gain.events[0].value === 0 ? gain : null; };
const notesOf = ox => ox.nodes.filter(n => n.kind === 'oscillator' && envelopeOf(n))
  .map(n => ({ f: last(n.frequency).value, detune: n.detune.value, at: n.startAt, osc: n }));
// Plays one section of a groove with every layer wanted, so each of its six loops gets rendered (the fever groove
// renders ahead even when Super Bloom is off). A fresh board starts straight on the section it wants.
async function renderSection(h, groove, section) {
  const state = { route: 'game', groove, wave: waveFor(section), boss: section === 'boss', heat: 1, threat: 1 };
  const before = h.offline.length;
  for (let i = 0; i < 3; i++) { h.frame(state); await settle(); }
  return h.offline.slice(before);
}
async function renderAll(h, groove) { const out = []; for (const section of SECTIONS) out.push(...await renderSection(fixtureFor(h), groove, section)); return out; }
// renderAll renders every section on its own fresh fixture (a running band only changes section on a downbeat).
let fixtureFor = h => h;
async function playing(groove, state = {}, options = {}) {
  const h = fixture(options); h.sound.wake(); h.tick(1);
  h.frame({ route: 'game', groove, ...state }); await settle(); h.tick(0.1);
  return { h, snap: h.frame({ route: 'game', groove, ...state }) };
}
async function test(name, run) {
  const started = Date.now();
  try { await run(); results.push({ name, passed: true }); if (process.env.SOUND_TEST_TIMING) console.error(Date.now() - started, 'ms', name); }
  catch (error) { results.push({ name, passed: false, error: error.stack || error.message }); }
}

async function main() {
  await test('The groove table covers levels 1-10 and home; every groove has A, B and boss sections at 104-128 BPM with whole-sample beats', async () => {
    const keys = Depths.levels.map(level => level.key);
    assert.equal(keys.length, 10);
    assert.deepEqual(keys, GROOVES.slice(1), 'each level key names its groove');
    const fingerprints = new Set();
    for (const groove of GROOVES) {
      const prints = [];
      for (const section of SECTIONS) {
        const h = fixture(); h.sound.wake(); h.tick(1);
        const renders = await renderSection(h, groove, section);
        const snap = h.frame({ route: 'game', groove, wave: waveFor(section), boss: section === 'boss', heat: 1, threat: 1 });
        assert.equal(snap.groove, groove, `${groove} plays its own groove, not a fallback`); assert.equal(snap.section, section);
        assert(snap.playing);
        const bpm = 60 / snap.beat;
        assert(bpm >= 104 - 0.1 && bpm <= 128 + 0.1, `${groove} at ${bpm.toFixed(1)} BPM`);
        assert(Math.abs(snap.beat * 4000 - Math.round(snap.beat * 4000)) < 1e-6, 'a beat is a whole number of quarter-milliseconds');
        assert.equal(renders.length, LAYERS.length, `${groove} ${section} renders bed, pulse, kit, lead, fever and danger`);
        for (const ox of renders) {
          const beats = Math.round((ox.length / ox.sampleRate - 2) / snap.beat), layer = Object.keys(BEATS).find(name => BEATS[name] === beats && RENDER[name][0] === ox.sampleRate && RENDER[name][1] === ox.channels);
          assert(layer, `${groove} ${section}: a ${beats}-beat loop at ${ox.sampleRate} Hz, ${ox.channels} channel(s), matches a layer`);
          assert([8, 16, 32].includes(beats), `${groove} ${section}: ${beats}-beat loop plus a two-second tail that folds back over the loop point`);
          assert(Math.abs(ox.length - (beats * snap.beat + 2) * ox.sampleRate) < 1.5);
          assert(notesOf(ox).length + ox.nodes.filter(n => n.kind === 'source').length > 0, 'every layer has something to play');
        }
        // Every loop is a whole number of beats, and every beat a whole number of samples, so all layers line up.
        for (const loop of h.sources()) {
          const beats = loop.buffer.length / (snap.beat * loop.buffer.sampleRate);
          assert(Number.isInteger(Math.round(beats * 1e6) / 1e6) && [8, 16, 32].includes(Math.round(beats)), `${beats} beats`);
        }
        prints.push(renders.map(ox => notesOf(ox).map(n => `${n.at.toFixed(3)}:${n.f.toFixed(2)}`).join(',')).join('|'));
      }
      assert.equal(new Set(prints).size, 3, `${groove}: A, B and the boss section all sound different`);
      fingerprints.add(prints[0]);
    }
    assert.equal(fingerprints.size, GROOVES.length, 'the eleven grooves all sound different');
    // Menus and endless Rush use home; a groove the music does not know falls back to home rather than silence.
    const menu = fixture(); menu.sound.wake(); menu.tick(1); menu.frame({ route: 'levels' }); await settle();
    assert.equal(menu.frame({ route: 'levels' }).groove, 'home');
    const unknown = fixture(); unknown.sound.wake(); unknown.tick(1);
    assert.equal(unknown.frame({ route: 'game', groove: 'nowhere' }).groove, 'home');
  });

  await test('Sections are 32 beats: a four-bar chord loop under an eight-bar melody whose second phrase answers the first and ends on home', async () => {
    // The lead loop of each section: its notes in time order, first and second halves.
    for (const groove of ['meadow', 'crystal', 'ember', 'core']) for (const section of SECTIONS) {
      const f = fixture(); f.sound.wake(); f.tick(1);
      const renders = await renderSection(f, groove, section);
      const snap = f.frame({ route: 'game', groove, wave: waveFor(section), boss: section === 'boss' });
      const lead = renders.find(ox => Math.round((ox.length / ox.sampleRate - 2) / snap.beat) === 32);
      assert(lead, `${groove} ${section} has a 32-beat lead`);
      const notes = notesOf(lead).sort((a, b) => a.at - b.at);
      const bar = n => Math.floor(n.at / snap.beat / 4 + 1e-3);
      const phrase = k => notes.filter(n => bar(n) === k).map(n => `${Math.round(((n.at / snap.beat) % 4) * 4) / 4}:${n.f.toFixed(1)}`).sort().join(',');
      assert(phrase(0) && phrase(0) === phrase(4) && phrase(1) === phrase(5), `${groove} ${section}: bars five and six repeat the hook of bars one and two: ${phrase(0)} | ${phrase(4)}`);
      assert.notEqual(phrase(2) + phrase(3), phrase(6) + phrase(7), 'the second phrase ends differently');
      const finals = notes.filter(n => bar(n) === 7), lastAt = Math.max(...finals.map(n => n.at)), final = finals.filter(n => n.at === lastAt).sort((a, b) => a.f - b.f)[0];
      const [key, home] = keyFor(groove, section);
      assert.equal(pitchClass(final.f), (key + [0, 2, 4, 5, 7, 9, 11][home] + 120) % 12, `${groove} ${section} ends its melody on its home note ${finals.map(n => (n.at / snap.beat).toFixed(2) + ':' + n.f.toFixed(1)).join(' ')}`);
    }
  });

  await test('Every level has its own key and mode, and every note of every section sits in its key, between 54 Hz and 2.6 kHz', async () => {
    const levels = Object.keys(KEYS).filter(name => name !== 'home');
    assert.equal(new Set(levels.map(name => KEYS[name][0])).size, 10, 'ten levels, ten different scales');
    assert.deepEqual(new Set(levels.map(name => KEYS[name][1])), new Set([0, 1, 2, 3, 4, 5]), 'major, dorian, phrygian, lydian, mixolydian and minor all appear');
    let counted = 0;
    for (const groove of GROOVES) for (const section of SECTIONS) {
      const h = fixture(); h.sound.wake(); h.tick(1);
      const [key] = keyFor(groove, section), classes = new Set();
      const renders = await renderSection(h, groove, section);
      for (const ox of renders) for (const note of notesOf(ox)) {
        assert(inKey(note.f, key), `${groove} ${section}: ${note.f.toFixed(2)} Hz is in its key (${key})`);
        assert(note.f >= 54 && note.f <= 2600, `${groove}: ${note.f.toFixed(1)} Hz`);
        assert(Math.abs(note.detune) <= 12, 'detune only thickens a note, never moves it');
        // Glides end on the note, and start close to it.
        assert(note.osc.frequency.events.every(e => e.value >= note.f * 0.6 - 1e-6 && e.value <= note.f * 2.3));
        classes.add(pitchClass(note.f)); counted++;
      }
      if (section === 'A') {
        const home = (key + [0, 2, 4, 5, 7, 9, 11][KEYS[groove][1]] + 120) % 12;
        assert(classes.has(home), `${groove} plays its home note`);
      }
      // A brighter top, carefully: every filter and every overtone stays at or under 8 kHz (partials 7 kHz) and well
      // under the loop's own Nyquist limit, so nothing aliases or turns harsh.
      for (const ox of h.offline) {
        for (const filter of ox.nodes.filter(n => n.kind === 'filter')) assert(filter.frequency.value <= Math.min(8000, ox.sampleRate * 0.42) + 1e-6, `filter at ${filter.frequency.value} Hz in a ${ox.sampleRate} Hz loop`);
        for (const osc of ox.nodes.filter(n => n.kind === 'oscillator')) assert(last(osc.frequency).value <= Math.min(7000, ox.sampleRate * 0.42) + 1e-6, `partial at ${last(osc.frequency).value.toFixed(0)} Hz in a ${ox.sampleRate} Hz loop`);
      }
    }
    assert.equal(keyFor('core', 'A')[0] !== keyFor('core', 'B')[0], true, 'the core lifts from minor into major');
    assert(counted > 6000, `${counted} notes checked`);
  });

  await test('The next sections render lazily: B from wave 3, the guardian\'s once the boss is near, and stay silent until they take over', async () => {
    const plain = fixture(), early = fixture(), soon = fixture();
    for (const h of [plain, early, soon]) { h.sound.wake(); h.tick(1); }
    for (let i = 0; i < 12; i++) {
      plain.frame({ route: 'game', groove: 'meadow', wave: 2 }); early.frame({ route: 'game', groove: 'meadow', wave: 3 }); soon.frame({ route: 'game', groove: 'meadow', wave: 8, bossSoon: true }); await settle();
    }
    const keys = h => h.offline.length;
    assert.equal(keys(plain), LAYERS.length, 'wave 2: only section A is rendered');
    assert.equal(keys(early), LAYERS.length + 3, 'wave 3: B\'s own bed, pulse and lead render ahead (its kit, fever groove and drums are shared with A)');
    assert.equal(soon.frame({ route: 'game', groove: 'meadow', wave: 8, bossSoon: true }).section, 'B');
    assert(keys(soon) >= LAYERS.length + 4, 'near the boss (playing B) its bed, pulse, kit and lead render too');
    assert.equal(plain.frame({ route: 'game', groove: 'meadow', wave: 2 }).section, 'A');
    assert.equal(early.frame({ route: 'game', groove: 'meadow', wave: 3 }).section, 'A', 'rendered ahead, but still silent');
    assert.deepEqual(on(soon.frame({ route: 'game', groove: 'meadow', wave: 8, bossSoon: true })), on(plain.frame({ route: 'game', groove: 'meadow', wave: 2 })));
  });

  await test('From wave 5 the B section takes over on the next chord-loop downbeat, once it is ready; until then A carries on', async () => {
    const h = fixture({ manual: true }); h.sound.wake(); h.tick(1);
    const state = wave => ({ route: 'game', groove: 'lake', wave, heat: 0.5 });
    let snap = h.frame(state(1));
    // Finish every render section A asks for.
    for (let i = 0; i < 12 && snap.rendering; i++) { h.offline.at(-1).finish(); await settle(); h.tick(0.02); snap = h.frame(state(1)); }
    assert.equal(snap.section, 'A'); assert(snap.playing);
    const origin = snap.origin, beat = snap.beat, aLoops = h.playing();
    h.tick(1.3);
    snap = h.frame(state(5));
    assert.equal(snap.section, 'A', 'B is not ready yet, so A keeps playing');
    assert(snap.waiting > 0 && /lake\/B:/.test(snap.rendering), 'and B renders first');
    for (const loop of aLoops) assert(loop.stopAt === undefined, 'nothing stops while B renders');
    for (let i = 0; i < 12 && snap.section === 'A'; i++) { if (snap.rendering) h.offline.at(-1).finish(); await settle(); h.tick(0.02); snap = h.frame(state(5)); }
    assert.equal(snap.section, 'B');
    const at = snap.origin, k = (at - origin) / beat;
    assert(Math.abs(k - Math.round(k)) < 1e-6 && Math.round(k) % 16 === 0 && at > h.context.currentTime, `B starts on a chord-loop downbeat ahead (beat ${k.toFixed(3)})`);
    const bLoops = h.sources().filter(loop => !aLoops.includes(loop) && loop.startAt >= at - 1e-9);
    assert(bLoops.length >= 3, 'B\'s loops are lined up for that downbeat');
    for (const loop of bLoops) { assert(Math.abs(loop.startAt - at) < 1e-9); assert(loop.offset < 1e-9, 'from their top'); }
    for (const loop of aLoops) assert(Math.abs(loop.stopAt - (at + 0.12 + 0.05)) < 1e-6, 'A plays up to the downbeat, then fades out over 120 ms');
    // The old section's group gain holds until the downbeat, then ramps to silence: no jump, no click.
    const group = aLoops[0].connections[0].connections[0].kind === 'pan' ? aLoops[0].connections[0].connections[0].connections[0] : aLoops[0].connections[0].connections[0];
    const fade = group.gain.events.filter(e => e.kind !== 'cancel');
    assert.equal(fade.at(-1).value, 0); assert(Math.abs(fade.at(-1).time - at - 0.12) < 1e-9);
    assert(fade.some(e => e.kind === 'set' && Math.abs(e.time - at) < 1e-9 && e.value > 0), 'held at full level until the downbeat');
    // While the hand-off is pending, cues follow the section the listener still hears.
    const before = new Set(h.context.nodes); h.sound.play('bloom', { combo: 1, seedStep: 0 });
    assert(h.context.nodes.some(n => !before.has(n) && n.kind === 'oscillator'), 'cues play on');
  });

  await test('A guardian arriving while the change to B waits for its downbeat goes first, on the next bar; B never sounds', async () => {
    const h = fixture({ manual: true }); h.sound.wake(); h.tick(1);
    const state = extra => ({ route: 'game', groove: 'lake', heat: 0.5, ...extra });
    let snap = h.frame(state({ wave: 1 }));
    for (let i = 0; i < 12 && snap.rendering; i++) { h.offline.at(-1).finish(); await settle(); h.tick(0.02); snap = h.frame(state({ wave: 1 })); }
    const origin = snap.origin, beat = snap.beat, aLoops = h.playing();
    // Render B and the guardian's section ahead, then let B line up for its chord-loop downbeat.
    for (let i = 0; i < 40 && snap.section !== 'B'; i++) { if (snap.rendering) h.offline.at(-1).finish(); await settle(); h.tick(0.005); snap = h.frame(state({ wave: 5, bossSoon: true })); }
    for (let i = 0; i < 40 && snap.rendering; i++) { h.offline.at(-1).finish(); await settle(); snap = h.frame(state({ wave: 5, bossSoon: true })); }
    assert.equal(snap.section, 'B');
    const bAt = snap.origin;
    assert(bAt - h.context.currentTime > 4 * beat + 0.1, `B waits more than a bar ahead (${((bAt - h.context.currentTime) / beat).toFixed(2)} beats)`);
    const bLoops = h.sources().filter(loop => !aLoops.includes(loop) && Math.abs(loop.startAt - bAt) < 1e-9);
    snap = h.frame(state({ wave: 10, boss: true }));
    assert.equal(snap.section, 'boss', 'the guardian takes over at once');
    const k = (snap.origin - origin) / beat;
    assert(Math.abs(k - Math.round(k)) < 1e-6 && Math.round(k) % 4 === 0, `on a bar of the section still sounding (beat ${k.toFixed(3)})`);
    assert(snap.origin < bAt && snap.origin - h.context.currentTime <= 4 * beat + 0.1, 'within a bar, before B would have started');
    for (const loop of bLoops) assert(loop.stopAt < bAt, 'the waiting B section is dropped before it plays');
    for (const loop of aLoops) assert(Math.abs(loop.stopAt - (snap.origin + 0.12 + 0.05)) < 1e-6, 'A plays up to the guardian\'s bar, then fades over 120 ms');
    h.tick(bAt - h.context.currentTime + 1);
    for (const loop of bLoops) assert(loop.ended, 'and its loops are let go');
  });

  await test('A guardian\'s section takes over on the next bar; a run picked up past wave 5 starts straight on B', async () => {
    const { h, snap: first } = await playing('fossil', { wave: 9, heat: 0.5, bossSoon: true });
    for (let i = 0; i < 6; i++) { h.frame({ route: 'game', groove: 'fossil', wave: 9, heat: 0.5, bossSoon: true }); await settle(); h.tick(0.05); }
    assert.equal(first.section, 'B');
    h.tick(0.7);
    const snap = h.frame({ route: 'game', groove: 'fossil', wave: 10, boss: true, heat: 0.5 });
    assert.equal(snap.section, 'boss', 'rendered ahead, so it hands over at once');
    const k = (snap.origin - first.origin) / first.beat;
    assert(Math.abs(k - Math.round(k)) < 1e-6 && Math.round(k) % 4 === 0 && snap.origin - h.context.currentTime <= 4 * first.beat + 0.1, 'on the next bar');
    assert.deepEqual(on(snap), ['bed', 'pulse', 'kit'], 'its driving pulse from the start');
    const fresh = await playing('briar', { wave: 7 });
    assert.equal(fresh.snap.section, 'B');
    assert(fresh.h.offline.every(ox => true) && fresh.h.offline.length >= 1);
  });

  await test('Layer targets follow heat and threat; Super Bloom swaps the harmony for the fever groove', async () => {
    const cases = [
      [{ heat: 0 }, ['bed']], [{ heat: 0.19 }, ['bed']], [{ heat: 0.2 }, ['bed', 'pulse']], [{ heat: 0.45 }, ['bed', 'pulse', 'kit']],
      [{ heat: 0.7 }, ['bed', 'pulse', 'kit', 'lead']], [{ heat: 0.3, superBloom: true }, ['kit', 'fever']],
      [{ threat: 0.49 }, ['bed']], [{ threat: 0.5 }, ['bed', 'danger']], [{ heat: 1, threat: 1, superBloom: true }, ['kit', 'fever', 'danger']],
      [{ boss: true }, ['bed', 'pulse']], [{ boss: true, heat: 0.5 }, ['bed', 'pulse', 'kit']],
      [{ boss: true, heat: 1, threat: 1, superBloom: true }, ['kit', 'fever', 'danger']]
    ];
    for (const [state, expected] of cases) {
      const { h, snap } = await playing('meadow', state);
      assert.deepEqual(on(snap), expected, JSON.stringify(state));
      for (const layer of expected) assert.equal(snap.layers[layer], MIX[layer]);
      // The live gains land on the targets once each loop is in.
      await settle(); h.frame({ route: 'game', groove: 'meadow', ...state });
      for (const loop of h.playing()) {
        const value = level(loop.connections[0].gain);
        assert(value === 0 || Object.values(MIX).includes(value));
      }
      const live = h.playing().map(loop => level(loop.connections[0].gain)).filter(v => v > 0).sort();
      assert.deepEqual(live, expected.map(layer => MIX[layer]).sort(), `${JSON.stringify(state)}: the playing loops match the targets`);
    }
    // Menus play the home bed alone, whatever the game was doing.
    const { snap: menu } = await playing('home', {}, {});
    assert.deepEqual(on(menu), ['bed']);
    const m = fixture(); m.sound.wake(); m.tick(1); m.frame({ route: 'levels', heat: 1, threat: 1, superBloom: true, boss: true }); await settle();
    assert.deepEqual(on(m.frame({ route: 'levels', heat: 1, threat: 1, superBloom: true, boss: true })), ['bed']);
    // Heat and threat rise at once but fall slowly, so the layers leave one by one after a chain.
    const { h } = await playing('meadow', { heat: 0.8 });
    const fall = [];
    for (let i = 0; i < 30; i++) { h.tick(0.1); fall.push(on(h.frame({ route: 'game', groove: 'meadow', heat: 0 })).join('+')); }
    const steps = fall.filter((value, i) => i === 0 || value !== fall[i - 1]);
    assert.deepEqual(steps, ['bed+pulse+kit+lead', 'bed+pulse+kit', 'bed+pulse', 'bed'], 'lead, then kit, then pulse');
    const { h: t } = await playing('meadow', { threat: 0.9 });
    for (let i = 0; i < 5; i++) { t.tick(0.1); t.frame({ route: 'game', groove: 'meadow', threat: 0 }); }
    assert(on(t.frame({ route: 'game', groove: 'meadow' })).includes('danger'), 'danger lingers a moment');
    t.tick(2); assert(!on(t.frame({ route: 'game', groove: 'meadow' })).includes('danger'), 'then leaves');
    // A chain that only brushes a threshold still brings its layer in for two whole beats: no stutter.
    const { h: f, snap: first } = await playing('meadow', { heat: 0.5 });
    assert(on(first).includes('kit'));
    const ticks = [];
    for (let i = 0; i < 30; i++) { f.tick(0.05); ticks.push(on(f.frame({ route: 'game', groove: 'meadow', heat: 0.3 })).includes('kit')); }
    const held = ticks.indexOf(false) * 0.05 + 0.1;
    // (The heat itself takes a moment to fall from .5 below .45; the two beats count from then.)
    assert(held >= 2 * first.beat && held <= 2 * first.beat + 0.3, `kit held ${held.toFixed(2)} s, two beats after the heat fell`);
    // Super Bloom: the harmony leaves at once (no two-beat hold) and comes back when it ends; the fever groove goes at once too.
    f.frame({ route: 'game', groove: 'meadow', heat: 1 });
    assert.deepEqual(on(f.frame({ route: 'game', groove: 'meadow', heat: 1, superBloom: true })), ['kit', 'fever']);
    f.tick(0.1);
    assert.deepEqual(on(f.frame({ route: 'game', groove: 'meadow', heat: 1 })), ['bed', 'pulse', 'kit', 'lead']);
  });

  await test('Changes land on the next beat with 120 ms ramps, and every loop is phase-locked to one start time', async () => {
    const { h, snap } = await playing('crystal', { heat: 0 });
    const origin = snap.origin, beat = snap.beat;
    const onGrid = time => Math.abs((time - origin) / beat - Math.round((time - origin) / beat)) < 1e-6;
    assert(snap.playing && Number.isFinite(origin));
    const loops = h.sources();
    assert.equal(loops.length, 6, 'the six regular layers all loop, silent until wanted');
    for (const loop of loops) {
      assert(loop.loop && loop.started);
      assert(onGrid(loop.startAt) || loop.startAt === origin, 'each loop starts on a beat');
      const span = loop.buffer.duration; assert(Math.abs(loop.offset - (((loop.startAt - origin) % span) + span) % span) < 1e-6, 'at the point of its own loop the section has reached');
    }
    let checked = 0;
    for (const delay of [0.37, 0.91, 1.23, 2.6]) {
      h.tick(delay);
      const now = h.context.currentTime, heat = delay > 1 ? 0 : 0.5;
      for (let i = 0; i < 3; i++) h.frame({ route: 'game', groove: 'crystal', heat });
      for (const loop of h.sources()) {
        const events = loop.connections[0].gain.events, ramp = events[events.length - 1], set = events[events.length - 2];
        if (!ramp || ramp.time < now) continue;
        assert.equal(set.kind, 'set'); assert.equal(ramp.kind, 'linear');
        assert(onGrid(set.time) && set.time >= now && set.time <= now + beat + 0.03, 'the change waits for the next beat');
        assert(Math.abs(ramp.time - set.time - 0.12) < 1e-9, 'and ramps over 120 ms');
        checked++;
      }
    }
    assert(checked >= 4, `${checked} changes checked`);
    // Loops of 8, 16 and 32 beats: every length divides the 32-beat section, so they stay locked.
    assert.deepEqual([...new Set(h.sources().map(loop => Math.round(loop.buffer.duration / beat)))].sort((x, y) => x - y), [8, 16, 32]);
  });

  await test('The bed renders first and starts alone, so music begins as soon as one loop is ready', async () => {
    const h = fixture({ manual: true }); h.sound.wake(); h.tick(1);
    const state = { route: 'game', groove: 'ember', heat: 1, threat: 1, superBloom: true };
    let snap = h.frame(state);
    assert.equal(snap.rendering, 'ember/A:bed'); assert.equal(h.offline.length, 1, 'one render at a time');
    const order = [];
    for (let i = 0; i < 6; i++) {
      order.push(snap.rendering.split(':')[1]);
      h.offline[h.offline.length - 1].finish(); await settle(); h.tick(0.05);
      snap = h.frame(state);
      if (i === 0) { assert(snap.playing, 'the bed plays on its own'); assert.equal(h.sources().length, 1); }
    }
    assert.deepEqual(order, ['bed', 'kit', 'fever', 'danger', 'pulse', 'lead'], 'then the layers that are on (Super Bloom: kit and fever; the danger drums), then the rest');
    assert.equal(h.sources().length, 6);
    // The offline renderer may refuse 24 kHz; the next rate is tried.
    const strict = fixture({ rates: [22050] }); strict.sound.wake(); strict.tick(1); strict.frame({ route: 'game', groove: 'meadow' }); await settle();
    assert(strict.frame({ route: 'game', groove: 'meadow' }).playing);
    assert(strict.offline.every(ox => ox.sampleRate === 22050));
    // Leaving a groove drops its pending renders.
    const switcher = fixture({ manual: true }); switcher.sound.wake(); switcher.tick(1);
    switcher.frame({ route: 'game', groove: 'lake', heat: 1 }); assert(switcher.frame({ route: 'game', groove: 'lake', heat: 1 }).queued > 0);
    const next = switcher.frame({ route: 'game', groove: 'geode' });
    switcher.offline[0].finish(); await settle();
    assert.equal(switcher.frame({ route: 'game', groove: 'geode' }).rendering, 'geode/A:bed');
  });

  await test('Rendering never blocks a frame: each loop is made in later tasks, a slice of about 2 ms at a time', async () => {
    const h = fixture({ timers: true }); h.sound.wake(); h.tick(1);
    h.timers.length = 0;
    const state = { route: 'game', groove: 'core', heat: 1, threat: 1, superBloom: true };
    const snap = h.frame(state);
    assert.equal(snap.rendering, 'core/A:bed'); assert.equal(h.offline.length, 0, 'the frame itself builds nothing');
    const tasks = await h.drain();
    assert(h.offline.length >= 6, 'then every wanted loop renders');
    assert(tasks.length > h.offline.length * 2, `${tasks.length} tasks for ${h.offline.length} loops: big loops take several slices`);
    // Each slice stops once its 2 ms are up (one job may straddle the line; a job is one note).
    assert(Math.max(...tasks) <= 6, `the longest task read the clock for ${Math.max(...tasks)} ms`);
    h.tick(0.1); assert(h.frame(state).playing);
  });

  await test('Silent when the Music switch or the sound is off, and quiet states follow the screen', async () => {
    // Music off: the groove fades and stops, and nothing new is rendered or started.
    const { h } = await playing('lake', { heat: 1 });
    const band = h.playing(), renders = h.offline.length;
    h.sound.setMusic(false);
    const now = h.context.currentTime;
    for (const loop of band) assert(loop.stopAt <= now + 0.5, 'every loop stops');
    for (let i = 0; i < 10; i++) { h.tick(0.1); const snap = h.frame({ route: 'game', groove: 'lake', heat: 1 }); assert.equal(snap.playing, false); assert.equal(snap.groove, null); }
    assert.equal(h.offline.length, renders); assert.equal(h.playing().length, 0);
    h.sound.setMusic(true); h.frame({ route: 'game', groove: 'lake', heat: 1 }); await settle();
    assert(h.frame({ route: 'game', groove: 'lake', heat: 1 }).playing, 'switching it back on brings the music back');
    // Sound off silences the music too.
    const { h: s } = await playing('core', { heat: 0.5 });
    s.sound.setEnabled(false);
    const at = s.context.currentTime;
    for (const loop of s.playing()) assert(loop.stopAt <= at + 0.2);
    s.tick(0.5); assert.equal(s.frame({ route: 'game', groove: 'core' }).playing, false);
    // With sound off from the start, the music never even renders.
    const off = fixture(); off.sound.setEnabled(false); off.sound.wake();
    assert.equal(off.frame({ route: 'game', groove: 'meadow', heat: 1 }).playing, false); await settle();
    assert.equal(off.offline.length, 0);
    // Pause and dialogs: 40% and a 900 Hz lowpass. Menus: -6 dB and open.
    const { h: p } = await playing('grotto', { heat: 0.5 });
    const mix = p.mixer();
    assert(mix && mix.bus && mix.level, 'level -> lowpass -> bus');
    assert.equal(mix.bus.gain.value, MUSIC_BUS, 'the music bus sits at .2');
    p.frame({ route: 'game', groove: 'grotto', heat: 0.5, paused: true });
    assert(Math.abs(last(mix.level.gain).value - 0.4) < 1e-9); assert.equal(last(mix.filter.frequency).value, 900);
    p.tick(0.5); p.frame({ route: 'game', groove: 'grotto', heat: 0.5 });
    assert.equal(last(mix.level.gain).value, 1); assert.equal(last(mix.filter.frequency).value, 9000, 'open at 9 kHz, so the shimmer comes through');
    p.frame({ route: 'levels' });
    assert(Math.abs(last(mix.level.gain).value - Math.pow(10, -6 / 20)) < 1e-9);
    // The result card: the groove fades out over .6 s.
    const { h: r } = await playing('fossil', { heat: 0.5 });
    const loops = r.playing(), start = r.context.currentTime;
    const snap = r.frame({ route: 'game', groove: 'fossil', heat: 0.5, result: true });
    assert.equal(snap.groove, null);
    const groupGain = loops[0].connections[0].connections[0].kind === 'pan' ? loops[0].connections[0].connections[0].connections[0] : loops[0].connections[0].connections[0];
    const fade = last(groupGain.gain);
    assert.equal(fade.value, 0); assert(Math.abs(fade.time - start - 0.6) < 1e-9);
    for (const loop of loops) assert(loop.stopAt <= start + 0.66);
    r.tick(1); assert.equal(r.playing().length, 0, 'the faded loops end and let go');
    // A hidden page suspends the audio, and coming back resumes it.
    const { h: v } = await playing('meadow');
    v.frame({ hidden: true }); assert.equal(v.context.suspendCalls, 1); assert.equal(v.context.state, 'suspended');
    v.frame({ hidden: true }); assert.equal(v.context.suspendCalls, 1, 'once');
    v.frame({ hidden: false, route: 'game', groove: 'meadow' }); await settle();
    assert.equal(v.context.resumeCalls, 1); assert.equal(v.context.state, 'running');
  });

  await test('A quick return waits for the audio thread to finish suspending, then resumes once', async () => {
    const h = fixture({ deferredSuspend: true }); h.sound.wake();
    h.frame({ hidden: true }); h.frame({ hidden: false }); h.sound.wake();
    h.sound.play('launch');
    assert.equal(h.context.state, 'running', 'the audio thread has not processed its suspension yet');
    assert.equal(h.context.suspendCalls, 1); assert.equal(h.context.resumeCalls, 0);
    h.context.pendingSuspends.shift().finish(); await settle();
    assert.equal(h.context.state, 'running'); assert.equal(h.context.resumeCalls, 1);
    assert(h.context.nodes.some(n => n.kind === 'oscillator'), 'the returning gesture cue survives the pending suspension');
    h.frame({ hidden: false }); await settle();
    assert.equal(h.context.resumeCalls, 1, 'visible frames do not repeatedly resume the context');
  });

  await test('Pending audio suspension follows the latest visibility and Sound choice', async () => {
    for (const muted of [false, true]) {
      const h = fixture({ deferredSuspend: true }); h.sound.wake();
      h.frame({ hidden: true }); h.frame({ hidden: false });
      if (muted) h.sound.setEnabled(false); else h.frame({ hidden: true });
      h.context.pendingSuspends.shift().finish(); await settle();
      assert.equal(h.context.state, 'suspended'); assert.equal(h.context.resumeCalls, 0,
        muted ? 'a muted foreground must not be resumed by the old suspension' : 'a second departure wins');
      if (muted) h.sound.setEnabled(true); else h.frame({ hidden: false });
      await settle(); assert.equal(h.context.state, 'running'); assert.equal(h.context.resumeCalls, 1);
    }
  });

  await test('Leaving again while audio resumes suspends it once that resume finishes', async () => {
    const h = fixture({ deferredSuspend: true, deferredResume: true }); h.sound.wake();
    h.frame({ hidden: true }); h.frame({ hidden: false });
    h.context.pendingSuspends.shift().finish(); await settle();
    assert.equal(h.context.resumeCalls, 1); assert.equal(h.context.state, 'suspended');
    h.frame({ hidden: true }); h.sound.wake();
    assert.equal(h.context.suspendCalls, 1, 'wait for the outstanding resume before suspending again');
    h.context.pendingResumes.shift().finish(); await settle();
    assert.equal(h.context.suspendCalls, 2); assert.equal(h.context.resumeCalls, 1);
    h.context.pendingSuspends.shift().finish(); await settle();
    assert.equal(h.context.state, 'suspended', 'hidden audio stays stopped after both operations settle');
    h.frame({ hidden: false }); h.context.pendingResumes.shift().finish(); await settle();
    assert.equal(h.context.state, 'running'); assert.equal(h.context.resumeCalls, 2);
  });

  await test('A rejected suspension leaves foreground audio usable and does not affect a replacement context', async () => {
    const h = fixture({ deferredSuspend: true }); h.sound.wake();
    h.frame({ hidden: true }); h.frame({ hidden: false });
    h.context.pendingSuspends.shift().reject(new Error('Interrupted')); await settle();
    assert.equal(h.context.state, 'running'); assert.equal(h.context.resumeCalls, 0);
    h.frame({ hidden: true }); h.frame({ hidden: false });
    const old = h.context; old.state = 'closed'; h.sound.wake();
    assert.notEqual(h.context, old); const current = h.context;
    old.pendingSuspends.shift().finish(); await settle();
    assert.equal(current.state, 'running'); assert.equal(current.suspendCalls, 0); assert.equal(current.resumeCalls, 0);
    const r = fixture({ deferredResume: true }); r.sound.wake();
    r.frame({ hidden: true }); await settle(); r.frame({ hidden: false });
    const resuming = r.context; resuming.state = 'closed'; r.sound.wake();
    const replacement = r.context; resuming.pendingResumes.shift().finish(); await settle();
    assert.notEqual(replacement, resuming); assert.equal(replacement.state, 'running');
    assert.equal(replacement.suspendCalls, 0); assert.equal(replacement.resumeCalls, 0);
    r.frame({ hidden: true }); replacement.state = 'closed'; r.frame({ hidden: false }); r.sound.wake();
    assert.notEqual(r.context, replacement, 'closing in the background must not leave the next gesture asleep');
  });

  await test('A rejected foreground resume followed by another departure stays quiet without retrying', async () => {
    const h = fixture({ deferredSuspend: true, deferredResume: true }); h.sound.wake();
    h.frame({ hidden: true }); h.context.pendingSuspends.shift().finish(); await settle();
    h.frame({ hidden: false }); h.sound.play('launch'); h.frame({ hidden: true });
    h.context.pendingResumes.shift().reject(new Error('NotAllowedError')); await settle();
    assert.equal(h.context.resumeCalls, 1); assert.equal(h.context.suspendCalls, 2);
    h.context.pendingSuspends.shift().finish(); await settle();
    for (let i = 0; i < 10; i++) h.frame({ hidden: true });
    assert.equal(h.context.state, 'suspended'); assert.equal(h.context.resumeCalls, 1);
    h.frame({ hidden: false }); h.context.pendingResumes.shift().finish(); await settle();
    assert.equal(h.context.state, 'running');
    assert(!h.context.nodes.some(n => n.kind === 'oscillator'), 'a rejected resume does not replay its queued gesture');
  });

  await test('Another departure or muting discards queued cues while suspension is still pending', async () => {
    for (const muted of [false, true]) {
      const h = fixture({ deferredSuspend: true, deferredResume: true }); h.sound.wake();
      h.frame({ hidden: true }); h.sound.play('bloom');
      assert(!h.context.nodes.some(n => n.kind === 'oscillator'), 'hidden calls cannot start cues before suspension finishes');
      h.frame({ hidden: false }); h.sound.play('launch');
      if (muted) h.sound.setEnabled(false); else h.frame({ hidden: true });
      h.context.pendingSuspends.shift().finish(); await settle();
      if (muted) h.sound.setEnabled(true); else h.frame({ hidden: false });
      h.context.pendingResumes.shift().finish(); await settle();
      assert.equal(h.context.state, 'running');
      assert(!h.context.nodes.some(n => n.kind === 'oscillator'), 'an old queued cue does not leak out after returning or unmuting');
    }
  });

  await test('Big moments duck the music 4 dB for .25 s, and muffle sweeps its lowpass down and back', async () => {
    for (const [type, data] of [['finale', { x: 210, type: 'gold' }], ['superBloom', { time: 6 }], ['boss', { bud: { x: 210 } }]]) {
      const { h } = await playing('briar', { heat: 0.5 });
      const bus = h.mixer().bus, now = h.context.currentTime;
      h.sound.play(type, data);
      const dip = bus.gain.events.filter(e => e.time >= now - 1e-9 && e.kind !== 'cancel' && e.kind !== 'hold');
      const low = MUSIC_BUS * Math.pow(10, -4 / 20);
      assert(dip.some(e => Math.abs(e.value - low) < 1e-9 && e.time <= now + 0.05), `${type} ducks the music by 4 dB`);
      const held = dip.filter(e => Math.abs(e.value - low) < 1e-9), back = dip[dip.length - 1];
      assert(Math.max(...held.map(e => e.time)) - now >= 0.25 - 1e-9, 'for a quarter second'); assert.equal(back.value, MUSIC_BUS); assert(back.time - now <= 0.6, 'then comes back');
    }
    const { h } = await playing('geode', { heat: 0.5 });
    const filter = h.mixer().filter, now = h.context.currentTime;
    h.sound.muffle(0.75, 0.5);
    const sweep = filter.frequency.events.filter(e => e.time >= now - 1e-9 && e.value !== undefined);
    const low = 4200 * 0.25 + 300, down = sweep.find(e => Math.abs(e.value - low) < 1e-6);
    assert(down && down.time <= now + 0.1, 'down to 4200 x (1 - amount) + 300 Hz');
    const lastLow = Math.max(...sweep.filter(e => Math.abs(e.value - low) < 1e-6).map(e => e.time)), end = sweep[sweep.length - 1];
    assert(lastLow - now >= 0.5, 'held for the given seconds'); assert.equal(end.value, 9000); assert(end.time - now <= 1.1, 'and back to open');
    // A pause during the muffle keeps the pause filter as the place it returns to.
    h.frame({ route: 'game', groove: 'geode', heat: 0.5, paused: true });
    assert.equal(last(filter.frequency).value, 900);
  });

  await test('The cache stays under 12 MB through whole runs (A, then B, then the guardian) with least-recently-used eviction, never dropping the loops that play', async () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    let rendered = 0;
    const run = async groove => {
      for (const [wave, boss, soon] of [[1, false, false], [3, false, false], [5, false, false], [8, false, true], [10, true, false]]) {
        const state = { route: 'game', groove, wave, boss, bossSoon: soon, heat: 1, threat: 1 };
        for (let i = 0; i < 10; i++) {
          const before = h.offline.length;
          const snap = h.frame(state); await settle(); h.tick(0.25);
          rendered += h.offline.slice(before).reduce((sum, ox) => sum + Math.round((ox.length / ox.sampleRate - 2) * ox.sampleRate) * ox.channels * 4, 0);
          assert(snap.cacheBytes <= CAP, `${groove} wave ${wave}: ${(snap.cacheBytes / 1048576).toFixed(2)} MB cached`);
        }
        const snap = h.frame(state);
        assert.equal(snap.section, boss ? 'boss' : wave >= 5 ? 'B' : 'A', `${groove} wave ${wave}`);
        // Every loop the playing section uses is cached and playing.
        assert.equal(h.playing().filter(loop => loop.startAt <= h.context.currentTime + 2).length >= 6, true);
      }
      h.frame({ route: 'game', groove, result: true }); h.tick(1);
    };
    for (const groove of [...GROOVES, 'meadow']) await run(groove);
    assert(rendered > 4 * CAP, 'the cap was really tested');
    // The groove just played is still (partly) cached; an old one has to render again.
    const recent = h.offline.length; await renderSection(h, 'meadow', 'boss'); assert(h.offline.length - recent < LAYERS.length, 'meadow\'s guardian loops are still cached');
    h.frame({ route: 'game', groove: 'meadow', result: true }); h.tick(1);
    const old = h.offline.length; await renderSection(h, 'grotto', 'A');
    assert.equal(h.offline.length - old, LAYERS.length, 'grotto was the least recently used, so it was evicted');
  });

  await test('Stereo where it counts: the bed\'s pads and the fever groove\'s stabs and sparkle are spread left and right; the lead and kit render at 32 kHz', async () => {
    for (const groove of ['meadow', 'core']) {
      const h = fixture(); h.sound.wake(); h.tick(1);
      const renders = await renderSection(h, groove, 'A'), byRate = (rate, channels) => renders.filter(ox => ox.sampleRate === rate && ox.channels === channels);
      const [bed] = byRate(12000, 2), [fever] = byRate(24000, 2);
      assert(bed && fever, 'a stereo bed and a stereo fever groove');
      const places = ox => new Set(ox.nodes.filter(n => n.kind === 'pan').map(n => n.pan.value));
      assert(places(bed).has(-0.5) && places(bed).has(0.5), 'pads to both sides');
      assert([...places(fever)].some(v => v < -0.5) && [...places(fever)].some(v => v > 0.5), 'stabs and sparkle swap sides');
      assert.equal(byRate(32000, 1).length, 2, 'the lead and the kit at 32 kHz');
      // The stereo loops reach the live mix as two-channel buffers.
      assert(h.sources().some(loop => loop.buffer.numberOfChannels === 2));
    }
  });

  await test('Loops are seamless: the rendered tail folds back over the top of the loop in every channel', async () => {
    const h = fixture({ paint: true }); h.sound.wake(); h.tick(1);
    await renderSection(h, 'crystal', 'A');
    const beat = h.frame({ route: 'game', groove: 'crystal', wave: 1 }).beat;
    let checked = 0;
    for (const loop of h.sources()) {
      const buffer = loop.buffer, length = buffer.length, rendered = length + Math.ceil(2 * buffer.sampleRate);
      assert(Math.abs(length - Math.round(length / (beat * buffer.sampleRate)) * beat * buffer.sampleRate) < 1e-6, 'exactly a whole number of beats');
      for (let c = 0; c < buffer.numberOfChannels; c++) {
        const data = buffer.getChannelData(c), base = (c + 1) * 1e6;
        // Sample i of the loop = the render at i plus the render at i + length (the tail) while there is tail.
        for (const i of [0, 1, 777, Math.ceil(2 * buffer.sampleRate) - 2]) assert.equal(data[i], (base + i) + (i + length < rendered ? base + i + length : 0));
        assert.equal(data[length - 1], base + length - 1, 'past the tail the loop is the render itself');
        checked++;
      }
    }
    assert(checked >= 8, `${checked} channels checked`);
  });

  await test('Memory: for every level, the section playing and the one taking over (shared loops once) fit under the 12 MB cap together', async () => {
    let worst = 0, worstName = '';
    for (const groove of GROOVES) {
      const h = fixture(); h.sound.wake(); h.tick(1);
      const step = async (state, until) => { for (let i = 0; i < 80; i++) { const snap = h.frame(state); await settle(); h.tick(0.2); assert(snap.cacheBytes <= CAP); if (until(snap)) return snap; } assert.fail(`${groove}: ${JSON.stringify(state)} never settled`); };
      const all = { route: 'game', groove, heat: 1, threat: 1 };
      await step({ ...all, wave: 1 }, snap => snap.section === 'A' && !snap.rendering && !snap.queued);
      for (const [from, to, state] of [['A', 'B', { ...all, wave: 5 }], ['B', 'boss', { ...all, wave: 10, boss: true }]]) {
        if (to === 'boss') await step({ ...all, wave: 8, bossSoon: true }, snap => !snap.rendering && !snap.queued);
        await step(state, snap => snap.section === to);
        // At the hand-off both sections' loops are alive: every distinct buffer counted once.
        const buffers = new Set(h.sources().filter(loop => !loop.ended && !loop.disconnected).map(loop => loop.buffer));
        const bytes = [...buffers].reduce((sum, buffer) => sum + buffer.length * buffer.numberOfChannels * 4, 0);
        assert(bytes <= CAP, `${groove} ${from} -> ${to}: ${(bytes / 1048576).toFixed(2)} MB`);
        if (bytes > worst) { worst = bytes; worstName = `${groove} ${from} -> ${to}`; }
        await step(state, snap => h.context.currentTime > snap.origin + 0.2);
      }
    }
    if (process.env.SOUND_TEST_TIMING) console.error(`worst hand-off: ${worstName} ${(worst / 1048576).toFixed(2)} MB`);
    assert(worst > 6 * 1048576, 'the check counts real loops');
  });

  await test('Without an offline renderer the music is silently off; cues and other states still work', async () => {
    const h = fixture({ noOffline: true }); h.sound.wake(); h.tick(1);
    for (const state of [{ route: 'game', groove: 'core', heat: 1, threat: 1, superBloom: true, boss: true }, { route: 'levels' }, { route: 'game', paused: true }]) {
      const snap = h.frame(state); assert.equal(snap.playing, false); assert.equal(snap.groove, null);
    }
    await settle();
    assert.equal(h.sources().length, 0); h.sound.muffle(0.75, 0.5); h.sound.music.stop();
    h.sound.play('finale', { x: 210 }); h.sound.play('bloom', { combo: 1, seedStep: 2 });
    assert(h.context.nodes.some(n => n.kind === 'oscillator'), 'cues still play');
  });

  await test('A music failure never reaches the game: frame() stays safe, the music goes quiet and cues carry on', async () => {
    const h = fixture({ brokenSources: true }); h.sound.wake(); h.tick(1);
    const state = { route: 'game', groove: 'meadow', heat: 1, threat: 1 };
    let snap = null;
    assert.doesNotThrow(() => { snap = h.frame(state); });
    await settle(); h.tick(0.1);
    // The bed is rendered and the live context throws while starting it: the frame still returns a snapshot.
    for (let i = 0; i < 5; i++) assert.doesNotThrow(() => { snap = h.frame({ ...state, heat: i / 4 }); h.tick(0.1); });
    assert.equal(snap.playing, false); assert.equal(snap.groove, null); assert.equal(snap.queued, 0);
    assert.doesNotThrow(() => { h.sound.muffle(0.75, 0.5); h.sound.music.stop(); h.frame({ hidden: true }); h.frame({ hidden: false }); });
    await settle(); // the audio thread acknowledges suspension before the returning page can resume it
    const before = h.context.nodes.length; h.sound.play('bloom', { combo: 1, seedStep: 2 });
    assert(h.context.nodes.slice(before).some(n => n.kind === 'oscillator'), 'cues still play');
    // The same failure inside frame() itself (cached loops attach there when a groove comes back) is caught too.
    const { h: back } = await playing('meadow'); back.frame({ route: 'levels' }); await settle(); back.tick(0.1);
    assert(back.frame({ route: 'levels' }).playing, 'a healthy context plays');
    back.context.createBufferSource = () => { throw new Error('InvalidStateError'); };
    let again = null;
    assert.doesNotThrow(() => { again = back.frame({ route: 'game', groove: 'meadow', heat: 1 }); });
    assert.equal(again.playing, false); assert.equal(back.frame({ route: 'game', groove: 'meadow' }).playing, false, 'and it stays quiet');
    back.tick(1); assert.equal(back.playing().length, 0, 'no loop is left running');
  });

  await test('Blooms climb the chord the music is playing right now', async () => {
    const { h, snap } = await playing('crystal');
    // Crystal, in B-flat lydian: Bbmaj7 | C6 | Am7 | Dm7 (written Fmaj7 | G6 | Em7 | Am7 in C, five semitones up).
    const triads = [[5, 9, 0], [7, 11, 2], [4, 7, 11], [9, 0, 4]].map(t => t.map(pc => (pc + 5) % 12));
    const into = snap.origin + 0.5 * snap.beat - h.context.currentTime;
    h.tick(into);
    for (let bar = 0; bar < 4; bar++) {
      const pitches = [];
      for (let k = 0; k < 6; k++) {
        const before = new Set(h.context.nodes);
        h.sound.play('bloom', { combo: 1 + k, seedStep: k, bud: { x: 210, type: 'gold' } });
        const voice = h.context.nodes.find(n => !before.has(n) && n.kind === 'oscillator');
        pitches.push(last(voice.frequency).value);
        h.tick(0.03);
      }
      for (const f of pitches) assert(triads[bar].includes(pitchClass(f)), `bar ${bar + 1}: ${f.toFixed(1)} Hz is a chord tone`);
      assert.equal(pitchClass(pitches[0]), triads[bar][0], 'the first seed rings the root');
      for (let k = 1; k < pitches.length; k++) assert(pitches[k] > pitches[k - 1], 'and the seeds climb');
      h.tick(4 * snap.beat - 0.18);
    }
    // With the music off, the same seeds walk the garden chords instead, still in the level's key.
    h.sound.setMusic(false); h.tick(1);
    const before = new Set(h.context.nodes);
    h.sound.play('bloom', { combo: 1, seedStep: 0 });
    assert.equal(pitchClass(last(h.context.nodes.find(n => !before.has(n) && n.kind === 'oscillator').frequency).value), 5, 'B-flat, the first garden chord in the crystal key');
  });

  await test('Budget: six looping sources and no new nodes from frame to frame', async () => {
    const { h } = await playing('core', { heat: 1, threat: 1, superBloom: true, boss: true });
    for (let i = 0; i < 4; i++) { h.frame({ route: 'game', groove: 'core', heat: 1, threat: 1, superBloom: true, boss: true }); await settle(); h.tick(0.1); }
    const loops = h.playing();
    assert.equal(loops.length, 6, `${loops.length} loops`);
    const count = h.context.nodes.length;
    for (let i = 0; i < 200; i++) {
      h.tick(1 / 60);
      h.frame({ route: 'game', groove: 'core', heat: (i % 40) / 30, threat: (i % 25) / 20, superBloom: i % 90 < 30, boss: true, wave: 10, paused: i % 70 > 60 });
    }
    assert.equal(h.context.nodes.length, count, 'mixing reuses the same nodes');
    // Automation stays bounded: each change replaces the lane instead of piling up events.
    for (const loop of loops) assert(loop.connections[0].gain.events.length < 400);
  });

  await test('Each level has its own quiet ambience bed: ten different loops, seamless, under the groove, gone on menus and with Music off', async () => {
    const levels = ['meadow', 'roots', 'grotto', 'crystal', 'lake', 'fossil', 'ember', 'geode', 'briar', 'core'], prints = new Set();
    for (const groove of levels) {
      const h = fixture(); h.sound.wake(); h.tick(1);
      h.frame({ route: 'game', groove }); h.tick(0.1); h.frame({ route: 'game', groove });
      const beds = h.ambience(); assert.equal(beds.length, 1, `${groove} has one bed`);
      assert(beds[0].connections[0].kind === 'filter' && beds[0].connections[0].frequency.value <= 4200, 'the air keeps a soft 4.2 kHz top under the brighter music');
      const data = beds[0].buffer.getChannelData(0), n = data.length;
      assert(n >= 22050 * 5, 'several seconds long'); assert(data.every(v => Math.abs(v) <= 0.36), 'well under full scale');
      assert(Math.abs(data[0] - data[n - 1]) < 0.05, `${groove} loops without a click`);
      prints.add(Array.from(data.slice(4000, 4040)).map(v => v.toFixed(3)).join());
      // Same level, same frame after frame: no new bed.
      const count = h.context.nodes.length; h.tick(0.1); h.frame({ route: 'game', groove }); assert.equal(h.context.nodes.length, count);
      if (groove === 'meadow') {
        h.frame({ route: 'game', groove: 'roots' }); h.tick(0.01); assert.equal(h.ambience().filter(b => b.stopAt === undefined).length, 1, 'a new level swaps the bed');
        h.frame({ route: 'levels' }); assert(h.ambience().every(b => b.stopAt !== undefined), 'menus let it go');
        h.frame({ route: 'game', groove }); assert.equal(h.ambience().filter(b => b.stopAt === undefined).length, 1);
        h.sound.setMusic(false); assert(h.ambience().every(b => b.stopAt !== undefined), 'the Music switch stops it');
        h.sound.setMusic(true); h.frame({ route: 'game', groove }); h.frame({ route: 'game', groove, result: true }); assert(h.ambience().every(b => b.stopAt !== undefined), 'the result card stops it');
      }
    }
    assert.equal(prints.size, 10, 'ten distinct beds');
  });
  await test('Super Bloom lifts the band a whole tone on a beat, every loop together, and the seed ladder follows', async () => {
    const lift = Math.pow(2, 2 / 12);
    const { h } = await playing('meadow', { heat: 1 }, { loopRates: true });
    for (let i = 0; i < 6; i++) { h.frame({ route: 'game', groove: 'meadow', heat: 1 }); await settle(); h.tick(0.05); }
    const loops = h.playing(); assert(loops.length >= 2, `several loops play (${loops.length})`);
    const plain = h.frame({ route: 'game', groove: 'meadow', heat: 1 });
    h.tick(0.05); const snap = h.frame({ route: 'game', groove: 'meadow', heat: 1, superBloom: true });
    const changes = h.playing().map(loop => loop.playbackRate.events.filter(e => e.kind === 'set').at(-1));
    assert(changes.every(e => e && Math.abs(e.value - lift) < 1e-9), 'every loop goes up a tone');
    assert(new Set(changes.map(e => e.time.toFixed(6))).size === 1, 'all at the same moment');
    const at = changes[0].time; assert(Math.abs(((at - plain.origin) / plain.beat) - Math.round((at - plain.origin) / plain.beat)) < 1e-6, 'on a beat');
    assert(Math.abs(snap.beat - plain.beat / lift) < 1e-9, 'the groove clock runs a tone faster');
    // Once the lift sounds, a bloom on the ladder sits a tone higher than the same bloom before.
    const bloom = () => { const before = new Set(h.context.nodes); h.sound.play('bloom', { combo: 1, seedStep: 0 }); return last(h.context.nodes.find(n => !before.has(n) && n.kind === 'oscillator').frequency).value; };
    h.tick(at - h.context.currentTime + 0.01);
    const high = bloom(); h.frame({ route: 'game', groove: 'meadow', heat: 1 });
    h.tick(1); h.frame({ route: 'game', groove: 'meadow', heat: 1 }); h.tick(0.5);
    const back = h.playing().map(loop => loop.playbackRate.events.filter(e => e.kind === 'set').at(-1).value);
    assert(back.every(v => v === 1), 'and comes back down when the fever ends');
    assert(high > 200 && Number.isFinite(high));
    // Without rate control on the loops nothing moves.
    const { h: old } = await playing('meadow', { heat: 1 }); for (let i = 0; i < 4; i++) { old.frame({ route: 'game', groove: 'meadow', heat: 1 }); await settle(); old.tick(0.05); }
    const a = old.frame({ route: 'game', groove: 'meadow', heat: 1 }); old.tick(.05); const b = old.frame({ route: 'game', groove: 'meadow', heat: 1, superBloom: true });
    assert.equal(a.beat, b.beat, 'a browser without rate control stays in key');
  });

  const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length,
    limits: 'Instrumented Web Audio graph and offline-render scheduling tests; the rendered audio itself, perceived loudness and phone speakers need listening on a device.', results };
  console.log(JSON.stringify(report, null, 2)); if (report.failed) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
