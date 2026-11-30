// The pulse: the kitchen keeps time. A fixed beat runs under the whole shift; everything you do is
// heard on its next sixteenth note (so you can't play out of time), the kitchen's own events land
// on it (timers count in, tickets print on the bar), each basket in the oil adds an instrument,
// and doing something right on the beat is rewarded. Nothing is ever lost for being off it.
// Percussion only: it has to sit under whatever the lobby is playing.

export const PULSE = {
  /** Where the on/off switch (title screen) is remembered on this machine. On unless switched off. */
  key: 'get-toasted.pulse',
  /** Beats a minute on the first shift, how much faster each shift after, and the ceiling. */
  bpm: 124,
  bpmPerShift: 2,
  bpmMax: 136,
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

  /** How much the picture brightens on a beat, and the glow round the screen's edge (0..1). */
  pump: 0.07,
  glow: 0.55,
};
