/**
 * Gentle procedural Web Audio ambient soundscape (breeze + sparse pentatonic chimes).
 * Off by default and lazily initialized only when toggled on by a user gesture.
 */
export class AmbientSoundController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private chimeTimer: ReturnType<typeof setInterval> | null = null;
  private enabled = false;

  /** Return whether ambient audio is currently active. */
  isEnabled(): boolean {
    return this.enabled;
  }

  /** Enable or disable ambient sound cleanly on user interaction. */
  async setEnabled(next: boolean): Promise<boolean> {
    if (next === this.enabled) return this.enabled;
    if (next) {
      await this.start();
    } else {
      this.stop();
    }
    return this.enabled;
  }

  private async start(): Promise<void> {
    if (typeof window === "undefined") return;
    const AudioCtx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = this.ctx ?? new AudioCtx();
      this.ctx = ctx;
      if (ctx.state === "suspended") {
        void ctx.resume().catch(() => {});
      }

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, ctx.currentTime);
      master.gain.linearRampToValueAtTime(0.06, ctx.currentTime + 0.8);
      master.connect(ctx.destination);
      this.masterGain = master;

      // Soft low-passed brown-ish noise breeze loop
      const sampleRate = ctx.sampleRate;
      const length = sampleRate * 3;
      const buffer = ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < length; i += 1) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 1.4;
      }

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 340;

      const breezeGain = ctx.createGain();
      breezeGain.gain.value = 0.35;

      source.connect(filter);
      filter.connect(breezeGain);
      breezeGain.connect(master);
      source.start();
      this.noiseSource = source;

      // Sparse gentle pentatonic town chimes
      const notes = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25];
      this.chimeTimer = setInterval(() => {
        if (!this.enabled || !this.ctx || !this.masterGain) return;
        const freq = notes[Math.floor(Math.random() * notes.length)];
        this.playTone(freq, 0.22, 1.4);
      }, 3600);

      this.enabled = true;
    } catch {
      this.stop();
    }
  }

  /** Play a soft confirmation chime when inspecting a building while sound is enabled. */
  playSelectCue(): void {
    if (!this.enabled) return;
    this.playTone(587.33, 0.18, 0.35);
  }

  private playTone(freq: number, peakGain: number, durationSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(peakGain, now + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(env);
    env.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + durationSec + 0.05);
  }

  private stop(): void {
    this.enabled = false;
    if (this.chimeTimer) {
      clearInterval(this.chimeTimer);
      this.chimeTimer = null;
    }
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
        this.noiseSource.disconnect();
      } catch {
        // Ignore if already stopped.
      }
      this.noiseSource = null;
    }
    if (this.masterGain) {
      this.masterGain.disconnect();
      this.masterGain = null;
    }
    if (this.ctx) {
      void this.ctx.suspend().catch(() => {});
    }
  }

  /** Dispose AudioContext and timers cleanly on unmount. */
  destroy(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
