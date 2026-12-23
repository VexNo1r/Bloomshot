'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const source = fs.readFileSync(path.join(__dirname, '../sound.js'), 'utf8');
const results = [];
const MAX_VOICES = 16, MAX_OSCILLATORS = 40;
// Every cue the game sends, with the data its call sites pass.
const CUES = [
  ['bloom', { combo: 1, bud: { x: 100 } }], ['bloom', { combo: 7, chain: true, bud: { x: 300 } }], ['bloom', { combo: 14 }], ['bloom', { combo: 19 }],
  ['bounce', { kind: 'wall', x: 10 }], ['bounce', { kind: 'bumper', x: 200 }], ['bounce', { kind: 'rock', x: 400 }],
  ['launch', {}], ['launch', { wave: 2, count: 3 }], ['rotate', { bumper: {} }], ['tap', {}], ['crack', { bud: { x: 90 }, chain: true }],
  ['won', { bonus: 500, stars: 3 }], ['won', { wave: 10, lives: 1, stars: 1 }], ['burst', { combo: 12, bud: { x: 210 } }], ['split', { x: 200, count: 2 }],
  ['wave', { wave: 1 }], ['wave', { wave: 10, boss: true }], ['cleared', { wave: 3 }], ['plant', { x: 120 }], ['hedge', { x: 200 }], ['gate', { x: 300 }], ['current', { x: 50 }],
  ['shimmer', { combo: 5 }], ['shimmer', { combo: 20 }],
  ['friend', { kind: 'cat' }], ['friend', { kind: 'bluebird' }], ['friend', { kind: 'frog' }], ['friend', { kind: 'bee' }], ['friend', { kind: 'firefly' }], ['friend', { kind: 'squirrel' }],
  ['life', { lives: 2, x: 200 }], ['puff', { bud: { x: 210 }, count: 3 }], ['shield', { x: 210, shell: true }], ['boss', { bud: { x: 210 } }], ['drop', { wave: 3, buds: 4 }],
  ['geode', { bud: { x: 210 }, count: 3 }], ['regrow', { x: 210, count: 4 }], ['arm', { power: 'sunburst' }], ['arm', { power: null }],
  ['power', { power: 'sunburst' }], ['power', { power: 'dandelion' }], ['power', { power: 'beeline' }], ['power', { power: 'lullaby' }],
  ['sunburst', { x: 210, count: 5 }], ['bee', { x: 210 }], ['giftAppear', { power: 'bee', x: 210 }], ['gift', { power: 'bee', x: 210 }], ['gift', {}],
  ['fever', { combo: 12 }], ['lost', {}], ['lost', { wave: 4 }], ['star', { index: 0 }], ['star', { index: 1 }], ['star', { index: 2 }],
  // Blooms that climb the seed ladder, each flower in its own instrument.
  ['bloom', { combo: 3, seedStep: 0, mult: 1, seed: 4, bud: { x: 100, type: 'gold' } }], ['bloom', { combo: 9, seedStep: 11, mult: 3, super: true, bud: { x: 200, type: 'lilac' } }],
  ['bloom', { combo: 2, seedStep: 1, chain: true, bud: { x: 300, type: 'coral' } }], ['bloom', { combo: 4, seedStep: 3, bud: { x: 380, type: 'sky' } }], ['bloom', { combo: 5, seedStep: 6, bud: { x: 20, type: 'poppy' } }],
  ['superBloom', { time: 6 }], ['superBloomEnd', {}], ['sunPetal', { petal: 0, of: 8 }], ['sunPetal', { petal: 7, of: 8 }], ['mult', { mult: 2 }], ['mult', { mult: 5 }], ['chainEnd', { chain: 9 }],
  ['trick', { kind: 'slam', name: 'Grand slam!', bonus: 2000, x: 210, y: 200 }], ['trick', { kind: 'hat', x: 100 }], ['trick', { kind: 'close', x: 300 }], ['trick', { kind: 'tunnel', x: 210 }],
  ['trick', { kind: 'rebound', x: 60 }], ['trick', { kind: 'bank', x: 360 }], ['trick', { kind: 'trick', x: 210 }],
  ['roll', { dur: 0.9 }], ['finale', { x: 210, type: 'gold' }], ['finale', { x: 90, type: 'poppy' }], ['sweep', { i: 0, n: 10, type: 'coral' }], ['sweep', { i: 9, n: 10, type: 'sky' }],
  ['aimTick', { notch: -30 }], ['aimTick', { notch: 4 }], ['aimLock', { type: 'gold' }], ['heartbeat', {}],
  ['intro', { level: 4, boss: false }], ['intro', { level: 10, boss: true }], ['intro', { level: 'rush', boss: false }], ['pluck', { i: 0, n: 24 }], ['pluck', { i: 23, n: 24 }],
  ['plop', { i: 3, x: 120 }], ['bossLand', { x: 210 }], ['tally', { i: 0, n: 14 }], ['tally', { i: 13, n: 14 }], ['record', {}], ['newBest', {}], ['ribbon', { tier: 'bronze' }], ['ribbon', { tier: 'silver' }], ['ribbon', { tier: 'gold' }], ['badge', { n: 1 }], ['badge', { n: 3 }], ['rankUp', { rank: 2 }], ['rankUp', { rank: 20 }], ['splitReady', {}],
  ['lullabyTick', { left: 3 }], ['lullabyTick', { left: 1 }], ['lullabyWake', {}], ['briarTick', { left: 2, x: 100 }], ['briarTick', { left: 0.5, x: 300 }],
  ['podSeed', { pod: 2 }], ['podSeed', { pod: 4 }], ['dry', { wait: 1.2, grow: .3 }],
  ['bossWarning', { kind: 'sunny', x: 150, at: 4, until: 5.2 }], ['bossGuard', { kind: 'fossil', bud: { x: 300 } }],
  ['bossCritical', { kind: 'lotus', bud: { x: 160 }, damage: 3 }], ['bossBurn', { kind: 'ember', x: 310, y: 150 }],
  // Every new piece's cues (qa/foe-cues.cjs) meet the same rules.
  ...require('./foe-cues.cjs')
];
const FLOWERS = ['gold', 'coral', 'lilac', 'sky', 'poppy'];
function fixture(options = {}) {
  const contexts = []; let wallTime = 100000;
  class Parameter {
    constructor(value = 0) { this.value = value; this.events = []; if (options.legacy) this.cancelAndHoldAtTime = undefined; }
    setValueAtTime(value, time) { assert(Number.isFinite(value) && Number.isFinite(time)); this.value = value; this.events.push({ kind: 'set', value, time }); return this; }
    linearRampToValueAtTime(value, time) { assert(Number.isFinite(value) && Number.isFinite(time)); this.events.push({ kind: 'linear', value, time }); return this; }
    exponentialRampToValueAtTime(value, time) { assert(value > 0 && Number.isFinite(value) && Number.isFinite(time)); this.events.push({ kind: 'exponential', value, time }); return this; }
    cancelScheduledValues(time) { this.events.push({ kind: 'cancel', time }); return this; }
    cancelAndHoldAtTime(time) { this.events.push({ kind: 'hold', time }); return this; }
  }
  class Node {
    constructor(context, kind) { this.context = context; this.kind = kind; this.connections = []; this.disconnected = false; context.nodes.push(this); }
    connect(target) { this.connections.push(target); return target; }
    disconnect() { this.disconnected = true; this.connections = []; }
  }
  class Audio {
    constructor(init) {
      this.options = init; this.state = options.suspended ? 'suspended' : 'running'; this.currentTime = 0; this.sampleRate = 44100;
      this.nodes = []; this.buffers = []; this.resumeCalls = 0; this.pendingResume = []; this.destination = new Node(this, 'destination'); contexts.push(this);
      if (options.legacy) this.createStereoPanner = undefined;
      if (options.noConvolver) this.createConvolver = undefined;
      if (options.noBuffer) this.createBuffer = undefined;
      if (options.noCompressor) this.createDynamicsCompressor = undefined;
      if (!options.buffers) this.createBufferSource = undefined;
    }
    // Only with options.buffers: noise transients and rolls play through buffer sources.
    createBufferSource() {
      const n = new Node(this, 'source'); n.buffer = null; n.loop = false; n.started = false; n.ended = false;
      n.start = (time, offset = 0, duration) => { assert(!n.started); n.started = true; n.startAt = time; n.offset = offset; n.duration = duration; };
      n.stop = time => { n.stopAt = time; };
      return n;
    }
    createGain() { const n = new Node(this, 'gain'); n.gain = new Parameter(1); return n; }
    createBiquadFilter() { const n = new Node(this, 'filter'); n.frequency = new Parameter(350); n.Q = new Parameter(1); return n; }
    createWaveShaper() { return new Node(this, 'ceiling'); }
    createStereoPanner() { const n = new Node(this, 'pan'); n.pan = new Parameter(0); return n; }
    createConvolver() {
      if (options.convolverThrows) throw new Error('NotSupportedError');
      const n = new Node(this, 'convolver'); n.normalize = true; let buffer = null;
      Object.defineProperty(n, 'buffer', { get: () => buffer, set: value => { if (options.bufferRejected) throw new Error('NotSupportedError'); buffer = value; } });
      return n;
    }
    createDynamicsCompressor() {
      if (options.compressorThrows) throw new Error('NotSupportedError');
      const n = new Node(this, 'compressor');
      for (const key of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[key] = new Parameter(0);
      return n;
    }
    createBuffer(channels, length, rate) {
      assert(Number.isInteger(channels) && channels > 0 && Number.isInteger(length) && length > 0 && rate > 0);
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      const buffer = { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: channel => data[channel] };
      this.buffers.push(buffer); return buffer;
    }
    createOscillator() {
      const n = new Node(this, 'oscillator'); n.frequency = new Parameter(440); n.detune = new Parameter(0); n.started = false; n.ended = false;
      n.start = time => { assert(!n.started); n.started = true; n.startAt = time; };
      n.stop = time => { n.stopAt = time; };
      return n;
    }
    resume() { this.resumeCalls++; return new Promise((resolve, reject) => this.pendingResume.push({ resolve, reject })); }
    advance(seconds) {
      if (this.state !== 'running') return;
      this.currentTime += seconds;
      for (const node of this.nodes) if ((node.kind === 'oscillator' || node.kind === 'source') && node.started && !node.ended && node.stopAt <= this.currentTime + 1e-9) {
        node.ended = true; if (node.onended) node.onended();
      }
    }
  }
  class Clock extends Date { static now() { return wallTime; } }
  const sandbox = { Date: Clock, console }, timers = [];
  if (options.timers) sandbox.setTimeout = (callback, delay) => { if (options.timers === 'throw') throw new Error('blocked'); timers.push({ callback, delay }); return timers.length; };
  if (!options.noAudio) sandbox[options.webkit ? 'webkitAudioContext' : 'AudioContext'] = Audio;
  vm.createContext(sandbox);
  if (options.random) vm.runInContext(`Math.random = ${options.random}`, sandbox);
  vm.runInContext(source, sandbox);
  return { sound: sandbox.BloomSound, contexts, timers,
    runTimers() { for (const timer of timers.splice(0)) timer.callback(); },
    get context() { return contexts[contexts.length - 1]; },
    tick(seconds) { wallTime += seconds * 1000; for (const context of contexts) context.advance(seconds); },
    async resume(reject = false) {
      const context = contexts[contexts.length - 1];
      if (!reject) context.state = 'running';
      for (const promise of context.pendingResume.splice(0)) reject ? promise.reject(new Error('blocked')) : promise.resolve();
      await Promise.resolve(); await Promise.resolve();
    },
    voices() { return this.context.nodes.filter(n => n.kind === 'oscillator' && n.onended && !n.ended && !n.disconnected); },
    oscillators() { return this.context.nodes.filter(n => n.kind === 'oscillator' && !n.ended && !n.disconnected); },
    master() { return this.context.nodes.find(n => n.kind === 'gain'); }
  };
}
// The oscillators that share a voice's envelope directly: its fundamental, plus a pad's chord notes.
const tones = (h, voice) => h.context.nodes.filter(n => n.kind === 'oscillator' && n.connections[0] === voice.connections[0]);
// Where a note's pitch automation settles (after any glide into it).
const target = osc => osc.frequency.events[osc.frequency.events.length - 1].value;
const inKey = (frequency, key = 0) => { const semis = 12 * Math.log2(frequency / 261.6255653) - key; const pc = ((Math.round(semis) % 12) + 12) % 12; return Math.abs(semis - Math.round(semis)) < 0.01 && [0, 2, 4, 5, 7, 9, 11].includes(pc); };
// Each level's key: how many semitones its scale sits above C major (sound.js SOURCE). Cues follow it.
const LEVEL_KEYS = [0, 2, -5, 4, 5, -4, 3, -2, -1, -6, 1];
const h2 = osc => Math.max(...osc.frequency.events.map(e => e.value || 0));
const peak = node => Math.max(...node.gain.events.map(e => e.value || 0));
async function test(name, run) {
  const started = Date.now();
  try { await run(); results.push({ name, passed: true }); if (process.env.SOUND_TEST_TIMING) console.error(Date.now() - started, 'ms', name); }
  catch (error) { results.push({ name, passed: false, error: error.message }); }
}
async function main() {
  await test('Public interface stays unchanged; audio remains lazy and unsupported browsers stay playable', () => {
    const h = fixture({ noAudio: true });
    assert.deepEqual(Object.keys(h.sound).sort(), ['muffle', 'music', 'play', 'setEnabled', 'setMusic', 'wake']);
    assert.deepEqual(Object.keys(h.sound.music).sort(), ['debug', 'frame', 'stop'], 'debug is for QA tools (listening excerpts, render timing) only');
    h.sound.play('bloom'); h.sound.wake(); h.sound.setEnabled(false); h.sound.setEnabled(true);
    h.sound.setMusic(false); h.sound.setMusic(true); h.sound.muffle(0.75, 0.5); h.sound.music.frame({ route: 'game', groove: 'meadow', heat: 1 }); h.sound.music.stop();
    assert.equal(h.contexts.length, 0);
    const lazy = fixture(); lazy.sound.play('launch'); assert.equal(lazy.contexts.length, 0);
    lazy.sound.wake(); assert.equal(lazy.context.options.latencyHint, 'interactive');
  });
  await test('The first gesture cue survives async resume without duplicate resume calls', async () => {
    const h = fixture({ suspended: true }); h.sound.wake(); h.sound.wake(); h.sound.play('launch');
    assert.equal(h.context.resumeCalls, 1); assert.equal(h.voices().length, 0);
    await h.resume(); assert.equal(h.voices().length, 3, "the launch: knock, pluck and sub");
    h.sound.wake(); assert.equal(h.voices().length, 3);
    const powered = fixture({ suspended: true }); powered.sound.wake(); powered.sound.play('power', { power: 'lullaby' });
    await powered.resume(); assert(powered.voices().length >= 4, 'A queued cue keeps the data that picks its sound');
  });
  await test('Blocked or stale unlock events never replay a backlog of old effects', async () => {
    const h = fixture({ suspended: true }); h.sound.wake();
    for (let i = 0; i < 500; i++) h.sound.play('bloom', { combo: i + 1 });
    h.tick(0.3); await h.resume(); assert.equal(h.voices().length, 0);
    const blocked = fixture({ suspended: true }); blocked.sound.wake(); blocked.sound.play('launch');
    await blocked.resume(true); blocked.sound.wake(); await blocked.resume(); assert.equal(blocked.voices().length, 0);
  });
  await test('Dense mixed events stay within sixteen voices and forty oscillators, at most four per note', () => {
    const h = fixture(); h.sound.wake(); let maxVoices = 0, maxOscillators = 0;
    const frames = 600, live = [], perNote = new Map();
    for (let frame = 0; frame < frames; frame++) {
      const before = h.context.nodes.length;
      for (const [type, data] of CUES) h.sound.play(type, Object.assign({}, data, { combo: data.combo || frame + 1, bud: { x: frame % 420 } }));
      for (const node of h.context.nodes.slice(before)) if (node.kind === 'oscillator') {
        live.push(node);
        // Each note's envelope is fed by its fundamental (or pad notes) directly and by partials through their own gains.
        const first = node.connections[0], envelope = first.gain.events[0].value > 0 ? first.connections[0] : first;
        perNote.set(envelope, (perNote.get(envelope) || 0) + 1);
      }
      for (let i = live.length - 1; i >= 0; i--) if (live[i].ended || live[i].disconnected) live.splice(i, 1);
      const voices = live.filter(n => n.onended).length;
      maxVoices = Math.max(maxVoices, voices); maxOscillators = Math.max(maxOscillators, live.length);
      assert(voices <= MAX_VOICES); assert(live.length <= MAX_OSCILLATORS);
      h.tick(1 / 120);
    }
    assert(perNote.size > 100 && Math.max(...perNote.values()) <= 4, 'No note uses more than four oscillators');
    h.tick(2); assert.equal(h.voices().length, 0); assert.equal(h.oscillators().length, 0);
    results.push({ name: 'Stress measurement', passed: true, eventsSubmitted: frames * CUES.length, maxVoices, maxOscillators });
  });
  await test('The final output curve is symmetric, finite, monotonic, and bounded below0.69', () => {
    const h = fixture(); h.sound.wake(); const ceiling = h.context.nodes.find(n => n.kind === 'ceiling');
    assert.equal(ceiling.connections[0], h.context.destination);
    const curve = ceiling.curve; assert.equal(curve.length, 2049);
    for (let i = 0; i < curve.length; i++) {
      assert(Number.isFinite(curve[i])); assert(Math.abs(curve[i]) < 0.69);
      assert(Math.abs(curve[i] + curve[curve.length - 1 - i]) < 1e-7);
      if (i) assert(curve[i] >= curve[i - 1]);
    }
    assert.equal(curve[1024], 0);
  });
  await test('The mix bus runs master, filters, a gentle compressor and a fixed trim into the ceiling', () => {
    const h = fixture(); h.sound.wake();
    const master = h.master(), compressor = h.context.nodes.find(n => n.kind === 'compressor');
    assert.equal(master.gain.value, 0.34, 'LEVEL is unchanged');
    const [highpass, lowpass, cueTone] = h.context.nodes.filter(n => n.kind === 'filter');
    assert(master.connections.includes(highpass) && highpass.connections.includes(lowpass) && lowpass.connections.includes(compressor));
    // The master opens to 10 kHz for the music's shimmer; the cues keep their 4.2 kHz top through their own lowpass.
    assert.equal(lowpass.frequency.value, 10000); assert.equal(cueTone.frequency.value, 4200); assert(cueTone.connections.includes(master));
    assert(compressor.threshold.value < 0 && compressor.ratio.value > 1 && compressor.ratio.value <= 4 && compressor.knee.value > 0, 'Gentle settings');
    const trim = compressor.connections[0], ceiling = h.context.nodes.find(n => n.kind === 'ceiling');
    assert.equal(trim.kind, 'gain'); assert.equal(trim.connections[0], ceiling);
    for (const options of [{ noCompressor: true }, { compressorThrows: true }]) {
      const f = fixture(options); f.sound.wake();
      const plainLowpass = f.context.nodes.filter(n => n.kind === 'filter')[1], plainTrim = plainLowpass.connections[0];
      assert.equal(plainTrim.kind, 'gain'); assert.equal(plainTrim.connections[0].kind, 'ceiling');
      assert(plainTrim.gain.value > trim.gain.value, 'Without a compressor the trim does not take back make-up gain that never happened');
      f.sound.play('won'); assert(f.voices().length >= 5);
    }
  });
  await test('One shared reverb: a generated dark stereo impulse on three sends, returning into the master', () => {
    const h = fixture(); h.sound.wake();
    const convolvers = h.context.nodes.filter(n => n.kind === 'convolver');
    assert.equal(convolvers.length, 1); const [convolver] = convolvers;
    const impulse = convolver.buffer; assert.equal(impulse.numberOfChannels, 2);
    assert(impulse.duration >= 1.2 && impulse.duration <= 1.8, 'About a second and a half');
    const left = impulse.getChannelData(0), right = impulse.getChannelData(1);
    assert(left.every(Number.isFinite) && right.every(Number.isFinite));
    assert.equal(left[0], 0, 'Starts from silence'); assert(Math.abs(left[left.length - 1]) < 0.01, 'Decays away');
    const energy = (data, from, to) => { let sum = 0; for (let i = from; i < to; i++) sum += data[i] * data[i]; return sum; };
    const quarter = Math.floor(left.length / 4);
    assert(energy(left, 0, quarter) > 20 * energy(left, 3 * quarter, left.length), 'The tail decays');
    let same = 0; for (let i = 0; i < 2000; i++) if (left[1000 + i] === right[1000 + i]) same++;
    assert(same < 10, 'Left and right are decorrelated for width');
    const sends = h.context.nodes.filter(n => n.kind === 'gain' && n.connections.includes(convolver));
    assert.equal(sends.length, 3); assert(sends.every(s => s.gain.value > 0 && s.gain.value <= 1));
    const wet = convolver.connections[0]; assert.equal(wet.connections[0], h.master()); assert(wet.gain.value > 0 && wet.gain.value <= 0.4, 'A modest wet level');
    const before = h.context.nodes.length;
    for (let i = 0; i < 5; i++) { h.sound.play('bloom', { combo: i + 1 }); h.tick(0.05); }
    assert.equal(h.context.nodes.slice(before).filter(n => n.kind === 'convolver').length, 0, 'Notes never build their own reverb');
    const envelopes = h.voices().map(v => v.connections[0]);
    assert(envelopes.every(g => sends.some(s => g.connections.includes(s))), 'Every note feeds a send');
    const deterministic = fixture(); deterministic.sound.wake();
    assert.deepEqual(Array.from(deterministic.context.buffers[0].getChannelData(0).slice(800, 900)), Array.from(left.slice(800, 900)), 'The room is the same every time');
  });
  await test('Reverb missing, rejected or throwing falls back to a dry mix without interrupting play', () => {
    for (const options of [{ noConvolver: true }, { convolverThrows: true }, { noBuffer: true }, { bufferRejected: true }, { legacy: true, webkit: true, noConvolver: true, noCompressor: true }]) {
      const h = fixture(options); assert.doesNotThrow(() => h.sound.wake());
      for (const [type, data] of CUES) assert.doesNotThrow(() => h.sound.play(type, data));
      assert(h.voices().length > 0, JSON.stringify(options));
      for (const voice of h.voices()) {
        const envelope = voice.connections[0];
        assert(envelope.connections.length >= 1 && envelope.connections.every(n => n.kind !== 'convolver' && !(n.connections || []).some(m => m.kind === 'convolver')), 'Dry only');
      }
      h.tick(3); assert.equal(h.voices().length, 0);
      h.sound.play('bloom'); assert.equal(h.voices().length, 1);
    }
  });
  await test('Every cue type plays without throwing, stays under the caps, and lands every pitch in C major (a level intro in its level\'s key)', () => {
    for (const [type, data] of CUES) {
      const key = type === 'intro' ? LEVEL_KEYS[Math.floor(Number(data.level)) || 0] || 0 : 0;
      const h = fixture(); h.sound.wake(); h.tick(1);
      assert.doesNotThrow(() => h.sound.play(type, data), type);
      const voices = h.voices();
      assert(voices.length >= 1 && voices.length <= MAX_VOICES, `${type} ${JSON.stringify(data)} plays`);
      assert(h.oscillators().length <= MAX_OSCILLATORS);
      for (const voice of voices) {
        const envelope = voice.connections[0].gain.events;
        assert.equal(envelope[0].value, 0, `${type} starts from silence`);
        assert(envelope.some(e => e.kind === 'linear' && e.value > 0 && e.time >= voice.startAt + 0.003), `${type} has a soft attack`);
        assert.equal(envelope[envelope.length - 1].value, 0, `${type} ends at silence`);
        assert(envelope.every(e => e.value === undefined || (e.value >= 0 && e.value <= 0.16)), `${type} stays soft`);
        assert(voice.stopAt - h.context.currentTime <= 1.1, `${type} finishes within about a second`);
        for (const tone of tones(h, voice)) assert(inKey(target(tone), key), `${type} ${JSON.stringify(data)}: ${target(tone).toFixed(2)} Hz is in key ${key}`);
      }
      for (const osc of h.oscillators()) {
        assert(osc.frequency.events.every(e => Number.isFinite(e.value) && e.value > 60 && e.value <= 3600), `${type} keeps every partial between 60 Hz and 3.6 kHz`);
        assert(Math.abs(osc.detune.value) <= 13, `${type} detunes only a few cents`);
      }
      h.tick(2); assert.equal(h.voices().length, 0, `${type} ends`);
    }
  });
  await test('Variation is gentle and safe: a stubbed Math.random never breaks a cue or makes it louder', () => {
    const levels = {};
    for (const random of ['() => 0', '() => 0.999999', '() => NaN', '() => 7', '() => { throw new Error("no") }']) {
      const h = fixture({ random }); h.sound.wake(); h.tick(1);
      for (const [type, data] of CUES) { assert.doesNotThrow(() => h.sound.play(type, data)); h.tick(0.6); }
      h.tick(2); assert.equal(h.voices().length, 0);
      const f = fixture({ random }); f.sound.wake(); f.tick(1); f.sound.play('bloom', { combo: 3 });
      levels[random] = Math.max(...f.voices()[0].connections[0].gain.events.map(e => e.value || 0));
    }
    assert(Object.values(levels).every(v => v <= 0.15 + 1e-9 && v >= 0.15 * 0.89), JSON.stringify(levels));
    const spread = fixture(); spread.sound.wake(); const cents = new Set();
    for (let i = 0; i < 12; i++) { spread.sound.play('bounce', { kind: 'wall' }); cents.add(spread.voices().pop().detune.value.toFixed(3)); spread.tick(0.2); }
    assert(cents.size > 6, 'Repeated knocks are not identical');
  });
  await test('Bloom cues begin immediately with soft attacks and moderate harmonic frequencies', () => {
    const h = fixture(); h.sound.wake();
    for (let combo = 1; combo <= 40; combo++) {
      const before = h.context.nodes.length, now = h.context.currentTime;
      h.sound.play('bloom', { combo, bud: { x: 210 } });
      // The bloom note is the first voice the cue makes; the chain's layers (sub, shimmer, riser, octave) come after it.
      const all = h.context.nodes.slice(before), second = all.findIndex((n, i) => i > 0 && n.kind === 'oscillator' && n.onended && all.slice(0, i).some(m => m.kind === 'oscillator' && m.onended));
      const nodes = second > 0 ? all.slice(0, second) : all, oscillators = nodes.filter(n => n.kind === 'oscillator');
      assert(oscillators.length >= 2 && oscillators.length <= 4); assert(all.filter(n => n.kind === 'oscillator').every(n => n.startAt === now));
      assert(all.filter(n => n.kind === 'oscillator' && n.onended).length <= 1 + (combo >= 3) + (combo >= 4) + (combo >= 5), 'at most one voice per chain layer');
      const fundamental = oscillators.find(n => n.onended);
      assert(fundamental.frequency.value >= 140 && fundamental.frequency.value <= 1100);
      for (const osc of oscillators) {
        assert(osc.frequency.value <= 3600);
        assert(osc.stopAt - osc.startAt < 0.5);
      }
      const envelope = nodes.find(n => n.kind === 'gain' && n.gain.events.some(e => e.kind === 'linear' && e.value > 0));
      assert.equal(envelope.gain.events[0].value, 0);
      assert(envelope.gain.events.some(e => e.kind === 'linear' && e.time > now && e.time <= now + 0.01));
      // Upper partials are quieter than the note and die away before it.
      for (const partialGain of nodes.filter(n => n.kind === 'gain' && n !== envelope && n.gain.events[0] && n.gain.events[0].value > 0)) {
        assert(partialGain.gain.events[0].value < 0.6);
        const fall = partialGain.gain.events.find(e => e.kind === 'exponential');
        assert(fall && fall.time <= envelope.gain.events[envelope.gain.events.length - 2].time);
      }
      h.tick(0.1);
    }
    h.sound.play('bloom', { combo: Infinity });
  });
  await test('The bloom grows layers with the chain: a sub from 3, a riser from 4 that climbs, a shimmer from 5', () => {
    const play = combo => { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('bloom', { combo, bud: { x: 210, type: 'gold' } }); return h.voices(); };
    assert.equal(play(1).length, 1); assert.equal(play(2).length, 1);
    assert.equal(play(3).length, 2); assert(play(3).some(v => target(v) < 131 && target(v) > 60), 'a sub under the note');
    assert.equal(play(4).length, 3); assert.equal(play(6).length, 4);
    const riser = voices => voices.find(v => v.frequency.events[0].value / target(v) < 0.9);
    assert(riser(play(4)) && target(riser(play(20))) > target(riser(play(4))), 'the riser climbs with the chain');
    for (const v of play(12)) assert(inKey(target(v)), 'every layer stays in C major');
  });
  await test('From 25 in a row a soft octave rides on the bloom note, under half its level, inside the bloom rate limit', () => {
    // The octave is a pure sine (no partials, no modulator) exactly twice the bloom note; the other chain layers are not.
    const pure = (h, v) => !h.context.nodes.some(n => n.kind === 'gain' && n.connections.includes(v.connections[0]) && h.context.nodes.some(o => o.kind === 'oscillator' && o.connections[0] === n))
      && !h.context.nodes.some(n => n.kind === 'gain' && n.connections.includes(v.frequency));
    const octavesOf = (h, voices) => voices.filter(v => pure(h, v) && voices.some(m => m !== v && m.startAt === v.startAt && Math.abs(target(v) / target(m) - 2) < 0.01));
    const bloom = (combo, extra = {}) => {
      const h = fixture(); h.sound.wake(); h.tick(1);
      h.sound.play('bloom', { combo, bud: { x: 210, type: 'coral' }, ...extra });
      const voices = h.voices(), octaves = octavesOf(h, voices);
      return { notes: [voices[0], ...octaves] };
    };
    for (const combo of [1, 8, 14, 24]) assert.equal(bloom(combo).notes.length, 1, `no octave at ${combo}`);
    for (const combo of [25, 40, 75, 150]) for (const extra of [{}, { chain: true }, { super: true }, { seedStep: 3 }]) {
      const { notes } = bloom(combo, extra);
      assert.equal(notes.length, 2, `an octave at ${combo}`);
      const [main, octave] = notes;
      assert(Math.abs(target(octave) / target(main) - 2) < 0.01, 'exactly an octave above the note');
      assert(target(octave) < 3600, 'under the frequency check');
      const level = v => peak(v.connections[0]);
      assert(level(octave) <= level(main) * 0.4 + 1e-9, `at most 0.4x the note (${level(octave)} vs ${level(main)})`);
      assert.equal(octave.startAt, main.startAt, 'struck with the note');
      assert(octave.stopAt <= main.stopAt + 1e-9, 'and gone by the time it is');
    }
    // A chain can bloom every few milliseconds: the octave is held to the bloom note's own 22 ms limit.
    const h = fixture(); h.sound.wake(); h.tick(1);
    for (let i = 0; i < 20; i++) { h.sound.play('bloom', { combo: 30 + i, bud: { x: 210 } }); h.tick(0.005); }
    const voices = h.voices(), octaves = octavesOf(h, voices), mains = voices.filter(v => voices.some(o => octaves.includes(o) && o !== v && o.startAt === v.startAt && Math.abs(target(o) / target(v) - 2) < 0.01));
    assert(mains.length <= 5, `20 blooms in 0.1 s ring at most ${mains.length} bloom notes`);
    assert.equal(octaves.length, mains.length, 'every bloom that sounds brings its octave, and no octave sounds alone');
    assert(voices.length <= MAX_VOICES);
  });
  await test('Chains walk the bloom chords, and shimmer and fever arpeggiate the chord the chain is on', () => {
    const notes = combos => combos.map(combo => { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('bloom', { combo }); return target(h.voices()[0]); });
    const first = notes([1, 2, 3, 4, 5]);
    for (let i = 1; i < 5; i++) assert(first[i] > first[i - 1], 'Within a chord the chain climbs');
    assert.deepEqual(notes([21, 22, 23]).map(f => f.toFixed(2)), first.slice(0, 3).map(f => f.toFixed(2)), 'The chord cycle repeats every twenty');
    const pitchClasses = frequencies => new Set(frequencies.map(f => ((Math.round(12 * Math.log2(f / 261.6255653)) % 12) + 12) % 12));
    for (const combo of [5, 10, 15, 20]) {
      const chord = pitchClasses(notes([combo - 4, combo - 3, combo - 2, combo - 1, combo]));
      const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('shimmer', { combo });
      const shimmer = h.voices().sort((a, b) => a.startAt - b.startAt).map(target);
      assert.equal(shimmer.length, 4);
      for (let i = 1; i < shimmer.length; i++) assert(shimmer[i] > shimmer[i - 1], 'The shimmer rises');
      assert(Math.min(...shimmer) > Math.max(...notes([combo])) * 0.99, 'It sits above the bloom note');
      for (const pc of pitchClasses(shimmer)) assert(chord.has(pc), `shimmer at ${combo} stays on its chord`);
    }
    const fever = fixture(); fever.sound.wake(); fever.tick(1); fever.sound.play('fever', { combo: 12 });
    const chord = pitchClasses(notes([11, 12, 13, 14, 15]));
    for (const pc of pitchClasses(fever.voices().map(target))) assert(chord.has(pc));
  });
  await test('Planting unfolds in four bounded notes; repeated cues stay capped and mute cancels the pending phrase', () => {
    const h = fixture(); h.sound.wake(); h.tick(2);
    const now = h.context.currentTime;
    h.sound.play('plant', { x: 298 });
    const notes = h.voices().sort((a, b) => a.startAt - b.startAt);
    assert.equal(notes.length, 4); assert(h.oscillators().length >= 8 && h.oscillators().length <= 16);
    notes.forEach((note, index) => {
      assert(Math.abs(note.startAt - (now + index * 0.14)) < 1e-9, 'Planting notes must unfold instead of starting together');
      assert(Math.abs(note.stopAt - note.startAt - 0.568) < 1e-9);
      if (index) assert(note.frequency.value > notes[index - 1].frequency.value, 'The planting phrase should rise');
      const envelope = note.connections[0].gain.events;
      assert.equal(envelope[0].value, 0);
      assert(envelope.some(e => e.kind === 'linear' && e.value > 0 && e.time > note.startAt));
      assert(envelope.every(e => e.value === undefined || (e.value >= 0 && e.value <= 0.11)), 'Plant voices must keep the existing quiet envelope');
      assert.equal(envelope[envelope.length - 1].value, 0);
    });
    const ceiling = h.context.nodes.find(n => n.kind === 'ceiling');
    assert.equal(ceiling.connections[0], h.context.destination);
    assert(Array.from(ceiling.curve).every(value => Number.isFinite(value) && Math.abs(value) < 0.69));
    h.sound.play('plant'); assert.equal(h.voices().length, 4, 'Repeated input in the same instant must not stack phrases');

    h.tick(0.07); h.sound.setEnabled(false);
    const nodeCount = h.context.nodes.length;
    h.sound.play('plant'); assert.equal(h.context.nodes.length, nodeCount);
    assert(h.oscillators().every(n => n.stopAt <= h.context.currentTime + 0.025), 'Mute must cancel notes that have not started yet');
    const master = h.master();
    assert(master.gain.events.some(e => e.kind === 'linear' && e.value === 0 && e.time <= h.context.currentTime + 0.025));
    h.tick(0.04); assert.equal(h.voices().length, 0); assert.equal(h.oscillators().length, 0);

    h.sound.setEnabled(true); h.tick(0.36);
    h.sound.play('plant'); assert.equal(h.voices().length, 4);
    for (let i = 0; i < 100; i++) {
      h.sound.play('plant'); h.sound.play('bloom', { combo: i + 1 });
      assert(h.voices().length <= MAX_VOICES); assert(h.oscillators().length <= MAX_OSCILLATORS); h.tick(0.04);
    }
    h.tick(2); assert.equal(h.voices().length, 0); assert.equal(h.oscillators().length, 0);
  });
  await test('Moon gates play a quiet two-note response, debounce rapid crossings, and obey mute and voice limits', () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    h.sound.play('gate', { x: 420 });
    const notes = h.voices().sort((a, b) => a.startAt - b.startAt);
    assert.equal(notes.length, 2); assert(h.oscillators().length >= 4 && h.oscillators().length <= 8);
    assert.equal(notes[0].startAt, 1);
    assert(notes[1].startAt > notes[0].startAt + 0.04 && notes[1].startAt < notes[0].startAt + 0.10);
    assert(notes[1].frequency.value > notes[0].frequency.value);
    for (const note of notes) {
      const events = note.connections[0].gain.events;
      assert.equal(events[0].value, 0);
      assert(events.some(e => e.kind === 'linear' && e.value > 0 && e.time > note.startAt));
      assert(events.every(e => e.value === undefined || (e.value >= 0 && e.value <= 0.08)));
      assert(note.stopAt - note.startAt < 0.4);
    }
    assert(h.context.nodes.filter(n => n.kind === 'pan').every(n => n.pan.value > 0 && n.pan.value <= 0.3));
    const initialNodes = h.context.nodes.length;
    for (let i = 0; i < 100; i++) h.sound.play('gate');
    h.tick(0.13); h.sound.play('gate');
    assert.equal(h.context.nodes.length, initialNodes, 'Overlapping crossings should share one quiet response');
    h.tick(0.011); h.sound.play('gate'); assert.equal(h.voices().length, 4);
    for (let i = 0; i < 400; i++) {
      h.sound.play('gate', { x: i % 420 }); h.sound.play('bloom', { combo: i + 1 });
      assert(h.voices().length <= MAX_VOICES); assert(h.oscillators().length <= MAX_OSCILLATORS); h.tick(0.01);
    }
    h.sound.setEnabled(false);
    const mutedNodes = h.context.nodes.length; h.sound.play('gate');
    assert.equal(h.context.nodes.length, mutedNodes);
    assert(h.oscillators().every(n => n.stopAt <= h.context.currentTime + 0.025));
    h.tick(0.04); assert.equal(h.voices().length, 0); assert.equal(h.oscillators().length, 0);
  });
  await test('All ten guardian warnings start immediately with distinct restrained colors and finish before the attack', () => {
    const signatures = new Set(), kinds = ['sunny', 'root', 'puff', 'crystal', 'lotus', 'fossil', 'ember', 'geode', 'briar', 'core'];
    for (const kind of kinds) {
      const h = fixture({ buffers: true, random: '() => .5' }); h.sound.wake(); h.tick(1);
      const now = h.context.currentTime; h.sound.play('bossWarning', { kind, x: 120, at: 4, until: 5.2 });
      const notes = h.voices().sort((a, b) => a.startAt - b.startAt);
      assert.equal(notes.length, 2, kind); assert.equal(notes[0].startAt, now, 'no scheduled delay reduces the telegraph lead');
      assert(notes[1].startAt <= now + .13);
      for (const voice of notes) { assert(voice.stopAt < now + .45); assert(peak(voice.connections[0]) <= .085); }
      signatures.add(notes.map(voice => `${target(voice).toFixed(3)}:${h.oscillators().filter(osc => osc.connections[0] === voice.connections[0] || osc.connections[0].connections.includes(voice.connections[0])).map(osc => (target(osc) / target(voice)).toFixed(3)).join(',')}`).join('|'));
      const before = h.context.nodes.length; for (let i = 0; i < 40; i++) h.sound.play('bossWarning', { kind });
      assert.equal(h.context.nodes.length, before, 'repeated warning events share one cue');
      h.tick(2); assert.equal(h.voices().length, 0); assert.equal(h.context.nodes.filter(node => node.kind === 'source' && !node.ended).length, 0);
    }
    assert.equal(signatures.size, 10, 'guardian colors differ without importing sounds');
  });
  await test('Actual controller warning events retain at least 1.2 seconds of lead and all reach the sound handler', () => {
    const { RushGame } = require('../rush.js'), Depths = require('../depths.js');
    for (let level = 1; level <= 10; level++) {
      const info = Depths.level(level), game = new RushGame({ plan: { id: level, name: info.name, waves: 10, wave: n => Depths.wave(level, n) }, startWave: 10 });
      game.started = true; game.status = 'flying'; game.descentSpeed = 0; game.drops = []; game.bossState.next = 0; game.step(1 / 120);
      const warning = game.drainEvents().find(event => event.type === 'bossWarning');
      assert(warning, info.name + ' emits the actual warning event'); assert(warning.until - warning.at >= 1.2 - 1e-9); assert.equal(game.bossState.action, 0);
      const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play(warning.type, warning);
      assert(h.voices().length > 0); assert.equal(Math.min(...h.voices().map(voice => voice.startAt)), h.context.currentTime);
      assert(Math.max(...h.voices().map(voice => voice.stopAt)) - h.context.currentTime < warning.until - warning.at);
    }
  });
  await test('Guard, weakspot and burned-seed sounds differ, debounce fast impacts, and obey mute', async () => {
    const pitches = new Set();
    for (const type of ['bossGuard', 'bossCritical', 'bossBurn']) {
      const h = fixture({ buffers: true }); h.sound.wake(); h.tick(1); h.sound.play(type, { kind: 'ember', x: 300, damage: NaN });
      const notes = h.voices(); assert(notes.length >= 1 && notes.length <= 2);
      pitches.add(notes.map(target).join(','));
      assert(notes.every(voice => voice.startAt >= h.context.currentTime && voice.stopAt - h.context.currentTime < .35 && peak(voice.connections[0]) <= .08));
      const before = h.context.nodes.length; for (let i = 0; i < 100; i++) h.sound.play(type, { x: Infinity }); assert.equal(h.context.nodes.length, before);
      h.sound.setEnabled(false); const muted = h.context.nodes.length; h.sound.play(type); h.sound.play('bossWarning', { kind: 'core' }); assert.equal(h.context.nodes.length, muted);
      h.tick(.04); assert.equal(h.voices().length, 0);
      h.sound.setEnabled(true); h.tick(.4); h.sound.play(type); assert(h.voices().length > 0); h.tick(2); assert.equal(h.voices().length, 0);
      const resumed = fixture({ suspended: true }); resumed.sound.wake(); resumed.sound.play(type, { kind: 'ember', x: 300 }); resumed.sound.setEnabled(false); await resumed.resume(); assert.equal(resumed.voices().length, 0, 'a muted queued impact never replays');
    }
    assert.equal(pitches.size, 3, 'the impact meanings have distinct audible contours');
  });
  await test('A boss warning retains reserved room during a dense bloom chain without exceeding caps', () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    for (let i = 0; i < 13; i++) { h.sound.play('bloom', { combo: i + 1 }); h.tick(.024); }
    const before = h.voices().length; h.sound.play('bossWarning', { kind: 'core' });
    assert(h.voices().length > before, 'at least the immediate warning voice reaches the bus');
    assert(h.voices().length <= MAX_VOICES); assert(h.oscillators().length <= MAX_OSCILLATORS);
    for (let i = 0; i < 200; i++) { for (const type of ['bossGuard', 'bossCritical', 'bossBurn', 'bossWarning']) h.sound.play(type, { kind: 'ember' }); assert(h.voices().length <= MAX_VOICES); assert(h.oscillators().length <= MAX_OSCILLATORS); h.tick(.01); }
    h.tick(2); assert.equal(h.voices().length, 0); assert.equal(h.oscillators().length, 0);
  });
  await test('Koi currents play two quiet rising water drops and debounce lane re-entry', () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    h.sound.play('current', { x: 100 });
    const notes = h.voices().sort((a, b) => a.startAt - b.startAt);
    assert.equal(notes.length, 2); assert.equal(h.oscillators().length, 2, 'Water drops are single sine oscillators');
    assert(notes[1].frequency.value > notes[0].frequency.value);
    for (const note of notes) {
      assert(note.frequency.events[0].value < target(note), 'A drop rises into its pitch');
      assert(note.connections[0].gain.events.every(e => e.value === undefined || (e.value >= 0 && e.value <= 0.06)));
      assert(note.stopAt - note.startAt < 0.3);
    }
    const nodes = h.context.nodes.length;
    for (let i = 0; i < 50; i++) h.sound.play('current');
    assert.equal(h.context.nodes.length, nodes, 'Rapid lane changes share one response');
    h.tick(2); assert.equal(h.voices().length, 0);
  });
  await test('Each meadow friend has its own short, quiet voice; taps are debounced and unknown friends stay silent', () => {
    const counts = {}, signatures = new Set();
    for (const kind of ['cat', 'bluebird', 'frog', 'bee', 'firefly', 'squirrel']) {
      const h = fixture(); h.sound.wake(); h.tick(1);
      h.sound.play('friend', { kind, x: 200 });
      const notes = h.voices(); counts[kind] = notes.length;
      assert(notes.length >= 2 && notes.length <= 4, kind);
      signatures.add(notes.map(n => Math.round(target(n))).join(','));
      for (const note of notes) {
        assert(note.connections[0].gain.events.every(e => e.value === undefined || (e.value >= 0 && e.value <= 0.09)), kind);
        assert(note.stopAt - h.context.currentTime < 0.65, `${kind} finishes quickly`);
        assert(target(note) < 1700, `${kind} is never shrill`);
      }
      const nodes = h.context.nodes.length;
      for (let i = 0; i < 20; i++) h.sound.play('friend', { kind });
      assert.equal(h.context.nodes.length, nodes, `${kind}: rapid taps share one voice`);
      h.tick(2); assert.equal(h.voices().length, 0);
    }
    const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('friend', { kind: 'dragon' }); h.sound.play('friend');
    assert.equal(h.voices().length, 0);
    assert.notEqual(counts.bluebird, counts.cat, 'friends sound different');
    assert.equal(signatures.size, 6, 'every friend has its own melody');
  });
  await test('Rush waves climb one C major scale step per wave to an octave, then keep rising slowly, and a cleared wave rings a bounded rising chord', () => {
    const lowest = wave => { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('wave', { wave }); return Math.min(...h.voices().map(target)); };
    const base = lowest(2);
    assert(Math.abs(base - 261.6255653) < 0.01, 'Wave two starts on middle C');
    assert(Math.abs(lowest(1) - base) < 1e-6);
    const climb = [2, 3, 4, 5, 6, 7, 8, 9].map(lowest);
    for (let i = 1; i < climb.length; i++) assert(climb[i] > climb[i - 1], 'Each wave to 9 starts higher (it used to stop at wave 6)');
    climb.forEach(f => assert(inKey(f)));
    assert(Math.abs(lowest(9) / base - 2) < 1e-6, 'An octave by wave 9');
    assert(lowest(14) > lowest(9) && lowest(19) > lowest(14), 'then a step every five waves');
    assert(Math.abs(lowest(40) - lowest(19)) < 1e-6, 'and it tops out');
    for (const w of [9, 19, 40]) for (const type of ['wave', 'cleared']) { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play(type, { wave: w }); for (const v of h.voices()) { assert(inKey(target(v))); assert(h2(v) < 2400, `${type} ${w} never shrill`); } }
    const boss = fixture(); boss.sound.wake(); boss.tick(1); boss.sound.play('wave', { wave: 10, boss: true });
    assert.equal(boss.voices().length, 4, 'A boss wave adds a low root');
    const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('cleared', { wave: 4 });
    const voices = h.voices();
    const arpeggio = voices.filter(v => tones(h, v).length === 1).sort((a, b) => a.startAt - b.startAt);
    const pads = voices.filter(v => tones(h, v).length > 1);
    assert.equal(arpeggio.length, 4); assert.equal(pads.length, 1, 'over one soft chord');
    for (let i = 1; i < arpeggio.length; i++) assert(arpeggio[i].frequency.value > arpeggio[i - 1].frequency.value);
    assert(voices.every(n => n.frequency.value < 1600 && n.stopAt - n.startAt <= 0.62));
    const nodes = h.context.nodes.length; h.sound.play('cleared', { wave: 4 }); assert.equal(h.context.nodes.length, nodes);
    h.tick(3); assert.equal(h.voices().length, 0);
  });
  await test('A level\'s wave chords keep climbing through every wave, stay in key and in range, and survive a queued first gesture', () => {
    const voicesFor = (type, data) => { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play(type, data); return h.voices(); };
    const lowest = (type, wave, extra = {}) => Math.min(...voicesFor(type, { wave, finalWave: 10, ...extra }).filter(v => v.frequency.value > 200).map(target));
    for (const type of ['wave', 'cleared']) {
      const climb = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(w => lowest(type, w));
      for (let i = 2; i < climb.length; i++) assert(climb[i] > climb[i - 1] * 1.01, `${type}: wave ${i + 1} sits higher than wave ${i}`);
      if (type === 'cleared') assert(climb[1] > climb[0] * 1.01, 'cleared: wave 2 clears higher than wave 1');
      else assert(climb[1] >= climb[0] - 1e-6, `${type}: wave 2 is never lower than wave 1`);
      // A clear rings one step above its own wave's start (where the next wave will start).
      if (type === 'cleared') for (let w = 2; w <= 9; w++) assert(lowest('cleared', w) > lowest('wave', w) * 1.01, `wave ${w} clears higher than it started`);
      climb.forEach(f => assert(inKey(f), `${type} stays in C major`));
      // Waves 5 to 9 used to share one chord; now they are five different ones.
      assert.equal(new Set(climb.slice(4).map(f => f.toFixed(2))).size, 5, `${type}: waves 5 to 9 all differ`);
      assert(Math.abs(lowest(type, 10) - lowest(type, 9)) < 1e-6 && Math.abs(lowest(type, 30) - lowest(type, 9)) < 1e-6, `${type}: the lift tops out (seven steps for a start, eight for a clear)`);
      for (let w = 1; w <= 12; w++) for (const v of voicesFor(type, { wave: w, finalWave: 10, boss: w === 10 })) {
        assert(v.frequency.value < 3600, `${type} wave ${w} stays under the frequency check`);
        assert(h2(v) < 2400, `${type} wave ${w} never gets shrill`);
      }
    }
    // Wave two of a level still starts on middle C, like Rush.
    assert(Math.abs(lowest('wave', 2) - 261.6255653) < 0.01);
    // The boss wave keeps its low marimba root an octave under the chord.
    const boss = voicesFor('wave', { wave: 10, finalWave: 10, boss: true }), plain = voicesFor('wave', { wave: 10, finalWave: 10 });
    assert.equal(boss.length, plain.length + 1, 'A boss wave adds a low root');
    const root = Math.min(...boss.map(target)), chordRoot = Math.min(...plain.map(target));
    assert(Math.abs(root * 2 - chordRoot) < 0.01, 'one octave under the chord');
    // A shorter level spreads the same climb over its own waves.
    const short = [2, 3, 4].map(w => Math.min(...voicesFor('wave', { wave: w, finalWave: 5 }).map(target)));
    assert(short[1] > short[0] && short[2] > short[1]);
    // The first gesture's cue keeps finalWave through the audio context's resume.
    return (async () => {
      const queued = fixture({ suspended: true }); queued.sound.wake(); queued.sound.play('wave', { wave: 9, finalWave: 10 });
      await queued.resume();
      assert(Math.abs(Math.min(...queued.voices().map(target)) - lowest('wave', 9)) < 1e-6, 'finalWave survives the resume queue');
    })();
  });
  await test('Big moments flourish over a soft chord, finish within about a second, and stay soft', () => {
    for (const [type, data] of [['won', { stars: 3 }], ['boss', {}], ['sunburst', { x: 210 }], ['gift', { x: 210 }], ['cleared', { wave: 2 }], ['power', { power: 'lullaby' }]]) {
      const h = fixture(); h.sound.wake(); h.tick(1); const now = h.context.currentTime;
      h.sound.play(type, data);
      const voices = h.voices();
      assert(voices.some(v => tones(h, v).length >= 3), `${type} has a chord under it`);
      assert(voices.filter(v => tones(h, v).length === 1).length >= 3, `${type} has a melody`);
      assert(Math.max(...voices.map(v => v.stopAt)) - now <= 1.0, `${type} is short`);
      const pad = voices.find(v => tones(h, v).length >= 3);
      assert(Math.max(...pad.connections[0].gain.events.map(e => e.value || 0)) <= 0.04, `${type} keeps the chord in the background`);
    }
    const one = fixture(); one.sound.wake(); one.tick(1); one.sound.play('won', { stars: 1 });
    const three = fixture(); three.sound.wake(); three.tick(1); three.sound.play('won', { stars: 3 });
    assert(three.voices().length > one.voices().length, 'Full stars add a sparkle');
  });
  await test('Losing stays gentle: falling notes that land on home, quieter than a win', () => {
    for (const [type, data] of [['lost', {}], ['life', { lives: 1 }]]) {
      const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play(type, data);
      const melody = h.voices().filter(v => tones(h, v).length === 1).sort((a, b) => a.startAt - b.startAt);
      for (let i = 1; i < melody.length; i++) assert(target(melody[i]) < target(melody[i - 1]), `${type} falls`);
      const last = target(melody[melody.length - 1]); const semis = Math.round(12 * Math.log2(last / 261.6255653));
      assert.equal(((semis % 12) + 12) % 12, 0, `${type} lands on C`);
      assert(h.voices().every(v => v.connections[0].gain.events.every(e => (e.value || 0) <= 0.1)), `${type} is soft`);
    }
    const loudest = type => { const h = fixture({ random: '() => 0' }); h.sound.wake(); h.tick(1); h.sound.play(type, {}); return Math.max(...h.voices().map(v => Math.max(...v.connections[0].gain.events.map(e => e.value || 0)))); };
    assert(loudest('lost') < loudest('won') && loudest('life') < loudest('won'), 'A loss is never louder than a win');
  });
  await test('Result stars chime upward one by one, the third a touch fuller, and three in a row all play', () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    const pitches = [], counts = [];
    for (let index = 0; index < 3; index++) {
      const before = h.voices().length; h.sound.play('star', { index, x: 210 });
      const added = h.voices().slice(before); counts.push(added.length); pitches.push(Math.min(...added.map(target)));
      for (const voice of added) {
        assert(voice.stopAt - h.context.currentTime < 0.5, 'Each star is short');
        assert(voice.connections[0].gain.events.every(e => (e.value || 0) <= 0.09), 'Each star is soft');
        assert(inKey(target(voice)));
      }
      h.tick(0.17);
    }
    assert(pitches[1] > pitches[0] && pitches[2] > pitches[1], 'The stars climb');
    assert(counts[0] >= 1 && counts[2] > counts[0], 'The third star is fuller');
    const fast = fixture(); fast.sound.wake(); fast.tick(1); fast.sound.play('star', { index: 0 });
    const nodes = fast.context.nodes.length; fast.sound.play('star', { index: 1 }); assert.equal(fast.context.nodes.length, nodes, 'Rate limited');
    fast.tick(0.09); fast.sound.play('star', { index: 1 }); assert(fast.context.nodes.length > nodes, 'A light limit');
    const odd = fixture(); odd.sound.wake(); odd.tick(1);
    for (const index of [undefined, -1, 9, NaN, '2']) { odd.sound.play('star', { index }); odd.tick(0.1); }
    odd.sound.play('star'); assert(odd.voices().length > 0);
  });
  await test('Position changes restrained stereo pan, with mono fallback for older implementations', () => {
    const h = fixture(); h.sound.wake(); h.sound.play('bloom', { bud: { x: 0 } }); h.tick(0.03);
    h.sound.play('bloom', { bud: { x: 420 } });
    const values = h.context.nodes.filter(n => n.kind === 'pan').map(n => n.pan.value);
    assert(values[0] < 0 && values[1] > 0); assert(values.every(v => Math.abs(v) <= 0.6));
    const legacy = fixture({ legacy: true, webkit: true }); legacy.sound.wake(); legacy.sound.play('bloom');
    assert.equal(legacy.voices().length, 1); legacy.sound.setEnabled(false); legacy.tick(0.04); assert.equal(legacy.voices().length, 0);
  });
  await test('Mute fades existing and future notes, blocks new effects, and re-enables cleanly', () => {
    const h = fixture(); h.sound.wake(); h.sound.play('won'); assert(h.voices().length >= 5);
    h.sound.setEnabled(false); h.sound.play('bloom');
    const master = h.master();
    assert(master.gain.events.some(e => e.kind === 'linear' && e.value === 0));
    assert(h.oscillators().every(n => n.stopAt <= h.context.currentTime + 0.025));
    h.tick(0.04); assert.equal(h.voices().length, 0); assert.equal(h.oscillators().length, 0);
    h.sound.setEnabled(true); h.sound.play('bloom'); assert.equal(h.voices().length, 1);
  });
  await test('setEnabled(false) fades every voice and the master smoothly, anchored at the current time (no clicks)', () => {
    for (const options of [{}, { legacy: true }]) {
      const h = fixture(options); h.sound.wake(); h.tick(5);
      for (const [type, data] of CUES.slice(0, 30)) h.sound.play(type, data);
      h.tick(0.12); const now = h.context.currentTime, playing = h.voices();
      assert(playing.length > 4);
      h.sound.setEnabled(false);
      for (const voice of playing) {
        const events = voice.connections[0].gain.events, at = events.findIndex(e => (e.kind === 'hold' || e.kind === 'cancel') && e.time === now);
        assert(at >= 0, 'Every voice holds where it is');
        const ramp = events.slice(at).find(e => e.kind === 'linear');
        assert(ramp && ramp.value === 0 && ramp.time > now + 0.01 && ramp.time <= now + 0.025, 'then ramps to silence, never a hard cut');
        assert(voice.stopAt >= ramp.time, 'Oscillators stop only after their fade');
      }
      // The master fade starts from a value set at this moment, not from a stale point long ago.
      const events = h.master().gain.events, last = events.length - 1;
      assert.equal(events[last].kind, 'linear'); assert.equal(events[last].value, 0); assert(events[last].time > now && events[last].time <= now + 0.025);
      assert.equal(events[last - 1].kind, 'set'); assert.equal(events[last - 1].time, now); assert(Math.abs(events[last - 1].value - 0.34) < 1e-9);
      h.tick(0.04); assert.equal(h.voices().length, 0);
      // Toggling back mid-fade continues from where the fade had reached.
      h.sound.setEnabled(true); h.tick(0.01); h.sound.setEnabled(false);
      const again = h.master().gain.events, set = again[again.length - 2];
      assert.equal(set.kind, 'set'); assert(set.value > 0.1 && set.value < 0.2, `continues from ${set.value}`);
    }
  });
  await test('Nodes are disconnected when voices end; only the shared bus stays connected', () => {
    for (const options of [{}, { noConvolver: true, noCompressor: true }, { legacy: true }]) {
      const h = fixture(options); h.sound.wake(); const shared = h.context.nodes.length;
      for (let round = 0; round < 3; round++) {
        for (const [type, data] of CUES) { h.sound.play(type, data); h.tick(0.05); }
        h.tick(0.3); if (round === 1) h.sound.setEnabled(false), h.tick(0.05), h.sound.setEnabled(true);
      }
      h.tick(3);
      const leftovers = h.context.nodes.slice(shared).filter(n => !n.disconnected);
      assert.equal(leftovers.length, 0, `${leftovers.length} voice nodes still connected (${JSON.stringify(options)})`);
      assert(h.context.nodes.slice(0, shared).every(n => !n.disconnected), 'The shared bus is never torn down');
      assert(h.context.nodes.slice(shared).every(n => n.kind !== 'oscillator' || n.stopAt !== undefined), 'Every oscillator was stopped');
    }
  });
  await test('The room is built just after the first gesture, so the first sound never waits on it', () => {
    const h = fixture({ timers: true }); h.sound.wake(); h.sound.play('launch');
    assert.equal(h.context.nodes.filter(n => n.kind === 'convolver').length, 0, 'Not built during the gesture');
    assert.equal(h.voices().length, 3, 'The first sound plays at once, dry');
    assert.equal(h.timers.length, 1); assert(h.timers[0].delay > 0 && h.timers[0].delay <= 100);
    h.runTimers(); h.tick(0.1);
    assert.equal(h.context.nodes.filter(n => n.kind === 'convolver').length, 1);
    h.sound.play('bloom', { combo: 2 });
    const sends = h.context.nodes.filter(n => n.kind === 'gain' && n.connections.some(m => m.kind === 'convolver'));
    assert(sends.some(send => h.voices().pop().connections[0].connections.includes(send)), 'Later notes reach the room');
    h.tick(3); assert.equal(h.voices().length, 0);
    // A context that closed before its room was built never gets one; the new context builds its own.
    const c = fixture({ timers: true }); c.sound.wake(); const first = c.context; first.state = 'closed'; c.sound.wake();
    c.runTimers();
    assert.equal(first.nodes.filter(n => n.kind === 'convolver').length, 0);
    assert.equal(c.context.nodes.filter(n => n.kind === 'convolver').length, 1);
    const blocked = fixture({ timers: 'throw' }); assert.doesNotThrow(() => blocked.sound.wake());
    assert.equal(blocked.context.nodes.filter(n => n.kind === 'convolver').length, 1, 'Without timers it is built at once');
  });
  await test('Repeated wake calls reuse the context and closed contexts recover safely', () => {
    const h = fixture(); for (let i = 0; i < 50; i++) h.sound.wake(); assert.equal(h.contexts.length, 1);
    assert.equal(h.context.nodes.filter(n => n.kind === 'convolver').length, 1, 'The room is built once');
    h.sound.play('bloom'); h.context.state = 'closed'; h.sound.wake();
    assert.equal(h.contexts.length, 2); h.sound.play('bloom'); assert.equal(h.voices().length, 1);
    assert.equal(h.context.nodes.filter(n => n.kind === 'convolver').length, 1, 'A new context gets its own room');
  });
  const pitchClass = f => ((Math.round(12 * Math.log2(f / 261.6255653)) % 12) + 12) % 12;
  await test('Crisp transients run through one seeded noise buffer and a band at or under 3.6 kHz, then clean up', () => {
    const h = fixture({ buffers: true }); h.sound.wake(); h.tick(1); const shared = h.context.nodes.length;
    const expect = [['bloom', { combo: 1, bud: { x: 100 } }, 2000, 0.025], ['crack', { bud: { x: 90 } }, 1200, 0.03],
      ['bounce', { kind: 'wall', x: 10 }, 300, 0.02], ['bounce', { kind: 'bumper', x: 200 }, 2400, 0.012]];
    const seen = [];
    for (const [type, data, band, length] of expect) {
      const before = h.context.nodes.length; h.sound.play(type, data);
      const sources = h.context.nodes.slice(before).filter(n => n.kind === 'source');
      seen.push(...sources.map(n => ({ source: n, filter: n.connections[0], gain: n.connections[0].connections[0] })));
      assert.equal(sources.length, 1, `${type} has one transient`);
      const [source] = sources, filter = source.connections[0], gain = filter.connections[0];
      assert.equal(filter.type, 'bandpass'); assert.equal(filter.frequency.value, band, `${type} band`);
      assert(Math.abs(source.duration - length) < 0.01 && source.stopAt - source.startAt < length + 0.012, `${type} lasts about ${length * 1000} ms`);
      assert(peak(gain) <= 0.16 && peak(gain) > 0, `${type} transient is soft`); assert.equal(gain.gain.events[0].value, 0, 'starts from silence');
      assert.equal(gain.gain.events[gain.gain.events.length - 1].value, 0, 'ends at silence');
      h.tick(0.2);
    }
    // The finale's burst, the boss landing and the roll's strokes are filtered noise too; every band stays at or under 3.6 kHz.
    for (const [type, data] of [['finale', { x: 210 }], ['bossLand', { x: 210 }], ['roll', { dur: 0.6 }]]) {
      const before = h.context.nodes.length; h.sound.play(type, data);
      seen.push(...h.context.nodes.slice(before).filter(n => n.kind === 'source').map(n => ({ source: n, filter: n.connections[0], gain: n.connections[0].connections[0] })));
      h.tick(0.3);
    }
    assert.equal(seen.length, 7);
    assert(seen.every(({ filter }) => filter.kind === 'filter' && filter.frequency.value <= 3600), 'Every noise filter stays at or under 3.6 kHz');
    assert(seen.every(({ gain }) => peak(gain) <= 0.16), 'Every noise gain stays soft');
    assert.equal(new Set(seen.map(({ source }) => source.buffer)).size, 1, 'One shared noise buffer, made once');
    const noise = seen[0].source.buffer; assert(Math.abs(noise.duration - 0.25) < 0.001);
    const again = fixture({ buffers: true }); again.sound.wake(); again.tick(1); again.sound.play('bloom');
    const twin = again.context.nodes.find(n => n.kind === 'source').buffer;
    assert.deepEqual(Array.from(twin.getChannelData(0).slice(0, 64)), Array.from(noise.getChannelData(0).slice(0, 64)), 'Seeded: the same noise every time');
    h.tick(3);
    assert.equal(h.context.nodes.slice(shared).filter(n => !n.disconnected).length, 0, 'Transient nodes disconnect when they end');
    // Without buffer sources (older browsers and the default fixture) the notes still play and nothing throws.
    const plain = fixture(); plain.sound.wake(); plain.tick(1); plain.sound.play('bloom'); plain.sound.play('crack', { bud: { x: 1 } });
    assert.equal(plain.voices().length, 2); assert.equal(plain.context.nodes.filter(n => n.kind === 'source').length, 0);
  });
  await test('A density limiter: a cascade starts at most ten ordinary notes in 120 ms, and result cues still play', () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    const count = () => h.context.nodes.filter(n => n.kind === 'oscillator' && n.onended).length;
    for (let i = 0; i < 30; i++) { h.sound.play('bounce', { kind: ['wall', 'rock', 'bumper'][i % 3], x: i * 10 }); h.sound.play('crack', { bud: { x: i * 10 } }); h.sound.play('bloom', { combo: 6 + i, bud: { x: 200 } }); h.tick(0.004); }
    const ordinary = count();
    assert(ordinary <= 12, `${ordinary} notes started in 120 ms`);
    h.sound.play('won', { stars: 3 }); assert(count() > ordinary, 'a result cue is never held back');
    h.tick(3); assert.equal(h.voices().length, 0);
  });
  await test('New voices: a bright pluck, an FM bell wired into its carrier, a sub thump and a three-strike clap', () => {
    const h = fixture({ buffers: true }); h.sound.wake(); h.tick(1);
    const before = h.context.nodes.length; h.sound.play('launch');
    const fresh = h.context.nodes.slice(before), osc = fresh.filter(n => n.kind === 'oscillator');
    assert(osc.some(o => target(o) < 70 && target(o) > 60), 'a sub under the shot (above the 60 Hz floor)');
    const s = fixture({ buffers: true }); s.sound.wake(); s.tick(1);
    const from = s.context.nodes.length; s.sound.play('superBloom', { time: 6 });
    const nodes = s.context.nodes.slice(from), fm = nodes.filter(n => n.kind === 'gain' && n.connections.some(c => c && c.events && nodes.some(o => o.kind === 'oscillator' && o.frequency === c)));
    assert(fm.length >= 1, 'an FM modulator drives a carrier frequency');
    const claps = nodes.filter(n => n.kind === 'filter' && n.frequency.value === 1500);
    assert.equal(claps.length, 3, 'the clap strikes three times');
    for (const o of nodes.filter(n => n.kind === 'oscillator')) assert(o.frequency.events.every(e => e.value > 60 && e.value <= 3600), 'every oscillator stays between 60 Hz and 3.6 kHz');
    s.tick(3); assert.equal(s.voices().length, 0);
  });
  await test('A new best cuts the tail of the losing phrase and plays its sparkle fanfare', () => {
    const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('lost', {});
    const lost = h.voices(); assert(lost.length >= 4); h.tick(0.05);
    const now = h.context.currentTime; h.sound.play('record', {});
    for (const voice of lost) assert(voice.stopAt <= now + 0.025, 'every lost note, sounding or still to come, fades out at once');
    const fanfare = h.voices().filter(v => !lost.includes(v));
    assert(fanfare.length >= 6, 'the fanfare plays'); assert(fanfare.some(v => tones(h, v).length >= 3), 'over a chord');
    assert(fanfare.every(v => inKey(target(v)) && v.stopAt - now <= 1.1));
    const alone = fixture(); alone.sound.wake(); alone.tick(1); alone.sound.play('record', {}); assert(alone.voices().length >= 6, 'it also plays on its own');
  });
  await test('A new best mid-run is a soft, short chime, quieter than the record fanfare and never cutting other sounds', () => {
    const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('bloom', { combo: 1 });
    const before = h.voices(); h.tick(0.02); const now = h.context.currentTime;
    h.sound.play('newBest', {});
    const chime = h.voices().filter(v => !before.includes(v));
    assert(chime.length >= 2 && chime.length <= 3, 'two or three soft notes'); assert(before.every(v => v.stopAt > now + 0.1), 'the bloom rings on');
    assert(chime.every(v => inKey(target(v)) && v.stopAt - now <= 0.7), 'in key and over in well under a second');
    const peak = voices => Math.max(...voices.map(v => Math.max(...v.connections[0].gain.events.map(e => e.value || 0))));
    const loud = fixture(); loud.sound.wake(); loud.tick(1); loud.sound.play('record', {});
    assert(peak(chime) < peak(loud.voices()), 'softer than the end-of-run record fanfare');
    h.sound.play('newBest', {}); assert.equal(h.voices().filter(v => !before.includes(v)).length, chime.length, 'once per second at most');
  });
  await test('The seed ladder climbs the chord (root, third, fifth, octave) and stays in it, within 140 Hz to 1.1 kHz', () => {
    const triads = [[0, 4, 7], [9, 0, 4], [5, 9, 0], [7, 11, 2]];
    const pitch = (combo, seedStep, data = {}) => { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('bloom', { combo, seedStep, ...data }); return target(h.voices()[0]); };
    [1, 6, 11, 16].forEach((combo, chordIndex) => {
      const ladder = Array.from({ length: 16 }, (_, k) => pitch(combo, k));
      const triad = triads[chordIndex];
      assert.equal(pitchClass(ladder[0]), triad[0], 'step 0 is the root');
      assert.equal(pitchClass(ladder[1]), triad[1], 'step 1 is the third'); assert.equal(pitchClass(ladder[2]), triad[2], 'step 2 is the fifth');
      assert(Math.abs(ladder[3] / ladder[0] - 2) < 1e-6, 'step 3 is the octave');
      for (const f of ladder) { assert(triad.includes(pitchClass(f)), `${f.toFixed(1)} Hz stays on the chord`); assert(f >= 140 && f <= 1100); assert(inKey(f)); }
      const top = ladder.findIndex((f, k) => k && f <= ladder[k - 1]);
      assert(top >= 6, 'at least two octaves of climb'); for (let k = 1; k < top; k++) assert(ladder[k] > ladder[k - 1], 'it climbs');
      assert(ladder.slice(top).every(f => f >= ladder[top - 4] && f <= ladder[top - 1]), 'past the top it dances on the last notes');
    });
    // seedStep only picks the rung; the instrument comes from the flower, and a missing step keeps the combo walk.
    assert.equal(pitch(3, 2, { bud: { type: 'lilac' } }).toFixed(3), pitch(3, 2).toFixed(3));
    for (const missing of [undefined, null, NaN, -1, 'x']) assert.equal(pitch(4, missing).toFixed(3), pitch(4).toFixed(3), `seedStep ${missing} keeps the combo walk`);
  });
  await test('Each flower blooms in its own instrument: gold bell, coral marimba, lilac harp, sky glass, poppy pan', () => {
    const play = data => { const h = fixture({ random: '() => 0.5' }); h.sound.wake(); h.tick(1); h.sound.play('bloom', { combo: 1, seedStep: 0, ...data });
      const voice = h.voices()[0], fundamental = target(voice);
      const partials = h.oscillators().filter(o => o !== voice).map(o => (target(o) / fundamental).toFixed(3)).sort();
      return { fundamental, signature: partials.join(','), oscillators: h.oscillators().length, level: peak(voice.connections[0]) }; };
    const sounds = Object.fromEntries(FLOWERS.map(type => [type, play({ bud: { x: 210, type } })]));
    assert.equal(new Set(Object.values(sounds).map(s => s.signature)).size, 5, JSON.stringify(sounds));
    assert.equal(sounds.gold.signature, play({ bud: { x: 210 } }).signature, 'gold keeps the bell; an untyped bloom does too');
    assert(sounds.coral.signature.startsWith('3.980'), 'coral is the marimba bar');
    assert.equal(sounds.lilac.signature, '2.000,3.000,4.000', 'lilac is a harp: harmonic overtones');
    assert(sounds.sky.signature.includes('1.004'), 'sky is glass: a beating twin');
    assert(sounds.poppy.signature.startsWith('2.000,3.000'), 'poppy is a pan');
    for (const sound of Object.values(sounds)) {
      assert(Math.abs(sound.fundamental - sounds.gold.fundamental) < 1e-6, 'the flower changes the instrument, not the note');
      assert(sound.oscillators >= 2 && sound.oscillators <= 4 && sound.level <= 0.15);
    }
    // The pan's octave blooms in just after the strike.
    const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play('bloom', { combo: 1, bud: { type: 'poppy' } });
    const swell = h.context.nodes.find(n => n.kind === 'gain' && n.gain.events[1] && n.gain.events[1].kind === 'linear' && n.gain.events[0].value > 0);
    assert(swell && swell.gain.events[1].value > swell.gain.events[0].value);
  });
  await test('Finale cues: the roll swells and is cut by the impact; won waits for the sweep; a finale wave adds no cleared cue', () => {
    const h = fixture({ buffers: true }); h.sound.wake(); h.tick(1);
    const start = h.context.currentTime; h.sound.play('roll', { dur: 0.9 });
    const [timp] = h.voices(); const events = timp.connections[0].gain.events;
    const swell = events.find(e => e.kind === 'linear' && e.value > 0);
    assert(swell.time - start >= 0.8, 'the roll crescendos over its duration'); assert(timp.stopAt - start <= 1.1, 'and fades by itself');
    assert(inKey(target(timp)) && pitchClass(target(timp)) === 7, 'on G, the dominant');
    const strokes = h.context.nodes.find(n => n.kind === 'source' && n.loop).connections[0].connections[0].gain.events;
    const peaks = strokes.filter(e => e.kind === 'linear' && e.value > 0).map(e => e.value);
    assert(peaks.length >= 12 && peaks[peaks.length - 1] > peaks[0] * 4, 'faster, louder strokes'); assert(Math.max(...peaks) <= 0.16);
    h.tick(0.5); const impact = h.context.currentTime; h.sound.play('finale', { x: 210, type: 'gold' });
    assert(timp.stopAt <= impact + 0.025, 'the impact cuts the roll');
    const cut = strokes.filter(e => e.time >= impact - 1e-9);
    assert(cut.some(e => e.kind === 'linear' && e.value === 0 && e.time <= impact + 0.013), 'the snare stops dead');
    const finale = h.voices().filter(v => v !== timp);
    assert(finale.some(v => target(v) >= 60 && target(v) < 70), 'a sub thump at C2'); assert(finale.some(v => tones(h, v).length >= 3), 'an impact chord');
    const late = fixture(); late.sound.wake(); late.tick(1); const at = late.context.currentTime;
    late.sound.play('won', { stars: 3, finale: true });
    const won = late.voices(); assert(won.length >= 7);
    assert(won.every(v => v.startAt >= at + 0.5 - 1e-9), 'the fanfare waits half a second'); assert(won.every(v => v.stopAt - v.startAt <= 1.1));
    const quiet = fixture(); quiet.sound.wake(); quiet.tick(1); quiet.sound.play('cleared', { wave: 3, finale: true });
    assert.equal(quiet.voices().length, 0, 'a finale wave adds nothing on cleared'); quiet.sound.play('cleared', { wave: 3 }); assert(quiet.voices().length >= 4);
  });
  await test('Rising cues climb: sweep, plucks, tally, sun petals and the multiplier all go up in C major', () => {
    const climb = (type, list) => list.map(data => { const h = fixture(); h.sound.wake(); h.tick(1); h.sound.play(type, data); return Math.min(...h.voices().map(target)); });
    const check = (type, pitches) => { for (let i = 1; i < pitches.length; i++) assert(pitches[i] > pitches[i - 1], `${type} rises`); pitches.forEach(f => assert(inKey(f), type)); };
    check('sweep', climb('sweep', Array.from({ length: 10 }, (_, i) => ({ i, n: 10, type: 'gold' }))));
    climb('sweep', Array.from({ length: 10 }, (_, i) => ({ i, n: 10 }))).forEach(f => assert([0, 2, 4, 7, 9].includes(pitchClass(f)), 'the sweep is pentatonic'));
    check('pluck', climb('pluck', Array.from({ length: 9 }, (_, i) => ({ i, n: 24 }))));
    // A big harvest twinkles on the top notes after the ninth orb: never one pitch over and over, never above the run.
    const plucks = climb('pluck', Array.from({ length: 24 }, (_, i) => ({ i, n: 24 }))), tail = plucks.slice(9);
    tail.forEach((f, k) => { assert(f >= plucks[6] - 1e-6 && f <= plucks[8] + 1e-6, 'pluck stays on the top notes'); if (k) assert(f !== tail[k - 1], 'no stuck note'); });
    check('tally', climb('tally', [0, 2, 4, 6, 8, 10, 13].map(i => ({ i, n: 14 }))));
    check('sunPetal', climb('sunPetal', Array.from({ length: 8 }, (_, petal) => ({ petal, of: 8 }))));
    check('mult', climb('mult', [2, 3, 4, 5].map(mult => ({ mult }))));
    const lullaby = climb('lullabyTick', [3, 2, 1].map(left => ({ left }))); assert(lullaby[0] > lullaby[1] && lullaby[1] > lullaby[2] && pitchClass(lullaby[2]) === 0, 'lullaby counts down to C');
    const briar = climb('briarTick', [2, 1.5, 1, 0.5].map(left => ({ left }))); check('briarTick', briar);
    // Aim ticks are the quietest sound in the game and wrap every seven notches.
    const tick = fixture(); tick.sound.wake(); tick.tick(1); tick.sound.play('aimTick', { notch: 3 });
    assert(tick.voices().every(v => peak(v.connections[0]) <= 0.025)); assert.equal(climb('aimTick', [{ notch: 3 }])[0].toFixed(3), climb('aimTick', [{ notch: 10 }])[0].toFixed(3));
  });
  await test('Batch-2 payoffs strike each note once: whizz-bang crit, Starfall, the Starseed\'s sun portal and the Lodestone open', () => {
    // Every voice's pitch and start; two strikes of one pitch closer than `gap` s are a flam (or a doubled, wobbly note).
    const strikes = (h, from = 0) => h.context.nodes.filter(n => n.kind === 'oscillator' && n.onended).slice(from).map(v => ({ f: target(v), t: v.startAt }));
    const doubled = (list, gap) => list.filter((a, i) => list.some((b, j) => j > i && Math.abs(a.f - b.f) < .5 && Math.abs(a.t - b.t) < gap)).map(a => `${a.f.toFixed(1)} Hz at +${(a.t - 1).toFixed(3)} s`);
    const fresh = () => { const h = fixture(); h.sound.wake(); h.tick(1); return h; };
    // The whizz-bang crit lands a frame or two after the bang, whose bell chord is its sound; another crit still rings.
    for (const frame of [1 / 60, 1 / 30]) {
      const h = fresh(); h.sound.play('foe', { kind: 'whizzbang:bang', x: 210 }); h.tick(frame); h.sound.play('bossCritical', { kind: 'ember', bud: { x: 210 }, damage: 3, via: 'whizz' });
      assert.deepEqual(doubled(strikes(h), .06), [], `the whizz-bang crit ${(frame * 1000).toFixed(0)} ms after its bang`);
    }
    let h = fresh(); h.sound.play('foe', { kind: 'whizzbang:bang', x: 210 }); h.tick(1 / 60); const n = strikes(h).length;
    h.sound.play('bossCritical', { kind: 'ember', bud: { x: 210 }, damage: 2, via: 'ring' }); assert(strikes(h).length > n, 'a ring-shot crit next to a bang still rings');
    // Starfall's start and its first comet streak share a tick.
    h = fresh(); h.sound.play('bossAbility', { kind: 'core', move: 'starfall', act: 'start', x: 210 }); h.sound.play('bossAbility', { kind: 'core', move: 'starfall', act: 'streak', n: 0, x: 210 });
    assert.deepEqual(doubled(strikes(h), .03), [], 'Starfall opens on one G6');
    // The sun portal's at-once sprout spits in the same tick as its yawn: silent, as Old Sunny's; later spits sound.
    h = fresh(); h.sound.play('bossAbility', { kind: 'core', move: 'portal', act: 'spit', first: true, x: 210 }); h.sound.play('bossAbility', { kind: 'core', move: 'portal', act: 'start', x: 210 });
    assert.deepEqual(doubled(strikes(h), .06), [], 'the portal\'s yawn is struck once');
    h = fresh(); h.sound.play('bossAbility', { kind: 'core', move: 'portal', act: 'spit', x: 210 }); assert(strikes(h).length >= 2, 'a later spit sounds');
    // The Lodestone open: a curl with gems strikes no pitch twice, and its bell rings through a busy pool (payoff priority).
    h = fresh(); h.sound.play('foe', { kind: 'lodestone:open', curl: true, gems: [{}, {}], x: 210 });
    assert.deepEqual(doubled(strikes(h), .1), [], 'curl chime and gem run');
    h = fresh(); for (let i = 0; i < 13; i++) { h.sound.play('bloom', { combo: i + 1 }); h.tick(.024); }
    assert(h.voices().length >= MAX_VOICES - 4, 'the pool is as busy as a big chain leaves it');
    const busy = strikes(h).length; h.sound.play('foe', { kind: 'lodestone:open', x: 210 }); assert(strikes(h).length > busy, 'the open\'s bell still rings');
  });
  await test('Cues follow the level\'s key: every pitched cue moves into the scale of the level being played, and back to C major in the menus', () => {
    for (let level = 1; level <= 10; level++) {
      const h = fixture(); h.sound.wake(); h.tick(1);
      const groove = [null, 'meadow', 'roots', 'grotto', 'crystal', 'lake', 'fossil', 'ember', 'geode', 'briar', 'core'][level];
      h.sound.music.frame({ route: 'game', groove });
      for (const [type, data] of [['bloom', { combo: 6, seedStep: 3, bud: { x: 210, type: 'sky' } }], ['wave', { wave: 4 }], ['cleared', { wave: 4 }], ['chainEnd', { chain: 9 }], ['star', { index: 2 }]]) {
        const before = h.voices().length; h.sound.play(type, data); h.tick(0.3);
        const played = h.voices().slice(before);
        assert(played.length > 0, `${groove} ${type} plays`);
        for (const voice of played) for (const tone of tones(h, voice)) assert(inKey(target(tone), LEVEL_KEYS[level]), `${groove} ${type}: ${target(tone).toFixed(1)} Hz sits in the level's key`);
        h.tick(2);
      }
    }
    const h = fixture(); h.sound.wake(); h.tick(1);
    h.sound.music.frame({ route: 'game', groove: 'crystal' }); h.sound.music.frame({ route: 'levels' });
    h.sound.play('wave', { wave: 3 }); for (const voice of h.voices()) assert(inKey(target(voice)), 'menus are home, in C major');
  });
  await test('Without an offline renderer the music is silently off, and the music calls never throw', () => {
    const h = fixture(); h.sound.wake(); h.tick(1);
    const states = [undefined, null, {}, { route: 'game', groove: 'meadow', heat: 1, threat: 1, superBloom: true, boss: true }, { route: 'levels' }, { hidden: true }, { hidden: false }];
    for (const state of states) { const snap = h.sound.music.frame(state); assert.equal(snap.playing, false); }
    h.sound.muffle(0.75, 0.5); h.sound.muffle('x', -1); h.sound.setMusic(false); h.sound.setMusic(true); h.sound.music.stop();
    assert.equal(h.context.nodes.filter(n => n.kind === 'source').length, 0);
    h.sound.play('bloom'); assert.equal(h.voices().length, 1, 'cues carry on');
  });
  const report = { passed: results.filter(r => r.passed).length, failed: results.filter(r => !r.passed).length,
    limits: 'Instrumented Web Audio API scheduling/graph tests, not a rendered browser audio capture or a listening assessment. Device speakers, perceptual loudness, and audio-to-screen latency still require on-device listening.', results };
  fs.writeFileSync(path.join(__dirname, 'sound-test-results.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2)); if (report.failed) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
