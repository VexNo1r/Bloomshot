(function (root) {
  'use strict';
  // Sixteen voices at most; small cues stop at nine and blooms at thirteen, so result cues always find room.
  // A voice is one note: a few sine partials under one envelope, never more than four oscillators.
  const MAX_VOICES = 16, MAX_OSCILLATORS = 40, LEVEL = 0.34;
  // One knob for overall loudness after the mix bus, and the compressor's automatic make-up gain
  // (7.2 dB for the settings below, per the Web Audio compressor algorithm) taken back out so that
  // quiet cues sound the same with or without a compressor.
  const OUTPUT = 1.9, MAKEUP = Math.pow(10, -7.2 / 20);
  const WET = 0.25, ROOM = 1.5, MASTER_CUTOFF = 10000, CUE_CUTOFF = 4200;
  // Everything sits in C major. hz(n) is n semitones above middle C; step(n) is n scale steps (0 = C4, 7 = C5, -3 = F3).
  const hz = n => 261.6255653 * Math.pow(2, n / 12);
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const step = n => hz(12 * Math.floor(n / 7) + MAJOR[((n % 7) + 7) % 7]);
  // C major pentatonic, for runs that climb without ever leaning on a half step.
  const PENTATONIC = [0, 2, 4, 7, 9];
  const pent = (k, base = 0) => hz(base + 12 * Math.floor(k / 5) + PENTATONIC[((k % 5) + 5) % 5]);
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const num = (value, fallback = 0) => { const n = Number(value); return Number.isFinite(n) ? n : fallback; };
  // Blooms walk C6 / Am7 / Fmaj7 / G6, five notes each: warmth and movement without an ever-rising pitch ladder.
  const GARDENS = [[0, 2, 4, 5, 7], [-2, 0, 2, 4, 5], [-4, -2, 0, 2, 3], [-3, -1, 1, 2, 4]];
  const gardenFor = combo => GARDENS[Math.floor((combo - 1) / 5) % GARDENS.length];
  // A chord is a scale degree (0 = C ... 5 = A) and its tones in scale steps: the triad plus any extras
  // (6 a seventh, 5 a sixth). Every chord is diatonic, so anything built from one stays in C major.
  const chord = ([degree, ...extra]) => ({ degree, tones: [0, 2, 4, ...extra].map(n => degree + n) });
  // The same four chords as the garden walk above, for the seed ladder when the music is off.
  const GARDEN_CHORDS = [[0, 5], [5, 6], [3, 6], [4, 5]].map(chord);
  // Puts a scale step in the octave that starts at `low`.
  const place = (n, low) => n + 7 * Math.ceil((low - n) / 7);
  // Timbres: [ratio, level, decay seconds, rise seconds] partials over a sine fundamental. Upper partials die away
  // first, the way a struck bar or tine does; anything that would land above 3.6 kHz is left out.
  //   bell: a kalimba / celesta mallet, with an octave and a short stretched-octave tick for the strike.
  //   marimba: a tuned wooden bar (its fourth partial is two octaves up) for knocks that still have pitch.
  //   wood: an untuned soft knock (free-bar partials 2.76 and 5.4) for bounces.
  //   chime: a high glassy note with a slowly beating twin, for sparkles.
  //   drop: one sine that rises into its pitch, a water drop.
  //   pad: a soft chord swell under the big moments; the partials are the chord's own notes.
  //   harp: a plucked string; its bright overtones fade fast and leave the round note.
  //   glass: a rubbed glass, a wide beating twin over a thin octave.
  //   pan: a steel pan; its octave blooms a moment after the strike.
  //   timp: a kettle drum's modes (1, 1.5, 2) for rolls and landings.
  //   thump: a low felt drum that drops into its pitch, with a knock on top so phones still hear it.
  //   pluck: a bright plucked string, saw-like: the first harmonics strike hard and die within a tenth of a second.
  //   fmbell: an FM bell, a modulator at 3.5x whose depth falls away, so the strike shimmers and settles to a pure tone.
  //   sub: a deep sine that drops into its pitch with one soft octave, the weight under a big hit (callers add a click).
  //   (The clap is a noise voice: CRUNCH.clap struck three times in quick succession by clap() below.)
  const TIMBRES = {
    pluck: { attack: 0.003, body: [0.03, 0.32], bend: [1.002, 0.02], space: 'mid', partials: [[2, 0.5, 0.11], [3, 0.34, 0.065], [4, 0.22, 0.04]] },
    fmbell: { attack: 0.003, body: [0.05, 0.45], bend: [1, 0], space: 'high', partials: [[4.01, 0.06, 0.12]], fm: [3.5, 2.4, 0.22] },
    sub: { attack: 0.004, body: null, bend: [1.5, 0.05], space: 'low', partials: [[2, 0.22, 0.05]] },
    bell: { attack: 0.005, body: [0.07, 0.5], bend: [1.003, 0.05], space: 'mid', partials: [[2, 0.24, 0.24], [4.07, 0.07, 0.045]] },
    marimba: { attack: 0.004, body: [0.05, 0.42], bend: [1.006, 0.03], space: 'mid', partials: [[3.98, 0.26, 0.07], [9.2, 0.05, 0.02]] },
    wood: { attack: 0.004, body: [0.03, 0.35], bend: [1.045, 0.022], space: 'low', partials: [[2.76, 0.36, 0.045], [5.4, 0.12, 0.016]] },
    chime: { attack: 0.006, body: [0.09, 0.55], bend: [1, 0], space: 'high', partials: [[1.0028, 0.42, 0], [2, 0.12, 0.11]] },
    drop: { attack: 0.004, body: null, bend: [0.6, 0.045], space: 'mid', partials: [] },
    pad: { attack: 0.08, body: [0.3, 0.55], bend: [1, 0], space: 'high', partials: [] },
    harp: { attack: 0.004, body: [0.06, 0.55], bend: [1, 0], space: 'mid', partials: [[2, 0.42, 0.3], [3, 0.2, 0.16], [4, 0.1, 0.08]] },
    glass: { attack: 0.005, body: [0.05, 0.5], bend: [1, 0], space: 'high', partials: [[1.0045, 0.36, 0], [2.01, 0.22, 0.16], [4.2, 0.05, 0.04]] },
    pan: { attack: 0.006, body: [0.06, 0.58], bend: [1.004, 0.02], space: 'mid', partials: [[2, 0.5, 0.3, 0.025], [3, 0.2, 0.14], [4.02, 0.07, 0.05]] },
    timp: { attack: 0.01, body: null, bend: [1, 0], space: 'low', partials: [[1.5, 0.32, 0.5], [2, 0.18, 0.4]] },
    thump: { attack: 0.004, body: [0.04, 0.45], bend: [1.6, 0.06], space: 'low', partials: [[2, 0.32, 0.09], [2.76, 0.22, 0.04]] }
  };
  // Each flower has its own instrument for its bloom note: [timbre, level].
  const FLOWER_VOICES = { gold: ['bell', 1], coral: ['marimba', 1], lilac: ['harp', 0.88], sky: ['glass', 0.8], poppy: ['pan', 0.9] };
  // Short noise transients under the notes: [bandpass Hz, seconds, level]. Every band stays at or under 3.6 kHz.
  const CRUNCH = { clap: [1500, 0.05, 0.1], crack: [1200, 0.03, 0.09], pop: [2000, 0.025, 0.07], thock: [300, 0.02, 0.12], click: [2400, 0.012, 0.06], burst: [1800, 0.16, 0.11] };
  let context, master, cueBus = null, sends = null, enabled = true, resuming = null, suspending = null;
  // The master fade is tracked here, so every new fade starts exactly where the last one is now.
  // (A ramp with no anchor before it would start from the context's time zero and jump: a click.)
  let fade = { from: 0, to: 0, start: 0, end: 0 };
  const voices = new Set(), recent = Object.create(null), starts = [];
  const DENSITY_WINDOW = 0.12, DENSITY_MAX = 10, DENSITY_DECOR = 6;
  let waiting = [], cueName = '', crunchNoise = null, crunchCursor = 0, transients = 0, roll = null;

  // Tiny per-note variation keeps repeats from sounding mechanical. It only ever softens a note,
  // so a stubbed or odd Math.random can never push a cue louder than its design.
  function chance() {
    try { const value = Math.random(); return value >= 0 && value <= 1 ? value : 0.5; } catch (_) { return 0.5; }
  }
  function hold(parameter, time) {
    if (typeof parameter.cancelAndHoldAtTime === 'function') parameter.cancelAndHoldAtTime(time);
    else { parameter.cancelScheduledValues(time); parameter.setValueAtTime(parameter.value, time); }
  }
  function release(voice, immediate = false) {
    if (voice.released) return;
    voice.released = true;
    if (!immediate && context && context.state !== 'closed') {
      const now = context.currentTime;
      hold(voice.gain.gain, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + 0.018);
      for (const oscillator of voice.oscillators) {
        try { oscillator.stop(Math.min(voice.end, now + 0.022)); } catch (_) {}
      }
      return;
    }
    for (const node of voice.nodes) { try { node.disconnect(); } catch (_) {} }
    voices.delete(voice);
  }
  function fadeMaster(target) {
    const now = context.currentTime, gain = master.gain;
    const progress = fade.end > fade.start ? Math.max(0, Math.min(1, (now - fade.start) / (fade.end - fade.start))) : 1;
    const from = fade.from + (fade.to - fade.from) * progress;
    gain.cancelScheduledValues(now); gain.setValueAtTime(from, now); gain.linearRampToValueAtTime(target, now + 0.025);
    fade = { from, to: target, start: now, end: now + 0.025 };
  }
  function reap() {
    for (const voice of voices) if (voice.end <= context.currentTime) release(voice, true);
  }
  function setParam(parameter, value) { if (parameter && typeof parameter === 'object' && 'value' in parameter) parameter.value = value; }
  // A gentle bus compressor: busy chains and big flourishes settle together instead of piling up.
  function glue() {
    try {
      if (typeof context.createDynamicsCompressor !== 'function') return null;
      const compressor = context.createDynamicsCompressor();
      setParam(compressor.threshold, -24); setParam(compressor.knee, 12); setParam(compressor.ratio, 3);
      setParam(compressor.attack, 0.004); setParam(compressor.release, 0.2);
      return compressor;
    } catch (_) { return null; }
  }
  // One shared room: a stereo impulse of dark, decaying noise made once in code (about 1.5 s to silence).
  // Voices feed it through three fixed sends, so reverb costs no extra nodes per note.
  function room() {
    try {
      if (typeof context.createConvolver !== 'function' || typeof context.createBuffer !== 'function') return null;
      const rate = context.sampleRate || 44100, length = Math.floor(rate * ROOM), delay = Math.floor(rate * 0.014);
      const impulse = context.createBuffer(2, length, rate);
      const rumbleCoefficient = 1 - Math.exp(-2 * Math.PI * 160 / rate);
      // About 60 dB of decay over the room's length; cheap per sample, so the first tap never waits on it.
      const fall = Math.exp(-6.9 / ((ROOM - 0.014) * rate)), swell = Math.floor(rate * 0.008);
      for (let channel = 0; channel < 2; channel++) {
        const data = impulse.getChannelData(channel);
        let seed = channel ? 0x2545f491 : 0x9e3779b9, low = 0, rumble = 0, level = 1, smoothing = 0;
        for (let i = delay, n = 0; i < length; i++, n++) {
          // Bright for the first moments, then darker and darker, like a soft wooden room.
          if ((n & 63) === 0) smoothing = 1 - Math.exp(-2 * Math.PI * (650 + 3000 * Math.exp(-n / rate * 3.2)) / rate);
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
          low += (seed / 2147483648 - 1 - low) * smoothing;
          rumble += (low - rumble) * rumbleCoefficient;
          data[i] = (low - rumble) * level * (n < swell ? n / swell : 1);
          level *= fall;
        }
      }
      const convolver = context.createConvolver();
      convolver.normalize = true; convolver.buffer = impulse;
      const wet = context.createGain(); wet.gain.value = WET;
      const bus = {};
      for (const [name, amount] of [['low', 0.3], ['mid', 0.5], ['high', 1]]) {
        const send = context.createGain(); send.gain.value = amount; send.connect(convolver); bus[name] = send;
      }
      convolver.connect(wet); wet.connect(master);
      return bus;
    } catch (_) { return null; }
  }
  function createContext() {
    const Audio = root.AudioContext || root.webkitAudioContext;
    if (!Audio) return;
    context = new Audio({ latencyHint: 'interactive' });
    master = context.createGain(); master.gain.value = enabled ? LEVEL : 0;
    fade = { from: master.gain.value, to: master.gain.value, start: 0, end: 0 };
    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass'; highpass.frequency.value = 70; highpass.Q.value = 0.55;
    const lowpass = context.createBiquadFilter();
    // The master lowpass sits at 10 kHz so the music's shimmer comes through; the cues keep their own 4.2 kHz lowpass.
    lowpass.type = 'lowpass'; lowpass.frequency.value = MASTER_CUTOFF; lowpass.Q.value = 0.5;
    const compressor = glue(), trim = context.createGain();
    trim.gain.value = compressor ? OUTPUT * MAKEUP : OUTPUT;
    const ceiling = context.createWaveShaper(), curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) {
      const sample = i * 2 / (curve.length - 1) - 1;
      curve[i] = 0.82 * Math.tanh(sample / 0.82);
    }
    ceiling.curve = curve;
    // No oversampling stage after the curve: its output stays below 0.69 full scale.
    master.connect(highpass); highpass.connect(lowpass);
    if (compressor) { lowpass.connect(compressor); compressor.connect(trim); } else lowpass.connect(trim);
    trim.connect(ceiling); ceiling.connect(context.destination);
    // Two buses meet at the master: the cues here, and the music (built when it first plays).
    cueBus = context.createGain(); cueBus.gain.value = 1;
    const cueTone = context.createBiquadFilter(); cueTone.type = 'lowpass'; cueTone.frequency.value = CUE_CUTOFF; cueTone.Q.value = 0.5;
    cueBus.connect(cueTone); cueTone.connect(master);
    crunchNoise = null; transients = 0; roll = null;
    resetMusic();
    // The room is built just after the first gesture's own sound, so that sound never waits on it.
    sends = null;
    const owner = context, build = () => { if (context === owner && !sends && context.state !== 'closed') sends = room(); };
    if (typeof root.setTimeout === 'function') { try { root.setTimeout(build, 30); } catch (_) { build(); } } else build();
    for (const key of Object.keys(recent)) delete recent[key];
  }
  function flush() {
    if (!context || context.state !== 'running' || !enabled || asleep) return;
    const queued = waiting; waiting = [];
    for (const event of queued) if (Date.now() - event.at < 200) play(event.type, event.data);
  }
  function wake() {
    if (!enabled || asleep) return;
    try {
      if (!context || context.state === 'closed') {
        for (const voice of voices) release(voice, true);
        voices.clear(); resuming = null; suspending = null; sends = null; createContext();
      }
      // A quick return can arrive before the audio thread finishes suspending. Its completion wakes us;
      // checking state here alone would see 'running', then leave the returning game silent.
      if (!context || suspending) return;
      if (context.state === 'running') { flush(); return; }
      if (!resuming) {
        const owner = context, task = Promise.resolve(owner.resume()); resuming = task;
        task.then(() => {
          if (resuming !== task) return;
          resuming = null;
          if (context !== owner) return;
          if (asleep) suspendContext(); else flush();
        }, () => {
          if (resuming !== task) return;
          resuming = null; waiting = [];
          if (context === owner && asleep) suspendContext();
        });
      }
    } catch (_) { waiting = []; /* Audio failure never interrupts play. */ }
  }
  function panFor(data) {
    const x = data.bud && Number.isFinite(data.bud.x) ? data.bud.x : data.x;
    return Number.isFinite(x) ? Math.max(-0.6, Math.min(0.6, (x - 210) / 350)) : 0;
  }
  function allowed(key, gap) {
    if (recent[key] !== undefined && context.currentTime - recent[key] < gap) return false;
    recent[key] = context.currentTime; return true;
  }
  // One voice. options: chord (extra pad notes in Hz), from / bend (a pitch glide into the note),
  // bright (0..1 scales the upper partials), space ('low' | 'mid' | 'high' reverb send),
  // swell (seconds the note takes to grow to full, for crescendos).
  function note(frequency, delay, duration, volume, pan = 0, style = 'bell', priority = 1, options = {}) {
    if (!context || !enabled || context.state !== 'running') return null;
    // Every pitched cue is written in C major and sounds in the key the level's music is in (a whole tone higher still
    // while Super Bloom lifts the band), so blooms, chimes and fanfares always sit inside the music.
    const shift = cueRatio();
    if (shift !== 1) {
      frequency *= shift;
      while (frequency < 58) frequency *= 2;
      if (options.chord) options = { ...options, chord: options.chord.map(pitch => pitch * shift) };
    }
    reap();
    // Reserve room for result cues; never steal a ringing voice with a hard cutoff.
    if (voices.size >= (priority >= 2 ? MAX_VOICES : priority === 1 ? MAX_VOICES - 3 : 9)) return null;
    let budget = MAX_OSCILLATORS;
    for (const voice of voices) budget -= voice.oscillators.length;
    if (budget < 1) return null;
    // Density limiter: in any 120 ms at most ten ordinary notes start (six of them decoration), so a cascade of blooms,
    // bounces and cracks reads as a flurry rather than a wall. Result cues (priority 2) are never held back.
    const at0 = context.currentTime + delay;
    while (starts.length && starts[0] < context.currentTime - DENSITY_WINDOW) starts.shift();
    if (priority < 2) {
      let near = 0; for (const t of starts) if (Math.abs(t - at0) < DENSITY_WINDOW) near++;
      if (near >= (priority <= 0 ? DENSITY_DECOR : DENSITY_MAX)) return null;
    }
    // Decoration (priority 0) never takes the last dozen oscillators, so a warning or a payoff always has room.
    if (priority <= 0 && budget <= 12) return null;
    if (priority === 1 && budget <= 4) return null; // and ordinary cues leave the last few for the result cues
    const timbre = TIMBRES[style] || TIMBRES.bell;
    const at = context.currentTime + delay, end = at + duration + 0.018;
    const touch = 1 - 0.1 * chance(), cents = (chance() - 0.5) * (style === 'wood' ? 16 : 8);
    // Low notes lean a little more on their overtones, so they still read on a phone's small speaker.
    const lift = style === 'chime' || style === 'glass' ? 1 : Math.max(1, Math.min(2.4, 440 / frequency));
    const bright = (options.bright === undefined ? 1 : options.bright) * touch * touch * lift;
    const peak = volume * touch;
    const gain = context.createGain(), oscillator = context.createOscillator();
    const voice = { gain, end, released: false, nodes: [gain, oscillator], oscillators: [oscillator], tag: cueName };
    const envelope = gain.gain;
    envelope.setValueAtTime(0, at);
    const swell = options.swell > 0 && options.swell < duration * 0.9 ? options.swell : 0;
    envelope.linearRampToValueAtTime(peak, at + (swell || timbre.attack));
    // Struck sounds fall quickly from the strike, then ring; the last stretch is a short linear fade to silence.
    if (!swell && timbre.body && duration > timbre.body[0] * 2) envelope.exponentialRampToValueAtTime(peak * timbre.body[1], at + timbre.body[0]);
    envelope.exponentialRampToValueAtTime(Math.max(1e-5, peak * 0.001), at + duration);
    envelope.linearRampToValueAtTime(0, end);
    const from = options.from || timbre.bend[0], glide = options.from ? options.bend || 0.05 : timbre.bend[1];
    const tune = (source, ratio, spread = 0) => {
      source.type = 'sine';
      if (source.detune && typeof source.detune === 'object') source.detune.value = cents + spread;
      source.frequency.setValueAtTime(frequency * ratio * from, at);
      if (from !== 1 && glide > 0) source.frequency.exponentialRampToValueAtTime(frequency * ratio, at + Math.min(glide, duration / 2));
    };
    tune(oscillator, 1);
    oscillator.connect(gain);
    // FM: a modulator whose depth (in Hz) falls away over `decay`, wired into the carrier's frequency.
    if (timbre.fm && !options.chord && budget > 1 && frequency * timbre.fm[0] <= 3600) {
      const [ratio, index, decay] = timbre.fm, modulator = context.createOscillator(), depth = context.createGain();
      tune(modulator, ratio);
      depth.gain.setValueAtTime(frequency * index * bright, at);
      depth.gain.exponentialRampToValueAtTime(Math.max(1e-3, frequency * index * 0.01), at + Math.min(decay, duration));
      modulator.connect(depth); depth.connect(oscillator.frequency);
      voice.nodes.push(modulator, depth); voice.oscillators.push(modulator);
    }
    if (options.chord) {
      // Pad notes share the envelope at equal level, gently detuned against each other for warmth.
      options.chord.slice(0, Math.min(3, budget - 1)).forEach((pitch, index) => {
        const extra = context.createOscillator();
        tune(extra, pitch / frequency, index % 2 ? 5 : -4);
        extra.connect(gain); voice.nodes.push(extra); voice.oscillators.push(extra);
      });
    } else {
      for (const [ratio, level, decay, rise] of timbre.partials) {
        if (voice.oscillators.length >= Math.min(4, budget) || frequency * ratio > 3600) continue;
        const partial = context.createOscillator(), partialGain = context.createGain();
        tune(partial, ratio);
        // A partial with a rise starts low and blooms in just after the strike (the steel pan's octave).
        partialGain.gain.setValueAtTime(level * bright * (rise ? 0.25 : 1), at);
        if (rise) partialGain.gain.linearRampToValueAtTime(level * bright, at + rise);
        // Low overtones of low notes also ring a little longer, so the note keeps its body on small speakers.
        const ring = (ratio < 3 ? decay * Math.min(lift, 2) : decay) + (rise || 0);
        if (decay > 0) partialGain.gain.exponentialRampToValueAtTime(level * bright * 0.001, at + Math.min(ring, duration));
        partial.connect(partialGain); partialGain.connect(gain);
        voice.nodes.push(partial, partialGain); voice.oscillators.push(partial);
      }
    }
    if (typeof context.createStereoPanner === 'function') {
      const panner = context.createStereoPanner(); panner.pan.value = pan;
      gain.connect(panner); panner.connect(cueBus); voice.nodes.push(panner);
    } else gain.connect(cueBus);
    const send = sends && sends[options.space || timbre.space];
    if (send) gain.connect(send);
    voices.add(voice);
    if (priority < 2) { let i = starts.length; while (i > 0 && starts[i - 1] > at0) i--; starts.splice(i, 0, at0); }
    // As the pool fills, the cue bus eases down a little (to about -3 dB at a full pool), so a busy moment is never harsh.
    if (cueBus && cueBus.gain && typeof cueBus.gain.setTargetAtTime === 'function') { try { cueBus.gain.setTargetAtTime(1 / (1 + Math.max(0, voices.size - 6) * 0.04), context.currentTime, 0.05); } catch (_) {} }
    oscillator.onended = () => {
      voice.released = false;
      release(voice, true);
    };
    for (const source of voice.oscillators) { source.start(at); source.stop(end); }
    return voice;
  }
  function phrase(frequencies, spacing, duration, volume, pan = 0, style = 'bell', delay = 0) {
    frequencies.forEach((frequency, index) => note(frequency, delay + index * spacing, duration, volume, pan * 0.5, style, 2));
  }
  // A soft chord swell under a flourish: one voice, the chord's notes as its partials.
  function pad(steps, delay, duration, volume, swell = 0) {
    const [first, ...rest] = steps.map(step);
    note(first, delay, duration, volume, 0, 'pad', 2, { chord: rest, swell });
  }
  // A crisp noise transient: one shared, seeded quarter second of noise through a band. Browsers (and the test
  // fixture) without buffer sources simply skip it; the note it sits under still plays.
  function noise() {
    if (!crunchNoise) {
      const rate = context.sampleRate || 44100, size = Math.floor(rate * 0.25);
      crunchNoise = context.createBuffer(1, size, rate);
      const data = crunchNoise.getChannelData(0);
      let seed = 0x6d2b79f5;
      for (let i = 0; i < size; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = seed / 2147483648 - 1; }
    }
    return crunchNoise;
  }
  function crunch(kind, delay = 0, pan = 0, scale = 1) {
    if (!context || !enabled || context.state !== 'running' || typeof context.createBufferSource !== 'function' || transients >= 8) return;
    const [band, length, level] = CRUNCH[kind];
    try {
      const at = context.currentTime + delay, peak = clamp(level * scale, 0, 0.16);
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
      source.buffer = noise();
      filter.type = 'bandpass'; filter.frequency.value = Math.min(3600, band); filter.Q.value = band < 600 ? 1.4 : 0.9;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + Math.min(0.003, length / 4));
      gain.gain.exponentialRampToValueAtTime(Math.max(1e-5, peak * 0.01), at + length);
      gain.gain.linearRampToValueAtTime(0, at + length + 0.004);
      const nodes = [source, filter, gain];
      source.connect(filter); filter.connect(gain);
      if (typeof context.createStereoPanner === 'function') {
        const panner = context.createStereoPanner(); panner.pan.value = pan * 0.6; gain.connect(panner); panner.connect(cueBus); nodes.push(panner);
      } else gain.connect(cueBus);
      // Each hit reads a different stretch of the same noise, so repeats never sound copied.
      crunchCursor = (crunchCursor + 0.0613) % (0.25 - length - 0.01);
      transients++;
      source.onended = () => { transients = Math.max(0, transients - 1); for (const node of nodes) { try { node.disconnect(); } catch (_) {} } };
      source.start(at, crunchCursor, length + 0.008);
      source.stop(at + length + 0.008);
    } catch (_) { /* A transient is decoration; never let it interrupt a cue. */ }
  }
  // A hand clap: three quick noise strikes a hair apart, the way several palms never land at once.
  function clap(delay = 0, pan = 0, scale = 1) {
    crunch('clap', delay, pan, scale * 0.8); crunch('clap', delay + 0.011, pan, scale * 0.7); crunch('clap', delay + 0.024, pan, scale);
  }
  // A snare roll: the seeded noise looping through a band, struck faster and louder until the impact,
  // over a timpani swell on G that the finale resolves to C. The finale cuts it; otherwise it fades.
  function startRoll(duration) {
    cutRoll();
    const now = context.currentTime, voice = note(step(-10), 0, duration + 0.2, 0.075, 0, 'timp', 2, { swell: duration });
    roll = { voice, nodes: null, gain: null, end: now + duration + 0.2 };
    if (typeof context.createBufferSource !== 'function' || transients >= 8) return;
    try {
      const source = context.createBufferSource(), filter = context.createBiquadFilter(), gain = context.createGain();
      source.buffer = noise(); source.loop = true;
      filter.type = 'bandpass'; filter.frequency.value = 1700; filter.Q.value = 0.7;
      const g = gain.gain;
      g.setValueAtTime(0, now);
      for (let t = 0, k = 0; t < duration; k++) {
        const progress = t / duration, gap = 1 / (13 + 11 * progress), peak = 0.012 + 0.085 * Math.pow(progress, 1.6) * (k % 2 ? 0.82 : 1);
        g.setValueAtTime(peak * 0.25, now + t);
        g.linearRampToValueAtTime(peak, now + t + 0.004);
        g.exponentialRampToValueAtTime(peak * 0.22, now + t + gap * 0.92);
        t += gap;
      }
      g.linearRampToValueAtTime(0, now + duration + 0.18);
      source.connect(filter); filter.connect(gain); gain.connect(cueBus);
      const nodes = [source, filter, gain];
      source.onended = () => { for (const node of nodes) { try { node.disconnect(); } catch (_) {} } };
      source.start(now); source.stop(now + duration + 0.2);
      roll.nodes = nodes; roll.gain = gain;
    } catch (_) {}
  }
  function cutRoll() {
    if (!roll) return;
    const now = context.currentTime;
    if (roll.end > now) {
      if (roll.voice) release(roll.voice);
      if (roll.gain) {
        try { hold(roll.gain.gain, now); roll.gain.gain.linearRampToValueAtTime(0, now + 0.012); roll.nodes[0].stop(now + 0.03); } catch (_) {}
      }
    }
    roll = null;
  }
  // [Hz, delay, duration, style, options] per note: a meow glides down, a chirp and a squeak
  // rise, a ribbit is two low knocks that dip, a bee hums a whole-tone trill.
  const FRIENDS = {
    cat: [[hz(4 + 12), 0, 0.12, 'bell', { from: 0.94, bend: 0.05 }], [hz(2 + 12), 0.11, 0.34, 'bell', { from: 1.335, bend: 0.22 }]],
    bluebird: [[hz(2 + 24), 0, 0.07, 'drop', { from: 0.75, bend: 0.035 }], [hz(7 + 24), 0.09, 0.07, 'drop', { from: 0.75, bend: 0.035 }],
      [hz(2 + 24), 0.2, 0.07, 'drop', { from: 0.75, bend: 0.035 }], [hz(7 + 24), 0.29, 0.1, 'drop', { from: 0.75, bend: 0.035 }]],
    frog: [[hz(-10), 0, 0.1, 'marimba', { from: 1.12, bend: 0.06 }], [hz(-12), 0.13, 0.14, 'marimba', { from: 1.12, bend: 0.07 }]],
    bee: [[hz(-5), 0, 0.06, 'marimba', { from: 0.96 }], [hz(-3), 0.045, 0.06, 'marimba', { from: 0.96 }],
      [hz(-5), 0.09, 0.06, 'marimba', { from: 0.96 }], [hz(-3), 0.135, 0.09, 'marimba', { from: 0.96 }]],
    firefly: [[hz(19), 0, 0.2, 'chime'], [hz(24), 0.06, 0.24, 'chime'], [hz(28), 0.12, 0.34, 'chime']],
    squirrel: [[hz(19), 0, 0.06, 'drop'], [hz(21), 0.07, 0.06, 'drop'], [hz(24), 0.14, 0.09, 'drop']]
  };
  const FRIEND_LEVEL = { bell: 0.06, drop: 0.075, marimba: 0.07, chime: 0.022 };
  // The seed ladder: a seed's blooms climb the chord the music is on (the garden walk's chord when it is off),
  // root, third, fifth, octave and on, from G3..F4 up to about 1 kHz; past the top they dance on its last notes.
  function ladderPitch(seedStep, combo) {
    const current = musicChord() || GARDEN_CHORDS[Math.floor((combo - 1) / 5) % GARDEN_CHORDS.length];
    const base = place(current.degree, -3), triad = [0, 2, 4], rungs = [];
    for (let k = 0; rungs.length < 12; k++) {
      const pitch = step(base + 7 * Math.floor(k / 3) + triad[k % 3]);
      if (pitch > 1100) break;
      rungs.push(pitch);
    }
    const top = rungs.length;
    if (seedStep < top) return rungs[seedStep];
    return rungs[top + [-2, -3, -2, -1][(seedStep - top) % 4]];
  }
  function flowerOf(data) { const type = data.bud && data.bud.type || data.type; return FLOWER_VOICES[type] ? type : null; }
  // The levels in order, for cues that only know a level number.
  const LEVEL_GROOVES = [null, 'meadow', 'roots', 'grotto', 'crystal', 'lake', 'fossil', 'ember', 'geode', 'briar', 'core'];
  // The relative minor of a chord, for the darker colors (danger toms, the boss): C and A go to A, D and F to D, the rest to E.
  const MINOR_OF = [5, 1, 2, 1, 2, 5, 2];
  // One recognizable two-note warning, colored by the guardian using the existing C-major instruments.
  // This is an immediate response to the controller's telegraph event, never a delayed attack cue.
  const BOSS_WARNINGS = {
    sunny: ['marimba', 1, -1], root: ['wood', -3, -5], puff: ['drop', 2, 0],
    crystal: ['glass', 4, 2], lotus: ['drop', 5, 4], fossil: ['bell', 0, -2],
    ember: ['marimba', 3, 1], geode: ['wood', 0, -3], briar: ['harp', 1, 3], core: ['chime', 5, 2]
  };
  // The level campaign's new pieces (foes.js). Each foe event is `family:act` (rolypoly:roll, mole:bonk, fibcap:sneeze);
  // its cue lives in that foe's own block below, and a pop, fizzle or guard without one gets the shared soft voice.
  // A cue is either rows [[timbre, pitch, delay, dur, vol], ..., ['crunch', kind, delay, scale]] or a function
  // (data, pan) for one that depends on the event (a rising note per pin). Every cue stays in the C-major garden.
  const FOE_CUES = Object.create(null);
  function foeRows(rows, pan) {
    for (const row of rows) {
      if (row[0] === 'crunch') crunch(row[1], row[2], pan, row[3]);
      else note(row[1], row[2], row[3], row[4], pan, row[0], row[5] ?? 1);
    }
  }
  function foeCue(kind, data, pan) {
    const cue = FOE_CUES[kind];
    if (cue) { if (allowed('foe:' + kind, 0.06)) typeof cue === 'function' ? cue(data, pan) : foeRows(cue, pan); return; }
    const act = kind.slice(kind.indexOf(':') + 1);
    // A decoy that pops: a soft pff and a little falling third, so it reads as "nothing" rather than a reward.
    if (act === 'pop' && allowed('foe:pop', 0.08)) { crunch('pop', 0, pan, 0.7); note(hz(9), 0, 0.12, 0.05, pan, 'marimba', 0); note(hz(7), 0.07, 0.16, 0.04, pan, 'marimba', 0); }
    else if (act === 'fizzle' && allowed('foe:fade', 0.12)) note(hz(12), 0, 0.18, 0.025, pan, 'chime', 0);
    else if (act === 'guard' && allowed('shield', 0.09)) { note(hz(16), 0, 0.08, 0.07, pan, 'marimba', 0); note(hz(11), 0.035, 0.1, 0.058, pan, 'marimba', 0); }
  }
  // -----------------------------------------------------------------------------------------------------------------
  // The foe voices. Each lives in its own block: FOE_CUES['family:act'] = rows or (data, pan) => { ... }.
  // -----------------------------------------------------------------------------------------------------------------

  // ── Rolypoly (Level 2, `rolypoly`) ──
  // A woody curl, a two-step roll-away, a marimba note that climbs with every pin, and a bell as it uncurls and blooms.
  FOE_CUES['rolypoly:curl'] = [['wood', step(4), 0, .06, .05], ['crunch', 'click', 0, .6]];
  FOE_CUES['rolypoly:roll'] = [['wood', step(0), 0, .09, .06], ['wood', step(4), .09, .09, .05], ['crunch', 'thock', 0, .7]];
  FOE_CUES['rolypoly:bowl'] = (data, pan) => { note(pent(4 + Math.min(data.k || 1, 4)), 0, .14, .07, pan, 'marimba', 1); crunch('pop', 0, pan, .5); };
  FOE_CUES['rolypoly:bump'] = [['wood', step(2), 0, .05, .035]];
  FOE_CUES['rolypoly:end'] = [['bell', pent(9), 0, .22, .06], ['chime', step(11), .06, .25, .04]];
  FOE_CUES['rolypoly:land'] = [['wood', step(2), 0, .07, .05], ['crunch', 'thock', 0, .8]];

  // ── Peekaboo Mole (Level 2, `mole`) ──
  // A low felt thump under the rumbling hill (twice in its .7 s), a woody G as he pops out with a click, a soft low C as
  // he ducks, and the bonk: a wooden thock under three notes climbing the C chord (G, E, then a high C chime). A seed
  // that bounces off a hill gets a dull dirt knock.
  FOE_CUES['mole:rumble'] = [['thump', step(-7), 0, .09, .05]];
  FOE_CUES['mole:pop'] = [['wood', hz(7), 0, .08, .06], ['crunch', 'click', 0, .5]];
  FOE_CUES['mole:duck'] = [['wood', hz(0), 0, .06, .04, 0]];
  FOE_CUES['mole:bonk'] = [['marimba', step(4), 0, .1, .07], ['marimba', step(9), .08, .1, .06], ['chime', step(14), .16, .3, .04], ['crunch', 'thock', 0, .9]];
  FOE_CUES['molehill:guard'] = [['wood', step(-2), 0, .07, .05], ['crunch', 'thock', 0, .8]];

  // ── Fibcap (Level 3, `fibcap`) ──
  // The sneeze is a comic "ah... ah... CHOO!": two rising marimba breaths, then a water-drop sneeze under a burst of
  // noise, played by the gust itself (.18 s later on the foe clock, so a Lullaby holds the CHOO with its gust). A quiet
  // pop is a dull wooden pff (a decoy gives nothing), a fizzle a soft knock, and one landing from Mother Morel's fakeout
  // a light woody tap.
  FOE_CUES['fibcap:sneeze'] = [['marimba', hz(4), 0, .08, .06], ['marimba', hz(7), .09, .08, .06]];
  FOE_CUES['fibcap:gust'] = [['drop', step(-3), 0, .2, .07], ['crunch', 'burst', 0, .7]];
  FOE_CUES['fibcap:pop'] = [['wood', step(2), 0, .08, .05], ['crunch', 'pop', 0, .5]];
  FOE_CUES['fibcap:fizzle'] = [['wood', step(-1), 0, .06, .03, 0]];
  FOE_CUES['fibcap:land'] = [['wood', step(4), 0, .06, .045], ['crunch', 'click', 0, .4]];

  // ── Drippy Inkcap (Level 3, `inkcap`) ──
  // A drip is a high, soft water plink (its own slower throttle, so two caps dripping together make one). A gulp is a
  // soft cartoon slurp: the drop note glides up into its pitch twice as slowly as a plain drop, over a muffled thock,
  // with a low wooden "gulp" a moment later. A drop popped by a power is a light wooden tick.
  FOE_CUES['inkcap:drip'] = (data, pan) => { if (allowed('inkcap:drip:slow', .18)) note(step(5), 0, .12, .04, pan, 'drop', 0); };
  FOE_CUES['inkcap:gulp'] = (data, pan) => {
    note(step(0), 0, .16, .07, pan, 'drop', 1, { from: .6, bend: .09 }); crunch('thock', 0, pan, .8);
    note(step(-3), .05, .1, .04, pan, 'wood', 1);
  };
  FOE_CUES['inkdrop:pop'] = [['wood', step(4), 0, .05, .04], ['crunch', 'pop', 0, .4]];

  // ── Chroma Crystal (Level 4, `chroma`) ──
  // Each crystal rings in its own key (N: gold 0, coral 2, lilac 4, sky 7, poppy 9). A seed of the wrong color gets a
  // dull woody "no" with a faint glassy echo; the right one cracks it open with three rising glass notes and a chime:
  // "yes!". The color comes from data.color, or from the bud (which a cue held through a resume keeps).
  const CHROMA_KEY = { gold: 0, coral: 2, lilac: 4, sky: 7, poppy: 9 };
  const chromaKey = data => CHROMA_KEY[data.color || data.bud && data.bud.type] ?? 7;
  FOE_CUES['chroma:guard'] = (data, pan) => {
    const n = chromaKey(data);
    foeRows([['wood', step(-2), 0, .07, .05], ['crunch', 'thock', 0, .6], ['glass', step(n), .03, .05, .025]], pan);
  };
  FOE_CUES['chroma:match'] = (data, pan) => {
    const n = chromaKey(data);
    foeRows([['glass', step(n + 3), 0, .1, .06], ['glass', step(n + 5), .07, .1, .06], ['glass', step(n + 7), .14, .14, .06],
      ['crunch', 'crack', .14, .7], ['chime', step(14), .2, .25, .04]], pan);
  };

  // ── Echo Bat (Level 4, `bat`) ──
  // Two high glassy pings as it wakes (echolocation), a falling whoosh as it swoops, a bright marimba run up the
  // pentatonic when an aimed seed catches it mid-air, and a woody flinch when a seed startles it off its perch.
  FOE_CUES['bat:ping'] = [['glass', step(14), 0, .06, .045], ['glass', step(16), .07, .06, .045]];
  FOE_CUES['bat:swoop'] = (data, pan) => { note(step(7), 0, .3, .05, pan, 'drop', 1, { from: 1.3 }); };
  FOE_CUES['bat:catch'] = [['bell', step(9), 0, .2, .07], ['marimba', pent(10), .06, .1, .06], ['marimba', pent(11), .12, .1, .06], ['marimba', pent(12), .18, .12, .06]];
  FOE_CUES['bat:startle'] = [['wood', step(5), 0, .05, .05], ['crunch', 'click', 0, .6]];

  // ── Moon Jelly (Level 5, `jelly`) ──
  // Two water drops as one bubbles up out of its vent; a dull wooden slip when a seed slides off a thrusting jelly (a
  // "not now"); and a rising glass triad with a soft pop when one bursts into glowdrops at the top of the lake.
  FOE_CUES['jelly:spawn'] = [['drop', step(0), 0, .12, .05], ['drop', step(4), .1, .12, .05]];
  FOE_CUES['jelly:guard'] = [['wood', step(-2), 0, .06, .04], ['crunch', 'click', 0, .4]];
  FOE_CUES['jelly:burst'] = [['glass', step(7), 0, .1, .05], ['glass', step(9), .07, .1, .05], ['glass', step(11), .14, .14, .05], ['crunch', 'pop', .14, .7]];

  // ── Glowworm (Level 5, `glowworm`) ──
  // A head hit runs a little chime down the body: one marimba note per bead, climbing the pentatonic .07 s apart, in
  // step with the beads blooming. A snapped body knocks twice with a pop; a guardian's worm wakes with two notes.
  FOE_CUES['glowworm:ripple'] = (data, pan) => { for (let k = 0; k <= Math.min(num(data.n, 4), 5); k++) note(pent(5 + k), .07 * k, .1, .06, pan, 'marimba', 1); };
  FOE_CUES['glowworm:split'] = [['wood', step(2), 0, .08, .06], ['wood', step(-1), .07, .08, .05], ['crunch', 'pop', .07, .6]];
  FOE_CUES['glowworm:spawn'] = [['marimba', pent(5), 0, .08, .05], ['marimba', pent(7), .08, .1, .05]];

  // ── Amberkeeper (Level 6, `amberkeeper`) ──
  // Honey and glass. His tell stretches up like a thread of honey (two harp notes and a drop gliding up); the seal is a
  // thick glug under a glassy tink as the amber sets; a seed clinks off a bead; a flinch is a woody "eep!" falling a
  // step. Breaking him cracks his shell and then rings one rising glass note per bud set free (up to three) and a chime;
  // a bead cracked by a power is a crisp crack over falling glass; beads that shatter together share one quieter crack
  // (the foe throttle merges them); a bead that melts drips once. An egg Brooding lays hatches with a crack and a "hi!".
  FOE_CUES['amberkeeper:tell'] = [['harp', step(4), 0, .12, .045], ['harp', step(7), .1, .12, .045], ['drop', step(9), .2, .3, .035]];
  FOE_CUES['amberkeeper:seal'] = [['drop', step(-3), 0, .16, .06], ['crunch', 'thock', 0, .6], ['glass', step(11), .08, .18, .045], ['chime', step(14), .14, .3, .03, 0]];
  FOE_CUES['amberkeeper:flinch'] = [['wood', step(5), 0, .05, .05], ['wood', step(4), .06, .06, .045], ['crunch', 'click', 0, .5]];
  FOE_CUES['amberkeeper:break'] = (data, pan) => {
    const freed = Math.min(Math.max(0, Math.floor(num(data.freed, 0))), 3);
    crunch('crack', 0, pan, .8); note(step(2), 0, .1, .06, pan, 'wood', 1);
    for (let k = 0; k < freed; k++) note(pent(8 + 2 * k), .08 + .07 * k, .16, .055, pan, 'glass', 1);
    note(step(freed ? 14 : 9), .1 + .07 * freed, .3, .04, pan, 'chime', 0);
  };
  FOE_CUES['amberkeeper:hatch'] = [['wood', step(4), 0, .06, .05], ['crunch', 'crack', 0, .7], ['marimba', pent(7), .08, .08, .05], ['marimba', pent(9), .15, .1, .05]];
  FOE_CUES['amber:clink'] = [['glass', step(9), 0, .06, .045], ['crunch', 'click', 0, .45]];
  FOE_CUES['amber:crack'] = [['glass', step(11), 0, .08, .05], ['crunch', 'crack', 0, .7], ['glass', step(7), .05, .12, .045], ['chime', step(16), .1, .25, .03, 0]];
  FOE_CUES['amber:shatter'] = [['glass', step(9), 0, .08, .04], ['crunch', 'crack', 0, .5], ['chime', step(14), .06, .22, .025, 0]];
  FOE_CUES['amber:melt'] = [['drop', step(4), 0, .14, .035, 0]];

  // ── Whizzbang (Level 7, `whizzbang`) ──
  // A firework in soft C major. Lit: a match-strike and a fizz of glass ticks that climb and hurry with the fuse. The
  // launch is a rising whoosh with a pop; each flower it pins on the way up is a glass tick climbing the pentatonic; a
  // tunnel hop is two quick glass notes; the bang is a bell chord over a thump, with sparkles chiming down after it.
  const WHIZZ_BANG = [['crunch', 'burst', 0, .8], ['thump', step(-7), 0, .12, .06], ['bell', step(7), 0, .3, .06], ['bell', step(9), .03, .3, .05],
    ['bell', step(11), .06, .34, .05], ['chime', step(14), .14, .36, .04], ['chime', step(16), .32, .34, .03, 0], ['chime', step(13), .5, .36, .025, 0],
    ['chime', step(11), .68, .38, .02, 0]];                                  // last: .68 + .38 = 1.06
  FOE_CUES['whizzbang:light'] = (data, pan) => {                             // a match-strike, then a fizz that climbs and hurries
    const f = clamp(num(data.fuse, 1), .3, 1);
    crunch('click', 0, pan, .7); note(step(7), 0, .05, .045, pan, 'pan', 1);
    [.3, .55, .75, .9].forEach((k, i) => note(step(9 + i), k * f, .04, .026 + .004 * i, pan, 'glass', 0));
  };
  FOE_CUES['whizzbang:launch'] = (data, pan) => { note(step(4), 0, .24, .05, pan, 'drop', 1, { from: .55, bend: .2 }); crunch('burst', 0, pan, .45); note(step(11), .12, .1, .03, pan, 'glass', 0); };
  FOE_CUES['whizzbang:pin'] = (data, pan) => note(pent(7 + Math.min(num(data.k, 1), 4)), 0, .05, .035, pan, 'glass', 0);
  FOE_CUES['whizzbang:tunnel'] = [['glass', step(11), 0, .06, .04], ['glass', step(14), .05, .08, .035], ['crunch', 'click', 0, .4]];
  FOE_CUES['whizzbang:bang'] = (data, pan) => { foeRows(WHIZZ_BANG, pan); if (num(data.n, 0) >= 4) note(step(18), .2, .4, .035, pan, 'chime', 1); };

  // ── Lodestone (Level 8, `lodestone`) ──
  // A magnet in the mine. Its field takes a seed with a soft glassy "whee-oo" that bends up to the needle's note; the
  // moss answers a mallet that climbs C-E as the tufts wear (a curled seed adds a glass ping); the iron is a dull
  // clink; and the last tuft is the open alone: a magnet clack and bell with every tugged gem ringing in up the
  // pentatonic, .08 s apart, in time with the chains themselves.
  FOE_CUES['lodestone:pull'] = (data, pan) => { note(step(4), 0, .2, .032, pan, 'glass', 0, { from: .8, bend: .14 }); note(step(9), .07, .18, .024, pan, 'glass', 0, { from: .84, bend: .1 }); };
  FOE_CUES['lodestone:moss'] = (data, pan) => {
    const left = clamp(num(data.hp, 2), 0, 2);
    note(step(4 - 2 * left), 0, .1, .055, pan, 'marimba', 1); crunch('thock', 0, pan, .5);
    if (data.curl) note(step(11 - 2 * left), .05, .14, .035, pan, 'glass', 0);
  };
  FOE_CUES['lodestone:guard'] = [['pan', step(5), 0, .06, .05], ['crunch', 'click', 0, .7], ['wood', step(-3), .02, .05, .03, 0]];
  FOE_CUES['lodestone:open'] = (data, pan) => {
    crunch('crack', 0, pan, .6); note(step(7), 0, .16, .055, pan, 'bell', 2); note(step(11), .05, .2, .045, pan, 'bell', 2);
    if (data.curl) note(step(14), .12, .32, .04, pan, 'chime', 1);
    const n = Math.min(Array.isArray(data.gems) ? data.gems.length : 0, 4);
    for (let k = 0; k < n; k++) note(pent(11 + k), .08 * (k + 1), .12, .035, pan, 'glass', 0);
  };

  // ── Sweetheart Roses (Level 9, `sweetheart`) ──
  // A blush is a shy little harp "ooh" climbing a third, with a soft click; a pout lets it fall back down on the
  // marimba. A kiss is a "mwah": two marimba notes struck together on a third, a bell answering above them and a
  // sparkle of chime; a Cupid shot adds a harp run climbing the C pentatonic like an arrow in flight.
  FOE_CUES['sweetheart:blush'] = [['harp', step(9), 0, .1, .05], ['harp', step(11), .07, .14, .045], ['crunch', 'click', 0, .35]];
  FOE_CUES['sweetheart:pout'] = [['marimba', step(4), 0, .1, .045], ['marimba', step(2), .1, .16, .04, 0]];
  const SWEET_KISS = [['marimba', step(7), 0, .1, .06], ['marimba', step(9), 0, .1, .055], ['bell', step(11), .08, .22, .055], ['chime', step(14), .16, .3, .04], ['crunch', 'pop', 0, .5]];
  FOE_CUES['sweetheart:kiss'] = (data, pan) => {
    foeRows(SWEET_KISS, pan);
    if (data.cupid) for (let k = 0; k < 4; k++) note(pent(10 + k), .24 + .06 * k, .12 + .04 * k, .045, pan, 'harp', 1);
  };

  // ── Wishing Stars (Level 10, `wishstar`) ──
  // Each star a seed blooms in its turn rings the next bell of a C major chord (C5, E5, G5, C6) with a faint chime a
  // fifth above; all four is a wish: the chord strummed whole and a shooting star sliding down three glass
  // notes into a high chime. A star out of turn answers with a small glassy "not yet" over a dull knock.
  const WISH_BELLS = [7, 9, 11, 14];
  FOE_CUES['wishstar:ring'] = (data, pan) => {
    // The fourth bell of an unbroken chord is the wish's own strum (wishstar:wish, the same tick): one C6, not two.
    if (num(data.pip) === 4 && num(data.rings) === 4) return;
    const n = WISH_BELLS[clamp(Math.round(num(data.pip, 1)) - 1, 0, 3)];
    foeRows([['bell', step(n), 0, .3, .06], ['chime', step(n + 4), .03, .25, .025]], pan);
  };
  FOE_CUES['wishstar:wish'] = [['bell', step(7), 0, .5, .05], ['bell', step(9), .04, .5, .05], ['bell', step(11), .08, .5, .05], ['bell', step(14), .12, .6, .05],
    ['glass', step(18), .22, .1, .04], ['glass', step(16), .3, .1, .035], ['glass', step(14), .38, .12, .03], ['chime', step(21), .46, .4, .03], ['crunch', 'burst', .22, .5]];
  FOE_CUES['wishstar:guard'] = [['glass', step(4), 0, .06, .04], ['wood', step(-2), .02, .06, .04], ['crunch', 'click', 0, .4]];

  // -----------------------------------------------------------------------------------------------------------------
  // The guardians' moves. A `bossAbility` event names its move and act (start, spit, shut, toss, snap...); the cue is
  // BOSS_ACTS['kind:move:act'] or BOSS_ACTS['move:act'] (rows or (data, pan) as for the foes). A move's start without its
  // own cue gets the guardian's warning instrument answering low, with a soft thock, so every move of every guardian
  // is heard. Each kit's cues live in its own block below.
  // -----------------------------------------------------------------------------------------------------------------
  const BOSS_ACTS = Object.create(null);
  function bossAct(data, pan) {
    const kind = String(data.kind || ''), move = String(data.move || ''), act = String(data.act || 'start');
    const cue = BOSS_ACTS[kind + ':' + move + ':' + act] || BOSS_ACTS[move + ':' + act];
    if (cue) { if (allowed('bossAct:' + act, 0.12)) typeof cue === 'function' ? cue(data, pan) : foeRows(cue, pan); return; }
    if (act !== 'start' || !allowed('bossAbility', 0.3)) return;
    const [style, , second] = BOSS_WARNINGS[kind] || BOSS_WARNINGS.sunny;
    note(step(second), 0, .16, .05, pan, style, 1); crunch('thock', 0, pan, .6);
  }

  // ── Old Sunny (Level 1, `sunny`) ──
  // A harp yawn that sighs down a step, a marimba "ptoo" as a portal spits, a wooden snap and a bright chime when one is
  // shot shut, three rubbed-glass notes drifting down for the snooze Z, a rising bell triplet when it pops, and two
  // slow falling water drops when it lands and the aim guide nods off.
  BOSS_ACTS['sunny:yawn:start'] = [['harp', step(4), 0, .14, .05], ['harp', step(2), .12, .2, .045], ['crunch', 'click', .12, .4]];
  BOSS_ACTS['sunny:snooze:start'] = [['glass', step(9), 0, .12, .04], ['glass', step(7), .1, .12, .04], ['glass', step(4), .2, .2, .035]];
  BOSS_ACTS['sunny:yawn:spit'] = [['marimba', step(4), 0, .1, .06], ['marimba', step(2), .08, .12, .05], ['crunch', 'pop', .08, .6]];
  BOSS_ACTS['sunny:yawn:shut'] = [['wood', step(4), 0, .07, .06], ['crunch', 'click', 0, .6], ['chime', step(11), .06, .3, .045]];
  BOSS_ACTS['sunny:snooze:zpop'] = [['bell', step(7), 0, .14, .06], ['bell', step(9), .08, .16, .055], ['bell', step(11), .16, .3, .05], ['crunch', 'pop', 0, .6]];
  BOSS_ACTS['sunny:snooze:nap'] = [['drop', step(2), 0, .3, .05], ['drop', step(0), .25, .35, .045]];

  // ── Rootknot (Level 2, `root`) ──
  // All wood, low and creaky. A toss is a hollow pop out of the hole and a rising knock (the rolypoly lands with its own
  // thump); the carousel winds up like a ratchet and creaks softly every quarter turn; letting go is a quick marimba run
  // outward, snapping it a crack and a bright chime; the snare cracks up out of the soil with a plucked twang and sighs
  // as it withers.
  BOSS_ACTS['toss:toss'] = BOSS_ACTS['toss2:toss'] = [['wood', step(0), 0, .08, .06], ['crunch', 'thock', 0, .7], ['wood', step(4), .12, .1, .05]];
  // With no clump to take, his own three seedlings pop up out of the soil: three soft rising plucks over a muffled thock.
  BOSS_ACTS['root:carousel:sprout'] = [['crunch', 'thock', 0, .45], ['marimba', step(0), 0, .06, .04], ['marimba', step(2), .06, .06, .04], ['marimba', step(4), .12, .1, .045]];
  BOSS_ACTS['root:carousel:start'] = [['wood', step(0), 0, .07, .05], ['wood', step(2), .1, .07, .05], ['wood', step(4), .2, .07, .05], ['wood', step(2), .3, .1, .045], ['crunch', 'thock', 0, .6]];
  // A soft two-knock creak, a step lower every other quarter turn so the turning sways rather than ticks.
  BOSS_ACTS['root:carousel:creak'] = (data, pan) => { const low = num(data.n, 1) % 2 ? -3 : -2; note(step(low), 0, .07, .028, pan, 'wood', 0); note(step(low + 1), .045, .08, .022, pan, 'wood', 0); };
  BOSS_ACTS['root:carousel:fling'] = [['marimba', step(2), 0, .08, .055], ['marimba', step(4), .05, .08, .055], ['marimba', step(6), .1, .14, .05], ['crunch', 'click', .1, .5]];
  BOSS_ACTS['root:carousel:snap'] = [['wood', step(5), 0, .06, .07], ['crunch', 'crack', 0, .8], ['chime', step(12), .07, .3, .04]];
  BOSS_ACTS['root:snare:start'] = [['wood', step(-3), 0, .1, .06], ['crunch', 'crack', 0, .7], ['harp', step(1), .08, .2, .045]];
  BOSS_ACTS['root:snare:wither'] = [['drop', step(1), 0, .14, .04]];

  // ── Mother Morel (Level 3, `puff`) ──
  // A marimba oom-pah-pah strikes up her waltz (a step higher and sly for the painted one); three water drops climb as
  // she winds up a fakeout and fall back as the caps land; a rising harp glissando as the paint dries into fibcaps;
  // and two deep plops as the ink clouds open. The waltz pop itself rings the shared critical bell and chime.
  BOSS_ACTS['puff:waltz:start'] = [['marimba', step(0), 0, .12, .055], ['marimba', step(4), .2, .08, .045], ['marimba', step(4), .3, .08, .045]];
  BOSS_ACTS['puff:fakeout:start'] = [['drop', step(0), 0, .1, .05], ['drop', step(2), .08, .1, .05], ['drop', step(4), .16, .1, .05]];
  BOSS_ACTS['puff:fibwaltz:start'] = [['marimba', step(2), 0, .12, .055], ['marimba', step(6), .2, .08, .045], ['marimba', step(6), .3, .08, .045]];
  BOSS_ACTS['puff:fakeout:land'] = [['drop', step(4), 0, .1, .05], ['drop', step(2), .1, .1, .045], ['drop', step(0), .2, .12, .045]];
  BOSS_ACTS['puff:fibwaltz:paint'] = [['harp', step(7), 0, .12, .05], ['harp', step(9), .06, .12, .05], ['harp', step(11), .12, .2, .045]];
  BOSS_ACTS['puff:ink:ink'] = [['drop', step(2), 0, .14, .05], ['drop', step(-1), .12, .16, .045]];

  // ── Crystal Heart (Level 4, `crystal`) ──
  // All glass. A fake shatters as a falling glass pop on a crack, with glitter chiming up over it; re-forming, it climbs
  // back. The mirrors ring in, tick-tock as they turn, ting when a seed banks off one, and a mirror shot rings a rising
  // arpeggio over the critical's own C-E. The hues call the wanted flower's own instrument (a fifth), then a lub-dub.
  const CRYSTAL_N = { gold: 0, coral: 2, lilac: 4, sky: 7, poppy: 9 };
  BOSS_ACTS['crystal:heart:fake'] = [['glass', step(9), 0, .08, .06], ['crunch', 'crack', 0, .6], ['glass', step(7), .05, .1, .05], ['glass', step(4), .12, .2, .04],
    ['chime', step(16), .02, .16, .03, 0], ['chime', step(18), .07, .18, .025, 0], ['chime', step(19), .13, .26, .02, 0], ['crunch', 'click', .07, .35]];
  BOSS_ACTS['crystal:heart:reform'] = [['glass', step(4), 0, .1, .04], ['glass', step(7), .06, .14, .04], ['chime', step(11), .13, .22, .025, 0]];
  BOSS_ACTS['crystal:mirrors:mirror'] = [['glass', step(11), 0, .12, .05], ['glass', step(14), .08, .25, .045], ['chime', step(16), .16, .3, .025, 0], ['crunch', 'click', 0, .4]];
  BOSS_ACTS['crystal:mirrors:turn'] = (data, pan) => { note(step(Number(data.n) % 2 ? 12 : 11), 0, .05, .03, pan, 'glass', 0); crunch('click', 0, pan, .25); };
  BOSS_ACTS['crystal:mirrors:bank'] = [['chime', step(14), 0, .14, .045], ['glass', step(18), .03, .16, .03], ['crunch', 'click', 0, .5]];
  BOSS_ACTS['crystal:mirrors:shot'] = [['glass', step(11), 0, .14, .05], ['crunch', 'crack', 0, .5], ['glass', step(14), .07, .16, .045], ['chime', step(16), .14, .3, .035], ['chime', step(18), .2, .35, .025]];
  BOSS_ACTS['crystal:hues:start'] = (data, pan) => {
    const hue = Array.isArray(data.targets) && data.targets.find(t => t && t.role === 'hue');
    const type = FLOWER_VOICES[data.type] ? data.type : hue && FLOWER_VOICES[hue.type] ? hue.type : 'gold', [style, level] = FLOWER_VOICES[type], n = CRYSTAL_N[type];
    note(step(n), 0, .2, .06 * level, pan, style, 1); note(step(n + 7), .1, .25, .05 * level, pan, style, 1);
    note(step(-7), .34, .12, .05, pan, 'thump', 0); note(step(-7), .48, .14, .04, pan, 'thump', 0);
  };

  // ── Lantern Lily (Level 5, `lotus`) ──
  // Water and moonlight. The moon gate rings up in rubbed glass to a chime (a seed through it, a Moon shot, climbs a
  // little arpeggio of chimes over the critical's own C-E; the moons wane on two soft falling glass notes). The pads
  // open with two drops, each jelly leaves with a drop and a glassy shimmer, and a pad shot shut snaps like Sunny's
  // portals. The worm crawls off on a rising marimba run; when its head is hit the lantern comes home on two soft bells,
  // and if it puffs away it drips down with a pop. The tide rises on three slow drops climbing C-D-E and recedes down
  // them again.
  BOSS_ACTS['lotus:reflect:start'] = [['glass', step(7), 0, .12, .045], ['glass', step(11), .08, .14, .045], ['chime', step(14), .16, .25, .04]];
  BOSS_ACTS['lotus:reflect:shot'] = [['glass', step(9), 0, .1, .045], ['chime', step(14), .06, .2, .04], ['chime', step(16), .12, .26, .03], ['chime', step(18), .2, .34, .025]];
  BOSS_ACTS['lotus:reflect:wane'] = [['glass', step(11), 0, .14, .03], ['glass', step(7), .1, .22, .025]];
  BOSS_ACTS['lotus:jellies:start'] = [['drop', step(2), 0, .1, .05], ['drop', step(5), .08, .12, .05]];
  BOSS_ACTS['lotus:jellies:release'] = [['drop', step(5), 0, .12, .05], ['glass', step(9), .08, .2, .04]];
  BOSS_ACTS['lotus:jellies:shut'] = BOSS_ACTS['sunny:yawn:shut'];
  BOSS_ACTS['lotus:worm:start'] = [['marimba', pent(5), 0, .08, .05], ['marimba', pent(6), .06, .08, .05], ['marimba', pent(7), .12, .08, .05], ['marimba', pent(8), .18, .12, .045]];
  BOSS_ACTS['lotus:worm:home'] = [['bell', step(4), 0, .22, .04], ['bell', step(7), .1, .3, .035]];
  BOSS_ACTS['lotus:worm:puffback'] = [['drop', step(4), 0, .14, .05], ['drop', step(0), .1, .2, .045], ['crunch', 'pop', .1, .5]];
  BOSS_ACTS['lotus:tide:rise'] = [['drop', step(0), 0, .2, .05], ['drop', step(2), .15, .2, .05], ['drop', step(4), .3, .3, .045]];
  BOSS_ACTS['lotus:tide:recede'] = [['drop', step(4), 0, .2, .045], ['drop', step(2), .15, .2, .045], ['drop', step(0), .3, .3, .04]];


  // ── Ammonite Queen (Level 6, `fossil`) ──
  // Pearls and stone. Her volley strings three glass notes up the C chord as she blows the pearls out; they land as
  // three woody ploks walking back down; a caught pearl rings a bell under a bright pentatonic run and a high chime.
  // Petrify sets with one timpani thunk under a creaking knock (its start and its stone land on one tick, so one cue
  // carries both), clacks softly when a seed banks off a slab, and a Fossil bank adds a stony clack ringing up into a
  // bell over the critical's own C-E; the slabs thaw on three notes climbing. Brooding coos two bells as she lays the
  // egg (the hatch itself is the keeper's own cue).
  BOSS_ACTS['fossil:pearls:start'] = [['glass', step(7), 0, .08, .045], ['glass', step(9), .1, .08, .045], ['glass', step(11), .2, .1, .045], ['crunch', 'click', 0, .3]];
  BOSS_ACTS['fossil:pearls:land'] = [['wood', step(4), 0, .06, .05], ['wood', step(2), .07, .06, .045], ['wood', step(0), .14, .08, .045], ['crunch', 'thock', 0, .6]];
  BOSS_ACTS['fossil:pearls:catch'] = [['bell', step(9), 0, .2, .07], ['glass', pent(10), .05, .1, .055], ['glass', pent(11), .1, .1, .055], ['glass', pent(12), .15, .1, .055], ['chime', step(16), .22, .35, .035]];
  BOSS_ACTS['fossil:petrify:start'] = [['timp', step(-7), 0, .25, .06], ['crunch', 'thock', 0, .9], ['wood', step(-3), .05, .08, .045], ['wood', step(-5), .12, .1, .04], ['crunch', 'crack', .12, .5]];
  BOSS_ACTS['fossil:petrify:clack'] = [['wood', step(5), 0, .05, .04, 0], ['crunch', 'click', 0, .4]];
  BOSS_ACTS['fossil:petrify:bank'] = [['wood', step(7), 0, .06, .05], ['crunch', 'crack', 0, .6], ['bell', step(11), .06, .2, .045], ['chime', step(14), .12, .3, .03]];
  BOSS_ACTS['fossil:petrify:thaw'] = [['wood', step(0), 0, .06, .035], ['marimba', step(4), .06, .08, .04], ['marimba', step(7), .12, .12, .04]];
  BOSS_ACTS['fossil:hatch:start'] = [['bell', step(4), 0, .2, .045], ['bell', step(2), .18, .25, .04]];

  // ── Ember Rose (Level 7, `ember`) ──
  // Flamenco in E Phrygian on the white keys, over the hollows' Am-G-F-G groove. Her dive swoops down a falling drop
  // with a puff of flame; the rings strike up an E-F-E flourish and a harp, and she bursts out of the far one on a
  // steel-pan ta-da. The stomp's tell is three castanet clicks (the third a step higher), then a timpani STOMP and a
  // marimba "O-le!". The barrage pops up three fuses, a caught cinder rings a bell, and a missed one lands as a coal.
  BOSS_ACTS['ember:ember:start'] = (data, pan) => { note(step(9), 0, .3, .05, pan, 'drop', 1, { from: 1.6, bend: .26 }); crunch('burst', 0, pan, .5); note(step(2), .24, .16, .045, pan, 'marimba', 1); };
  BOSS_ACTS['ember:rings:start'] = [['marimba', step(2), 0, .08, .05], ['marimba', step(3), .07, .08, .05], ['marimba', step(2), .14, .1, .05], ['crunch', 'burst', .02, .5], ['harp', step(6), .22, .22, .045]];
  BOSS_ACTS['ember:rings:land'] = [['pan', step(7), 0, .12, .055], ['pan', step(11), .06, .16, .05], ['crunch', 'pop', 0, .6]];
  // The clicks start on F5: the wood timbre's 5.4x partial on E5 would sit above the 3.6 kHz ceiling after its bend.
  BOSS_ACTS['ember:stomp:click'] = (data, pan) => { const hi = num(data.n, 1) >= 3 ? 2 : 0; note(step(10 + hi), 0, .035, .05, pan, 'wood', 1); note(step(11 + hi), .05, .03, .04, pan, 'wood', 1); crunch('click', 0, pan, .8); };
  BOSS_ACTS['ember:stomp:start'] = [['thump', step(-5), 0, .16, .07], ['crunch', 'thock', 0, 1], ['timp', step(-3), .03, .3, .05], ['crunch', 'crack', .03, .5], ['marimba', step(9), .22, .1, .05], ['marimba', step(11), .32, .18, .05]];
  BOSS_ACTS['ember:barrage:start'] = [['wood', step(4), 0, .05, .045], ['crunch', 'click', 0, .5], ['wood', step(5), .12, .05, .045], ['crunch', 'click', .12, .5], ['wood', step(7), .24, .06, .05], ['crunch', 'click', .24, .5], ['pan', step(11), .34, .2, .045]];
  BOSS_ACTS['ember:cinder:catch'] = [['bell', step(9), 0, .14, .055], ['crunch', 'click', 0, .4], ['chime', step(14), .05, .26, .04]];
  BOSS_ACTS['ember:cinder:coal'] = [['thump', step(-3), 0, .07, .04], ['crunch', 'crack', 0, .5], ['drop', step(2), .04, .14, .03, 0]];

  // ── Geode King (Level 8, `geode`) ──
  // The mine's own band: wood and thumps for his heaves, glass for gems in the air, a comic falling marimba for fool's
  // gold (and the clunk of a plate going back on), a bell "Nice catch!", a spring for a knocked-off burr, and for the
  // Magnet Heart a low C-G-C hum that swells under a climbing glass run, a zing for a Magnet shot and a sigh as it lets go.
  BOSS_ACTS['geode:pyrite:start'] = [['wood', step(0), 0, .08, .06], ['crunch', 'thock', 0, .8], ['glass', step(7), .1, .1, .04], ['glass', step(9), .18, .1, .04], ['glass', step(11), .26, .14, .04]];
  BOSS_ACTS['geode:pyrite:land'] = (data, pan) => {
    const n = clamp(num(data.n, 3), 1, 4), fools = clamp(num(data.fools, 0), 0, n);
    for (let k = 0; k < n - fools; k++) note(pent(7 + k), .05 * k, .08, .04, pan, 'glass', 0);
    for (let k = 0; k < fools; k++) note(step(1), .05 * (n - fools + k), .1, .04, pan, 'wood', 0);
  };
  BOSS_ACTS['geode:pyrite:fool'] = [['marimba', step(4), 0, .1, .055], ['crunch', 'crack', 0, .6], ['marimba', step(3), .1, .1, .05], ['marimba', step(1), .2, .2, .045],
    ['wood', step(-3), .3, .1, .05], ['crunch', 'thock', .3, .7]];
  BOSS_ACTS['geode:pyrite:crumble'] = [['crunch', 'crack', 0, .4], ['wood', step(2), 0, .05, .03, 0]];
  BOSS_ACTS['geode:pyrite:fade'] = [['drop', step(1), 0, .16, .03, 0]];
  BOSS_ACTS['geode:lob:start'] = (data, pan) => { note(step(-3), 0, .14, .06, pan, 'thump', 1); crunch('thock', 0, pan, .8); note(step(4), .1, .5, .03, pan, 'glass', 0, { from: .7, bend: .4 }); };
  BOSS_ACTS['geode:lob:catch'] = [['bell', step(9), 0, .14, .06], ['bell', step(11), .06, .14, .055], ['chime', step(16), .12, .4, .045], ['crunch', 'pop', 0, .6]];
  BOSS_ACTS['geode:lob:land'] = [['thump', step(-5), 0, .12, .06], ['crunch', 'thock', 0, .9], ['wood', step(-1), .06, .08, .04]];
  BOSS_ACTS['geode:lob:knock'] = (data, pan) => { note(step(7), 0, .2, .05, pan, 'drop', 1, { from: .7, bend: .12 }); crunch('click', 0, pan, .7); note(step(11), .1, .2, .04, pan, 'marimba', 1); };
  BOSS_ACTS['geode:magnet:start'] = (data, pan) => {
    note(step(-7), 0, .9, .05, pan, 'pad', 1, { swell: .25, chord: [step(-3), step(0)] }); crunch('thock', 0, pan, .7);
    [7, 9, 11, 14].forEach((n, k) => note(step(n), .1 + .1 * k, .12, .035, pan, 'glass', 0));
  };
  BOSS_ACTS['geode:magnet:pull'] = (data, pan) => {
    const n = clamp(Array.isArray(data.marks) ? data.marks.length : 1, 1, 4);
    for (let k = 0; k < n; k++) note(pent(12 - k), .07 * k, .1, .04, pan, 'glass', 0);
    note(step(-3), .07 * n, .1, .05, pan, 'wood', 1); crunch('thock', .07 * n, pan, .7);
  };
  BOSS_ACTS['geode:magnet:shot'] = (data, pan) => { note(step(11), 0, .18, .045, pan, 'glass', 1, { from: .7, bend: .1 }); note(step(16), .08, .3, .035, pan, 'chime', 1); };
  BOSS_ACTS['geode:magnet:end'] = [['drop', step(4), 0, .2, .04], ['drop', step(0), .14, .26, .035]];

  // ── Thornmother (Level 9, `briar`) ──
  // Harp and wood, a thorny love song. The reel winds up like a creaking ratchet climbing to a plucked harp; a snip is
  // a bright scissor click on two glass notes; she drinks in two soft drops and lets go with a falling knock; her own
  // rosebuds pop up as three rising plucks. Sweetheart Vines strike up a three-note harp waltz; a kiss makes her
  // Lovestruck with a low harp sigh under the pair's own kiss chord, then a high bell and chime above it, settling on a
  // harp (no pitch shared with the pair's cue, so the two never flam); a plain cut is a dry crack. The lasso cracks
  // like a whip and slithers up a marimba run; untied, a ribbon pulls (two harp notes falling) into a bell; arriving, it
  // wraps the side like Rootknot's snare, cracking up out of the soil, and sighs away as it withers.
  BOSS_ACTS['briar:reel:start'] = [['wood', step(1), 0, .07, .05], ['wood', step(3), .1, .07, .05], ['wood', step(5), .2, .07, .05], ['harp', step(8), .3, .2, .045], ['crunch', 'crack', 0, .5]];
  BOSS_ACTS['briar:reel:snip'] = [['crunch', 'click', 0, .8], ['glass', step(11), 0, .06, .05], ['glass', step(14), .05, .1, .045]];
  BOSS_ACTS['briar:reel:drink'] = [['drop', step(4), 0, .12, .045], ['drop', step(7), .1, .16, .04]];
  BOSS_ACTS['briar:reel:drop'] = [['wood', step(2), 0, .08, .045], ['wood', step(0), .08, .1, .04]];
  BOSS_ACTS['briar:reel:sprout'] = [['crunch', 'thock', 0, .45], ['harp', step(4), 0, .06, .04], ['harp', step(6), .06, .06, .04], ['harp', step(8), .12, .1, .045]];
  BOSS_ACTS['briar:sweet:start'] = [['harp', step(7), 0, .12, .05], ['harp', step(9), .14, .12, .05], ['harp', step(11), .28, .25, .05], ['chime', step(14), .28, .3, .03]];
  BOSS_ACTS['briar:sweet:kiss'] = [['crunch', 'burst', 0, .5], ['harp', step(0), 0, .3, .04], ['bell', step(16), .36, .22, .055], ['chime', step(18), .42, .4, .045], ['harp', step(14), .66, .36, .03]];
  BOSS_ACTS['briar:sweet:cut'] = [['wood', step(5), 0, .06, .05], ['crunch', 'crack', 0, .6]];
  BOSS_ACTS['briar:lasso:start'] = [['crunch', 'crack', 0, .8], ['wood', step(-3), 0, .1, .06], ['marimba', step(0), .1, .08, .045], ['marimba', step(2), .18, .08, .045], ['marimba', step(4), .26, .1, .045]];
  BOSS_ACTS['briar:lasso:untie'] = [['harp', step(11), 0, .1, .055], ['harp', step(9), .06, .1, .05], ['bell', step(14), .12, .3, .05], ['crunch', 'pop', 0, .6]];
  BOSS_ACTS['briar:lasso:wrap'] = [['wood', step(-3), 0, .1, .06], ['crunch', 'crack', 0, .7], ['harp', step(1), .08, .2, .045], ['wood', step(-2), .16, .1, .05]];
  BOSS_ACTS['briar:lasso:wither'] = [['drop', step(1), 0, .14, .04]];

  // ── The Starseed (Level 10, `core`) ──
  // Chimes and bells: a sky full of little stars. Her replays are the old guardians' own cues tinted star-gold and a
  // fifth higher (four scale steps up, so they stay in C major): Sunny's yawn, spit and snap-shut for her portal,
  // Morel's waltz, Crystal Heart's glass, Lantern Lily's tide for her swirl. A lent star nobody shot flies home on a
  // rising two-chime twinkle (one of her stars relights); one that is shot pops on a bell and a high chime. The
  // Constellation Dome wakes five rising bells; each star broken in turn rings the next note of C major's pentatonic
  // chord, and the fifth strums all five into a falling glass shooting star. Her fused tricks get their own voices:
  // a pearl's plink, a firework's fizz, whoosh and bang, a gem's catch run, a lasso's crack and creep, and Starfall's
  // glass whistles; a comet caught bursts into a marimba run, one that lands thuds into a low bell.
  const STAR_STEP = f => { const n = Math.round(12 * Math.log2(f / 261.6255653)), o = Math.floor(n / 12); return 7 * o + MAJOR.indexOf(n - 12 * o); };
  const starFifth = rows => rows.map(row => row[0] === 'crunch' ? row : [row[0], step(STAR_STEP(row[1]) + 4), ...row.slice(2)]);
  const STAR_HOME = [['chime', step(11), 0, .2, .035], ['chime', step(14), .12, .3, .03]];
  const STAR_CATCH = [['bell', step(14), 0, .2, .055], ['chime', step(18), .06, .3, .04], ['crunch', 'pop', 0, .5]];
  const DOME_BELLS = [7, 9, 11, 14, 16];
  BOSS_ACTS['core:satellites:start'] = [['chime', step(9), 0, .15, .04], ['chime', step(11), .1, .15, .04], ['chime', step(14), .2, .25, .035]];
  BOSS_ACTS['core:swirl:start'] = starFifth(BOSS_ACTS['lotus:tide:rise']);
  BOSS_ACTS['core:swirl:answer'] = starFifth(BOSS_ACTS['lotus:tide:recede']);
  BOSS_ACTS['core:portal:start'] = BOSS_ACTS['core:pearl:start'] = starFifth(BOSS_ACTS['sunny:yawn:start']);
  const PORTAL_SPIT = starFifth(BOSS_ACTS['sunny:yawn:spit']);
  BOSS_ACTS['core:portal:spit'] = (d, pan) => { if (!d.first) foeRows(PORTAL_SPIT, pan); }; // the at-once sprout is silent, as Sunny's is
  BOSS_ACTS['core:portal:answer'] = BOSS_ACTS['core:pearl:answer'] = starFifth(BOSS_ACTS['sunny:yawn:shut']);
  BOSS_ACTS['core:waltz:start'] = starFifth(BOSS_ACTS['puff:waltz:start']);
  BOSS_ACTS['core:glass:start'] = starFifth(BOSS_ACTS['crystal:heart:reform']);
  BOSS_ACTS['core:glass:answer'] = starFifth(BOSS_ACTS['crystal:mirrors:shot']);
  for (const move of ['swirl', 'portal', 'waltz', 'glass', 'pearl', 'rocket', 'gem', 'lasso']) BOSS_ACTS[`core:${move}:home`] = STAR_HOME;
  for (const move of ['waltz', 'rocket', 'gem', 'lasso']) BOSS_ACTS[`core:${move}:answer`] = STAR_CATCH;
  BOSS_ACTS['core:dome:start'] = DOME_BELLS.map((n, k) => ['bell', step(n), .08 * k, k === 4 ? .3 : .15, .05]);
  BOSS_ACTS['core:dome:ring'] = (data, pan) => {
    // The fifth ring of an unbroken dome is the Shooting star's own run of five bells (core:dome:shoot, the same tick).
    if (num(data.rings) === 5) return;
    const n = DOME_BELLS[clamp(Math.round(num(data.n, 1)) - 1, 0, 4)];
    foeRows([['bell', step(n), 0, .3, .06], ['chime', step(n + 4), .03, .25, .025]], pan);
  };
  BOSS_ACTS['core:dome:shoot'] = [...DOME_BELLS.map((n, k) => ['bell', step(n), .04 * k, .5, .05]), ['glass', step(21), .24, .1, .04], ['glass', step(18), .3, .1, .035],
    ['glass', step(16), .36, .12, .03], ['crunch', 'burst', .3, .6]];
  BOSS_ACTS['core:pearl:spit'] = [['drop', step(9), 0, .1, .05], ['bell', step(11), .06, .14, .04], ['crunch', 'click', .06, .4]];
  BOSS_ACTS['core:rocket:start'] = [['marimba', step(7), 0, .06, .045], ['marimba', step(8), .06, .06, .045], ['marimba', step(9), .12, .06, .045], ['crunch', 'click', 0, .4]];
  BOSS_ACTS['core:rocket:burst'] = [['wood', step(0), 0, .08, .06], ['crunch', 'burst', 0, .7], ['wood', step(-3), .08, .1, .05]];
  BOSS_ACTS['core:gem:start'] = [['glass', step(9), 0, .08, .045], ['glass', step(11), .1, .08, .045], ['glass', step(13), .2, .1, .045], ['crunch', 'click', 0, .4]];
  BOSS_ACTS['core:gem:land'] = [['wood', step(-2), 0, .1, .06], ['crunch', 'thock', 0, .8], ['glass', step(4), .06, .12, .035]];
  BOSS_ACTS['core:lasso:start'] = [['crunch', 'crack', 0, .7], ['harp', step(4), 0, .1, .05], ['marimba', step(4), .1, .08, .045], ['marimba', step(6), .18, .08, .045], ['marimba', step(8), .26, .1, .045]];
  BOSS_ACTS['core:lasso:arch'] = [['wood', step(1), 0, .1, .06], ['crunch', 'crack', 0, .7], ['harp', step(5), .08, .2, .045]];
  BOSS_ACTS['core:starfall:start'] = [['glass', step(16), .1, .12, .04], ['glass', step(14), .2, .2, .04], ['chime', step(21), 0, .3, .025]];
  BOSS_ACTS['core:starfall:streak'] = (data, pan) => { foeRows([['glass', step(18 - 2 * clamp(Math.round(num(data.n, 0)), 0, 2)), 0, .25, .035]], pan); };
  BOSS_ACTS['core:starfall:catch'] = [['bell', step(11), 0, .2, .06], ['chime', step(14), .05, .25, .045], ['marimba', pent(10), .1, .08, .05], ['marimba', pent(12), .16, .08, .05],
    ['marimba', pent(14), .22, .1, .05], ['crunch', 'crack', 0, .5]];
  BOSS_ACTS['core:starfall:land'] = [['wood', step(-1), 0, .1, .06], ['crunch', 'thock', 0, .8], ['bell', step(4), .06, .25, .035]];
  BOSS_ACTS['core:supernova:start'] = [['bell', step(0), 0, .4, .06], ['bell', step(4), .1, .4, .055], ['bell', step(7), .2, .5, .05], ['crunch', 'burst', 0, .8], ['chime', step(14), .3, .5, .04]];

  // How many scale steps a wave's chord sits above home. Rush climbs one step a wave from wave `first` to an octave,
  // then a step every five waves to RUSH_LIFT, so its endless run keeps climbing but never gets shrill. A level knows its last wave: waves 2 to finalWave - 1
  // are spread evenly over 0 to 7 steps, so every wave up to the last starts (and clears) higher than the one before;
  // each clear sits where the next wave will start.
  const LEVEL_LIFT = 7, RUSH_LIFT = 9;
  // The long-chain octave on the bloom note: from this chain length, at this share of the note's level.
  const OCTAVE_FROM = 25, OCTAVE_LEVEL = 0.35;
  function waveLift(data, first) {
    const wave = Number(data.wave) || 1, last = Math.floor(Number(data.finalWave));
    // Endless Rush: one step a wave up to an octave (wave 9), then one more step every five waves up to nine steps, so
    // a long run keeps rising without getting shrill.
    if (!(Number.isFinite(last) && last >= 2)) { const d = Math.max(0, wave - first); return d <= 7 ? d : Math.min(RUSH_LIFT, 7 + Math.floor((d - 7) / 5)); }
    // A clear (first = 1) rings one wave ahead of that wave's start, so it keeps its one-step lead and can reach a step
    // past the starts' top.
    const span = Math.max(1, last - 3), lead = 2 - first;
    return clamp(Math.round((wave - first) / span * LEVEL_LIFT), 0, LEVEL_LIFT + lead);
  }
  function play(type, data = {}) {
    if (!enabled || !context || asleep) return;
    if (!data || typeof data !== 'object') data = {};
    if (context.state !== 'running' || suspending) {
      // Keep the first gesture's sound through resume, not a backlog of old audio.
      if (waiting.length < 8) {
        const kept = { x: data.bud ? data.bud.x : data.x, bud: data.bud ? { x: data.bud.x, type: data.bud.type } : undefined };
        for (const key of ['combo', 'chain', 'kind', 'wave', 'finalWave', 'power', 'index', 'stars', 'boss', 'seedStep', 'type', 'mult', 'petal', 'notch', 'i', 'n', 'dur', 'finale', 'level', 'left', 'super', 'k', 'move', 'act', 'stage']) if (data[key] !== undefined) kept[key] = data[key];
        waiting.push({ type, data: kept, at: Date.now() });
      }
      return;
    }
    cueName = type;
    try { cue(type, data); } finally { cueName = ''; }
  }
  function cue(type, data) {
    const pan = panFor(data);
    if (type === 'bloom') {
      if (!allowed('bloom', 0.022)) return;
      const suppliedCombo = Number(data.combo);
      const combo = Number.isFinite(suppliedCombo) ? Math.max(1, Math.floor(suppliedCombo)) : 1;
      // With a seed step the note climbs the music's chord; without one it walks the garden chords by combo.
      const seedStep = data.seedStep === null || data.seedStep === undefined ? NaN : Math.floor(Number(data.seedStep));
      const pitch = (Number.isFinite(seedStep) && seedStep >= 0 ? ladderPitch(seedStep, combo) : step(gardenFor(combo)[(combo - 1) % 5]));
      // A long chain rings a little brighter; Super Bloom brighter still.
      const bright = Math.min(data.super ? 1.15 : 1, 0.8 + combo * 0.015 + (data.super ? 0.15 : 0));
      const flower = flowerOf(data), [style, level] = flower ? FLOWER_VOICES[flower] : ['bell', 1];
      const volume = (data.chain ? 0.1 : 0.15) * level, length = data.chain ? 0.3 : 0.42;
      note(pitch, 0, length, volume, pan, style, 1, { bright });
      // A colour link adds a bright glassy tick a fifth above its note, so a cascade sparkles as it climbs.
      if (data.linkStep > 0 && allowed('link', 0.04)) note(pitch * 1.5, 0, 0.12, 0.028, pan, 'chime', 0, { space: 'high' });
      // From 25 in a row a soft sine an octave up rides on each bloom note, at well under half its level. It shares the
      // bloom's own rate limit above and asks for no reserved room, so a fast chain never crowds out other cues.
      if (combo >= OCTAVE_FROM) note(pitch * 2, 0, length * .85, volume * OCTAVE_LEVEL, pan, 'pad', 0, { space: 'high' });
      crunch('pop', 0, pan, data.chain ? 0.55 : 1);
      // Layers that grow with the chain, each asking for no reserved room (priority 0), so they drop out first when
      // things get busy: from 3 in a row a sub "thoomp" an octave or more under the note, heavier as the chain grows;
      // from 5 a high shimmer (an FM bell, or a chime where the bell would ring too high) until the long-chain octave takes
      // over at 25; and from 4 the combo riser,
      // a short glassy glide whose target climbs the scale every two steps of the chain.
      if (combo >= 3) {
        let low = pitch; while (low >= 130.8) low /= 2; while (low < 65.4) low *= 2;
        if (allowed('bloomSub', 0.06)) note(low, 0, 0.16, 0.035 + Math.min(0.05, combo * 0.0025), 0, 'sub', 0);
      }
      if (combo >= 5 && combo < OCTAVE_FROM) {
        const high = pitch * 2, bell = high <= 1028;
        if (allowed('bloomShine', 0.07)) note(high, 0, 0.36, 0.022 + Math.min(0.02, combo * 0.001), pan * 0.6, bell ? 'fmbell' : 'chime', 0);
      }
      if (combo >= 4 && allowed('riser', 0.09)) note(step(7 + Math.min(14, Math.floor(combo / 2))), 0, 0.24, 0.02 + Math.min(0.015, combo * 0.0006), 0, 'glass', 0, { from: 0.86, bend: 0.2 });
    } else if (type === 'bounce') {
      if (!allowed('bounce', 0.075)) return;
      // Soft knocks: a rock sounds deeper than a wall, and the leaf answers with a small tuned tok.
      if (data.kind === 'bumper') { note(hz(2), 0, 0.12, 0.07, pan, 'marimba', 0, { space: 'low' }); crunch('click', 0, pan); }
      else if (data.kind === 'rock') { note(hz(-15), 0, 0.12, 0.085, pan, 'wood', 0); crunch('thock', 0, pan, 1.2); }
      else { note(hz(-10), 0, 0.09, 0.06, pan, 'wood', 0); crunch('thock', 0, pan); }
    } else if (type === 'launch') {
      if (!allowed('launch', 0.065)) return;
      // A soft thump that dips into its pitch, then a quiet kalimba ping as the seed leaves.
      note(hz(-3), 0, 0.12, 0.09, pan, 'marimba', 1, { from: 1.12, bend: 0.03, space: 'low' }); note(hz(4), 0.025, 0.16, 0.055, pan, 'pluck');
      // A soft sub thump under the shot, so a phone's speaker feels it.
      note(hz(-24), 0, 0.12, 0.07, 0, 'sub', 0);
    } else if (type === 'rotate' || type === 'tap') {
      if (allowed('touch', 0.05)) note(hz(9), 0, 0.1, 0.075, pan, 'marimba', 0, { space: 'low' });
    } else if (type === 'crack') {
      if (allowed('crack', 0.045)) { note(hz(7), 0, 0.12, 0.065, pan, 'marimba'); crunch('crack', 0, pan); }
    } else if (type === 'won' && allowed('won', 0.6)) {
      // A rising kalimba arpeggio over a warm chord and a low marimba root; full stars add a high sparkle.
      // After a finale it waits half a second, so it lands after the sweep.
      const wait = data.finale ? 0.5 : 0;
      pad([0, 2, 4], wait, 0.95, 0.03);
      note(hz(-12), wait, 0.5, 0.07, 0, 'marimba', 2);
      phrase([0, 4, 7, 12, 16].map(hz), 0.075, 0.62, 0.11, 0, 'bell', wait);
      if (!(Number(data.stars) < 3)) note(hz(24), wait + 0.4, 0.5, 0.04, 0, 'chime', 2);
    } else if ((type === 'burst' || type === 'split') && allowed('split', 0.16)) phrase([7, 12, 16].map(hz), 0.038, 0.32, 0.085, pan);
    else if (type === 'wave' && allowed('wave', 0.4)) {
      // Each Rush wave starts one step higher up the C major scale (waveLift), so the run audibly climbs. A level
      // (finalWave given) climbs through all its waves instead, up to an octave and a fifth's worth of steps.
      const lift = waveLift(data, 2);
      phrase([0, 4, 5].map(n => step(n + lift)), 0.075, 0.4, 0.1);
      if (data.boss) note(step(lift - 7), 0, 0.6, 0.06, 0, 'marimba', 2);
    } else if (type === 'cleared') {
      // After a finale the sweep is the wave's music, so a cleared wave adds nothing.
      if (data.finale || !allowed('cleared', 0.5)) return;
      const lift = waveLift(data, 1);
      phrase([4, 7, 9, 11].map(n => step(n + lift)), 0.055, 0.5, 0.11);
      pad([0, 2, 4].map(n => n + lift), 0, 0.6, 0.022);
    }
    else if (type === 'plant' && allowed('plant', 0.35)) phrase([0, 4, 7, 12].map(hz), 0.14, 0.55, 0.1, pan);
    // A topiary trimmed in the Hedge Garden: two snips of the shears, then a bright harp run as the shape springs up.
    else if (type === 'hedge' && allowed('hedge', 0.6)) {
      crunch('click', 0, pan, .7); crunch('click', 0.13, pan, .7);
      phrase([0, 4, 7, 11, 14].map(hz), 0.065, 0.42, 0.09, pan, 'harp', 0.2);
    }
    else if (type === 'gate' && allowed('gate', 0.14)) {
      // A quiet rising fifth follows the seed through the paired apertures.
      note(hz(2), 0, 0.22, 0.075, pan * 0.5, 'bell', 1, { space: 'high' });
      note(hz(9), 0.072, 0.36, 0.06, pan * 0.5, 'bell', 1, { space: 'high' });
    }
    // Koi currents: two soft water drops when a seed slips into a lane.
    else if (type === 'current' && allowed('current', 0.18)) {
      note(hz(12), 0, 0.16, 0.06, pan * 0.5, 'drop');
      note(hz(19), 0.055, 0.2, 0.045, pan * 0.5, 'drop');
    }
    // Chain milestones: a quick rising celesta run through the chain's own chord, above the bloom notes.
    else if (type === 'shimmer' && allowed('shimmer', 0.3)) {
      const combo = Math.max(1, Math.floor(Number(data.combo) || 5));
      phrase(gardenFor(combo).slice(1).map(n => step(n + 7)), 0.045, 0.34, 0.045, pan * 0.5, 'chime');
    }
    // Meadow friends: a short, quiet voice for each one when tapped.
    else if (type === 'friend' && allowed('friend', 0.22)) {
      const voice = FRIENDS[data.kind];
      if (voice) voice.forEach(([frequency, delay, duration, style, options]) => note(frequency, delay, duration, FRIEND_LEVEL[style], pan * 0.5, style, 1, options));
    }
    // A life lost: a soft falling third that lands on home, never a buzzer.
    else if (type === 'life' && allowed('life', 0.15)) { note(hz(4), 0, 0.3, 0.09, pan * 0.5, 'bell', 2); note(hz(0), 0.12, 0.46, 0.08, pan * 0.5, 'bell', 2); }
    // Level pieces: a puffcap pops with a soft low drop and a sparkle, an acorn cup clinks, the boss blooms
    // with a full rising chord, and reinforcements land with two small plops.
    else if (type === 'puff' && allowed('puff', 0.12)) { note(hz(-5), 0, 0.2, 0.08, pan, 'drop'); note(hz(14), 0.06, 0.26, 0.04, pan, 'chime'); note(hz(21), 0.12, 0.22, 0.028, pan, 'chime'); }
    else if (type === 'foe') foeCue(String(data.kind || ''), data, pan);
    else if (type === 'shield' && allowed('shield', 0.09)) { note(hz(16), 0, 0.08, 0.07, pan, 'marimba', 0); note(hz(11), 0.035, 0.1, 0.058, pan, 'marimba', 0); }
    else if (type === 'bossAbility') bossAct(data, pan);
    // Phase Bloom: the guardian's own two notes answered a fifth higher over a soft chord, and a sparkle as it settles.
    else if (type === 'bossStage' && allowed('bossStage', 0.8)) {
      const [style, first, second] = BOSS_WARNINGS[data.kind] || BOSS_WARNINGS.sunny;
      duck();
      note(step(first + 7), 0, .22, .06, pan, style, 2); note(step(second + 7), .1, .26, .055, pan, style, 2);
      pad([0, 2, 4], 0, .7, .03); note(step(first + 14), .22, .34, .03, pan, 'chime', 1);
    }
    else if (type === 'bossWarning' && allowed('bossWarning', 0.35)) {
      const [style, first, second] = BOSS_WARNINGS[data.kind] || BOSS_WARNINGS.sunny;
      duck(); // Briefly make room in the music so a quiet warning still reads during an active boss fight.
      // Reserved result-priority room lets the warning begin during a busy bloom chain. The quiet click
      // also gives its onset definition without a siren, sustained alarm or new audio dependency.
      note(step(first), 0, 0.19, 0.085, pan * .5, style, 2, { bright: .7, space: 'low' });
      note(step(second), 0.12, 0.27, 0.068, pan * .5, style, 2, { bright: .65, space: 'mid' });
      crunch('click', 0, pan, .45);
    }
    else if (type === 'bossGuard' && allowed('bossImpact', 0.09)) {
      note(step(-2), 0, 0.10, 0.062, pan, 'wood', 0, { bright: .65, space: 'low' });
      crunch('thock', 0, pan, .55);
    }
    else if (type === 'bossCritical' && !(data.via === 'whizz' && context.currentTime - (recent['foe:whizzbang:bang'] ?? -1) < 0.08) && allowed('bossCritical', 0.14)) { // the bang's bell chord is the whizz-bang crit's sound
      note(step(7), 0, 0.18, 0.078, pan * .7, 'bell', 1, { bright: .8 });
      note(step(9), 0.045, 0.25, 0.052, pan * .7, 'chime', 1, { bright: .8 });
    }
    else if (type === 'bossBurn' && allowed('bossImpact', 0.09)) {
      // A soft pitched fall and a tiny seeded-noise fizz communicate a spent seed without punishment.
      note(step(-5), 0, 0.15, 0.057, pan, 'wood', 0, { from: 1.16, bend: .09, bright: .5, space: 'low' });
      crunch('burst', 0, pan, .35);
    }
    else if (type === 'boss' && allowed('boss', 0.8)) {
      duck();
      pad([0, 4, 9], 0, 0.95, 0.032);
      note(hz(-12), 0, 0.6, 0.08, 0, 'marimba', 2);
      phrase([7, 12, 16, 19, 24].map(hz), 0.06, 0.68, 0.1);
      note(hz(28), 0.3, 0.5, 0.032, 0, 'chime', 2);
    }
    else if (type === 'drop' && allowed('drop', 0.5)) { note(hz(21), 0, 0.1, 0.055, 0, 'drop'); note(hz(16), 0.08, 0.13, 0.05, 0, 'drop'); }
    else if (type === 'geode' && allowed('geode', 0.12)) { note(hz(19), 0, 0.14, 0.05, pan, 'chime'); note(hz(24), 0.05, 0.18, 0.04, pan, 'chime'); note(hz(28), 0.1, 0.24, 0.032, pan, 'chime'); }
    else if (type === 'regrow' && allowed('regrow', 0.3)) { note(hz(-3), 0, 0.14, 0.06, pan, 'marimba'); note(hz(-7), 0.08, 0.2, 0.05, pan, 'marimba'); }
    // Powerups: arming ticks up, a Sunburst opens with a bright fanfare, a bee hums past each flower,
    // a Lullaby plays a music-box fall over a soft chord, and a gift bubble chimes when it arrives and when it is caught.
    else if (type === 'arm' && allowed('touch', 0.05)) {
      if (data.power) { note(hz(12), 0, 0.09, 0.065, 0, 'marimba', 0); note(hz(19), 0.05, 0.2, 0.04, 0, 'chime'); }
      else note(hz(7), 0, 0.1, 0.075, 0, 'marimba', 0);
    }
    else if (type === 'power' && allowed('power', 0.3)) {
      if (data.power === 'lullaby') { pad([0, 2, 4], 0, 0.95, 0.022); phrase([16, 12, 7].map(hz), 0.16, 0.6, 0.07); }
      else if (data.power === 'dandelion') { note(hz(21), 0, 0.12, 0.05, 0, 'drop'); note(hz(24), 0.04, 0.12, 0.045, -0.4, 'drop'); note(hz(26), 0.08, 0.14, 0.045, 0.4, 'drop'); }
      else if (data.power === 'beeline') { note(hz(-5), 0, 0.08, 0.07, 0, 'marimba', 1, { from: 0.94 }); note(hz(-3), 0.06, 0.12, 0.06, 0, 'marimba', 1, { from: 0.94 }); }
      else { note(hz(7), 0, 0.12, 0.07, 0, 'marimba'); note(hz(12), 0.05, 0.2, 0.05, 0, 'bell'); }
    }
    else if (type === 'sunburst' && allowed('sunburst', 0.3)) {
      pad([0, 2, 4], 0, 0.8, 0.03);
      phrase([4, 7, 12, 16, 19].map(hz), 0.032, 0.6, 0.095, pan);
      note(hz(24), 0.18, 0.5, 0.035, pan * 0.5, 'chime', 2);
    }
    else if (type === 'bee' && allowed('bee', 0.07)) { note(hz(-5), 0, 0.06, 0.075, pan, 'marimba', 1, { from: 0.96 }); note(hz(-3), 0.04, 0.07, 0.068, pan, 'marimba', 1, { from: 0.96 }); }
    else if (type === 'giftAppear' && allowed('gift', 0.5)) { note(hz(19), 0, 0.12, 0.07, pan, 'drop'); note(hz(24), 0.1, 0.16, 0.065, pan, 'drop'); note(hz(28), 0.18, 0.3, 0.03, pan, 'chime'); }
    else if (type === 'gift' && allowed('gift', 0.2)) {
      // The bubble pops, then a bright little run lands on a warm chord.
      note(hz(7), 0, 0.12, 0.06, pan, 'drop', 2);
      phrase([12, 16, 19, 24].map(hz), 0.05, 0.46, 0.09, pan, 'bell');
      pad([0, 2, 4], 0.03, 0.6, 0.022);
    }
    else if (type === 'fever' && allowed('fever', 1.0)) {
      const combo = Math.max(1, Math.floor(Number(data.combo) || 12));
      phrase(gardenFor(combo).map(n => step(n + 7)), 0.035, 0.45, 0.07, 0, 'bell');
    }
    // A run lost: a gentle walk down to home over a soft chord. Kind, not punishing.
    else if (type === 'lost' && allowed('lost', 0.6)) {
      phrase([7, 4, 2].map(hz), 0.13, 0.4, 0.085);
      note(hz(0), 0.39, 0.6, 0.085, 0, 'bell', 2);
      pad([-7, -3, 2], 0.36, 0.7, 0.022);
    }
    // Result stars: a sweet rising chime per star, the third a touch fuller.
    else if (type === 'star' && allowed('star', 0.08)) {
      const index = Math.max(0, Math.min(2, Math.floor(Number(data.index)) || 0));
      note(hz([12, 16, 19][index]), 0, 0.42, 0.065 + index * 0.005, pan * 0.5, 'bell', 2);
      note(hz([24, 28, 31][index]), 0.012, 0.36, 0.022, pan * 0.5, 'chime', 2);
      if (index === 2) note(hz(24), 0.06, 0.42, 0.03, pan * 0.5, 'chime', 2);
    }
    // A seed grows back into the pod: a small marimba pip that climbs with the pod, and a tiny chime when it is full.
    else if (type === 'podSeed') {
      if (!allowed('podSeed', 0.08)) return;
      const slot = clamp(Math.floor(num(data.pod, 1)), 1, 4);
      note(step(slot + 3), 0, 0.09, 0.045, 0, 'marimba', 0, { space: 'low' });
      if (slot >= 4) note(step(11), 0.05, 0.22, 0.035, 0, 'chime', 0, { space: 'high' });
    }
    // An empty pod: a hollow wooden tok and a soft thock, low and short, never a buzzer.
    else if (type === 'dry') {
      if (!allowed('dry', 0.25)) return;
      note(hz(-17), 0, 0.1, 0.07, 0, 'wood', 1); crunch('thock', 0.01, 0, 0.8);
    }
    else bigMoment(type, data, pan);
  }
  // The newer cues: Super Bloom, tricks, the finale and its sweep, aim, danger, stage and result cues.
  function bigMoment(type, data, pan) {
    const flower = flowerOf(data), flowerStyle = flower ? FLOWER_VOICES[flower][0] : 'bell';
    // Super Bloom: a rising C-E-G-C over a warm chord, then a shimmer above it.
    if (type === 'superBloom' && allowed('superBloom', 0.8)) {
      duck();
      pad([0, 2, 4], 0, 1.0, 0.032);
      phrase([12, 16, 19, 24].map(hz), 0.065, 0.55, 0.1);
      [28, 31, 36].forEach((n, i) => note(hz(n), 0.27 + i * 0.06, 0.5, 0.028, (i - 1) * 0.3, 'chime', 2));
      // The fever kicks off with a deep hit, a clap and an FM bell sparkle on top.
      note(hz(-24), 0, 0.4, 0.09, 0, 'sub', 2); clap(0.26, 0, 1); note(hz(19), 0.26, 0.6, 0.035, 0.2, 'fmbell', 2);
    }
    // It ends on a soft falling fifth, home again.
    else if (type === 'superBloomEnd' && allowed('superBloomEnd', 0.5)) { note(hz(7), 0, 0.32, 0.07, 0, 'bell', 1); note(hz(0), 0.15, 0.55, 0.065, 0, 'bell', 1); }
    // Each petal of the sun is the next note up the C major scale, quiet, like counting.
    else if (type === 'sunPetal' && allowed('sunPetal', 0.03)) {
      const petal = clamp(Math.floor(num(data.petal)), 0, 7);
      note(step(7 + petal), 0, 0.32, 0.045, 0, 'bell', 1, { space: 'high' });
      if (petal === 7) note(step(14), 0.05, 0.4, 0.025, 0, 'chime', 1);
    }
    // The multiplier rising: a two-note lift that sits higher for each step.
    else if (type === 'mult' && allowed('mult', 0.1)) {
      const [low, high] = { 2: [4, 7], 3: [7, 9], 4: [9, 11], 5: [11, 14] }[clamp(Math.floor(num(data.mult, 2)), 2, 5)];
      note(step(low), 0, 0.12, 0.06, 0, 'marimba', 1); note(step(high), 0.06, 0.32, 0.075, 0, 'bell', 1);
    }
    // A long chain lets go on a soft chord, the one the music is on.
    else if (type === 'chainEnd' && allowed('chainEnd', 0.4)) {
      const current = musicChord() || chord([0]), root = place(current.degree, -1), level = 0.045 + Math.min(0.02, num(data.chain) / 200), up = 1;
      note(step(root) * up, 0, 0.9, 0.03, 0, 'pad', 1, { chord: [step(root + 2) * up, step(root + 4) * up], swell: 0.08 });
      [0, 2, 4].forEach((n, i) => note(step(root + 7 + n) * up, 0.04 + i * 0.045, 0.5, level, pan * 0.4, 'bell', 1));
    }
    else if (type === 'trick' && allowed('trick', 0.1)) trick(String(data.kind || 'trick'), pan);
    // The finale: an impact chord, a sub thump and a burst of noise. It cuts the roll and ducks the music.
    else if (type === 'finale' && allowed('finale', 0.5)) {
      cutRoll(); duck();
      pad([-7, -3, 0, 2], 0, 1.0, 0.045);
      note(hz(-24), 0, 0.55, 0.14, 0, 'thump', 2);
      note(hz(-12), 0, 0.6, 0.08, 0, 'marimba', 2);
      [0, 4, 7].forEach(n => note(hz(n + 12), 0, 0.85, 0.075, pan * 0.4, 'bell', 2));
      note(hz(24), 0.02, 0.9, 0.07, pan * 0.4, flowerStyle, 2);
      crunch('burst', 0, pan);
    }
    // The drumroll into the finale.
    else if (type === 'roll' && allowed('roll', 0.5)) startRoll(clamp(num(data.dur, 0.9), 0.3, 0.86));
    // A drumroll whose seed missed after all stops cleanly instead of trailing off into nothing.
    else if (type === 'rollCut') cutRoll();
    // The sweep: each flaring flower plays the next note of a rising pentatonic run, in its own instrument.
    else if (type === 'sweep' && allowed('sweep', 0.02)) {
      const n = Math.max(1, Math.floor(num(data.n, 1))), i = clamp(Math.floor(num(data.i)), 0, n - 1);
      note(pent(n > 1 ? Math.round(i * 9 / (n - 1)) : 0, 12), 0, 0.45, 0.07, pan, flowerStyle, 1);
    }
    // Aiming: a very quiet wooden tick per notch of the dial, pitched by the notch, and a click when it locks on.
    else if (type === 'aimTick' && allowed('aim', 0.035)) {
      const notch = Math.round(num(data.notch));
      note(step(7 + ((notch % 7) + 7) % 7), 0, 0.05, 0.022, 0, 'wood', 0);
    }
    else if (type === 'aimLock' && allowed('aimLock', 0.08)) { note(step(11), 0, 0.06, 0.05, 0, 'marimba', 1); note(step(14), 0.035, 0.09, 0.045, 0, 'marimba', 1); }
    // The last life near the line: a soft low double thump.
    else if (type === 'heartbeat' && allowed('heartbeat', 0.4)) { note(hz(-12), 0, 0.16, 0.1, 0, 'thump', 1); note(hz(-17), 0.17, 0.22, 0.075, 0, 'thump', 1); }
    // A level opens with a harp run up its own first chord; a boss with a low drum under a rising minor line.
    else if (type === 'intro' && allowed('intro', 0.6)) {
      // The board may open before the music frame has heard of the level: its key is set here first.
      if (LEVEL_GROOVES[Math.floor(num(data.level))]) hintKey(LEVEL_GROOVES[Math.floor(num(data.level))], 'A');
      const groove = GROOVES[LEVEL_GROOVES[Math.floor(num(data.level))]] || GROOVES.home, first = groove.sections.A.bars[0][0].chord;
      if (data.boss) {
        const minor = place(MINOR_OF[((first.degree % 7) + 7) % 7], -3);
        note(step(minor - 7), 0, 0.7, 0.12, 0, 'thump', 2);
        note(step(minor - 7), 0.02, 0.9, 0.06, 0, 'timp', 2);
        [0, 2, 4, 7].forEach((n, i) => note(step(minor + n), 0.12 + i * 0.085, 0.55, 0.075, 0, 'marimba', 2));
        pad([minor, minor + 2, minor + 4], 0.1, 0.95, 0.03);
      } else {
        const root = place(first.degree, -1), run = [0, 2, 4, 7, 9];
        run.forEach((n, i) => note(step(root + n), i * 0.06, 0.6, 0.075, (i - 2) * 0.12, 'harp', 2));
        pad(first.tones.slice(0, 3).map(n => place(n, 0)), 0, 0.95, 0.026, 0.2);
        note(step(root + 11), 0.32, 0.6, 0.05, 0, 'bell', 2);
      }
    }
    // The harvest: orbs land as rising glass plucks. Past the ninth (a big harvest) they twinkle on the top notes
    // instead of ringing one pitch over and over.
    else if (type === 'pluck' && allowed('pluck', 0.03)) {
      const i = Math.max(0, Math.floor(num(data.i))), k = i <= 8 ? i : 8 - [1, 0, 2, 0][(i - 9) % 4];
      note(pent(5 + k), 0, 0.24, 0.05, 0.25, 'glass', 1);
    }
    // New flowers plop into place.
    else if (type === 'plop' && allowed('plop', 0.035)) note(pent([0, 2, 4, 1, 3][Math.abs(Math.floor(num(data.i))) % 5]), 0, 0.14, 0.055, pan, 'drop', 1);
    // A boss lands: a low drum under a soft minor chord.
    else if (type === 'bossLand' && allowed('bossLand', 0.5)) {
      note(hz(-15), 0, 0.5, 0.13, pan * 0.5, 'thump', 2);
      note(hz(-3), 0.04, 0.5, 0.06, pan * 0.5, 'marimba', 2);
      pad([-2, 0, 2], 0.02, 0.9, 0.032);
      crunch('thock', 0, pan, 1.3);
    }
    // The result score counting up: small rising ticks, tick i of n climbing two octaves of pentatonic.
    else if (type === 'tally' && allowed('tally', 0.045)) {
      const n = clamp(Math.floor(num(data.n, 14)), 2, 14), i = clamp(Math.floor(num(data.i)), 0, n - 1);
      note(pent(3 + Math.round(i * 10 / (n - 1))), 0, 0.08, 0.04, 0, 'marimba', 1);
    }
    // A new best: a sparkle fanfare that cuts the end of the losing phrase short.
    else if (type === 'record' && allowed('record', 0.8)) {
      for (const voice of voices) if (voice.tag === 'lost') release(voice);
      pad([0, 2, 4], 0, 0.95, 0.034);
      note(hz(-12), 0, 0.5, 0.07, 0, 'marimba', 2);
      phrase([12, 16, 19, 24].map(hz), 0.07, 0.55, 0.1);
      note(hz(28), 0.28, 0.5, 0.034, -0.3, 'chime', 2); note(hz(31), 0.34, 0.5, 0.03, 0.3, 'chime', 2);
    }
    // A new best mid-run: two soft bells and a glint, quieter than a bloom and with no pad, so play carries on
    // over it. The fanfare above still waits for the result.
    else if (type === 'newBest' && allowed('newBest', 1)) {
      note(hz(19), 0, 0.3, 0.036, -0.2, 'bell', 1, { space: 'high' });
      note(hz(24), 0.09, 0.42, 0.04, 0.2, 'bell', 1, { space: 'high' });
      note(hz(28), 0.17, 0.36, 0.02, 0, 'chime', 1);
    }
    // A new Guardian Hall ribbon: a wooden snap as it pins on, then a rising bell trio in C major that starts a step
    // higher for silver and two for gold, topped with a chime.
    else if (type === 'ribbon' && allowed('ribbon', 0.6)) {
      const trio = data.tier === 'gold' ? [16, 19, 24, 28] : data.tier === 'silver' ? [14, 17, 21, 26] : [12, 16, 19, 24];
      note(hz(7), 0, 0.09, 0.05, 0, 'wood', 1);
      phrase(trio.slice(0, 3).map(hz), 0.08, 0.5, 0.06);
      note(hz(trio[3]), 0.26, 0.6, 0.03, 0, 'chime', 2);
    }
    // A level badge won: a soft pop as it lands, then a bright two-bell chime that climbs once more for each badge
    // after the first (n badges on one card), topped with a glint.
    else if (type === 'badge' && allowed('badge', 0.6)) {
      const n = clamp(Math.floor(num(data.n, 1)), 1, 3);
      note(hz(12), 0, 0.1, 0.06, 0, 'drop', 1);
      const pairs = [[19, 24], [21, 26], [24, 28]];
      for (let i = 0; i < n; i++) { note(hz(pairs[i][0]), 0.07 + i * 0.16, 0.36, 0.045, -0.15, 'bell', 1); note(hz(pairs[i][1]), 0.13 + i * 0.16, 0.44, 0.04, 0.15, 'bell', 1); }
      note(hz(31), 0.2 + (n - 1) * 0.16, 0.42, 0.024, 0, 'chime', 2);
    }
    // A Bloom Rank reached: a soft sub and clap under it, a quick pluck run up a C major arpeggio, then two FM bells
    // and a chime on top that ring out. The run starts a chord tone higher every five ranks, so later ranks feel bigger.
    else if (type === 'rankUp' && allowed('rankUp', 0.8)) {
      const runs = [[12, 16, 19, 24], [14, 17, 21, 26], [16, 19, 24, 28], [19, 24, 28, 31]];
      const run = runs[clamp(Math.floor((num(data.rank, 2) - 1) / 5), 0, runs.length - 1)];
      note(hz(-12), 0, 0.42, 0.07, 0, 'sub', 2); clap(0, 0, 0.6);
      phrase(run.map(hz), 0.055, 0.32, 0.075);
      note(hz(run[2] + 12), 0.24, 0.7, 0.04, -0.25, 'fmbell', 2); note(hz(run[3] + 12), 0.3, 0.75, 0.036, 0.25, 'fmbell', 2);
      note(hz(36), 0.38, 0.6, 0.024, 0, 'chime', 2);
    }
    // Split is charged: a bright little rise.
    else if (type === 'splitReady' && allowed('splitReady', 0.5)) { note(hz(19), 0, 0.2, 0.05, 0, 'glass', 1); note(hz(26), 0.07, 0.32, 0.045, 0, 'glass', 1); }
    // Lullaby counting down its last seconds on a music box (E, D, C), then the flowers wake.
    else if (type === 'lullabyTick' && allowed('lullabyTick', 0.3)) note(step(6 + clamp(Math.round(num(data.left, 1)), 1, 3)), 0, 0.36, 0.045, 0, 'bell', 1, { space: 'high' });
    else if (type === 'lullabyWake' && allowed('lullabyWake', 0.5)) {
      note(hz(12), 0, 0.14, 0.06, 0, 'drop', 1); note(hz(16), 0.06, 0.14, 0.055, 0, 'drop', 1);
      note(hz(24), 0.12, 0.42, 0.05, 0, 'bell', 1); note(hz(31), 0.17, 0.32, 0.022, 0, 'chime', 1);
    }
    // A briar about to grow back: two dry knocks that climb as its time runs out.
    else if (type === 'briarTick' && allowed('briarTick', 0.2)) {
      const k = clamp(4 - Math.round(num(data.left, 2) * 2), 0, 3);
      note(step(5 + k), 0, 0.07, 0.06, pan, 'wood', 1); note(step(12 + k), 0.03, 0.09, 0.03, pan, 'marimba', 1);
    }
  }
  // Trick shots, each with its own small flourish.
  function trick(kind, pan) {
    if (kind === 'slam') {
      pad([0, 2, 4], 0, 0.95, 0.034); note(hz(-12), 0, 0.55, 0.07, 0, 'marimba', 2);
      [7, 12, 16, 19].forEach((n, i) => note(hz(n), i * 0.065, 0.3, 0.09, pan * 0.5, 'bell', 2));
      note(hz(24), 0.29, 0.62, 0.11, pan * 0.5, 'bell', 2);
    } else if (kind === 'hat') [16, 19, 24].forEach((n, i) => note(hz(n), i * 0.08, 0.4, 0.085, pan * 0.5, 'bell', 2));
    else if (kind === 'close') { note(hz(21), 0, 0.42, 0.05, pan * 0.5, 'chime', 2); note(hz(28), 0.05, 0.48, 0.04, pan * 0.5, 'chime', 2); note(hz(26), 0.1, 0.3, 0.035, pan * 0.5, 'glass', 2); }
    else if (kind === 'tunnel') {
      note(step(4), 0, 0.6, 0.032, 0, 'pad', 2, { chord: [step(7), step(9)], swell: 0.26 });
      note(hz(19), 0.24, 0.45, 0.08, pan * 0.5, 'bell', 2);
    } else if (kind === 'rebound') { note(hz(-5), 0, 0.1, 0.075, pan, 'wood', 2); note(hz(16), 0.04, 0.38, 0.08, pan * 0.5, 'bell', 2); }
    else if (kind === 'bank') { note(hz(7), 0, 0.22, 0.08, pan, 'marimba', 2); note(hz(14), 0.07, 0.3, 0.08, pan, 'marimba', 2); }
    else { note(hz(12), 0, 0.3, 0.08, pan * 0.5, 'bell', 2); note(hz(19), 0.07, 0.42, 0.08, pan * 0.5, 'bell', 2); }
  }

  // ---------------------------------------------------------------------------------------------
  // The soundtrack. Each groove has three sections: A, B (from wave 5) and a boss variant for the guardian, plus a
  // fever groove for Super Bloom. A section is 32 beats: a four-bar chord loop heard twice under an eight-bar melody
  // (two phrases that answer each other). Its loops are rendered once in code by an OfflineAudioContext on the audio
  // thread (the graph laid out a couple of milliseconds at a time between frames), at 12 to 32 kHz and partly in
  // stereo (see STEMS), and kept in a 12 MB least-recently-used cache. The bed renders first, then the layers in use; the next section renders lazily,
  // a few waves ahead, and the music stays on the section it has until the next one is ready. Every loop's length is
  // a whole number of beats, and every beat a whole number of samples, so loops of 8, 16 and 32 beats stay locked
  // together however late each one arrives. The live mix only moves gains (on the next beat) and two filters.
  // Without OfflineAudioContext the music is silently off.
  const MUSIC_BUS = 0.2, MUSIC_CACHE = 12 * 1024 * 1024, MUSIC_TAIL = 2, CYCLE = 32, HARMONY = 16;
  const DUCK = Math.pow(10, -4 / 20), MENU_LEVEL = Math.pow(10, -6 / 20), PAUSE_LEVEL = 0.4, PAUSE_CUTOFF = 900, OPEN_CUTOFF = 9000, MUFFLE_FROM = 4200;
  const LAYERS = ['bed', 'pulse', 'kit', 'lead', 'fever', 'danger'];
  // Each layer's loop: its length in beats and how it is rendered. The kit is shared by A and B (the boss has its
  // own), and the fever groove and the danger drums are shared by every section in the same key.
  // Rates follow what each loop holds: the warm bed (under a 1.5 kHz lowpass) and the danger drums need no more than
  // 12 kHz, the pulse 16 kHz; the lead and the kit, which carry the brightest overtones and the brush air, render at
  // 32 kHz. The bed's pads and the fever groove's stabs and sparkle are rendered in stereo, spread left and right.
  const STEMS = {
    bed: { beats: 16, rate: 12000, channels: 2 },
    pulse: { beats: 16, rate: 16000, channels: 1 },
    kit: { beats: 16, rate: 32000, channels: 1 },
    lead: { beats: 32, rate: 32000, channels: 1 },
    fever: { beats: 16, rate: 24000, channels: 2 },
    danger: { beats: 8, rate: 12000, channels: 1 }
  };
  // Beats are rounded to whole quarter-milliseconds, so every loop rate used (12, 16, 24, 32, 48 kHz) has whole-sample beats.
  const BEAT_GRID = 4000;
  // Live level and stereo place for each layer once it is on.
  const MIX = { bed: 0.85, pulse: 0.8, kit: 0.75, lead: 0.72, fever: 0.8, danger: 0.8 };
  const PLACE = { bed: 0, pulse: -0.2, kit: 0.08, lead: 0.18, fever: 0, danger: 0 };
  // Heat and threat rise at once and fall away slowly, so layers leave one by one after a chain instead of all at once.
  const HEAT_FALL = 0.35, THREAT_FALL = 0.5;
  // A layer that is no longer wanted stays two more beats, so a chain that flickers around a threshold never makes
  // the band stutter in and out. Fever (Super Bloom) changes at once.
  const RELEASE_BEATS = 2;
  // B arrives from this wave; it renders from two waves before.
  const B_WAVE = 5, B_AHEAD = 2;
  // Kit lanes per style, sixteen steps a bar: K a felt kick, S a brush swish, C a soft clap, h a brush tap, W a wood knock.
  // The last bar ends on a fill of toms walking down the level's own home chord. Kicks, knocks and toms are tuned to
  // the level's home note, so the kit never fights the key.
  const KITS = {
    lilt: { K: 'x.......x.......', S: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', W: '..............x.' },
    skip: { K: 'x.....x...x.....', C: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', W: '...x.......x....' },
    bounce: { K: 'x..x....x.x.....', S: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', W: '......x.......x.' },
    woody: { K: 'x.......x.x.....', S: '....x.......x...', h: 'x...x...x...x...', W: '..x...x..x...x..' },
    glint: { K: 'x.......x..x....', S: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', W: '..x.......x.....' },
    drive: { K: 'x...x...x...x...', C: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', W: '..x...x...x...x.', T: '......x.......x.' },
    boss: { K: 'x...x...x...x.x.', C: '....x.......x...', S: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', W: '..x...x...x...x.', fill: true }
  };
  // Pulse styles. Chord tones: one chord-tone index per slot (null rests), `per` slots a beat.
  // Bass: [beat, tone (0 root, 1 third, 2 fifth, 3 octave), beats long, velocity] per bar.
  const PULSES = {
    lilt: { per: 2, slots: [0, 2, 1, 2, 3, 2, 1, 2] },
    skip: { per: 2, slots: [0, 2, 3, 2, 1, 2, 3, 4] },
    bounce: { per: 2, slots: [0, null, 2, 3, null, 2, 1, null] },
    glint: { per: 4, slots: [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1] },
    ripple: { per: 4, slots: [0, 2, 4, null, 3, 2, null, 1, 0, 2, 4, null, 3, 4, 2, null] },
    arp: { per: 4, slots: [0, 1, 2, 3, 1, 2, 3, 4, 2, 3, 4, 5, 3, 4, 2, 1] },
    chop: { per: 2, slots: [null, 2, null, 3, null, 2, 1, 3] },
    walk: { bass: [[0, 0, 0.9, 1], [1, 2, 0.45, 0.7], [1.5, 0, 0.45, 0.6], [2, 3, 0.9, 0.9], [3, 2, 0.45, 0.7], [3.5, 1, 0.45, 0.6]] },
    float: { bass: [[0, 0, 1.4, 1], [1.5, 2, 0.9, 0.7], [2.5, 3, 1.3, 0.8]] },
    stride: { bass: [[0, 0, 0.9, 1], [1.5, 2, 0.4, 0.7], [2, 3, 0.9, 0.8], [3, 2, 0.4, 0.7], [3.5, 1, 0.4, 0.6]] },
    eights: { bass: [[0, 0, 0.4, 1], [0.5, 0, 0.3, 0.6], [1, 3, 0.4, 0.8], [1.5, 0, 0.3, 0.6], [2, 0, 0.4, 0.9], [2.5, 0, 0.3, 0.6], [3, 2, 0.4, 0.8], [3.5, 3, 0.3, 0.7]] },
    march: { bass: [[0, 0, 0.35, 1], [0.5, 0, 0.3, 0.7], [1, 0, 0.35, 0.9], [1.5, 3, 0.3, 0.8], [2, 0, 0.35, 1], [2.5, 0, 0.3, 0.7], [3, 2, 0.35, 0.9], [3.5, 1, 0.3, 0.8]] }
  };
  // Danger toms over each bar on the level's home note: [beat, semitones above it, velocity], under a low drone on
  // the home note and its fifth (no third, so it sits under any chord of the key, major or minor).
  const TOMS = [[0, 0, 1], [0.75, 0, 0.5], [1.5, 7, 0.7], [2, 0, 0.85], [3, 12, 0.75], [3.5, 7, 0.6]];
  // Melodies: [beat, scale step (0 = C4 in the C-major writing), beats long, velocity]. Each sits on its groove's chords.
  const TUNES = {
    home: [[0, 9, 1.5, 1], [1.5, 8, 0.5, 0.7], [2, 7, 1, 0.85], [3, 4, 1, 0.75], [4, 5, 1.5, 0.95], [5.5, 7, 0.5, 0.7], [6, 9, 2, 0.85],
      [8, 10, 1, 0.95], [9, 9, 0.5, 0.75], [9.5, 7, 0.5, 0.7], [10, 5, 2, 0.85], [12, 6, 1, 0.9], [13, 8, 1, 0.8], [14, 4, 1.5, 0.85]],
    meadow: [[0, 4, 0.5, 0.8], [0.5, 7, 0.5, 0.8], [1, 9, 1, 1], [2, 8, 0.5, 0.75], [2.5, 7, 0.5, 0.75], [3, 8, 1, 0.85], [4, 8, 1, 0.95], [5, 6, 0.5, 0.7],
      [5.5, 4, 0.5, 0.7], [6, 8, 1.5, 0.85], [8, 7, 0.5, 0.8], [8.5, 9, 0.5, 0.8], [9, 12, 1, 1], [10, 11, 0.5, 0.75], [10.5, 9, 0.5, 0.75], [11, 7, 1, 0.85],
      [12, 5, 1, 0.9], [13, 7, 0.5, 0.75], [13.5, 10, 0.5, 0.8], [14, 9, 1.5, 0.9], [15.5, 8, 0.5, 0.7]],
    roots: [[0, 2, 1, 0.9], [1, 5, 0.5, 0.75], [1.5, 6, 0.5, 0.7], [2, 7, 1.5, 0.9], [3.5, 6, 0.5, 0.7], [4, 5, 1.5, 0.95], [5.5, 4, 0.5, 0.7], [6, 3, 1, 0.8],
      [7, 5, 1, 0.8], [8, 4, 1, 0.9], [9, 7, 1, 0.85], [10, 9, 1.5, 0.95], [11.5, 8, 0.5, 0.7], [12, 8, 1, 0.9], [13, 6, 1, 0.8], [14, 4, 2, 0.85]],
    grotto: [[0, 5, 0.5, 0.85], [1, 7, 0.5, 0.75], [1.5, 8, 0.5, 0.75], [2, 10, 1, 0.95], [3, 9, 0.5, 0.7], [3.5, 8, 0.5, 0.7], [4, 6, 1, 0.9], [5, 8, 0.5, 0.75],
      [6, 11, 1, 0.95], [7, 10, 0.5, 0.7], [7.5, 8, 0.5, 0.7], [8, 9, 1.5, 0.9], [9.5, 8, 0.5, 0.7], [10, 6, 1, 0.85], [11, 4, 1, 0.75],
      [12, 5, 0.5, 0.85], [12.5, 7, 0.5, 0.75], [13, 9, 1, 0.9], [14, 11, 0.5, 0.8], [14.5, 9, 0.5, 0.75], [15, 7, 1, 0.8]],
    fossil: [[0, 9, 2, 0.9], [2, 7, 1, 0.8], [3, 5, 1, 0.75], [4, 8, 1.5, 0.9], [5.5, 7, 0.5, 0.7], [6, 5, 2, 0.8], [8, 7, 1, 0.85], [9, 9, 1, 0.85],
      [10, 10, 1, 0.9], [11, 12, 1, 0.85], [12, 11, 1.5, 0.9], [13.5, 9, 0.5, 0.75], [14, 6, 2, 0.8]],
    crystal: [[0, 12, 0.5, 0.9], [0.5, 11, 0.5, 0.7], [1, 9, 0.5, 0.75], [1.5, 7, 0.5, 0.7], [2, 9, 1, 0.85], [3, 10, 0.5, 0.7], [3.5, 11, 0.5, 0.75],
      [4, 11, 1.5, 0.95], [5.5, 9, 0.5, 0.7], [6, 8, 1, 0.8], [7, 6, 1, 0.75], [8, 6, 0.5, 0.8], [8.5, 9, 0.5, 0.8], [9, 11, 1, 0.95], [10, 9, 0.5, 0.7],
      [10.5, 8, 0.5, 0.7], [11, 9, 1, 0.8], [12, 7, 1, 0.85], [13, 5, 0.5, 0.7], [13.5, 6, 0.5, 0.7], [14, 7, 0.5, 0.75], [14.5, 9, 0.5, 0.75], [15, 12, 1, 0.9]],
    geode: [[0, 11, 1, 0.9], [1, 6, 0.5, 0.7], [1.5, 8, 0.5, 0.75], [2, 9, 2, 0.9], [4, 12, 1, 0.95], [5, 7, 0.5, 0.7], [5.5, 10, 0.5, 0.75], [6, 9, 2, 0.85],
      [8, 8, 0.5, 0.8], [8.5, 11, 0.5, 0.8], [9, 13, 1, 0.95], [10, 12, 0.5, 0.75], [10.5, 11, 0.5, 0.75], [11, 8, 1, 0.8],
      [12, 9, 1.5, 0.9], [13.5, 7, 0.5, 0.7], [14, 5, 1, 0.8], [15, 6, 1, 0.75]],
    lake: [[0, 4, 0.5, 0.8], [0.5, 6, 0.5, 0.75], [1, 8, 0.5, 0.75], [1.5, 9, 1.5, 0.95], [3, 8, 1, 0.75], [4, 7, 0.5, 0.8], [4.5, 9, 0.5, 0.8], [5, 12, 1.5, 0.95],
      [6.5, 11, 0.5, 0.7], [7, 9, 1, 0.8], [8, 9, 0.5, 0.8], [8.5, 11, 0.5, 0.8], [9, 14, 1, 0.95], [10, 13, 0.5, 0.7], [10.5, 12, 0.5, 0.75], [11, 9, 1, 0.8],
      [12, 8, 1.5, 0.9], [13.5, 6, 0.5, 0.7], [14, 4, 1, 0.8], [15, 5, 0.5, 0.7], [15.5, 6, 0.5, 0.7]],
    ember: [[0, 5, 0.5, 0.85], [0.5, 7, 0.5, 0.75], [1, 9, 0.5, 0.8], [1.5, 12, 1, 1], [2.5, 11, 0.5, 0.75], [3, 9, 1, 0.85], [4, 8, 1, 0.9], [5, 11, 1, 0.95],
      [6, 10, 0.5, 0.75], [6.5, 9, 0.5, 0.75], [7, 8, 1, 0.8], [8, 7, 0.5, 0.85], [8.5, 10, 0.5, 0.8], [9, 12, 1.5, 1], [10.5, 11, 0.5, 0.75], [11, 10, 1, 0.85],
      [12, 8, 0.5, 0.85], [12.5, 9, 0.5, 0.8], [13, 11, 1, 0.95], [14, 6, 1, 0.8], [15, 8, 1, 0.8]],
    briar: [[0, 8, 0.5, 0.9], [1, 10, 0.5, 0.8], [1.5, 12, 0.5, 0.85], [2.5, 11, 0.5, 0.75], [3, 10, 0.5, 0.8], [3.5, 9, 0.5, 0.75], [4, 9, 1, 0.9], [5, 7, 0.5, 0.75],
      [5.5, 5, 0.5, 0.7], [6.5, 9, 0.5, 0.8], [7, 7, 1, 0.8], [8, 6, 0.5, 0.85], [8.5, 8, 0.5, 0.8], [9, 11, 1, 0.95], [10.5, 10, 0.5, 0.75], [11, 8, 1, 0.8],
      [12, 9, 0.5, 0.85], [12.5, 11, 0.5, 0.8], [13, 13, 1, 0.95], [14.5, 12, 0.5, 0.75], [15, 11, 1, 0.8]],
    core: [[0, 7, 0.5, 0.85], [0.5, 10, 0.5, 0.85], [1, 12, 1.5, 1], [2.5, 11, 0.5, 0.75], [3, 10, 1, 0.85], [4, 8, 0.5, 0.85], [4.5, 11, 0.5, 0.85], [5, 13, 1.5, 1],
      [6.5, 12, 0.5, 0.75], [7, 11, 1, 0.85], [8, 9, 0.5, 0.85], [8.5, 12, 0.5, 0.85], [9, 14, 1.5, 1], [10.5, 13, 0.5, 0.75], [11, 12, 1, 0.85],
      [12, 13, 1, 0.9], [13, 11, 1, 0.85], [14, 8, 1, 0.85], [15, 6, 1, 0.8]]
  };
  // Each level is its own place: its own key, mode, tempo and band. Music is written in the scale steps of C major and
  // then moved: `key` is how many semitones the section's scale sits above C major, and `home` the step its harmony
  // rests on, which makes the mode (0 major, 1 dorian, 2 phrygian, 3 lydian, 4 mixolydian, 5 minor). So the meadow is a
  // bright D major, the roots an earthy E minor, the grotto a drippy F-sharp dorian, the crystal caves a glassy B-flat
  // lydian of FM bells and glass, the lake a warm A-flat major, the fossil beds C minor, the ember hollows a driving
  // F mixolydian of plucks and toms, the geode mine a dark D-sharp phrygian, the briars A-flat dorian, and the core an
  // epic B-flat minor in pads and arps that lifts into B-flat major for its B section. Every level sits on its own scale.
  // A section: chords (four bars, one per bar or two for a bar that changes halfway), pulse [instrument, style],
  // lead [instrument, optional octave double], bed instrument, and the rhythm cells its generated phrases use.
  // A's melody begins with the level's own written tune; B's and the boss's are composed from their chords in code.
  const SOURCE = {
    home: { bpm: 104, swing: 0.1, kit: 'lilt',
      A: { key: 0, home: 0, chords: [[0, 6], [5, 6], [3, 6], [4]], pulse: ['marimba', 'lilt'], lead: ['bell'], cells: 'lilt' },
      B: { key: 0, home: 0, chords: [[3, 6], [4], [2, 6], [5, 6]], pulse: ['marimba', 'skip'], lead: ['pluck', 'glass'], cells: 'skip' },
      boss: { key: 0, home: 5, chords: [[5], [3], [4], [[2], [4]]], pulse: ['bass', 'march'], kit: 'boss', lead: ['pluck'], cells: 'drive' } },
    meadow: { bpm: 112, swing: 0.06, kit: 'skip',
      A: { key: 2, home: 0, chords: [[0], [4], [5, 6], [3, 6]], pulse: ['marimba', 'skip'], lead: ['bell', 'glass'], cells: 'skip' },
      B: { key: 2, home: 0, chords: [[3], [4], [2, 6], [5]], pulse: ['marimba', 'bounce'], lead: ['pluck', 'bell'], cells: 'lilt' },
      boss: { key: 2, home: 5, chords: [[5], [3], [0], [4]], pulse: ['bass', 'march'], kit: 'boss', lead: ['pluck', 'glass'], cells: 'drive' } },
    roots: { bpm: 104, swing: 0.08, kit: 'woody',
      A: { key: -5, home: 5, chords: [[5], [3], [0], [4]], pulse: ['bass', 'walk'], lead: ['harp'], cells: 'lilt' },
      B: { key: -5, home: 5, chords: [[1, 6], [4], [5], [[3], [4]]], pulse: ['marimba', 'lilt'], lead: ['pan'], cells: 'skip' },
      boss: { key: -5, home: 5, chords: [[5], [4], [3], [4]], pulse: ['bass', 'march'], kit: 'boss', lead: ['harp'], cells: 'drive' } },
    grotto: { bpm: 108, swing: 0.12, kit: 'bounce',
      A: { key: 4, home: 1, chords: [[1, 6], [4], [2, 6], [5, 6]], pulse: ['marimba', 'bounce'], lead: ['drop', 'glass'], cells: 'skip' },
      B: { key: 4, home: 1, chords: [[1, 6], [4, 5], [1, 6], [[3, 6], [4]]], pulse: ['marimba', 'ripple'], lead: ['fmbell'], cells: 'sparkle' },
      boss: { key: 4, home: 1, chords: [[1], [2], [3], [4]], pulse: ['bass', 'march'], kit: 'boss', lead: ['drop', 'glass'], cells: 'drive' } },
    crystal: { bpm: 110, swing: 0, kit: 'glint',
      A: { key: 5, home: 3, chords: [[3, 6], [4, 5], [2, 6], [5, 6]], pulse: ['glass', 'glint'], lead: ['fmbell', 'glass'], cells: 'sparkle' },
      B: { key: 5, home: 3, chords: [[3, 6], [4], [3, 6], [0, 6]], pulse: ['fmbell', 'ripple'], lead: ['glass', 'fmbell'], cells: 'float' },
      boss: { key: 5, home: 1, chords: [[1, 6], [3, 6], [4], [2, 6]], pulse: ['bass', 'march'], kit: 'boss', lead: ['fmbell'], cells: 'drive' } },
    lake: { bpm: 104, swing: 0.14, kit: 'lilt',
      A: { key: -4, home: 0, chords: [[0, 6], [3, 6], [5, 6], [4, 5]], pulse: ['bass', 'float'], lead: ['harp'], cells: 'float' },
      B: { key: -4, home: 0, chords: [[3, 6], [0], [1, 6], [4]], pulse: ['marimba', 'lilt'], lead: ['pan', 'glass'], cells: 'lilt' },
      boss: { key: -4, home: 5, chords: [[5, 6], [1, 6], [4], [0]], pulse: ['bass', 'march'], kit: 'boss', lead: ['harp'], cells: 'drive' } },
    fossil: { bpm: 106, swing: 0.08, kit: 'bounce',
      A: { key: 3, home: 5, chords: [[5, 6], [1, 6], [3, 6], [2, 6]], pulse: ['bass', 'stride'], lead: ['harp'], cells: 'float' },
      B: { key: 3, home: 5, chords: [[3, 6], [4], [5], [[2], [4]]], pulse: ['marimba', 'skip'], lead: ['bell'], cells: 'skip' },
      boss: { key: 3, home: 5, chords: [[5], [2], [3], [4]], pulse: ['bass', 'march'], kit: 'boss', lead: ['harp'], cells: 'drive' } },
    ember: { bpm: 124, swing: 0.04, kit: 'drive',
      A: { key: -2, home: 4, chords: [[5], [4], [3, 6], [4]], pulse: ['bass', 'eights'], lead: ['pluck'], cells: 'drive' },
      B: { key: -2, home: 4, chords: [[4], [3], [0], [4]], pulse: ['pluck', 'chop'], lead: ['pluck', 'bell'], cells: 'skip' },
      boss: { key: -2, home: 5, chords: [[5], [3], [4], [4]], pulse: ['sub', 'march'], kit: 'boss', lead: ['pluck'], cells: 'drive' } },
    geode: { bpm: 116, swing: 0, kit: 'glint',
      A: { key: -1, home: 2, chords: [[2, 6], [3, 6], [4], [5]], pulse: ['marimba', 'ripple'], lead: ['fmbell'], cells: 'sparkle' },
      B: { key: -1, home: 2, chords: [[2], [3], [2], [[1], [3]]], pulse: ['bass', 'eights'], lead: ['pluck', 'glass'], cells: 'drive' },
      boss: { key: -1, home: 2, chords: [[2], [3], [4], [3]], pulse: ['sub', 'march'], kit: 'boss', lead: ['fmbell'], cells: 'drive' } },
    briar: { bpm: 120, swing: 0.04, kit: 'drive',
      A: { key: -6, home: 1, chords: [[1], [5], [4], [2, 6]], pulse: ['bass', 'eights'], lead: ['harp'], cells: 'skip' },
      B: { key: -6, home: 1, chords: [[1, 6], [4], [1, 6], [0]], pulse: ['marimba', 'skip'], lead: ['pluck'], cells: 'drive' },
      boss: { key: -6, home: 1, chords: [[1], [3], [0], [4]], pulse: ['sub', 'march'], kit: 'boss', lead: ['harp', 'glass'], cells: 'drive' } },
    core: { bpm: 128, swing: 0, kit: 'drive',
      A: { key: 1, home: 5, chords: [[3], [4], [5], [[2], [4]]], pulse: ['pluck', 'arp'], lead: ['bell', 'glass'], bed: 'sawpad', cells: 'drive' },
      B: { key: -2, home: 0, chords: [[0], [4], [5], [3]], pulse: ['pluck', 'arp'], lead: ['bell', 'glass'], bed: 'sawpad', cells: 'float' },
      boss: { key: 1, home: 5, chords: [[5], [3], [0], [4]], pulse: ['sub', 'march'], kit: 'boss', lead: ['pluck', 'glass'], bed: 'sawpad', cells: 'drive' } }
  };
  // The fever groove's chords for each home step (Super Bloom's own four bars): a bright pop walk in major, the
  // signature move of each mode elsewhere.
  const FEVER_WALK = { 0: [[0], [4], [5], [3]], 1: [[1], [4], [1], [[3], [4]]], 2: [[2], [3], [2], [[1], [3]]], 3: [[3], [4], [3], [0]], 4: [[4], [3], [0], [4]], 5: [[5], [3], [0], [4]] };
  // Rhythm cells for composed phrases, [beat in the bar, beats long]: the motif, its answer, a variant, and the half
  // cadence that closes the first four bars. Bar eight always lands on the home note for two beats.
  const CELLS = {
    lilt: [[[0, 1.5], [1.5, 0.5], [2, 1], [3, 1]], [[0, 1], [1, 0.5], [1.5, 0.5], [2, 2]], [[0, 0.5], [0.5, 0.5], [1, 1], [2, 1.5], [3.5, 0.5]], [[0, 1], [1, 1], [2, 2]]],
    skip: [[[0, 0.75], [0.75, 0.25], [1, 0.5], [1.5, 0.5], [2, 1], [3, 1]], [[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 1.5], [3.5, 0.5]], [[0, 1], [1, 0.75], [1.75, 0.25], [2, 1], [3, 1]], [[0, 0.5], [0.5, 0.5], [1, 1], [2, 2]]],
    drive: [[[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 1]], [[0, 1], [1, 0.5], [1.5, 0.5], [2, 0.5], [2.5, 1.5]], [[0, 0.5], [0.5, 1], [1.5, 0.5], [2, 0.5], [2.5, 0.5], [3, 1]], [[0, 0.5], [0.5, 0.5], [1, 1], [2, 2]]],
    float: [[[0, 2], [2, 1], [3, 1]], [[0, 1.5], [1.5, 0.5], [2, 2]], [[0, 1], [1, 1], [2, 1], [3, 1]], [[0, 3], [3, 1]]],
    sparkle: [[[0, 0.5], [0.5, 0.5], [1, 0.5], [1.5, 0.5], [2, 1], [3, 0.5], [3.5, 0.5]], [[0, 0.25], [0.25, 0.25], [0.5, 0.5], [1, 1], [2, 1], [3, 1]], [[0, 0.5], [0.5, 0.5], [1, 1], [2, 0.5], [2.5, 0.5], [3, 1]], [[0, 0.5], [0.5, 0.5], [1, 1], [2, 2]]]
  };
  const CADENCE = [[0, 1], [1, 1], [2, 2]];
  const semis = n => 12 * Math.floor(n / 7) + MAJOR[((n % 7) + 7) % 7];
  function barsOf(chords) {
    return chords.map((entry, bar) => Array.isArray(entry[0])
      ? entry.map((part, i) => ({ at: bar * 4 + i * (4 / entry.length), chord: chord(part) }))
      : [{ at: bar * 4, chord: chord(entry) }]);
  }
  function chordAt(spec, beat) {
    const b = ((beat % HARMONY) + HARMONY) % HARMONY, bar = spec.bars[Math.floor(clamp(b, 0, HARMONY - 1e-9) / 4)];
    let found = bar[0].chord;
    for (const part of bar) if (part.at <= b + 1e-9) found = part.chord;
    return found;
  }
  function seeded(seed) { let s = seed >>> 0 || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  function hashName(text) { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return h >>> 0; }
  // Composes the bars of an eight-bar melody that are not given: [beat, scale step, beats long, velocity] notes.
  // Strong notes take a chord tone near the last note and the bar's place in the phrase's arc (up through bar six,
  // highest in bar seven, home in bar eight); weak notes step toward it. Bars five and six repeat one and two, so
  // every section has a hook it says twice. The phrase ends on the home note, the step that names the mode.
  const LEAD_LOW = 4, LEAD_HIGH = 13, ARC = [0.35, 0.55, 0.45, 0.4, 0.35, 0.55, 0.85, 0.3];
  function melody(spec, seed, given) {
    const random = seeded(seed), cells = CELLS[spec.cells] || CELLS.lilt, notes = given ? given.slice() : [];
    let cur = given && given.length ? given[given.length - 1][1] : place(spec.home, LEAD_LOW + 1), last = null;
    const span = LEAD_HIGH - LEAD_LOW;
    const tonesOf = c => new Set(c.tones.map(n => ((n % 7) + 7) % 7));
    const nearest = (want, set) => { let best = null; for (let x = LEAD_LOW; x <= LEAD_HIGH; x++) if (set.has(((x % 7) + 7) % 7) && (best === null || Math.abs(x - want) < Math.abs(best - want))) best = x; return best; };
    const bars = given ? [6, 7] : [0, 1, 2, 3, 6, 7];
    const echo = () => { for (const n of notes.filter(n => n[0] < 8)) notes.push([n[0] + 16, n[1], n[2], n[3]]); };
    if (given) echo();
    for (const bar of bars) {
      if (bar === 6) cur = notes.filter(n => n[0] < 24).sort((a, b) => a[0] - b[0]).pop()[1];
      const cell = bar === 7 ? CADENCE : cells[[0, 1, 2, 3, 0, 1, 2][bar]], aim = LEAD_LOW + ARC[bar] * span;
      cell.forEach(([b, d], index) => {
        const t = bar * 4 + b, c = chordAt(spec, t), strong = Number.isInteger(b) && (b % 2 === 0 || d >= 1);
        let s;
        if (bar === 7 && index === cell.length - 1) s = nearest(cur, new Set([spec.home]));
        else if (strong) {
          let best = null, score = Infinity;
          for (let x = LEAD_LOW; x <= LEAD_HIGH; x++) {
            if (!tonesOf(c).has(((x % 7) + 7) % 7)) continue;
            const leap = Math.abs(x - cur), value = (leap === 0 ? (x === last ? 6 : 2.5) : leap <= 2 ? 0 : leap <= 4 ? 0.7 * (leap - 2) : 2 * leap) + Math.abs(x - aim) * 0.5 + random() * 1.4;
            if (value < score) { score = value; best = x; }
          }
          s = best;
        } else {
          const dir = aim > cur + 0.5 ? 1 : aim < cur - 0.5 ? -1 : (random() < 0.5 ? -1 : 1);
          s = cur + dir; if (s > LEAD_HIGH || s < LEAD_LOW) s = cur - dir;
        }
        notes.push([t, s, d, b === 0 ? 1 : strong ? 0.88 : 0.72]); last = cur; cur = s;
      });
      if (!given && bar === 1) echo();
    }
    return notes.sort((a, b) => a[0] - b[0]);
  }
  const GROOVES = {};
  for (const name of Object.keys(SOURCE)) {
    const own = SOURCE[name], sections = {};
    for (const label of ['A', 'B', 'boss']) {
      const s = own[label], tonic = s.key + MAJOR[s.home];
      // bars[b] = [{ at (beat), chord }]; tonic = the home note in semitones above C (any octave).
      // The fever groove and the danger drums rest on the level's own home step wherever a section keeps the level's
      // key (so a guardian's section shares them); the core's lifted B section has its own.
      const level = s.key === own.A.key ? own.A.home : s.home;
      const spec = { ...s, label, tonic, level, levelTonic: s.key + MAJOR[level], bars: barsOf(s.chords), kit: s.kit || own.kit, bed: s.bed || 'pad', fever: barsOf(FEVER_WALK[level]) };
      spec.tune = melody(spec, hashName(name + label), label === 'A' ? TUNES[name] : null);
      sections[label] = spec;
    }
    // beat: seconds a beat, a whole number of grid steps.
    GROOVES[name] = { name, bpm: own.bpm, swing: own.swing, beat: Math.round(60 / own.bpm * BEAT_GRID) / BEAT_GRID, sections };
  }
  // Which rendered loop a layer of a section plays: the bed, pulse and lead are the section's own; the kit is shared by
  // A and B; the fever groove by sections in the same key and mode; the danger drums by sections on the same home note.
  function stemTag(spec, layer) {
    if (layer === 'kit') return (spec.label === 'boss' ? 'boss' : 'AB') + spec.key + '.' + spec.home;
    if (layer === 'fever') return 'F' + spec.key + '.' + spec.level;
    if (layer === 'danger') return 'D' + ((spec.levelTonic % 12) + 12) % 12;
    return spec.label;
  }
  const keyOf = (name, section, layer) => name + '/' + stemTag(GROOVES[name].sections[section], layer) + ':' + layer;
  // Chord tones from a root placed in the octave starting at `low`, rising: root, third, fifth (seventh), octave...
  function arpeggio(current, low, count) {
    const root = place(current.degree, low), shape = current.tones.map(n => n - current.degree).sort((a, b) => a - b), out = [];
    for (let k = 0; out.length < count; k++) out.push(root + 7 * Math.floor(k / shape.length) + shape[k % shape.length]);
    return out;
  }
  // The home note in the octave from C2 up (65-123 Hz), in semitones above middle C, for kicks, toms and drones
  // (the danger drums use the level's home note, so every section in the level's key shares them).
  const homeLow = (spec, layer) => (((layer === 'danger' ? spec.levelTonic : spec.tonic) % 12) + 12) % 12 - 24;
  // The notes of one layer of one section: { t (beats), p (semitones above middle C, already in the key), d (beats),
  // v, i (instrument), pan (for stereo loops) }.
  function score(name, section, layer) {
    const groove = GROOVES[name], g = groove.sections[section], notes = [], random = seeded(hashName(name + keyOf(name, section, layer))), key = g.key, low = homeLow(g, layer);
    const beats = STEMS[layer].beats;
    // Swing delays the off-beat eighths (and half as much the off sixteenths); a few laid-back milliseconds humanize.
    const swing = t => { const frac = t % 1; return t + (Math.abs(frac - 0.5) < 1e-6 ? groove.swing : Math.abs(frac - 0.25) < 1e-6 || Math.abs(frac - 0.75) < 1e-6 ? groove.swing / 2 : 0); };
    const push = (t, p, d, v, i, human, pan = 0) => { while (p < -27) p += 12; notes.push({ t: swing(t) + (human ? random() * 0.012 : 0), p, d, v: v * (human ? 0.92 + random() * 0.08 : 1), i, pan }); };
    // add: a scale step in the C-major writing, moved into the key; raw: semitones from the home note's low octave.
    const add = (t, s, d, v, i, human = true, pan = 0) => push(t, semis(s) + key, d, v, i, human, pan);
    const raw = (t, p, d, v, i, human = true) => push(t, low + p, d, v, i, human);
    const bars = beats / 4;
    if (layer === 'bed') {
      for (const bar of g.bars) bar.forEach((part, index) => {
        const length = (index + 1 < bar.length ? bar[index + 1].at : bar[0].at + 4) - part.at, c = part.chord;
        add(part.at, place(c.degree, -10), length, 1, 'root', false);
        const upper = c.tones.length > 3 ? c.tones.slice(1) : [c.tones[1], c.tones[2], c.degree + 7];
        upper.forEach((tone, k) => add(part.at, place(tone, 1), length, 1, g.bed, false, [-0.5, 0.5, 0][k % 3]));
      });
    } else if (layer === 'pulse') {
      const [instrument, kind] = g.pulse, style = PULSES[kind];
      for (let bar = 0; bar < bars; bar++) {
        if (style.bass) for (const [beat, tone, length, velocity] of style.bass) {
          const t = bar * 4 + beat, c = chordAt(g, t), base = place(c.degree, -12);
          add(t, base + [0, 2, 4, 7][tone], length, velocity, instrument);
        } else style.slots.forEach((slot, index) => {
          if (slot === null) return;
          const t = bar * 4 + index / style.per, c = chordAt(g, t), tones = arpeggio(c, -1, 6);
          const accent = index % style.per === 0 ? (index === 0 ? 1 : 0.85) : 0.62;
          add(t, tones[slot], 1 / style.per, accent, instrument);
        });
      }
    } else if (layer === 'kit') {
      const style = KITS[g.kit];
      for (let bar = 0; bar < bars; bar++) for (let sixteenth = 0; sixteenth < 16; sixteenth++) {
        const t = bar * 4 + sixteenth / 4, accent = sixteenth % 4 === 0 ? 1 : sixteenth % 2 === 0 ? 0.72 : 0.45;
        if (bar === bars - 1 && sixteenth >= 12) {
          // The fill: four toms down the home chord (octave, fifth, third, home) into the top of the loop.
          const tones = arpeggio(chord([g.home]), -10, 4);
          add(t, tones[3 - (sixteenth - 12)], 0.25, 0.9 - (sixteenth - 12) * 0.06, 'tom');
          continue;
        }
        if (style.K[sixteenth] === 'x') raw(t, 0, 0.25, accent, 'kick');
        if (style.S && style.S[sixteenth] === 'x') add(t, 0, 0.5, 1, 'swish');
        if (style.C && style.C[sixteenth] === 'x') add(t, 0, 0.5, 1, 'clap');
        if (style.h[sixteenth] === 'x') add(t, 0, 0.25, accent, 'tap');
        if (style.W[sixteenth] === 'x') raw(t, 36 + (sixteenth % 8 < 4 ? 7 : 12), 0.25, 0.85, 'wood');
        if (style.T && style.T[sixteenth] === 'x') raw(t, 12 + (sixteenth % 8 < 4 ? 7 : 0), 0.25, 0.7, 'tom');
      }
    } else if (layer === 'lead') {
      const [main, double] = g.lead;
      for (const [t, s, d, v] of g.tune) {
        add(t, s, d, v, main);
        if (double && semis(s + 7) + key < 26) add(t, s + 7, d, v * 0.32, double);
      }
    } else if (layer === 'fever') {
      // Super Bloom's own groove, on its own four bars: pumping octave bass, chord stabs on the off-beats swapping
      // sides, and a glass sparkle running up and down the chord in sixteenths.
      const walk = { bars: g.fever }, order = [0, 1, 2, 3, 2, 1];
      for (let k = 0; k < beats * 2; k++) {
        const t = k / 2, c = chordAt(walk, t), base = place(c.degree, -12);
        add(t, base + (k % 2 ? 7 : 0), 0.45, k % 2 ? 0.7 : 1, 'bass');
        if (k % 2) arpeggio(c, 2, 3).forEach(s => add(t, s, 0.4, 0.75, 'pluck', true, (k % 4 === 1 ? -0.55 : 0.55)));
      }
      for (let k = 0; k < beats * 4; k++) {
        const t = k / 4, c = chordAt(walk, t), tones = arpeggio(c, 5, 4);
        add(t, tones[order[k % order.length]], 0.25, (k % 4 === 0 ? 1 : 0.6) * (0.75 + 0.25 * ((k % 16) / 16)), 'glass', true, k % 2 ? 0.6 : -0.6);
      }
    } else if (layer === 'danger') {
      for (let bar = 0; bar < bars; bar++) {
        for (const [beat, up, velocity] of TOMS) raw(bar * 4 + beat, 12 + up, 0.5, velocity, 'tom');
        raw(bar * 4, 12, 4, 1, 'drone', false); raw(bar * 4, 19, 4, 0.8, 'drone', false);
      }
    }
    return notes;
  }
  // Instrument levels inside a rendered loop, before the live mix.
  const VOICE_LEVEL = { root: 0.105, pad: 0.034, sawpad: 0.03, marimba: 0.33, bass: 0.24, bell: 0.27, harp: 0.26, glass: 0.135, wood: 0.13, kick: 0.32, tom: 0.26,
    tap: 0.065, swish: 0.09, clap: 0.11, drone: 0.035, pluck: 0.2, fmbell: 0.2, drop: 0.24, pan: 0.24, sub: 0.3 };
  // Lays out one layer's notes in an offline context as a list of small jobs, so the graph can be built a slice at a
  // time between frames instead of in one long task. Every pitched note is an envelope fed directly by its
  // fundamental (and, for some instruments, overtones through their own decaying gains).
  function compose(ox, name, section, layer, beat, channels = 1) {
    const out = ox.createGain(); out.gain.value = 1;
    // The bed and the low layers are warmed by a gentle lowpass; the rest go straight out.
    const g = GROOVES[name].sections[section], low = ['bass', 'sub'].includes(g.pulse[0]);
    const warmth = { bed: 1500, pulse: low ? 1100 : 0, danger: 1000 }[layer];
    if (warmth) { const filter = ox.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = warmth; filter.Q.value = 0.5; out.connect(filter); filter.connect(ox.destination); }
    else out.connect(ox.destination);
    const waves = periodicWaves(ox), lanes = {}, jobs = [], sides = new Map(), top = Math.min(SHIMMER, (ox.sampleRate || 24000) * 0.42);
    // In a stereo loop, notes with a place share one panner per place.
    const side = pan => {
      if (!pan || channels < 2 || typeof ox.createStereoPanner !== 'function') return out;
      if (!sides.has(pan)) { const panner = ox.createStereoPanner(); panner.pan.value = pan; panner.connect(out); sides.set(pan, panner); }
      return sides.get(pan);
    };
    for (const n of score(name, section, layer)) {
      const t = n.t * beat, d = n.d * beat, v = n.v * VOICE_LEVEL[n.i], f = hz(n.p);
      if (n.i === 'tap' || n.i === 'swish' || n.i === 'clap') { (lanes[n.i] = lanes[n.i] || []).push({ t, v }); continue; }
      jobs.push(() => { CEILING = top; INSTRUMENTS[n.i](ox, side(n.pan), waves, t, f, d, v); });
    }
    for (const kind of Object.keys(lanes)) jobs.push(() => { CEILING = top; brushes(ox, out, kind, lanes[kind], STEMS[layer].beats * beat + MUSIC_TAIL); });
    return jobs;
  }
  // Graph building runs in slices of about two milliseconds, each in its own task, so a level start never drops
  // a frame while its loops are laid out. Without timers (or if they throw) it simply runs straight through.
  const SLICE_MS = 2;
  const clock = () => root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
  function later(fn) {
    if (typeof root.setTimeout !== 'function') return false;
    try { root.setTimeout(fn, 0); return true; } catch (_) { return false; }
  }
  let waveCache = null;
  function periodicWaves(ox) {
    if (waveCache && waveCache.owner === ox) return waveCache;
    const wave = harmonics => { const imag = new Float32Array(harmonics), real = new Float32Array(harmonics.length); return ox.createPeriodicWave(real, imag); };
    // saw: a soft sawtooth (each harmonic a little weaker than 1/n), the raw string the plucks and big pads are cut from.
    const saw = [0]; for (let n = 1; n <= 16; n++) saw.push(Math.pow(n, -1.15));
    waveCache = { owner: ox, pad: wave([0, 1, 0.45, 0.24, 0.13, 0.07, 0.04, 0.02]), bass: wave([0, 1, 0.55, 0.28, 0.12, 0.05]), bright: wave([0, 0, 0.6, 0.34, 0.2, 0.11, 0.06]), saw: wave(saw) };
    return waveCache;
  }
  // An envelope that starts from silence at t; returns the gain node.
  function envelope(ox, out, t) { const gain = ox.createGain(); gain.gain.setValueAtTime(0, t); gain.connect(out); return gain; }
  function tone(ox, into, t, end, f, options = {}) {
    const oscillator = ox.createOscillator();
    if (options.wave) oscillator.setPeriodicWave(options.wave); else oscillator.type = 'sine';
    if (options.detune) oscillator.detune.value = options.detune;
    oscillator.frequency.setValueAtTime(f * (options.from || 1), t);
    if (options.from) oscillator.frequency.exponentialRampToValueAtTime(f, t + options.glide);
    oscillator.connect(into); oscillator.start(t); oscillator.stop(end);
    return oscillator;
  }
  // An overtone through its own gain that dies away faster than the note.
  function overtone(ox, into, t, end, f, level, decay, options) {
    const gain = ox.createGain(); gain.gain.setValueAtTime(level, t); gain.gain.exponentialRampToValueAtTime(level * 0.001, t + decay); gain.connect(into);
    tone(ox, gain, t, Math.min(end, t + decay + 0.02), f, options);
  }
  // The highest partial a loop may hold: up to 7 kHz of soft shimmer (bell and FM overtones, the pluck's first
  // brightness, brush air), always well under the loop's own Nyquist limit; set for each loop as its notes are laid out.
  const SHIMMER = 7000;
  let CEILING = 3600;
  // A struck envelope: up in `attack`, down to `body` of the peak by `knee`, then a long fall to silence by `ring`.
  function strike(ox, out, t, v, attack, knee, body, ring) {
    const e = envelope(ox, out, t), g = e.gain;
    g.linearRampToValueAtTime(v, t + attack); g.exponentialRampToValueAtTime(v * body, t + knee); g.exponentialRampToValueAtTime(v * 0.001, t + ring); g.linearRampToValueAtTime(0, t + ring + 0.02);
    return e;
  }
  const INSTRUMENTS = {
    pad(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, rise = Math.min(0.55, d * 0.3), end = t + d + 1.1;
      g.linearRampToValueAtTime(v * 0.82, t + rise); g.linearRampToValueAtTime(v, t + d * 0.6); g.linearRampToValueAtTime(v * 0.86, t + d);
      g.exponentialRampToValueAtTime(v * 0.002, end - 0.05); g.linearRampToValueAtTime(0, end);
      for (const cents of [-7, 7]) tone(ox, e, t, end, f, { wave: waves.pad, detune: cents });
    },
    // A big soft synth pad (the core's): three detuned saws through a slow lowpass bloom.
    sawpad(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, rise = Math.min(0.7, d * 0.35), end = t + d + 1.2;
      g.linearRampToValueAtTime(v, t + rise); g.linearRampToValueAtTime(v * 0.85, t + d);
      g.exponentialRampToValueAtTime(v * 0.002, end - 0.05); g.linearRampToValueAtTime(0, end);
      const filter = ox.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 0.7;
      filter.frequency.setValueAtTime(Math.min(CEILING, f * 2), t); filter.frequency.exponentialRampToValueAtTime(Math.min(CEILING, f * 5), t + rise + 0.2);
      filter.connect(e);
      for (const cents of [-11, 0, 11]) tone(ox, filter, t, end, f, { wave: waves.saw, detune: cents });
    },
    root(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + d + 0.9;
      g.linearRampToValueAtTime(v, t + 0.12); g.linearRampToValueAtTime(v * 0.7, t + d); g.exponentialRampToValueAtTime(v * 0.002, end - 0.05); g.linearRampToValueAtTime(0, end);
      tone(ox, e, t, end, f, { wave: waves.bass });
    },
    drone(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + d + 0.6;
      g.linearRampToValueAtTime(v, t + d * 0.45); g.linearRampToValueAtTime(v * 0.6, t + d); g.linearRampToValueAtTime(0, end);
      for (const cents of [-5, 5]) tone(ox, e, t, end, f, { wave: waves.pad, detune: cents });
    },
    marimba(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.75 - f / 2400, 0.3, 0.6), e = strike(ox, out, t, v, 0.003, 0.05, 0.35, ring);
      tone(ox, e, t, t + ring + 0.02, f, { from: 1.006, glide: 0.03 });
      if (f * 3.98 < CEILING) overtone(ox, e, t, t + ring + 0.02, f * 3.98, 0.24, 0.06);
    },
    bass(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + Math.max(d, 0.2) + 0.25;
      g.linearRampToValueAtTime(v, t + 0.006); g.exponentialRampToValueAtTime(v * 0.5, t + 0.12); g.exponentialRampToValueAtTime(v * 0.2, t + Math.max(d, 0.2)); g.exponentialRampToValueAtTime(v * 0.001, end - 0.01); g.linearRampToValueAtTime(0, end);
      tone(ox, e, t, end, f, { wave: waves.bass });
    },
    // A deep round sub that drops into its pitch, for the driving levels' low end.
    sub(ox, out, waves, t, f, d, v) {
      const ring = Math.max(d, 0.2) + 0.2, e = strike(ox, out, t, v, 0.004, 0.1, 0.6, ring);
      tone(ox, e, t, t + ring + 0.02, f, { from: 1.5, glide: 0.04 });
      overtone(ox, e, t, t + ring + 0.02, f * 2, 0.3, 0.08);
    },
    bell(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.5 + d * 0.35, 0.6, 1.4), e = strike(ox, out, t, v, 0.005, 0.07, 0.5, ring), end = t + ring + 0.02;
      tone(ox, e, t, end, f);
      overtone(ox, e, t, end, f * 2, 0.24, 0.3);
      if (f * 4.07 < CEILING) overtone(ox, e, t, end, f * 4.07, 0.07, 0.05);
    },
    harp(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.8 + d * 0.4, 0.9, 1.8), e = strike(ox, out, t, v, 0.004, 0.08, 0.6, ring), end = t + ring + 0.02;
      tone(ox, e, t, end, f);
      overtone(ox, e, t, end, f, 0.7, 0.32, { wave: waves.bright });
    },
    glass(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + 0.36;
      g.linearRampToValueAtTime(v, t + 0.004); g.exponentialRampToValueAtTime(v * 0.001, t + 0.34); g.linearRampToValueAtTime(0, end);
      tone(ox, e, t, end, f);
      overtone(ox, e, t, end, f * 1.0045, 0.4, 0.34);
      if (f * 4.2 < CEILING) overtone(ox, e, t, end, f * 4.2, 0.05, 0.06);
    },
    // A plucked saw string: bright for a moment, then its lowpass closes down onto the round note.
    pluck(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.3 + d * 0.3, 0.3, 0.9), e = strike(ox, out, t, v, 0.003, 0.09, 0.4, ring), end = t + ring + 0.02;
      const filter = ox.createBiquadFilter(); filter.type = 'lowpass'; filter.Q.value = 1.1;
      filter.frequency.setValueAtTime(Math.min(CEILING, f * 9), t); filter.frequency.exponentialRampToValueAtTime(Math.min(CEILING, f * 2.2), t + 0.16);
      filter.connect(e);
      tone(ox, filter, t, end, f, { wave: waves.saw });
    },
    // An FM bell: a modulator at 3.5 times the note whose depth falls away, so the strike shimmers and settles pure.
    fmbell(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.9 + d * 0.3, 1, 1.8), e = strike(ox, out, t, v, 0.003, 0.12, 0.45, ring), end = t + ring + 0.02;
      const carrier = tone(ox, e, t, end, f);
      if (f * 3.5 <= CEILING) {
        const modulator = ox.createOscillator(), depth = ox.createGain();
        modulator.frequency.setValueAtTime(f * 3.5, t);
        depth.gain.setValueAtTime(f * Math.min(1.6, 1800 / f), t); depth.gain.exponentialRampToValueAtTime(Math.max(1, f * 0.01), t + 0.5);
        modulator.connect(depth); depth.connect(carrier.frequency); modulator.start(t); modulator.stop(end);
      }
      overtone(ox, e, t, end, f * 2, 0.12, 0.6);
    },
    // A water drop: a sine that rises into its pitch, with a faint octave.
    drop(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.3 + d * 0.2, 0.3, 0.7), e = strike(ox, out, t, v, 0.004, 0.05, 0.5, ring), end = t + ring + 0.02;
      tone(ox, e, t, end, f, { from: 0.7, glide: 0.035 });
      if (f * 2 < CEILING) overtone(ox, e, t, end, f * 2, 0.15, 0.1);
    },
    // A steel pan: its octave blooms a moment after the strike.
    pan(ox, out, waves, t, f, d, v) {
      const ring = clamp(0.6 + d * 0.3, 0.6, 1.3), e = strike(ox, out, t, v, 0.005, 0.06, 0.55, ring), end = t + ring + 0.02;
      tone(ox, e, t, end, f, { from: 1.004, glide: 0.02 });
      if (f * 2 < CEILING) {
        const gain = ox.createGain(); gain.gain.setValueAtTime(0.12, t); gain.gain.linearRampToValueAtTime(0.5, t + 0.025); gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.3); gain.connect(e);
        tone(ox, gain, t, Math.min(end, t + 0.32), f * 2);
      }
      if (f * 3 < CEILING) overtone(ox, e, t, end, f * 3, 0.18, 0.14);
    },
    wood(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + 0.14;
      g.linearRampToValueAtTime(v, t + 0.002); g.exponentialRampToValueAtTime(v * 0.001, t + 0.13); g.linearRampToValueAtTime(0, end);
      tone(ox, e, t, end, f, { from: 1.045, glide: 0.022 });
      if (f * 2.76 < CEILING) overtone(ox, e, t, end, f * 2.76, 0.36, 0.045);
    },
    kick(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + 0.3;
      g.linearRampToValueAtTime(v, t + 0.002); g.exponentialRampToValueAtTime(v * 0.001, t + 0.28); g.linearRampToValueAtTime(0, end);
      tone(ox, e, t, end, f, { from: 2.2, glide: 0.05 });
      overtone(ox, e, t, end, f * 2.76, 0.18, 0.025);
    },
    tom(ox, out, waves, t, f, d, v) {
      const e = envelope(ox, out, t), g = e.gain, end = t + 0.5;
      g.linearRampToValueAtTime(v, t + 0.003); g.exponentialRampToValueAtTime(v * 0.001, t + 0.48); g.linearRampToValueAtTime(0, end);
      tone(ox, e, t, end, f, { from: 1.45, glide: 0.09 });
      overtone(ox, e, t, end, f * 1.5, 0.3, 0.12, { from: 1.3, glide: 0.08 });
    }
  };
  // Brushes: one looping noise source per lane, filtered to a soft hiss, struck by its gain.
  // Taps are short and high; swishes are longer and broader; a clap is three quick strikes through a middle band.
  // Hits in one lane never overlap.
  let musicNoise = null;
  function brushes(ox, out, kind, hits, total) {
    if (!musicNoise || musicNoise.sampleRate !== ox.sampleRate) {
      const rate = ox.sampleRate, size = Math.floor(rate);
      musicNoise = ox.createBuffer(1, size, rate);
      const data = musicNoise.getChannelData(0); let seed = 0x1b873593;
      for (let i = 0; i < size; i++) { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; data[i] = seed / 2147483648 - 1; }
    }
    const source = ox.createBufferSource(), low = ox.createBiquadFilter(), high = ox.createBiquadFilter(), gain = ox.createGain();
    source.buffer = musicNoise; source.loop = true;
    high.type = 'highpass'; high.frequency.value = { tap: 2600, swish: 1300, clap: 900 }[kind]; high.Q.value = 0.6;
    low.type = 'lowpass'; low.frequency.value = Math.min(CEILING, { tap: 8000, swish: 6000, clap: 3200 }[kind]); low.Q.value = 0.5;
    source.connect(high); high.connect(low); low.connect(gain); gain.connect(out);
    const g = gain.gain, attack = kind === 'tap' ? 0.003 : kind === 'clap' ? 0.002 : 0.025, decay = { tap: 0.07, swish: 0.2, clap: 0.12 }[kind];
    g.setValueAtTime(0, 0);
    hits.sort((a, b) => a.t - b.t).forEach((hit, index) => {
      const next = index + 1 < hits.length ? hits[index + 1].t : Infinity, fall = Math.min(decay, next - hit.t - attack - 0.04);
      if (fall <= 0.01) return;
      g.setValueAtTime(0, hit.t);
      if (kind === 'clap') {
        // Three palms a hair apart, then the room.
        for (const [at, level] of [[0, 0.7], [0.011, 0.6], [0.024, 1]]) { g.linearRampToValueAtTime(hit.v * level, hit.t + at + attack); g.linearRampToValueAtTime(hit.v * level * 0.25, hit.t + at + 0.009); }
        g.exponentialRampToValueAtTime(hit.v * 0.01, hit.t + 0.024 + fall); g.linearRampToValueAtTime(0, hit.t + 0.024 + fall + 0.008);
        return;
      }
      g.linearRampToValueAtTime(hit.v, hit.t + attack);
      g.exponentialRampToValueAtTime(hit.v * 0.01, hit.t + attack + fall); g.linearRampToValueAtTime(0, hit.t + attack + fall + 0.008);
    });
    source.start(0); source.stop(total);
  }
  // Renders one layer of one section: its beats plus a tail, with the tail folded back onto the start so notes that
  // ring across the loop point carry on seamlessly. Resolves to an AudioBuffer exactly one loop long.
  function render(name, section, layer) {
    const Offline = root.OfflineAudioContext || root.webkitOfflineAudioContext;
    if (!Offline || !context) return Promise.resolve(null);
    const beat = GROOVES[name].beat, stem = STEMS[layer], beats = stem.beats;
    let ox = null, rate = 0;
    for (const candidate of [stem.rate, 16000, 24000, 32000, 48000, 22050, 44100]) {
      try { ox = new Offline(stem.channels, Math.ceil((beats * beat + MUSIC_TAIL) * candidate), candidate); rate = candidate; break; } catch (_) { ox = null; }
    }
    if (!ox) return Promise.resolve(null);
    const length = Math.round(beats * beat * rate), owner = context;
    let jobs;
    try { jobs = compose(ox, name, section, layer, beat, stem.channels); } catch (error) { return Promise.reject(error); }
    return new Promise((resolve, reject) => {
      let settled = false, next = 0;
      const done = buffer => { if (!settled) { settled = true; resolve(buffer); } };
      const build = () => {
        if (context !== owner) { done(null); return; }
        const deadline = clock() + SLICE_MS;
        try {
          while (next < jobs.length) {
            jobs[next++]();
            if (next < jobs.length && clock() >= deadline && later(build)) return;
          }
          ox.oncomplete = event => done(event && event.renderedBuffer);
          const result = ox.startRendering();
          if (result && typeof result.then === 'function') result.then(done, reject);
        } catch (error) { reject(error); }
      };
      build();
    }).then(rendered => {
      if (!rendered || context !== owner) return null;
      const channels = rendered.numberOfChannels || 1, buffer = context.createBuffer(channels, length, rendered.sampleRate);
      for (let channel = 0; channel < channels; channel++) {
        const data = rendered.getChannelData(channel);
        for (let i = length; i < data.length; i++) data[i - length] += data[i];
        if (typeof buffer.copyToChannel === 'function') buffer.copyToChannel(data.subarray(0, length), channel);
        else buffer.getChannelData(channel).set(data.subarray(0, length));
      }
      return buffer;
    });
  }

  // Automation lanes: every scheduled point is remembered, so a new change always starts from the exact value
  // the parameter has at that moment (no jumps), with or without cancelAndHoldAtTime.
  function lane(parameter, value) { parameter.value = value; return { parameter, points: [[0, value, false]] }; }
  function laneValue(track, time) {
    const points = track.points; let previous = points[0];
    for (let i = 1; i < points.length; i++) {
      const point = points[i];
      if (time < point[0]) {
        const span = point[0] - previous[0];
        if (span <= 0) return point[1];
        const k = (time - previous[0]) / span;
        return point[2] && previous[1] > 0 && point[1] > 0 ? previous[1] * Math.pow(point[1] / previous[1], k) : previous[1] + (point[1] - previous[1]) * k;
      }
      previous = point;
    }
    return previous[1];
  }
  function laneHold(track, time) {
    const value = laneValue(track, time), parameter = track.parameter;
    parameter.cancelScheduledValues(time); parameter.setValueAtTime(value, time);
    track.points = [[time, value, false]];
    return value;
  }
  function laneSet(track, time, value) { track.parameter.setValueAtTime(value, time); track.points.push([time, track.points[track.points.length - 1][1], false], [time, value, false]); }
  function laneRamp(track, time, value, exponential = false) {
    if (exponential) track.parameter.exponentialRampToValueAtTime(value, time); else track.parameter.linearRampToValueAtTime(value, time);
    track.points.push([time, value, exponential]);
  }

  // broken: the engine threw once (see giveUp); the music then stays off for the session.
  let musicOn = true, asleep = false, broken = false, mixer = null, band = null, warm = { heat: 0, threat: 0, at: 0 };
  const leaving = new Set(), cache = new Map(), queue = [], failed = new Set();
  let cacheBytes = 0, renderingKey = null;
  function resetMusic() {
    mixer = null; band = null; leaving.clear(); queue.length = 0; renderingKey = null; asleep = false;
    warm = { heat: 0, threat: 0, at: 0 };
  }
  // The music's own chain: level (menus, pause) -> lowpass (pause, muffle) -> bus (gain .2, ducks) -> master.
  function ensureMixer() {
    if (mixer) return mixer;
    const level = context.createGain(), filter = context.createBiquadFilter(), bus = context.createGain();
    filter.type = 'lowpass'; filter.Q.value = 0.6;
    mixer = { level: lane(level.gain, 1), filter: lane(filter.frequency, OPEN_CUTOFF), bus: lane(bus.gain, MUSIC_BUS), input: level, out: bus,
      sent: false, levelTarget: 1, base: OPEN_CUTOFF, muffle: { until: 0, low: OPEN_CUTOFF } };
    level.connect(filter); filter.connect(bus); bus.connect(master);
    return mixer;
  }
  function touch(key) { const entry = cache.get(key); if (entry) { cache.delete(key); cache.set(key, entry); } return entry; }
  // The loops the playing section uses (and the section it hands over from, until it has), and the loops a pending
  // change of section is waiting for, are never evicted.
  // Loops rendered ahead for the next section are kept too, so a prefetch never evicts its own earlier loops.
  let pendingKeys = new Set(), aheadKeys = new Set();
  function inUse(key) {
    if (pendingKeys.has(key) || aheadKeys.has(key)) return true;
    for (const playing of [band, band && band.prev]) if (playing && !playing.gone) for (const layer of Object.values(playing.layers)) if (layer.key === key) return true;
    return false;
  }
  function store(key, buffer) {
    const old = cache.get(key); if (old) { cacheBytes -= old.bytes; cache.delete(key); }
    const bytes = buffer.length * (buffer.numberOfChannels || 1) * 4;
    cache.set(key, { buffer, bytes }); cacheBytes += bytes;
    evict(key);
  }
  // Drops the least recently used loops until the cache fits, never one that is playing (or the one just made).
  function evict(keep) {
    for (const [other, entry] of cache) {
      if (cacheBytes <= MUSIC_CACHE) break;
      if (other === keep || inUse(other)) continue;
      cache.delete(other); cacheBytes -= entry.bytes;
    }
  }
  // Renders run one at a time, most wanted first: the bed, then the layers that are on, then the rest.
  function want(name, section, layer, priority) {
    const key = keyOf(name, section, layer);
    if (cache.has(key) || failed.has(key) || renderingKey === key) return;
    const queued = queue.find(job => job.key === key);
    if (queued) { queued.priority = Math.min(queued.priority, priority); }
    else queue.push({ key, name, section, layer, priority, order: queue.length });
    queue.sort((a, b) => a.priority - b.priority || a.order - b.order);
    pump();
  }
  // Each render starts in a task of its own (making an offline context costs a millisecond or two), never inside
  // the frame that asked for it.
  // A render only starts when its loop will fit under the cap without dropping a loop that is playing or awaited;
  // one that does not fit waits in the queue (a playing section's own loops always fit: see the budget in test-music).
  const bytesFor = job => { const stem = STEMS[job.layer]; return Math.round(stem.beats * GROOVES[job.name].beat * stem.rate) * stem.channels * 4; };
  function fits(bytes) {
    let free = MUSIC_CACHE - cacheBytes;
    for (const [key, entry] of cache) if (!inUse(key)) free += entry.bytes;
    return free >= bytes;
  }
  function pump() {
    if (renderingKey || !queue.length || !context) return;
    const index = queue.findIndex(job => fits(bytesFor(job)));
    if (index < 0) return;
    const job = queue.splice(index, 1)[0], owner = context;
    renderingKey = job.key;
    const run = () => {
      if (context !== owner) return;
      let promise;
      try { promise = render(job.name, job.section, job.layer); } catch (_) { promise = Promise.resolve(null); }
      Promise.resolve(promise).then(buffer => {
        if (context !== owner) return;
        renderingKey = null;
        if (buffer) {
          store(job.key, buffer);
          if (band && band.name === job.name) { try { attachReady(band); } catch (_) { giveUp(); return; } }
        }
        else failed.add(job.key);
        pump();
      }, () => { if (context !== owner) return; renderingKey = null; failed.add(job.key); pump(); });
    };
    if (!later(run)) run();
  }
  // The next point on the playing section's grid of `beats` (1 a beat, 4 a bar, 16 the chord loop) at or after `time`.
  function nextBeat(playing, time, beats = 1) {
    if (playing.origin === null) return time;
    const step = playing.beat * beats;
    return playing.origin + Math.max(0, Math.ceil((time - playing.origin) / step - 1e-6)) * step;
  }
  // A layer's loop length on the clock right now (the Super Bloom lift plays every loop faster).
  const spanOf = (playing, layer) => STEMS[layer].beats * playing.beat;
  // Starts each rendered layer of the playing section, phase-locked to the section's origin. The bed comes first.
  function attachReady(playing) {
    if (!context || context.state !== 'running' || !mixer) return;
    for (const layer of LAYERS) {
      if (playing.layers[layer] || (playing.origin === null && layer !== 'bed')) continue;
      const key = keyOf(playing.name, playing.section, layer), entry = touch(key);
      if (!entry) continue;
      const now = context.currentTime, buffer = entry.buffer;
      if (playing.origin === null) {
        playing.origin = now + 0.05;
        laneHold(playing.lane, now); laneSet(playing.lane, playing.origin, 0); laneRamp(playing.lane, playing.origin + 0.9, 1);
      }
      const when = layer === 'bed' && now < playing.origin ? playing.origin : Math.max(playing.origin, nextBeat(playing, now + 0.03));
      const source = context.createBufferSource(), gain = context.createGain();
      source.buffer = buffer; source.loop = true;
      if (playing.rate !== 1 && source.playbackRate) setParam(source.playbackRate, playing.rate);
      const nodes = [source, gain];
      source.connect(gain);
      if (typeof context.createStereoPanner === 'function' && PLACE[layer]) {
        const panner = context.createStereoPanner(); panner.pan.value = PLACE[layer]; gain.connect(panner); panner.connect(playing.gain); nodes.push(panner);
      } else gain.connect(playing.gain);
      const track = lane(gain.gain, 0);
      playing.layers[layer] = { source, gain, track, nodes, level: 0, key };
      playing.live++;
      source.onended = () => {
        for (const node of nodes) { try { node.disconnect(); } catch (_) {} }
        if (--playing.live <= 0 && playing.gone) finish(playing);
      };
      const span = spanOf(playing, layer);
      source.start(when, (((when - playing.origin) % span + span) % span) * playing.rate);
      setLayer(playing, layer, playing.targets[layer] || 0, when);
    }
  }
  // A layer's level changes on the next beat, with a 120 ms ramp.
  function setLayer(playing, layer, value, at) {
    const live = playing.layers[layer];
    if (!live || live.level === value) return;
    const now = context.currentTime, when = Math.max(at || 0, nextBeat(playing, now + 0.02));
    laneHold(live.track, now); laneSet(live.track, when, laneValue(live.track, now)); laneRamp(live.track, when + 0.12, value);
    live.level = value;
  }
  function newBand(name, section) {
    const gain = context.createGain(), spec = GROOVES[name].sections[section];
    gain.connect(mixer.input);
    return { name, section, key: spec.key, origin: null, beat: GROOVES[name].beat, rate: 1, rateAt: 0, gain, lane: lane(gain.gain, 0),
      layers: {}, targets: {}, wanted: {}, live: 0, gone: false, prev: null };
  }
  // Fades a section out and lets its sources go; its last source to end disconnects it.
  function leave(playing, seconds, at, again = false) {
    if (!playing || !context || (playing.gone && !again)) return;
    const now = context.currentTime, start = Math.max(now, at || now), end = start + Math.max(0.02, seconds);
    playing.gone = true;
    laneHold(playing.lane, now); if (start > now) laneSet(playing.lane, start, laneValue(playing.lane, now)); laneRamp(playing.lane, end, 0);
    leaving.add(playing);
    for (const layer of Object.values(playing.layers)) { try { layer.source.stop(end + 0.05); } catch (_) {} }
    if (!playing.live) finish(playing);
  }
  function finish(playing) { leaving.delete(playing); try { playing.gain.disconnect(); } catch (_) {} evict(); }
  // Hands the music from the playing section to another on a downbeat: the next bar for a guardian, the end of the
  // four-bar chord loop otherwise (where the kit's own fill leads in). The new section starts from its top, already
  // at the levels the layers had, and the old one fades over 120 ms from that moment, so nothing clicks.
  const HANDOFF = 0.12;
  function handOff(from, section) {
    const now = context.currentTime; let sounding = null;
    // A guardian that arrives while a change to B waits for its chord-loop downbeat goes first, on the next bar of the
    // section still sounding: the waiting B section is dropped before it plays a note, and the sounding one's fade
    // (already planned for B's downbeat) is moved up to the guardian's bar. Stopping a source again replaces its stop time.
    if (section === 'boss' && from.prev && from.origin > now) {
      const at = nextBeat(from.prev, now + 0.08, 4);
      if (at < from.origin - 1e-6) { sounding = from.prev; from.prev = null; leave(from, 0.02); from = sounding; }
    }
    const at = nextBeat(from, now + 0.08, section === 'boss' ? 4 : HARMONY);
    const next = newBand(from.name, section);
    next.origin = at; next.rate = from.rate; next.rateAt = at; next.beat = from.beat; next.prev = from; next.targets = { ...from.targets }; next.wanted = { ...from.wanted };
    laneHold(next.lane, now); laneSet(next.lane, at, 1);
    leave(from, HANDOFF, at, Boolean(sounding));
    band = next;
    attachReady(next);
    return next;
  }
  // The engine threw (an odd browser): the music goes quiet for the session, so play and the cues never stall on it.
  // The playing section fades out, or failing that is cut from the mix, so no loop is left running.
  function giveUp() {
    const playing = band;
    broken = true; queue.length = 0; band = null;
    try { leave(playing, 0.1); } catch (_) { try { playing.gain.disconnect(); } catch (__) {} }
  }
  function stopMusic(seconds = 0.4) {
    queue.length = 0; pendingKeys = new Set(); aheadKeys = new Set(); stopAmbience(seconds);
    if (band) { leave(band, seconds); band = null; }
  }
  // Super Bloom lifts the whole band a whole tone (and with it, a touch faster) on the next beat, and lets it back
  // down when the fever ends. Every playing loop changes rate at the same instant and the section's clock is
  // re-anchored there, so the layers stay locked and later layers start in step. Cues follow the lift (see cueRatio).
  // A browser whose loops cannot change rate simply stays in key.
  const LIFT = Math.pow(2, 2 / 12);
  function liftBand(playing, rate) {
    if (playing.origin === null || playing.rate === rate || context.currentTime < playing.origin) return;
    const live = Object.values(playing.layers);
    if (!live.length || !live.every(layer => layer.source.playbackRate && typeof layer.source.playbackRate.setValueAtTime === 'function')) return;
    const at = nextBeat(playing, context.currentTime + 0.03), position = (((at - playing.origin) / playing.beat) % CYCLE + CYCLE) % CYCLE;
    const beat = playing.beat * playing.rate / rate;
    for (const layer of live) { try { layer.source.playbackRate.setValueAtTime(rate, at); } catch (_) {} }
    playing.rate = rate; playing.rateAt = at; playing.beat = beat; playing.origin = at - position * beat;
  }
  // How far the band is lifted right now: LIFT while Super Bloom's lift is sounding, otherwise 1.
  function musicShift() {
    const playing = sounding();
    return playing && playing.rate !== 1 && context.currentTime >= playing.rateAt && musicOn && enabled ? playing.rate : 1;
  }
  // The section the listener hears right now: the playing one, or during a hand-off the one it is taking over from.
  function sounding() {
    if (!band || !context) return null;
    const now = context.currentTime;
    if (band.origin !== null && now >= band.origin) return band;
    return band.prev && band.prev.origin !== null && now >= band.prev.origin ? band.prev : null;
  }
  // The key the cues play in: the level's (set by the music frame, or by a level's intro cue), or the sounding
  // section's own, times the Super Bloom lift. With the Music switch off the cues still follow the level's key.
  let keyHint = { groove: null, key: 0 };
  function hintKey(groove, section) {
    const g = GROOVES[groove];
    keyHint = { groove: g ? groove : null, key: g ? g.sections[section].key : 0 };
  }
  function cueRatio() {
    let key = keyHint.key;
    const playing = sounding();
    if (playing && playing.name === keyHint.groove && musicOn && enabled) key = playing.key;
    return Math.pow(2, key / 12) * musicShift();
  }
  // Ambience: a quiet bed of each level's own air under its groove, made in code (seeded, so it is the same every
  // time): breeze and birds in the meadow, a low earthy rumble with drips in the roots, drips and a breathy shimmer in
  // the grotto, crystal tinkles in the caves, lapping water at the lake, dry sifting wind on the fossil beds, crackle
  // in the ember hollows, a deep hum and clinks in the geode mine, rustling leaves and crickets in the briars, and a
  // low starry fifth at the core, each tuned to its level's key. Six seconds, mono, 22 kHz, crossfaded into itself so the loop never clicks; only the
  // current level's bed is kept. It rides the music's own chain (pause muffles it, menus drop it, the Music switch
  // stops it) at a level well under the groove.
  const AMBIENCE_RATE = 22050, AMBIENCE_SECONDS = 6, AMBIENCE_FADE = 0.4, AMBIENCE_LEVEL = 0.55;
  const AMBIENCES = ['meadow', 'roots', 'grotto', 'crystal', 'lake', 'fossil', 'ember', 'geode', 'briar', 'core'];
  let ambience = null;
  function ambienceData(name, key = 0, tonic = 0) {
    const rate = AMBIENCE_RATE, length = Math.floor(rate * AMBIENCE_SECONDS), fade = Math.floor(rate * AMBIENCE_FADE), raw = new Float32Array(length + fade);
    let seed = 0x9e3779b9 ^ (AMBIENCES.indexOf(name) + 1) * 0x85ebca6b;
    const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    const T = i => i / rate, TAU2 = Math.PI * 2;
    // One-pole filtered noise: lp follows the noise at `k` (0..1); bp is the difference of two lowpasses.
    let lp1 = 0, lp2 = 0;
    const tone = (at, f, dur, amp, glide = 1) => { // a soft sine ping added in place
      const start = Math.floor(at * rate), n = Math.floor(dur * rate);
      for (let j = 0; j < n && start + j < raw.length; j++) { const t = j / rate, e = Math.min(1, t / 0.006) * Math.exp(-t / (dur * 0.3)); raw[start + j] += Math.sin(TAU2 * f * t * (1 + (glide - 1) * Math.min(1, t / dur))) * amp * e; }
    };
    const events = (count, fn) => { for (let k = 0; k < count; k++) fn(rand() * (AMBIENCE_SECONDS - 0.4), k); };
    const P = {
      meadow: { k1: 0.02, k2: 0.004, noise: 0.5, swell: 0.18 }, roots: { k1: 0.006, k2: 0.001, noise: 0.9, swell: 0.08 },
      grotto: { k1: 0.05, k2: 0.02, noise: 0.25, swell: 0.3 }, crystal: { k1: 0.08, k2: 0.04, noise: 0.12, swell: 0.4 },
      lake: { k1: 0.03, k2: 0.008, noise: 0.6, swell: 0.5 }, fossil: { k1: 0.09, k2: 0.03, noise: 0.35, swell: 0.22 },
      ember: { k1: 0.01, k2: 0.002, noise: 0.7, swell: 0.12 }, geode: { k1: 0.005, k2: 0.001, noise: 0.5, swell: 0.1 },
      briar: { k1: 0.12, k2: 0.05, noise: 0.3, swell: 0.6 }, core: { k1: 0.015, k2: 0.004, noise: 0.25, swell: 0.15 }
    }[name];
    for (let i = 0; i < raw.length; i++) {
      const w = rand() * 2 - 1; lp1 += (w - lp1) * P.k1; lp2 += (w - lp2) * P.k2;
      const t = T(i), swell = 1 - P.swell + P.swell * (0.5 + 0.5 * Math.sin(TAU2 * t / AMBIENCE_SECONDS * 2 + 1.3 * Math.sin(TAU2 * t / AMBIENCE_SECONDS)));
      raw[i] = (lp1 - lp2) * P.noise * swell * 3;
    }
    const C = f => 261.6255653 * Math.pow(2, (f + key) / 12), H = f => 261.6255653 * Math.pow(2, (f + ((tonic % 12) + 12) % 12) / 12);
    if (name === 'meadow') events(5, at => { const f = C(24 + [0, 4, 7, 9][Math.floor(rand() * 4)]); tone(at, f, 0.07, 0.05, 1.12); tone(at + 0.09, f * 1.12, 0.08, 0.04, 0.95); });
    if (name === 'roots' || name === 'grotto' || name === 'lake') events(name === 'roots' ? 3 : 6, () => tone(rand() * 5.4, C(19 + Math.floor(rand() * 8)), 0.12, 0.05, 1.5));
    if (name === 'crystal') events(9, () => tone(rand() * 5.5, C(28 + [0, 2, 4, 7, 9, 11][Math.floor(rand() * 6)]), 0.5, 0.025));
    if (name === 'ember') for (let k = 0; k < 90; k++) { const at = Math.floor(rand() * (raw.length - 40)), amp = 0.06 + rand() * 0.12; for (let j = 0; j < 30; j++) raw[at + j] += (rand() * 2 - 1) * amp * Math.exp(-j / 6); }
    if (name === 'fossil') for (let i = 0; i < raw.length; i++) raw[i] *= 0.7 + 0.3 * Math.sin(TAU2 * T(i) * 0.5);
    if (name === 'geode') { for (let i = 0; i < raw.length; i++) raw[i] += Math.sin(TAU2 * H(-24) * T(i)) * 0.03 + Math.sin(TAU2 * H(-17) * T(i)) * 0.018; events(3, () => tone(rand() * 5.4, C(24 + Math.floor(rand() * 3) * 7), 0.3, 0.03)); }
    if (name === 'briar') for (let i = 0; i < raw.length; i++) { const t = T(i), chirp = Math.max(0, Math.sin(TAU2 * t * 3.3)) ** 8 * (Math.floor(t * 3.3) % 3 !== 2 ? 1 : 0); raw[i] += Math.sin(TAU2 * 4100 / 1.2 * t) * 0.012 * chirp; }
    if (name === 'core') { for (let i = 0; i < raw.length; i++) { const t = T(i); raw[i] += (Math.sin(TAU2 * H(-24) * t) + Math.sin(TAU2 * H(-17) * t) * 0.7 + Math.sin(TAU2 * H(-12) * t) * 0.6) * 0.016; } events(6, () => tone(rand() * 5.5, H(24 + [0, 7, 12][Math.floor(rand() * 3)]), 0.35, 0.02)); }
    // Crossfade the tail over the head so the loop is seamless, and keep it well under full scale.
    const out = new Float32Array(length);
    for (let i = 0; i < length; i++) out[i] = i < fade ? raw[i] * (i / fade) + raw[length + i] * (1 - i / fade) : raw[i];
    let top = 0; for (let i = 0; i < length; i++) top = Math.max(top, Math.abs(out[i]));
    const scale = top > 0 ? 0.35 / top : 0; for (let i = 0; i < length; i++) out[i] *= scale;
    return out;
  }
  function stopAmbience(seconds = 0.6) {
    if (!ambience || !context) { ambience = null; return; }
    const now = context.currentTime, a = ambience; ambience = null;
    try { hold(a.gain.gain, now); a.gain.gain.linearRampToValueAtTime(0, now + seconds); a.source.stop(now + seconds + 0.05); } catch (_) {}
  }
  function ambienceFrame(name, on) {
    if (!on || !AMBIENCES.includes(name)) { if (ambience) stopAmbience(); return; }
    if (ambience && ambience.name === name) return;
    if (ambience) stopAmbience();
    if (typeof context.createBuffer !== 'function' || typeof context.createBufferSource !== 'function' || !mixer) return;
    const g = GROOVES[name] && GROOVES[name].sections.A, data = ambienceData(name, g ? g.key : 0, g ? g.tonic : 0), buffer = context.createBuffer(1, data.length, AMBIENCE_RATE);
    if (typeof buffer.copyToChannel === 'function') buffer.copyToChannel(data, 0); else buffer.getChannelData(0).set(data);
    const source = context.createBufferSource(), gain = context.createGain(), now = context.currentTime;
    source.buffer = buffer; source.loop = true; source.ambience = true;
    gain.gain.setValueAtTime(0, now); gain.gain.linearRampToValueAtTime(AMBIENCE_LEVEL, now + 1.2);
    // The air keeps its old soft top (the music above it now opens to 9 kHz): breeze and sifting sand never hiss.
    const soft = context.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = CUE_CUTOFF; soft.Q.value = 0.5;
    source.connect(soft); soft.connect(gain); gain.connect(mixer.input);
    source.onended = () => { try { source.disconnect(); soft.disconnect(); gain.disconnect(); } catch (_) {} };
    source.start(now);
    ambience = { name, source, gain };
  }
  // Super Bloom swaps the band's harmony (bed, pulse, lead) for the fever groove; the kit and danger drums carry on.
  const HARMONY_LAYERS = ['bed', 'pulse', 'lead'];
  function layersFor(menus, heat, threat, superBloom, boss) {
    const on = { bed: true };
    if (menus) return on;
    // A guardian's section drives its pulse from the start of the showdown.
    on.pulse = boss || heat >= 0.2; on.kit = heat >= 0.45; on.lead = heat >= 0.7;
    on.danger = threat >= 0.5;
    if (superBloom) { for (const layer of HARMONY_LAYERS) on[layer] = false; on.fever = true; on.kit = true; }
    return on;
  }
  // The section a board wants: the guardian's for a boss wave, B from wave 5, A before that and in the menus.
  function sectionFor(menus, state) {
    if (menus) return 'A';
    if (state.boss) return 'boss';
    return num(state.wave) >= B_WAVE ? 'B' : 'A';
  }
  // The level and filter follow the screen: menus a little quieter, pause quieter and muffled.
  function setLevel(value) {
    if (mixer.levelTarget === value) return;
    const now = context.currentTime;
    laneHold(mixer.level, now); laneRamp(mixer.level, now + 0.3, value);
    mixer.levelTarget = value;
  }
  function planFilter(sweep = 0.08) {
    const now = context.currentTime, track = mixer.filter, base = mixer.base, muffle = mixer.muffle;
    laneHold(track, now);
    if (now < muffle.until) {
      const low = Math.min(base, muffle.low), back = Math.max(muffle.until, now + sweep);
      laneRamp(track, now + sweep, low, true); laneSet(track, back, low); laneRamp(track, back + 0.35, base, true);
    } else laneRamp(track, now + sweep, base, true);
  }
  function duck() {
    if (!mixer || !context) return;
    const now = context.currentTime, track = mixer.bus;
    laneHold(track, now); laneRamp(track, now + 0.03, MUSIC_BUS * DUCK); laneSet(track, now + 0.28, MUSIC_BUS * DUCK); laneRamp(track, now + 0.5, MUSIC_BUS);
  }
  function suspendContext() {
    if (!context || context.state === 'closed' || suspending || resuming || typeof context.suspend !== 'function') return;
    const owner = context;
    try {
      const task = Promise.resolve(owner.suspend()); suspending = task;
      const finished = () => {
        if (suspending !== task) return;
        suspending = null;
        if (context === owner && !asleep) wake();
      };
      task.then(finished, finished);
    } catch (_) { /* A refused suspension must not interrupt play. */ }
  }
  function sleep(hidden) {
    if (!context || context.state === 'closed') { asleep = Boolean(hidden); if (asleep) waiting = []; return; }
    if (hidden) {
      if (asleep) return;
      asleep = true; waiting = [];
      suspendContext();
    } else if (asleep) { asleep = false; wake(); }
  }
  // The chord the music is playing right now, or null when no music is sounding.
  function musicChord() {
    const playing = sounding();
    if (!playing || !musicOn || !enabled) return null;
    return chordAt(GROOVES[playing.name].sections[playing.section], (context.currentTime - playing.origin) / playing.beat);
  }
  function snapshot() {
    return { playing: Boolean(band && band.origin !== null), groove: band ? band.name : null, section: band ? band.section : null, key: band ? band.key : null,
      origin: band ? band.origin : null, beat: band ? band.beat : 0, layers: band ? { ...band.targets } : {}, level: mixer ? mixer.levelTarget : 0,
      heat: warm.heat, threat: warm.threat, cacheBytes, cached: cache.size, rendering: renderingKey, queued: queue.length, waiting: pendingKeys.size };
  }
  // Called by the app about ten times a second (and at once when the screen changes). state: route ('game' or a
  // menu), groove, wave, boss, bossSoon, heat, threat, paused, superBloom, result, over, hidden. Returns what the mix is doing.
  function musicFrame(state) {
    state = state && typeof state === 'object' ? state : {};
    if (typeof state.hidden === 'boolean') sleep(state.hidden);
    const menus = state.route !== 'game', name = menus || !GROOVES[state.groove] ? 'home' : state.groove, section = sectionFor(menus, state);
    if (!state.hidden) hintKey(name, section);
    if (state.hidden || broken || !context || context.state === 'closed' || !(root.OfflineAudioContext || root.webkitOfflineAudioContext)) return snapshot();
    if (!musicOn || !enabled) { stopMusic(0.4); return snapshot(); }
    if (context.state !== 'running') return snapshot();
    ensureMixer();
    if (sends && !mixer.sent) { mixer.out.connect(sends.mid); mixer.sent = true; }
    const now = context.currentTime, dt = clamp(now - warm.at, 0, 0.5); warm.at = now;
    const ended = !menus && Boolean(state.result || state.over), superBloom = Boolean(state.superBloom) && !menus;
    warm.heat = Math.max(menus ? 0 : clamp(num(state.heat), 0, 2), warm.heat - dt * HEAT_FALL);
    warm.threat = Math.max(menus ? 0 : clamp(num(state.threat), 0, 2), warm.threat - dt * THREAT_FALL);
    pendingKeys = new Set();
    if (ended) {
      aheadKeys = new Set();
      // The result card plays its own music: the section fades out over .6 s, and the next board starts fresh.
      if (band) { leave(band, 0.6); band = null; }
      queue.length = 0;
    } else {
      // A new groove (or a board that has not started its music yet) starts straight on the section it wants.
      if (!band || band.name !== name || (band.origin === null && band.section !== section)) {
        if (band) leave(band, 0.6);
        band = newBand(name, section);
        for (let i = queue.length - 1; i >= 0; i--) if (queue[i].name !== name) queue.splice(i, 1);
      }
      if (band.prev && now >= band.origin + HANDOFF) band.prev = null;
      const on = layersFor(menus, warm.heat, warm.threat, superBloom, Boolean(state.boss));
      for (const layer of LAYERS) {
        if (on[layer]) band.wanted[layer] = now;
        else if (!menus && layer !== 'fever' && !(superBloom && HARMONY_LAYERS.includes(layer)) && band.targets[layer] > 0 && now - band.wanted[layer] < RELEASE_BEATS * band.beat) on[layer] = true;
      }
      want(name, band.section, 'bed', 0);
      LAYERS.forEach((layer, index) => want(name, band.section, layer, (on[layer] ? 1 : 20) + index));
      // A change of section waits until every loop it needs is ready, then hands over on the next downbeat; until
      // then the music stays on the section it has.
      if (band.section !== section && band.origin !== null && (now >= band.origin || (section === 'boss' && band.prev))) {
        const needed = LAYERS.filter(layer => layer === 'bed' || on[layer]).map(layer => keyOf(name, section, layer));
        pendingKeys = new Set(needed);
        LAYERS.forEach((layer, index) => { if (layer === 'bed' || on[layer]) want(name, section, layer, 10 + index); });
        if (needed.every(key => cache.has(key))) { pendingKeys = new Set(); handOff(band, section); }
      }
      // The next sections render lazily, ahead of need: B from two waves before it arrives, the guardian's once the
      // boss is near (state.bossSoon).
      const ahead = [];
      if (!menus && band.section === 'A' && num(state.wave) >= B_WAVE - B_AHEAD) ahead.push(['B', 40]);
      if (!menus && band.section !== 'boss' && state.bossSoon) ahead.push(['boss', 30]);
      aheadKeys = new Set();
      for (const [next, priority] of ahead) LAYERS.forEach((layer, index) => { aheadKeys.add(keyOf(name, next, layer)); want(name, next, layer, priority + index); });
      for (const layer of LAYERS) band.targets[layer] = on[layer] ? MIX[layer] : 0;
      attachReady(band);
      liftBand(band, superBloom ? LIFT : 1);
      for (const layer of LAYERS) setLayer(band, layer, band.targets[layer]);
      for (const layer of Object.values(band.layers)) touch(layer.key);
    }
    ambienceFrame(name, !menus && !ended);
    setLevel(menus ? MENU_LEVEL : state.paused ? PAUSE_LEVEL : 1);
    const base = !menus && state.paused ? PAUSE_CUTOFF : OPEN_CUTOFF;
    if (mixer.base !== base) { mixer.base = base; planFilter(0.12); }
    return snapshot();
  }

  root.BloomSound = {
    wake,
    setEnabled(value) {
      const changed = enabled !== Boolean(value); enabled = Boolean(value);
      waiting = [];
      if (!enabled) { for (const voice of voices) release(voice); if (context && context.state !== 'closed') stopMusic(0.1); }
      if (master && context && context.state !== 'closed') fadeMaster(enabled ? LEVEL : 0);
      if (changed && enabled) wake();
    },
    // The soundtrack's own switch. Off fades it out and stops rendering; on lets the next frame bring it back.
    setMusic(on) {
      musicOn = Boolean(on);
      if (!musicOn && context && context.state !== 'closed') stopMusic(0.4);
    },
    // Sweeps the music's lowpass down (amount 0..1 of the way to 300 Hz) and back after `seconds`.
    muffle(amount, seconds) {
      if (!context || !mixer || context.state !== 'running') return;
      const depth = clamp(num(amount), 0, 1), hold = clamp(num(seconds), 0, 4);
      mixer.muffle = { until: context.currentTime + 0.08 + hold, low: MUFFLE_FROM * (1 - depth) + 300 };
      try { planFilter(0.08); } catch (_) { /* The filter sweep is decoration. */ }
    },
    // The app calls frame every frame, before the board steps, so a music failure must never escape it.
    music: {
      frame(state) {
        try { return musicFrame(state); } catch (_) { giveUp(); return snapshot(); }
      },
      stop() { if (context && context.state !== 'closed') stopMusic(0.4); return snapshot(); },
      // For QA tools only (listening excerpts, render timing): renders one loop on its own and resolves to its buffer.
      debug: { render: (name, section, layer) => { wake(); return render(name, section, layer); }, layers: LAYERS, stems: STEMS, mix: MIX, place: PLACE, grooves: GROOVES }
    },
    play
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
