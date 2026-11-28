export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private crowdGain: GainNode | null = null;
  private crowdSource: AudioBufferSourceNode | null = null;
  private crowdFilter: BiquadFilterNode | null = null;
  private volume = 0.75;
  private muted = false;
  private unlocked = false;

  public unlock(): void {
    if (this.unlocked && this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.volume;
    this.masterGain.connect(this.ctx.destination);
    this.unlocked = true;

    this.initCrowdAmbience();
  }

  public setVolume(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.04,
      );
    }
  }

  private initCrowdAmbience(): void {
    if (!this.ctx || !this.masterGain || this.crowdSource) return;

    // 3-second brown/pink-filtered stadium crowd murmur buffer
    const sampleRate = this.ctx.sampleRate;
    const length = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);

    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.03 * white) / 1.03;
      data[i] = lastOut * 2.8;
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 480;
    filter.Q.value = 0.7;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.0;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    source.start();

    this.crowdSource = source;
    this.crowdFilter = filter;
    this.crowdGain = gain;
  }

  public setCrowdActive(active: boolean, excitement = 0.25): void {
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const targetGain = active ? 0.06 + excitement * 0.16 : 0.015;
    const targetFreq = 420 + excitement * 520;
    this.crowdGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.25);
    this.crowdFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.3);
  }

  public playCrowdRoar(intensity = 0.8): void {
    this.unlock();
    if (!this.ctx || !this.crowdGain || !this.crowdFilter) return;
    const now = this.ctx.currentTime;
    this.crowdGain.gain.cancelScheduledValues(now);
    this.crowdGain.gain.setValueAtTime(this.crowdGain.gain.value, now);
    this.crowdGain.gain.linearRampToValueAtTime(0.18 + intensity * 0.22, now + 0.25);
    this.crowdGain.gain.exponentialRampToValueAtTime(0.08, now + 2.8);

    this.crowdFilter.frequency.cancelScheduledValues(now);
    this.crowdFilter.frequency.setValueAtTime(500, now);
    this.crowdFilter.frequency.linearRampToValueAtTime(1150, now + 0.3);
    this.crowdFilter.frequency.exponentialRampToValueAtTime(480, now + 2.6);
  }

  /**
   * Realistic Fox-40 / pea-less dual-chamber referee whistle synthesis
   */
  public playWhistle(pattern: 'short' | 'foul' | 'kickoff' | 'fulltime' = 'foul'): void {
    this.unlock();
    if (!this.ctx || !this.masterGain) return;

    const now = this.ctx.currentTime;
    if (pattern === 'short') {
      this.triggerWhistleBlast(now, 0.24, 1.0);
    } else if (pattern === 'kickoff') {
      this.triggerWhistleBlast(now, 0.55, 1.0);
    } else if (pattern === 'foul') {
      this.triggerWhistleBlast(now, 0.48, 1.0);
    } else {
      // Full-time: short, short, long
      this.triggerWhistleBlast(now, 0.22, 0.95);
      this.triggerWhistleBlast(now + 0.34, 0.22, 0.95);
      this.triggerWhistleBlast(now + 0.68, 0.72, 1.0);
    }
  }

  private triggerWhistleBlast(startTime: number, duration: number, strength: number): void {
    if (!this.ctx || !this.masterGain) return;

    // Dual slightly detuned carrier tones typical of pro referee whistles (~2750Hz & ~2960Hz)
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const lfo = this.ctx.createOscillator();
    const lfoGain = this.ctx.createGain();
    const blastGain = this.ctx.createGain();

    osc1.type = 'triangle';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(2760, startTime);
    osc2.frequency.setValueAtTime(2985, startTime);

    // Subtle trill modulation (pea flutter at ~38Hz)
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(38, startTime);
    lfoGain.gain.setValueAtTime(65, startTime);
    lfo.connect(lfoGain);
    lfoGain.connect(osc1.frequency);
    lfoGain.connect(osc2.frequency);

    // Envelope
    const peak = 0.28 * strength;
    blastGain.gain.setValueAtTime(0.0001, startTime);
    blastGain.gain.linearRampToValueAtTime(peak, startTime + 0.025);
    blastGain.gain.setValueAtTime(peak * 0.92, startTime + Math.max(0.04, duration - 0.06));
    blastGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    // Air breath noise
    const noiseLen = Math.floor(this.ctx.sampleRate * duration);
    const noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < noiseLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * 0.35;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'bandpass';
    noiseFilter.frequency.value = 3200;
    noiseFilter.Q.value = 3.0;

    osc1.connect(blastGain);
    osc2.connect(blastGain);
    noise.connect(noiseFilter);
    noiseFilter.connect(blastGain);
    blastGain.connect(this.masterGain);

    osc1.start(startTime);
    osc2.start(startTime);
    lfo.start(startTime);
    noise.start(startTime);

    const stopTime = startTime + duration + 0.02;
    osc1.stop(stopTime);
    osc2.stop(stopTime);
    lfo.stop(stopTime);
    noise.stop(stopTime);
  }

  public playKick(power = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + power * 45, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.11);

    gain.gain.setValueAtTime(0.24 * Math.min(1, 0.4 + power * 0.7), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  public playPostClang(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const freqs = [410, 635, 980];
    freqs.forEach((f, idx) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.12 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.55);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.56);
    });
  }

  public playCardSnap(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.04);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  public playUiClick(): void {
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public dispose(): void {
    try {
      this.crowdSource?.stop();
      void this.ctx?.close();
    } catch {
      // ignore
    }
    this.crowdSource = null;
    this.ctx = null;
  }
}
