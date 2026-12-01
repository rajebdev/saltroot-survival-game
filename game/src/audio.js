// Procedural Web Audio API synthesizer for Saltroot (zero external assets).

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.noiseBuffer = null;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  createNoiseBuffer() {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  tone(freqStart, freqEnd, duration, type = 'triangle', gainPeak = 0.12) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), now + duration);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + duration);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  noise(duration, filterFreq = 900, gainPeak = 0.1, filterType = 'bandpass') {
    if (this.muted || !this.ctx || !this.noiseBuffer || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainPeak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playSwing(isFire = false) {
    this.noise(0.11, isFire ? 540 : 1200, 0.07, 'bandpass');
    this.tone(isFire ? 260 : 340, 120, 0.09, 'sine', 0.05);
  }

  playSling() {
    this.tone(520, 210, 0.11, 'triangle', 0.09);
    this.noise(0.07, 1800, 0.06, 'highpass');
  }

  playHit(material) {
    if (material === 'wood') {
      this.tone(185, 78, 0.12, 'triangle', 0.14);
      this.noise(0.08, 720, 0.09, 'bandpass');
    } else if (material === 'stone') {
      this.tone(860, 420, 0.09, 'square', 0.07);
      this.noise(0.07, 2400, 0.08, 'highpass');
    } else if (material === 'leaf') {
      this.noise(0.1, 1600, 0.07, 'bandpass');
    } else {
      this.tone(150, 62, 0.14, 'sawtooth', 0.12);
      this.noise(0.08, 600, 0.08, 'lowpass');
    }
  }

  playPickup() {
    this.tone(520, 790, 0.1, 'sine', 0.08);
  }

  playCraft() {
    this.tone(420, 560, 0.11, 'triangle', 0.1);
    setTimeout(() => this.tone(560, 840, 0.16, 'triangle', 0.09), 70);
  }

  playBuild() {
    this.tone(170, 95, 0.15, 'triangle', 0.14);
    this.noise(0.12, 520, 0.08, 'lowpass');
  }

  playConsume() {
    this.tone(320, 480, 0.14, 'sine', 0.09);
  }

  playDodge() {
    this.noise(0.14, 650, 0.08, 'bandpass');
  }

  playPlayerHurt() {
    this.tone(145, 58, 0.22, 'sawtooth', 0.16);
    this.noise(0.14, 420, 0.11, 'lowpass');
  }

  playCreatureAttack(kind) {
    if (kind === 'slam') {
      this.tone(92, 34, 0.32, 'sawtooth', 0.18);
      this.noise(0.26, 260, 0.14, 'lowpass');
    } else if (kind === 'spore') {
      this.tone(640, 290, 0.2, 'sine', 0.08);
    } else {
      this.tone(240, 110, 0.16, 'sawtooth', 0.1);
    }
  }

  playCreatureDeath() {
    this.tone(260, 72, 0.24, 'triangle', 0.12);
  }

  playThunder() {
    this.noise(0.75, 160, 0.2, 'lowpass');
    this.tone(72, 30, 0.65, 'sine', 0.14);
  }
}
