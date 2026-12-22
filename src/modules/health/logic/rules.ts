/**
 * Every threshold and share of the digestion log, the phase plan, Ramadan,
 * travelling and the strength guard, in one place. What people may want to
 * change lives in the settings instead (their defaults are here too).
 */

/** The digestion log. Bloating is scored 0 to 5. */
export const DIGESTION_RULES = {
  /** Days with a bloat score before any analysis is shown. */
  readyDays: 14,
  /** Analysis looks this many days back. */
  windowDays: 60,
  /** Each side of a comparison needs this many days. */
  minDays: 3,
  /** Foods from the food app: bloat points between the two kinds of day worth naming. */
  minGap: 0.5,
  /** How many foods from the food app to name. */
  top: 3,
  /** A supplement: scored days before the first one and from it on before a verdict. */
  trialDays: 5,
  /** A difference of this many bloat points either way is a verdict. */
  trialGap: 0.5,
  /** From this score the scale and the tape probably lie today. */
  highBloat: 4,
  /** The bathroom numbers and the summary for the doctor cover this many days. */
  summaryDays: 30,
  /** Days with an answer before "days a week" is worked out. */
  minAnsweredDays: 7,
  /** Supplements are counted up to this many a day. */
  maxSupplementCount: 20,
} as const;

export type DigestionRules = typeof DIGESTION_RULES;

/**
 * How much a waist counts by the bathroom: after it the belly is empty, so in
 * full; before it, half. A weight is never touched by this.
 */
export const BEFORE_BATHROOM_WORTH = 0.5;

/** The phase plan. */
export const PHASE_RULES = {
  /** From this many days ahead, the next phase reaches the morning brief. */
  briefDays: 7,
  /** A new phase reaches its calories over this many days (the setting's default; 3 to 5). */
  rampDays: 4,
  rampChoices: [3, 4, 5],
  /** Plans reach this far ahead. */
  maxAheadDays: 730,
} as const;

/** Ramadan mode. The shares, the suhoor's protein, the water and the gym delay are editable; these are the defaults and bounds. */
export const RAMADAN_RULES = {
  /** The day's calories and protein over the three meals, in percent. */
  shares: { iftar: 40, midnight: 25, suhoor: 35 },
  /** Each meal keeps at least this share and at most that one; steps of 5. */
  minSharePct: 10,
  maxSharePct: 60,
  shareStepPct: 5,
  /** The suhoor carries at least this much protein, for the long day ahead. */
  suhoorProteinMinG: 35,
  /** Water between the iftar and Fajr, counted by the glass. */
  waterTargetMl: 2500,
  waterGlassMl: 250,
  /** On training days, the gym this long after the iftar. */
  gymAfterIftarMin: 90,
  /** Suhoor this long before Fajr, so it's eaten before the fast starts. */
  suhoorBeforeFajrMin: 45,
  /** Meal times rounded to this. */
  roundMin: 15,
  /** The card shows from this many days before the first fast. */
  previewDays: 7,
  /** Minute offsets to match the local mosque's calendar. */
  maxOffsetMin: 30,
} as const;

/** The strength guard: is a cut taking muscle? */
export const STRENGTH_RULES = {
  /** Strength now: the mean e1RM of the lift's last this many sessions. */
  averageSessions: 3,
  /** Strength before: the mean e1RM in this many days before the cut. */
  baselineDays: 14,
  /** With no session in those days, the last ones within this many days before it. */
  baselineFallbackDays: 42,
  /** Maintenance longer than this between two cuts makes them two, not one with a break in it. */
  maxBreakDays: 56,
  /** Down more than this (%): think about more calories or a diet break. */
  warnPct: 5,
  /** Down more than this (%): add calories now. */
  strongPct: 8,
  /** The stronger alert's addition to the day, kcal. */
  raiseKcal: [150, 200],
  /** Sessions on days marked with these don't count: they say nothing about muscle. */
  unreliableReasons: ['sick', 'poorSleep'],
  /** In a bulk, the chart goes back this many weeks. */
  chartWeeks: 16,
  /** Lifts offered for tracking: trained in the last this many days. */
  offerDays: 120,
  /** With nothing picked: this many of the main lifts, those trained the most. */
  defaultLifts: 4,
} as const;
