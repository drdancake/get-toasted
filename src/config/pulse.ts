// The pulse: the kitchen keeps time. A fixed beat runs under the whole shift; everything you do is
// heard on its next sixteenth note (so you can't play out of time), the kitchen's own events land
// on it (timers count in, tickets print on the bar), each basket in the oil adds an instrument,
// and doing something right on the beat is rewarded. Nothing is ever lost for being off it.
// Percussion only: it has to sit under whatever the lobby is playing.

export const PULSE = {
  /** Where the on/off switch (title screen) is remembered on this machine. On unless switched off. */
  key: 'get-toasted.pulse',
  /** Beats a minute on the first shift, how much faster each shift after, and the ceiling. */
  // (92: a hip hop tempo. Dan, 2026-12-02: "the rhythm is not correct. Focus on making a hip hop beat. Hip hop syncopation." It was 124.)
  bpm: 92,
  bpmPerShift: 1.5,
  bpmMax: 102,
  /** How loud the beat is against the kitchen's own sounds (0..1). */
  volume: 0.62,
  /** Between shifts and while paused only a heartbeat is left, this loud. */
  idle: 0.3,
  /** A sound asked for this soon after a grid line (seconds) just plays; any later waits for the next line. */
  grace: 0.03,
  /** How far ahead the beat is scheduled (seconds). */
  ahead: 0.16,

  /** An action this close to a beat (seconds, either side) is on it. */
  window: 0.085,
  /** The things you do that can land on the beat. */
  actions: ['drop', 'lift', 'hook', 'toss', 'expo', 'timerStart', 'served', 'sauced', 'trayed', 'temped', 'launch'] as readonly string[],
  /** On the beat: this many points (a thousand is a dollar), times how many in a row, up to a cap. */
  points: 20,
  streakCap: 10,
  /** A run of on-beat actions lasts until this many beats go by without another. */
  streakHold: 8,
  /** Runs this long get called out. */
  milestones: [4, 8, 16, 32] as readonly number[],
  /** From this long a run, the cowbell joins. */
  pocket: 8,
  /** What an on-beat action adds to the groove meter. */
  groove: 0.012,
  /** The woodblock that answers an on-beat action climbs this ladder (semitones) as the run grows. */
  ladder: [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24] as readonly number[],
  ladderHz: 660,

  /** A timer's last beats are counted in: this many ticks before it goes off. */
  countIn: 3,
  /** Tickets print on the bar line (they wait up to a bar for it). */
  ticketsOnBar: true,
  /** With this many tickets up, the hats double. */
  busyTickets: 3,
  /** Every this many bars the phrase turns over: a fill, then a crash. */
  phrase: 8,

  /** What each basket in the oil adds, by fryer slot: a voice and where in the bar it plays (sixteenth: pitch or loudness). */
  slotVoices: [
    { voice: 'conga', steps: { 3: 233, 6: 196, 11: 262, 14: 196 } },
    { voice: 'block', steps: { 1: 880, 5: 660, 9: 880, 13: 990 } },
    { voice: 'conga', steps: { 7: 311, 10: 349, 15: 311 } },
    { voice: 'rim', steps: { 3: 0.5, 7: 0.35, 11: 0.5, 14: 0.35 } },
  ] as { voice: 'conga' | 'block' | 'rim'; steps: Record<number, number> }[],
  /** The low tom that plays the bass line while anything is frying (sixteenth: Hz). */
  bass: { 2: 55, 6: 55, 10: 65, 14: 49 } as Record<number, number>,

  /**
   * The band (Dan, 2026-12-02: "more jaunty and syncopated. Make it jazzy... the rhythm bonus should come in the
   * form of groovier instruments coming in, like there's a soul band jamming... take inspiration from Nobuo
   * Uematsu"). This replaces "percussion only". The rhythm section (drums and bass) plays the whole shift, swung.
   * The groove meter brings in the electric piano, then the horns; a run of on-beat actions brings in the organ,
   * then the vibes. Each basket in the oil still adds its own percussion.
   */
  band: true,
  /** How late the off-beat eighths land, as a fraction of a beat (0 is straight, 0.17 is a triplet shuffle). */
  // (MPC swing: the even sixteenths land a little late, about 58%. It was a triplet shuffle on the eighths, which is the wrong feel.)
  swing: 0.045,
  /**
   * The beat, two bars long, as sixteenths (0 to 15). Boom bap: the snare is on two and four and never moves;
   * the kick is what's syncopated, landing just before or after where you expect it.
   */
  kick: [[0, 7, 10], [0, 3, 10, 11]] as number[][],
  snare: [4, 12],
  /** Ghost snares (quiet), and the open hat, on the second bar only. */
  ghost: [9, 15],
  openHat: 14,
  /** The tune, a bar per row: the bass's root and the chord over it (notes as MIDI numbers, 60 = middle C). Eight bars, F major, a turnaround at the end. */
  chart: [
    { root: 41, chord: [57, 60, 62, 67] },
    { root: 46, chord: [56, 60, 62, 65] },
    { root: 41, chord: [57, 60, 62, 67] },
    { root: 43, chord: [58, 62, 65, 69] },
    { root: 38, chord: [57, 60, 65, 69] },
    { root: 43, chord: [59, 62, 65, 69] },
    { root: 43, chord: [58, 62, 65, 70] },
    { root: 36, chord: [58, 62, 64, 69] },
  ] as { root: number; chord: number[] }[],
  /** When each instrument joins: the groove meter for the piano and the horns, the run of on-beat actions for the organ and the vibes. */
  join: { keys: 0.15, horns: 0.45, organ: 4, vibes: 8 },
  /** Their levels against the drums. */
  mix: { bass: 0.5, keys: 0.2, horns: 0.17, organ: 0.1, vibes: 0.2 },

  /** How much the picture brightens on a beat, and the glow round the screen's edge (0..1). */
  pump: 0.07,
  glow: 0.55,
};
