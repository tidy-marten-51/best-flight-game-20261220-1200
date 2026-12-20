// All sound is synthesised: twin-prop drone, slipstream, radio chimes and
// the thump of a crate (or an airframe) meeting the ground. No audio files.

export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineNodes = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    this.startEngine();
  }

  startEngine() {
    const ctx = this.ctx;
    const oscA = ctx.createOscillator(); oscA.type = 'sawtooth';
    const oscB = ctx.createOscillator(); oscB.type = 'square';
    const filter = ctx.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    const gain = ctx.createGain(); gain.gain.value = 0;
    oscA.connect(filter); oscB.connect(filter); filter.connect(gain); gain.connect(this.master);
    oscA.start(); oscB.start();

    // slipstream: looped filtered noise
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const nFilter = ctx.createBiquadFilter(); nFilter.type = 'bandpass'; nFilter.frequency.value = 900;
    const nGain = ctx.createGain(); nGain.gain.value = 0;
    noise.connect(nFilter); nFilter.connect(nGain); nGain.connect(this.master);
    noise.start();

    this.engineNodes = { oscA, oscB, filter, gain, nGain, nFilter };
  }

  // Called every frame while flying; throttle and speed shape the drone.
  engine(throttle, speed, onGround) {
    if (!this.ctx || !this.engineNodes) return;
    const t = this.ctx.currentTime;
    const n = this.engineNodes;
    const rpm = 38 + throttle * 62;
    n.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    n.oscB.frequency.setTargetAtTime(rpm * 2.02, t, 0.08);
    n.filter.frequency.setTargetAtTime(300 + throttle * 700, t, 0.1);
    n.gain.gain.setTargetAtTime(this.muted ? 0 : 0.028 + throttle * 0.05, t, 0.1);
    n.nGain.gain.setTargetAtTime(this.muted || onGround ? 0 : Math.min(0.06, speed / 1600), t, 0.15);
    n.nFilter.frequency.setTargetAtTime(600 + speed * 9, t, 0.15);
  }

  blip(freq, dur, type = 'sine', vol = 0.16, slideTo = null) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = freq;
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.02);
  }

  chime() { this.blip(880, 0.35, 'sine', 0.14); setTimeout(() => this.blip(1318, 0.45, 'sine', 0.12), 110); }
  ringPass() { this.blip(1046, 0.3, 'triangle', 0.16, 1568); }
  dropWhoosh() { this.blip(320, 0.5, 'sine', 0.1, 90); }
  warning() { this.blip(196, 0.16, 'square', 0.07); }
  thud(hard = false) {
    if (!this.ctx || this.muted) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const osc = ctx.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(hard ? 90 : 64, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.4);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(hard ? 0.5 : 0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
    osc.connect(gain); gain.connect(this.master);
    osc.start(t); osc.stop(t + 0.5);
  }
  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }
}
