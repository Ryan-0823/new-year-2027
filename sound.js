/* =========================================================
   纯 Web Audio API 跨年氛围音效引擎（零外部音频依赖）
   包含：翻页轻响、十秒微光报时、零点钟声、烟花升空与绽放裂响
   ========================================================= */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.noiseBuffer = null;
    this.enabled = false;
    this.lastBurstTime = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return false;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.65;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this._createNoiseBuffer(1.2);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return true;
  }

  _createNoiseBuffer(durationSec) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  toggle() {
    if (!this.enabled) {
      if (!this.ensureContext()) return false;
      this.enabled = true;
      this.playFlip(0.45);
      return true;
    } else {
      this.enabled = false;
      return false;
    }
  }

  /** 机械翻页卡片轻柔声响 */
  playFlip(volume = 0.22) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1650, now);
    filter.Q.setValueAtTime(2.6, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume * 0.16, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.042);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + 0.05);
  }

  /** 最后 10 秒空灵倒数微音 */
  playCountdownTick(secLeft) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    // 温和的五声音阶微升，营造期待感而不刺耳
    const freqMap = {
      10: 523.25,
      9: 523.25,
      8: 587.33,
      7: 587.33,
      6: 659.25,
      5: 659.25,
      4: 783.99,
      3: 783.99,
      2: 880.0,
      1: 1046.5,
    };
    const freq = freqMap[secLeft] || 659.25;

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);

    const harmonic = this.ctx.createOscillator();
    harmonic.type = 'triangle';
    harmonic.frequency.setValueAtTime(freq * 2, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);

    const hGain = this.ctx.createGain();
    hGain.gain.setValueAtTime(0.0001, now);
    hGain.gain.linearRampToValueAtTime(0.025, now + 0.01);
    hGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    osc.connect(gain);
    harmonic.connect(hGain);
    gain.connect(this.masterGain);
    hGain.connect(this.masterGain);

    osc.start(now);
    harmonic.start(now);
    osc.stop(now + 0.6);
    harmonic.stop(now + 0.35);
  }

  /** 2027 零点钟声和弦 */
  playMidnightChime() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [261.63, 392.0, 523.25, 659.25, 783.99, 1046.5];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.065;
      const osc = this.ctx.createOscillator();
      osc.type = idx < 2 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(idx < 2 ? 0.14 : 0.09, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 3.4);

      osc.connect(gain);
      gain.connect(this.masterGain);

      osc.start(start);
      osc.stop(start + 3.6);
    });
  }

  /** 烟花升空轻啸 */
  playLaunch() {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(550, now);
    filter.frequency.exponentialRampToValueAtTime(1900, now + 0.34);
    filter.Q.setValueAtTime(4.5, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.04, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);

    src.start(now);
    src.stop(now + 0.38);
  }

  /** 烟花绽放（柔和低频闷响 + 细腻星尘裂响） */
  playBurst(intensity = 0.8) {
    if (!this.enabled || !this.ctx) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBurstTime < 0.09) return;
    this.lastBurstTime = now;

    // 1. 远空低沉闷响
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(125 + Math.random() * 35, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.34);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(0.2 * intensity, now + 0.012);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.45);

    // 2. 绽放扩散气浪
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const lpf = this.ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(1500, now);
    lpf.frequency.exponentialRampToValueAtTime(280, now + 0.48);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.0001, now);
    nGain.gain.linearRampToValueAtTime(0.14 * intensity, now + 0.015);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);

    src.connect(lpf);
    lpf.connect(nGain);
    nGain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.56);

    // 3. 细腻星尘劈啪微光声（延迟散落）
    const crackleCount = Math.floor(3 + intensity * 4);
    for (let i = 0; i < crackleCount; i++) {
      const t = now + 0.14 + Math.random() * 0.46;
      const cSrc = this.ctx.createBufferSource();
      cSrc.buffer = this.noiseBuffer;

      const hpf = this.ctx.createBiquadFilter();
      hpf.type = 'highpass';
      hpf.frequency.setValueAtTime(3400 + Math.random() * 2200, t);

      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.0001, t);
      cGain.gain.linearRampToValueAtTime(0.032 * intensity, t + 0.004);
      cGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);

      cSrc.connect(hpf);
      hpf.connect(cGain);
      cGain.connect(this.masterGain);
      cSrc.start(t);
      cSrc.stop(t + 0.05);
    }
  }
}

window.SoundEngine = SoundEngine;
