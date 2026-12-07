import { MaterialSurface, WeaponCategory } from '../types/ballistics';

class TacticalAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer && this.ctx) {
      const sampleRate = this.ctx.sampleRate;
      const length = Math.floor(sampleRate * 1.5);
      const buffer = this.ctx.createBuffer(1, length, sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buffer;
    }
    return this.ctx;
  }

  public unlock() {
    this.ensureContext();
  }

  public playGunshot(
    isSuppressed: boolean,
    muzzleFlashScale: number,
    category: WeaponCategory = 'rifle',
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const isHeavy =
      category === 'sniper' || category === 'shotgun' || category === 'lmg';
    const isPistol = category === 'pistol' || category === 'smg';

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = isSuppressed ? 'lowpass' : 'bandpass';
    const baseFreq = isSuppressed
      ? 620
      : isHeavy
        ? 920
        : isPistol
          ? 1550
          : 1220;
    filter.frequency.setValueAtTime(
      baseFreq * Math.min(1.45, Math.max(0.75, muzzleFlashScale)),
      now,
    );
    filter.Q.value = isSuppressed ? 1.3 : 0.65;

    const gain = ctx.createGain();
    const peak = isSuppressed
      ? 0.16
      : isHeavy
        ? 0.52
        : Math.min(0.46, 0.32 * muzzleFlashScale);
    const decay = isSuppressed ? 0.085 : isHeavy ? 0.28 : 0.19;
    gain.gain.setValueAtTime(peak, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + decay);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + decay + 0.03);

    const osc = ctx.createOscillator();
    osc.type = isSuppressed ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(
      isSuppressed ? 190 : isHeavy ? 115 : 155,
      now,
    );
    osc.frequency.exponentialRampToValueAtTime(
      isHeavy ? 32 : 44,
      now + (isHeavy ? 0.11 : 0.075),
    );

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(isSuppressed ? 0.15 : isHeavy ? 0.34 : 0.26, now);
    oscGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + (isHeavy ? 0.12 : 0.08),
    );

    osc.connect(oscGain);
    oscGain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playRocketLaunch() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    // Ignition pop
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.22);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.36, now);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(og);
    og.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.25);

    // Thruster whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.exponentialRampToValueAtTime(1450, now + 0.45);
    bp.Q.value = 0.85;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.38, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    noise.connect(bp);
    bp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.58);
  }

  public playShellCasing() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + 0.14;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(4200 + Math.random() * 900, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.032, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playBulletCrack() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2400, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    noise.connect(hp);
    hp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.055);
  }

  public playImpact(surface: MaterialSurface, isRicochet = false) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    if (isRicochet) {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      const startFreq = 1950 + Math.random() * 800;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.24);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.16, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
      return;
    }

    if (surface === 'steel' || surface === 'target' || surface === 'barrel') {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(
        surface === 'target' ? 980 : 620 + Math.random() * 140,
        now,
      );
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.16);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.18, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
      return;
    }

    if (surface === 'glass') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      noise.connect(hp);
      hp.connect(g);
      g.connect(ctx.destination);
      noise.start(now);
      noise.stop(now + 0.15);
      return;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(
      surface === 'wood' || surface === 'crate' ? 950 : 1400,
      now,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    noise.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.095);
  }

  public playExplosion(distanceM = 10) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const atten = Math.max(0.22, Math.min(1.0, 1 - (distanceM - 8) / 140));

    // 1. Primary Blast Rumble
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(750, now);
    lp.frequency.exponentialRampToValueAtTime(68, now + 1.15);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.75 * atten, now);
    ng.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    noise.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 1.3);

    // 2. Deep Sub-Bass Shockwave Punch
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(118, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.72);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.68 * atten, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    sub.connect(sg);
    sg.connect(ctx.destination);
    sub.start(now);
    sub.stop(now + 0.8);

    // 3. Secondary Shrapnel / Debris Crackle
    const crackle = ctx.createBufferSource();
    crackle.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100, now + 0.06);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.24 * atten, now + 0.06);
    cg.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    crackle.connect(bp);
    bp.connect(cg);
    cg.connect(ctx.destination);
    crackle.start(now + 0.06);
    crackle.stop(now + 0.45);
  }

  public playGrenadeBounce() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.04);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.05);
  }

  public playC4Beep(urgent = false) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(urgent ? 2350 : 1850, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playMineArm() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [950, 1420].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.07);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.1, now + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.06);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + i * 0.07);
      osc.stop(now + i * 0.07 + 0.065);
    });
  }

  public playFootstep(sprinting: boolean, crouched: boolean) {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(crouched ? 280 : sprinting ? 520 : 380, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(crouched ? 0.035 : sprinting ? 0.095 : 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    noise.connect(lp);
    lp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.07);
  }

  public playStanceChange(kind: 'prone' | 'crouch' | 'dive' | 'roll' | 'vault') {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(kind === 'dive' || kind === 'prone' ? 540 : 880, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(kind === 'dive' ? 0.22 : 0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (kind === 'dive' ? 0.24 : 0.13));
    noise.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.26);

    if (kind === 'dive' || kind === 'vault') {
      const thud = ctx.createOscillator();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(135, now);
      thud.frequency.exponentialRampToValueAtTime(48, now + 0.12);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.18, now);
      tg.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      thud.connect(tg);
      tg.connect(ctx.destination);
      thud.start(now);
      thud.stop(now + 0.14);
    }
  }

  public playScopeToggle() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1650, now);
    osc.frequency.exponentialRampToValueAtTime(2200, now + 0.03);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.04);
  }

  public playFlashbang() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.35, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.18);

    const ring = ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(3450, now);
    const rg = ctx.createGain();
    rg.gain.setValueAtTime(0.075, now);
    rg.gain.exponentialRampToValueAtTime(0.0005, now + 0.9);
    ring.connect(rg);
    rg.connect(ctx.destination);
    ring.start(now);
    ring.stop(now + 0.95);
  }

  public playSmokeHiss() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2200, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
    noise.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.9);
  }

  public playMeleeSlash() {
    const ctx = this.ensureContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1400, now);
    bp.frequency.exponentialRampToValueAtTime(420, now + 0.14);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    noise.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.17);
  }

  public playUavPing() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.14].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(idx === 0 ? 1180 : 1560, now + offset);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.095, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });
  }

  public playRadioClick() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(860, now);
    osc.frequency.setValueAtTime(1240, now + 0.035);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.055, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playHitmarker(isHeadshot: boolean) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isHeadshot ? 1720 : 1140, now);
    osc.frequency.exponentialRampToValueAtTime(
      isHeadshot ? 940 : 660,
      now + 0.055,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playReload(stage: 'out' | 'in') {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(stage === 'out' ? 320 : 480, now);
    osc.frequency.exponentialRampToValueAtTime(
      stage === 'out' ? 180 : 760,
      now + 0.06,
    );
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.095, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  public playDryFire() {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(900, now);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.085, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  }
}

export const audioEngine = new TacticalAudioEngine();
