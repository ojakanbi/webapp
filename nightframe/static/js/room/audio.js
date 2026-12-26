// A small original groove, synthesised in the browser: there are no audio files.
// It gets duller and quieter with distance, so a far table sounds like a far table.

const TEMPO = { house: 122, live: 94, lounge: 86 };
const CHORDS = { house: [[57, 60, 64, 67], [53, 57, 60, 64]], live: [[50, 53, 57, 60], [46, 50, 53, 57]], lounge: [[52, 55, 59, 62], [57, 60, 64, 67]] };
const hz = (n) => 440 * 2 ** ((n - 69) / 12);

export function createAudio() {
  let ctx, out, tone, noise, timer = 0, step = 0, next = 0, show = "house", started = 0;

  const setup = () => {
    ctx = new AudioContext();
    tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 6000;
    out = ctx.createGain(); out.gain.value = 0;
    const limit = ctx.createDynamicsCompressor();
    const room = ctx.createConvolver(), wet = ctx.createGain(); wet.gain.value = 0.22;
    const length = ctx.sampleRate * 1.6, tail = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = tail.getChannelData(c);
      for (let i = 0; i < length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
    room.buffer = tail;
    tone.connect(out); tone.connect(room); room.connect(wet); wet.connect(out);
    out.connect(limit); limit.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    noise.getChannelData(0).forEach((_, i, a) => { a[i] = Math.random() * 2 - 1; });
  };
  const env = (t, peak, decay) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, t); g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    g.connect(tone);
    return g;
  };
  const osc = (t, type, freq, peak, decay, slide) => {
    const o = ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + 0.09);
    o.connect(env(t, peak, decay)); o.start(t); o.stop(t + decay);
  };
  const hiss = (t, freq, peak, decay) => {
    const s = ctx.createBufferSource(); s.buffer = noise;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = freq;
    s.connect(f); f.connect(env(t, peak, decay)); s.start(t, Math.random() * 0.5, decay);
  };
  const play = (n, t) => {
    const s = n % 16, bar = Math.floor(n / 16), chord = CHORDS[show][Math.floor(bar / 2) % 2], root = chord[0] - 24;
    if (show === "house" ? s % 4 === 0 : show === "live" ? [0, 6, 10].includes(s) : [0, 10].includes(s)) osc(t, "sine", 145, 0.95, 0.32, 44);
    if (s === 4 || s === 12) { hiss(t, 1500, show === "lounge" ? 0.12 : 0.32, 0.16); }
    if (show === "house" ? s % 4 === 2 : s % 2 === 0) hiss(t, 7500, 0.13, 0.05);
    if ([0, 3, 6, 11, 14].includes(s)) osc(t, "triangle", hz(root + (s === 11 ? 7 : 0)), 0.5, 0.24);
    if (show === "lounge" ? s === 0 : [2, 7, 10].includes(s)) for (const c of chord) osc(t, "sawtooth", hz(c), 0.035, show === "lounge" ? 1.9 : 0.3);
  };
  const schedule = () => {
    const sixteenth = 15 / TEMPO[show];
    while (next < ctx.currentTime + 0.18) { play(step++, next); next += sixteenth; }
  };

  return {
    get on() { return Boolean(timer); },
    tempo: () => TEMPO[show],
    // Beats since the start: from the music when it's playing, else from the clock
    beat: (time) => (timer ? Math.max(0, ctx.currentTime - started) : time) * TEMPO[show] / 60,
    start() {
      if (!ctx) setup();
      ctx.resume();
      step = 0; started = next = ctx.currentTime + 0.05;
      out.gain.setTargetAtTime(0.5, ctx.currentTime, 0.4);
      timer = setInterval(schedule, 60);
    },
    stop() {
      clearInterval(timer); timer = 0;
      out?.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
    },
    show(name) { show = name; step = 0; if (ctx) started = next = ctx.currentTime + 0.05; },
    distance(metres) {
      if (!timer) return;
      tone.frequency.setTargetAtTime(Math.max(420, 9000 * Math.exp(-metres * 0.13)), ctx.currentTime, 0.25);
      out.gain.setTargetAtTime(Math.min(0.6, 0.72 * Math.exp(-metres * 0.055)), ctx.currentTime, 0.25);
    },
  };
}
