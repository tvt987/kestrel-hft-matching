import type { TradingActivityPhaseId } from "./tradingActivityDirector";

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues(cancelTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike): unknown;
  disconnect(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  onended: (() => void) | null;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface StereoPannerNodeLike extends AudioNodeLike {
  readonly pan: AudioParamLike;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState | string;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  createStereoPanner?: () => StereoPannerNodeLike;
  resume(): Promise<void> | void;
  suspend(): Promise<void> | void;
  close(): Promise<void> | void;
}

export type AudioContextFactory = () => AudioContextLike | null;

export interface KestrelAudioFoleyOptions {
  readonly createAudioContext?: AudioContextFactory;
  readonly attachGlobalListeners?: boolean;
}

export interface KestrelAudioTickInput {
  readonly phase: TradingActivityPhaseId;
  readonly luldHalted: boolean;
  readonly throughputNorm: number; // [0..1]
  readonly sweepBurst: number; // [0..1]
}

export interface KestrelAudioFoleySnapshot {
  readonly enabled: boolean;
  readonly audible: boolean;
  readonly contextCreated: boolean;
  readonly suspendedByLifecycle: boolean;
  readonly disposed: boolean;
  readonly lastPhase: TradingActivityPhaseId;
}

function defaultCreateAudioContext(): AudioContextLike | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (typeof Ctor !== "function") return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/**
 * Deterministic PRNG for procedural colocation noise & micro-click pitch jitter
 * (zero Math.random drift, zero external audio assets, 100% CSP-safe).
 */
function nextPrng(seed: number): number {
  let x = seed | 0;
  x ^= x << 13;
  x ^= x >>> 17;
  x ^= x << 5;
  return x >>> 0;
}

/**
 * Wave 19G Opt-In Procedural Web Audio HFT Exchange Floor Foley:
 * - Strictly MUTED by default (creates ZERO AudioContext until user explicitly enables Sound).
 * - Synthesizes:
 *   1) Quiet colocation server-cage bed (filtered airflow noise + subtle 110Hz/220Hz bus hum)
 *   2) Crisp high-frequency Bid/Ask order-match micro-clicks modulated by book throughput
 *   3) Sweep-burst resonant synth pulse on aggressive liquidity sweeps
 *   4) Clean circuit-breaker / auction-cross bell chime on choreography & LULD phase transitions
 * - Auto-silences immediately on `tvt:pause-bg-webgl`, `document.hidden`, Docs drawer open,
 *   user pause, or `dispose()`, with a safe no-op fallback if AudioContext is absent.
 */
export class KestrelAudioFoley {
  private readonly contextFactory: AudioContextFactory;
  private readonly attachListeners: boolean;

  private ctx: AudioContextLike | null = null;
  private masterGain: GainNodeLike | null = null;
  private bedGain: GainNodeLike | null = null;
  private bedNoiseSource: AudioBufferSourceNodeLike | null = null;
  private bedHumOscA: OscillatorNodeLike | null = null;
  private bedHumOscB: OscillatorNodeLike | null = null;
  private bedFilter: BiquadFilterNodeLike | null = null;

  private enabled = false;
  private docHidden = false;
  private externalBgPaused = false;
  private userPaused = false;
  private docsOpen = false;
  private disposed = false;

  private lastPhase: TradingActivityPhaseId = "market-make";
  private clickAccumulatorSec = 0;
  private clickCount = 0;
  private prngState = 430425077;

  public constructor(options: KestrelAudioFoleyOptions = {}) {
    this.contextFactory = options.createAudioContext ?? defaultCreateAudioContext;
    this.attachListeners = options.attachGlobalListeners ?? true;

    if (this.attachListeners) {
      if (typeof document !== "undefined") {
        this.docHidden = document.hidden;
        document.addEventListener("visibilitychange", this.onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.addEventListener("tvt:pause-bg-webgl", this.onPauseBgWebgl);
      }
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isAudible(): boolean {
    return (
      !this.disposed &&
      this.enabled &&
      !this.docHidden &&
      !this.externalBgPaused &&
      !this.userPaused &&
      !this.docsOpen &&
      this.ctx !== null
    );
  }

  public getSnapshot(): KestrelAudioFoleySnapshot {
    const lifecycleBlocked =
      this.docHidden || this.externalBgPaused || this.userPaused || this.docsOpen;
    return {
      enabled: this.enabled,
      audible: this.isAudible(),
      contextCreated: this.ctx !== null,
      suspendedByLifecycle: lifecycleBlocked,
      disposed: this.disposed,
      lastPhase: this.lastPhase,
    };
  }

  /**
   * User gesture entry point: lazily creates AudioContext on first enable only.
   * Returns true if audio is now enabled (even if temporarily silenced by lifecycle).
   */
  public setEnabled(nextEnabled: boolean): boolean {
    if (this.disposed) return false;
    if (!nextEnabled) {
      this.enabled = false;
      this.syncAudioGate();
      return false;
    }

    if (!this.ensureContextCreated()) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.syncAudioGate();

    if (this.isAudible()) {
      this.playPhaseChime(this.lastPhase, false);
    }
    return true;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  public setUserPaused(paused: boolean): void {
    if (this.disposed || this.userPaused === paused) return;
    this.userPaused = paused;
    this.syncAudioGate();
  }

  public setDocsOpen(open: boolean): void {
    if (this.disposed || this.docsOpen === open) return;
    this.docsOpen = open;
    this.syncAudioGate();
  }

  public setExternalBgPaused(paused: boolean): void {
    if (this.disposed || this.externalBgPaused === paused) return;
    this.externalBgPaused = paused;
    this.syncAudioGate();
  }

  public setDocumentHidden(hidden: boolean): void {
    if (this.disposed || this.docHidden === hidden) return;
    this.docHidden = hidden;
    this.syncAudioGate();
  }

  public notifyPhaseTransition(phase: TradingActivityPhaseId, luldHalted: boolean): void {
    const effectivePhase: TradingActivityPhaseId = luldHalted ? "kill-switch" : phase;
    this.lastPhase = effectivePhase;
    if (!this.isAudible()) return;
    this.playPhaseChime(effectivePhase, luldHalted);
  }

  public triggerSweepPulse(intensity = 1.0): void {
    if (!this.isAudible() || !this.ctx || !this.masterGain) return;
    const clamped = Math.max(0.15, Math.min(1.0, intensity));
    const now = this.ctx.currentTime;

    try {
      const oscA = this.ctx.createOscillator();
      const oscB = this.ctx.createOscillator();
      const filt = this.ctx.createBiquadFilter();
      const env = this.ctx.createGain();

      oscA.type = "triangle";
      oscB.type = "sine";
      oscA.frequency.setValueAtTime(420, now);
      oscA.frequency.exponentialRampToValueAtTime(1280, now + 0.12);
      oscB.frequency.setValueAtTime(840, now);
      oscB.frequency.exponentialRampToValueAtTime(1920, now + 0.12);

      filt.type = "bandpass";
      filt.frequency.setValueAtTime(1600, now);
      filt.Q.setValueAtTime(2.4, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.075 * clamped, now + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.155);

      oscA.connect(filt);
      oscB.connect(filt);
      filt.connect(env);
      env.connect(this.masterGain);

      oscA.onended = () => {
        try {
          oscA.disconnect();
          oscB.disconnect();
          filt.disconnect();
          env.disconnect();
        } catch {
          // Ignore teardown on closed context
        }
      };

      oscA.start(now);
      oscB.start(now);
      oscA.stop(now + 0.165);
      oscB.stop(now + 0.165);
    } catch {
      // Safe no-op fallback
    }
  }

  /**
   * Called from the existing clamped rAF loop (zero separate setInterval timers).
   * Schedules crisp Bid/Ask match micro-clicks modulated by book throughput & phase.
   */
  public tick(rawDtSec: number, input: KestrelAudioTickInput): void {
    if (!this.isAudible() || !this.ctx || !this.masterGain) return;
    if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) return;

    const dt = Math.min(0.05, rawDtSec);
    const effectivePhase: TradingActivityPhaseId = input.luldHalted ? "kill-switch" : input.phase;
    const throughput = Math.max(0.05, Math.min(1.0, input.throughputNorm));

    // Gently modulate colocation cage bed warmth with activity intensity
    if (this.bedGain && this.bedFilter) {
      const now = this.ctx.currentTime;
      const bedTarget =
        effectivePhase === "kill-switch"
          ? 0.018
          : effectivePhase === "sweep-burst"
            ? 0.032
            : 0.024;
      const filterFreq =
        effectivePhase === "sweep-burst" ? 490 : effectivePhase === "kill-switch" ? 260 : 370;
      try {
        this.bedGain.gain.setTargetAtTime(bedTarget, now, 0.08);
        this.bedFilter.frequency.setTargetAtTime(filterFreq, now, 0.08);
      } catch {
        // Ignore
      }
    }

    // Cadence modulated by book throughput + active choreography phase
    const baseRateHz =
      effectivePhase === "sweep-burst"
        ? 11.0 + throughput * 8.5
        : effectivePhase === "spread-tight"
          ? 5.5 + throughput * 4.0
          : effectivePhase === "kill-switch"
            ? 1.4 + throughput * 0.8
            : 4.0 + throughput * 5.0;

    const intervalSec = 1 / Math.max(0.8, baseRateHz);
    this.clickAccumulatorSec += dt;

    if (this.clickAccumulatorSec >= intervalSec) {
      this.clickAccumulatorSec %= intervalSec;
      this.prngState = nextPrng(this.prngState);
      const u = (this.prngState & 0xffff) / 65535;
      const isBid = (this.clickCount++ & 1) === 0;
      const clampedBurst = Math.max(0, Math.min(1, input.sweepBurst));
      this.playOrderMatchClick(isBid, effectivePhase, u, clampedBurst);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;

    if (this.attachListeners) {
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", this.onVisibilityChange);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("tvt:pause-bg-webgl", this.onPauseBgWebgl);
      }
    }

    try {
      this.bedNoiseSource?.stop();
    } catch {
      // Ignore already stopped
    }
    try {
      this.bedHumOscA?.stop();
    } catch {
      // Ignore
    }
    try {
      this.bedHumOscB?.stop();
    } catch {
      // Ignore
    }
    try {
      this.bedNoiseSource?.disconnect();
      this.bedHumOscA?.disconnect();
      this.bedHumOscB?.disconnect();
      this.bedFilter?.disconnect();
      this.bedGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // Ignore
    }

    const closingCtx = this.ctx;
    this.ctx = null;
    this.masterGain = null;
    this.bedGain = null;
    this.bedNoiseSource = null;
    this.bedHumOscA = null;
    this.bedHumOscB = null;
    this.bedFilter = null;

    if (closingCtx) {
      try {
        void closingCtx.close();
      } catch {
        // Ignore close errors
      }
    }
  }

  private ensureContextCreated(): boolean {
    if (this.ctx) return true;
    const created = this.contextFactory();
    if (!created) return false;

    try {
      const master = created.createGain();
      master.gain.setValueAtTime(0.0, created.currentTime);
      master.connect(created.destination);

      // Quiet colocation server-cage bed: 2-second looping brownian-weighted airflow noise
      const sr = Math.max(8000, created.sampleRate || 44100);
      const length = Math.min(sr * 2, 96000);
      const noiseBuf = created.createBuffer(1, length, sr);
      const data = noiseBuf.getChannelData(0);
      let seed = 1546617315;
      let acc = 0;
      for (let i = 0; i < data.length; i++) {
        seed = nextPrng(seed);
        const white = (seed & 0xffff) / 32767.5 - 1.0;
        acc = (acc + 0.045 * white) / 1.045;
        data[i] = Math.max(-1, Math.min(1, acc * 2.2));
      }

      const noiseSrc = created.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      const filter = created.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(360, created.currentTime);
      filter.Q.setValueAtTime(0.7, created.currentTime);

      const bedGain = created.createGain();
      bedGain.gain.setValueAtTime(0.024, created.currentTime);

      noiseSrc.connect(filter);
      filter.connect(bedGain);
      bedGain.connect(master);

      // Subtle 110Hz & 220Hz colocation power-bus hum
      const humGain = created.createGain();
      humGain.gain.setValueAtTime(0.007, created.currentTime);
      humGain.connect(master);

      const humA = created.createOscillator();
      humA.type = "sine";
      humA.frequency.setValueAtTime(110, created.currentTime);
      humA.connect(humGain);

      const humB = created.createOscillator();
      humB.type = "sine";
      humB.frequency.setValueAtTime(220, created.currentTime);
      humB.connect(humGain);

      noiseSrc.start(created.currentTime);
      humA.start(created.currentTime);
      humB.start(created.currentTime);

      this.ctx = created;
      this.masterGain = master;
      this.bedGain = bedGain;
      this.bedFilter = filter;
      this.bedNoiseSource = noiseSrc;
      this.bedHumOscA = humA;
      this.bedHumOscB = humB;
      return true;
    } catch {
      try {
        void created.close();
      } catch {
        // Ignore
      }
      return false;
    }
  }

  private syncAudioGate(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const audible = this.isAudible();

    try {
      this.masterGain.gain.cancelScheduledValues(now);
      if (audible) {
        if (this.ctx.state === "suspended") {
          void this.ctx.resume();
        }
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(0.72, now + 0.06);
      } else {
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(0.0, now + 0.025);
        if (this.ctx.state === "running") {
          void this.ctx.suspend();
        }
      }
    } catch {
      // Safe no-op fallback
    }
  }

  private playOrderMatchClick(
    isBid: boolean,
    phase: TradingActivityPhaseId,
    jitter01: number,
    sweepBurst: number
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    try {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      // Bid = crisp emerald lower register (~2.1-2.6kHz); Ask = crisp crimson upper register (~3.0-3.8kHz)
      const baseHz =
        phase === "kill-switch"
          ? 780 + jitter01 * 180
          : phase === "spread-tight"
            ? isBid
              ? 1760 + jitter01 * 120
              : 2640 + jitter01 * 120
            : isBid
              ? 2150 + jitter01 * 480
              : 3050 + jitter01 * 720;

      osc.type = phase === "sweep-burst" ? "triangle" : "sine";
      osc.frequency.setValueAtTime(baseHz, now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(220, baseHz * 0.62), now + 0.018);

      filter.type = "highpass";
      filter.frequency.setValueAtTime(phase === "kill-switch" ? 320 : 1200, now);

      const peakGain =
        phase === "kill-switch"
          ? 0.018
          : (0.026 + sweepBurst * 0.022) * (phase === "sweep-burst" ? 1.15 : 0.92);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(peakGain, now + 0.0025);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);

      osc.connect(filter);
      filter.connect(env);

      let panner: StereoPannerNodeLike | null = null;
      if (typeof this.ctx.createStereoPanner === "function") {
        panner = this.ctx.createStereoPanner();
        panner.pan.setValueAtTime(isBid ? -0.32 : 0.32, now);
        env.connect(panner);
        panner.connect(this.masterGain);
      } else {
        env.connect(this.masterGain);
      }

      osc.onended = () => {
        try {
          osc.disconnect();
          filter.disconnect();
          env.disconnect();
          panner?.disconnect();
        } catch {
          // Ignore
        }
      };

      osc.start(now);
      osc.stop(now + 0.026);
    } catch {
      // Safe no-op fallback
    }
  }

  private playPhaseChime(phase: TradingActivityPhaseId, luldHalted: boolean): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;

    if (luldHalted || phase === "kill-switch") {
      // Double-tone exchange circuit-breaker clamp bell (659Hz -> 440Hz)
      this.scheduleBellPartial(659.25, now, 0.24, 0.075, "triangle");
      this.scheduleBellPartial(1318.5, now, 0.16, 0.028, "sine");
      this.scheduleBellPartial(440.0, now + 0.12, 0.30, 0.08, "triangle");
      this.scheduleBellPartial(880.0, now + 0.12, 0.18, 0.026, "sine");
      return;
    }

    if (phase === "sweep-burst") {
      // Ascending liquidity sweep synth triad + resonant pulse
      this.scheduleBellPartial(587.33, now, 0.18, 0.055, "triangle");
      this.scheduleBellPartial(880.0, now + 0.055, 0.20, 0.058, "triangle");
      this.scheduleBellPartial(1174.66, now + 0.11, 0.24, 0.062, "sine");
      this.triggerSweepPulse(0.85);
      return;
    }

    if (phase === "spread-tight") {
      // Clean auction-cross exchange bell chime (C6 fundamental + crystalline bell overtones)
      this.scheduleBellPartial(1046.5, now, 0.44, 0.072, "sine");
      this.scheduleBellPartial(2093.0, now, 0.28, 0.032, "sine");
      this.scheduleBellPartial(3139.5, now, 0.16, 0.014, "sine");
      return;
    }

    // Market-make nominal open-book ping
    this.scheduleBellPartial(880.0, now, 0.22, 0.048, "sine");
    this.scheduleBellPartial(1318.5, now + 0.04, 0.22, 0.036, "sine");
  }

  private scheduleBellPartial(
    freqHz: number,
    startTime: number,
    durationSec: number,
    peakGain: number,
    oscType: OscillatorType
  ): void {
    if (!this.ctx || !this.masterGain) return;
    try {
      const osc = this.ctx.createOscillator();
      const env = this.ctx.createGain();
      osc.type = oscType;
      osc.frequency.setValueAtTime(freqHz, startTime);

      env.gain.setValueAtTime(0.0001, startTime);
      env.gain.linearRampToValueAtTime(peakGain, startTime + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSec);

      osc.connect(env);
      env.connect(this.masterGain);

      osc.onended = () => {
        try {
          osc.disconnect();
          env.disconnect();
        } catch {
          // Ignore
        }
      };

      osc.start(startTime);
      osc.stop(startTime + durationSec + 0.015);
    } catch {
      // Safe no-op fallback
    }
  }

  private readonly onVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    this.docHidden = document.hidden;
    this.syncAudioGate();
  };

  private readonly onPauseBgWebgl = (ev: Event): void => {
    const detail = (ev as CustomEvent<{ paused?: boolean } | boolean | null>).detail;
    if (typeof detail === "boolean") {
      this.externalBgPaused = detail;
    } else if (detail && typeof detail === "object" && typeof detail.paused === "boolean") {
      this.externalBgPaused = detail.paused;
    } else {
      this.externalBgPaused = !this.externalBgPaused;
    }
    this.syncAudioGate();
  };
}
