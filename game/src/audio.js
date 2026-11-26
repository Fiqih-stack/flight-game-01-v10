// Harbour Run — procedural WebAudio: engine, wind, and spot
// effects. No audio files; everything is oscillators and filtered
// noise, built when the player first interacts (browser autoplay
// policy) and silent until then.

export function makeAudio() {
  const audio = {
    ctx: null,
    muted: false,
    engineOsc: null,
    engineOsc2: null,
    engineGain: null,
    windSrc: null,
    windGain: null,
    master: null,

    ensure() {
      if (this.ctx) {
        if (this.ctx.state === 'suspended') this.ctx.resume();
        return;
      }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(ctx.destination);

      // Engine: a sawtooth plus a second oscillator an octave up,
      // so it growls instead of buzzing flat.
      this.engineGain = ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineGain.connect(this.master);
      this.engineOsc = ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 70;
      this.engineOsc.connect(this.engineGain);
      this.engineOsc.start();
      this.engineOsc2 = ctx.createOscillator();
      this.engineOsc2.type = 'sawtooth';
      this.engineOsc2.frequency.value = 140;
      const g2 = ctx.createGain();
      g2.gain.value = 0.4;
      this.engineOsc2.connect(g2);
      g2.connect(this.engineGain);
      this.engineOsc2.start();

      // Wind: looped noise through a low-pass filter.
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      this.windSrc = ctx.createBufferSource();
      this.windSrc.buffer = buf;
      this.windSrc.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 600;
      this.windGain = ctx.createGain();
      this.windGain.gain.value = 0;
      this.windSrc.connect(filter);
      filter.connect(this.windGain);
      this.windGain.connect(this.master);
      this.windSrc.start();
    },

    // Called every frame: engine follows throttle, wind follows speed.
    update(plane, paused) {
      if (!this.ctx) return;
      const mute = this.muted || paused;
      const eg = mute ? 0 : 0.02 + plane.throttle * 0.10;
      this.engineGain.gain.setTargetAtTime(eg, this.ctx.currentTime, 0.1);
      const freq = 55 + plane.throttle * 90 + plane.speed * 0.15;
      this.engineOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.1);
      this.engineOsc2.frequency.setTargetAtTime(freq * 2, this.ctx.currentTime, 0.1);
      const wg = mute ? 0 : Math.min(0.12, (plane.speed / 185) * 0.12);
      this.windGain.gain.setTargetAtTime(wg, this.ctx.currentTime, 0.2);
    },

    blip(freq, dur, type, vol) {
      if (!this.ctx || this.muted) return;
      const ctx = this.ctx;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.value = freq;
      g.gain.setValueAtTime(vol || 0.25, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start();
      osc.stop(ctx.currentTime + dur);
    },

    ring() {
      this.blip(880, 0.25, 'sine', 0.3);
      setTimeout(() => this.blip(1320, 0.35, 'sine', 0.25), 90);
    },

    thud() {
      this.blip(90, 0.3, 'triangle', 0.5);
    },

    crash() {
      if (!this.ctx || this.muted) return;
      const ctx = this.ctx;
      const len = ctx.sampleRate * 0.4;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const g = ctx.createGain();
      g.gain.value = 0.6;
      src.connect(g);
      g.connect(this.master);
      src.start();
    },

    isMuted() {
      return this.muted;
    },

    setMuted(m) {
      this.muted = m;
    },

    // Current output levels, for the mute test: 0 when muted.
    levels() {
      if (!this.ctx) return { engine: 0, wind: 0 };
      return {
        engine: this.muted ? 0 : this.engineGain.gain.value,
        wind: this.muted ? 0 : this.windGain.gain.value,
      };
    },
  };
  return audio;
}
