import { PULSE } from '../config/pulse';
import { audioClock, rawPerc, synth } from './feel';

/** What the beat needs to know about the kitchen, each frame. */
export interface PulseState {
  /** A shift is running (not paused, not between shifts). */
  playing: boolean;
  /** Which fryer slots have a basket in the oil. */
  frying: number[];
  /** Tickets up. */
  tickets: number;
  /** The groove meter, 0..1, and whether a blunder has silenced it. */
  groove: number;
  silent: boolean;
  /** Last call has been called. */
  lastCall: boolean;
  /** Seconds left on each running timer. */
  timers: number[];
}

/**
 * The kitchen's clock. It runs on the sound card's time (so it never drifts against what you hear),
 * schedules the beat a little ahead, tells anything that asks how long until the next grid line,
 * and judges whether a moment is on the beat.
 */
export class Pulse {
  /** The title-screen switch. */
  enabled = true;
  running = false;
  bpm: number = PULSE.bpm;
  /** On-beat actions in a row. */
  streak = 0;
  /** 1 on a beat, falling away after: what the picture pumps with. */
  env = 0;
  /** Beats since this shift's beat began (whole number, for the lamps). */
  beat = -1;
  /** Called on each beat as it's heard. */
  onBeat: ((beat: number, bar: boolean) => void) | null = null;
  /** Called when a run of on-beat actions runs out. */
  onStreakEnd: (() => void) | null = null;

  private t0 = 0;
  private spb = 60 / PULSE.bpm;
  /** The next sixteenth to schedule. */
  private step = 0;
  private lastHit = -99;
  private wasSilent = false;
  private wasPlaying = false;

  constructor() {
    try {
      this.enabled = localStorage.getItem(PULSE.key) !== 'off';
    } catch {
      /* no storage */
    }
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (!on) this.stop();
    try {
      localStorage.setItem(PULSE.key, on ? 'on' : 'off');
    } catch {
      /* no storage */
    }
  }

  /** Start the beat for this shift: a bar of count-in, then it drops. */
  start(shift: number) {
    const c = audioClock();
    if (!c) return;
    this.bpm = Math.min(PULSE.bpmMax, PULSE.bpm + PULSE.bpmPerShift * Math.max(0, shift - 1));
    this.spb = 60 / this.bpm;
    this.t0 = c.now + 0.12;
    this.step = 0;
    this.beat = -1;
    this.streak = 0;
    this.lastHit = -99;
    this.wasSilent = false;
    this.wasPlaying = false;
    this.running = true;
  }

  stop() {
    this.running = false;
    this.streak = 0;
    this.env = 0;
    this.beat = -1;
  }

  /** Beats since the start, at this time on the sound card's clock. */
  private pos(t: number) {
    return (t - this.t0) / this.spb;
  }

  /** Seconds from now to the next grid line (div lines to a beat). 0 when we're on one, or it isn't running. */
  toGrid(div = 4) {
    const c = audioClock();
    if (!this.running || !c) return 0;
    const p = this.pos(c.now) * div;
    if (p < 0) return 0;
    const f = p - Math.floor(p);
    const line = this.spb / div;
    return f * line < PULSE.grace ? 0 : (1 - f) * line;
  }

  /** Seconds from now to the next bar line. */
  toBar() {
    return this.toGrid(0.25);
  }

  /**
   * Something was just done. On the beat: the run grows and a woodblock answers, a step higher each
   * time. Off it: nothing happens (and nothing is lost).
   */
  hit() {
    const c = audioClock();
    if (!this.running || !c) return 0;
    // (What you hear is behind the clock by the output's latency: judge against what was heard.)
    const p = this.pos(c.now - c.latency);
    if (p < 4 || Math.abs(p - Math.round(p)) * this.spb > PULSE.window) return 0;
    this.streak++;
    this.lastHit = p;
    const rung = PULSE.ladder[Math.min(this.streak - 1, PULSE.ladder.length - 1)] ?? 0;
    rawPerc.block(PULSE.ladderHz * 2 ** (rung / 12), 0.75 * PULSE.volume);
    return this.streak;
  }

  /** Every frame: schedule what's coming, and tell the picture about the beat that's just been heard. */
  update(s: PulseState, dt: number) {
    const c = audioClock();
    if (!this.running || !c) {
      this.env = 0;
      return;
    }
    // A blunder that silences the groove stops the band dead, with the needle dragged off; when it's over they come back in on a crash.
    if (s.silent && !this.wasSilent) {
      synth.tone(520, 0.4, 'sawtooth', 0.16, 45);
      synth.burst(0.32, 2400, 1.2, 0.2, 300);
    }
    const back = this.wasSilent && !s.silent;
    this.wasSilent = s.silent;
    const dropIn = s.playing && !this.wasPlaying && this.pos(c.now) > 4;
    this.wasPlaying = s.playing;

    const six = this.spb / 4;
    while (this.t0 + this.step * six < c.now + PULSE.ahead) {
      const d = Math.max(0, this.t0 + this.step * six - c.now);
      this.play(this.step, d, s, back || dropIn);
      this.step++;
    }

    const p = this.pos(c.now - c.latency);
    const b = Math.floor(p);
    if (b > this.beat && p >= 0) {
      this.beat = b;
      this.env = 1;
      this.onBeat?.(b, b % 4 === 0);
    } else this.env *= Math.exp(-dt * 9);
    if (this.streak && p - this.lastHit > PULSE.streakHold) {
      this.streak = 0;
      this.onStreakEnd?.();
    }
  }

  /** One sixteenth of the beat, d seconds from now. */
  private play(step: number, d: number, s: PulseState, reentry: boolean) {
    const V = PULSE.volume;
    const n = step % 16;
    const bar = Math.floor(step / 16);
    const P = rawPerc;
    // The first bar is the count-in: four clicks, climbing, and then it drops.
    if (bar === 0) {
      if (n % 4 === 0) {
        P.rim(0.8 * V, d);
        P.block(660 * 2 ** (n / 4 / 6), 0.5 * V, d);
      }
      return;
    }
    if (step === 16) {
      P.crash(0.8 * V, d);
      P.kick(V, d);
      return;
    }
    // Paused, or between shifts: a heartbeat.
    if (!s.playing) {
      if (n % 4 === 0) P.kick(PULSE.idle * V * (n === 0 ? 1 : 0.7), d);
      return;
    }
    // Four on the floor. It never stops while the shift runs.
    if (n % 4 === 0) P.kick((n === 0 ? 1 : 0.88) * V, d);
    // Silenced: the kick, alone.
    if (s.silent) return;
    if (reentry && n % 4 === 0) P.crash(0.6 * V, d);
    // Hats on the offbeat; doubled when the rail's filling up or it's last call.
    const busy = s.tickets >= PULSE.busyTickets || s.lastCall;
    if (n % 4 === 2) P.shaker(0.55 * V, d);
    else if (busy && n % 2 === 1) P.shaker(0.26 * V, d);
    // Two and four: a rim click until you've got a groove going, then the snare.
    if (n === 4 || n === 12) {
      if (s.groove >= 0.25) P.snare((0.45 + 0.35 * s.groove) * V, d);
      else P.rim(0.5 * V, d);
    }
    // Anything frying: the low tom plays the bass. Each basket in the oil brings its own instrument.
    if (s.frying.length) {
      const hz = PULSE.bass[n];
      if (hz) P.tom(hz, 0.8 * V, d);
      for (const slot of s.frying) {
        const v = PULSE.slotVoices[slot % PULSE.slotVoices.length];
        const x = v?.steps[n];
        if (!v || !x) continue;
        if (v.voice === 'conga') P.conga(x, 0.42 * V, d);
        else if (v.voice === 'block') P.block(x, 0.3 * V, d);
        else P.rim(x * 0.7 * V, d);
      }
    }
    // In the pocket: the cowbell.
    if (this.streak >= PULSE.pocket && (n === 2 || n === 6 || n === 10 || n === 14)) P.cowbell(0.24 * V, d);
    // The phrase turns over: a fill down the toms, then a crash on the one.
    const turn = bar % PULSE.phrase === PULSE.phrase - 1;
    if (turn && n >= 12) P.tom([196, 165, 131, 98][n - 12] ?? 98, 0.6 * V, d);
    if (bar % PULSE.phrase === 0 && n === 0 && bar > 1) P.crash(0.5 * V, d);
    // Last call: every bar ends in a snare roll and opens on a crash.
    if (s.lastCall) {
      if (n >= 12) P.snare((0.25 + 0.12 * (n - 12)) * V, d);
      if (n === 0) P.crash(0.35 * V, d);
    }
    // A timer about to go off is counted in: three ticks, climbing, on the beats before it.
    if (n % 4 === 0) {
      let best = 0;
      for (const left of s.timers) {
        const beats = Math.round((left - d) / this.spb);
        if (beats >= 1 && beats <= PULSE.countIn) best = Math.max(best, PULSE.countIn + 1 - beats);
      }
      if (best) P.block(1320 * 2 ** ((best - 1) / 6), 0.5 * V, d);
    }
  }
}
