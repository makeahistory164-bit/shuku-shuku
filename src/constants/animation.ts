export const COMPLETION_ANIMATION_TIMINGS_MS = {
  checkFeedback: 100,
  routeTransition: 300,
  pickup: 400,
  walk: 600,
  feed: 500,
  fireTransition: 600,
  celebrate: 500,
} as const;

export const COMPLETION_ANIMATION_TOTAL_MS =
  COMPLETION_ANIMATION_TIMINGS_MS.pickup +
  COMPLETION_ANIMATION_TIMINGS_MS.walk +
  COMPLETION_ANIMATION_TIMINGS_MS.feed +
  COMPLETION_ANIMATION_TIMINGS_MS.fireTransition +
  COMPLETION_ANIMATION_TIMINGS_MS.celebrate;

export const IDLE_ANIMATION = {
  minDelayMs: 1200,
  maxDelayMs: 2600,
  frameMs: 520,
} as const;
