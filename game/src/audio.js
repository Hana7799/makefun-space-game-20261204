// Synthesized sound: no audio files, every tone is drawn live.
// A soft engine hum, scan pings, discovery chimes and honest thuds.

export class SoundBoard {
  constructor() {
    this.context = null;
    this.enabled = true;
    this.master = null;
    this.engineOsc = null;
    this.engineGain = null;
  }

  ensure() {
    if (this.context || !this.enabled) return;
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    this.context = new AudioCtor();
    this.master = this.context.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.context.destination);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled) this.setEngine(0);
    if (this.enabled) this.ensure();
    return this.enabled;
  }

  tone(freq, seconds, type = 'sine', volume = 0.16, slideTo = null, delay = 0) {
    if (!this.enabled) return;
    this.ensure();
    if (!this.context) return;
    const start = this.context.currentTime + delay;
    const osc = this.context.createOscillator();
    const gain = this.context.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + seconds);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain).connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  scan() { this.tone(880, 0.5, 'sine', 0.12, 1760); this.tone(1320, 0.4, 'sine', 0.07, 1980, 0.08); }
  discover() { [660, 880, 1320].forEach((f, i) => this.tone(f, 0.34, 'triangle', 0.14, null, i * 0.09)); }
  key() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.16, null, i * 0.12)); }
  coin() { this.tone(1568, 0.16, 'square', 0.06); this.tone(2093, 0.24, 'square', 0.05, null, 0.07); }
  mine() { this.tone(220, 0.18, 'sawtooth', 0.07, 110); this.tone(440, 0.12, 'triangle', 0.08, 330, 0.05); }
  shot() { this.tone(1200, 0.16, 'sawtooth', 0.08, 240); }
  hurt() { this.tone(160, 0.3, 'sawtooth', 0.16, 70); }
  dock() { this.tone(392, 0.4, 'triangle', 0.13); this.tone(587, 0.5, 'triangle', 0.11, null, 0.14); }
  gate() { this.tone(196, 1.1, 'sine', 0.18, 784); this.tone(294, 1.1, 'triangle', 0.12, 1174, 0.1); }
  denied() { this.tone(240, 0.22, 'square', 0.07, 180); }

  setEngine(level) {
    if (!this.enabled || !this.context) return;
    if (!this.engineOsc) {
      this.engineOsc = this.context.createOscillator();
      this.engineGain = this.context.createGain();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 52;
      this.engineGain.gain.value = 0;
      const filter = this.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 240;
      this.engineOsc.connect(filter).connect(this.engineGain).connect(this.master);
      this.engineOsc.start();
    }
    const now = this.context.currentTime;
    this.engineGain.gain.setTargetAtTime(Math.min(0.07, level * 0.07), now, 0.12);
    this.engineOsc.frequency.setTargetAtTime(52 + level * 46, now, 0.12);
  }
}
