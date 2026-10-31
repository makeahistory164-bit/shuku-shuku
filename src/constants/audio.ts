import type { FireState } from '@/types/models';

export const DEFAULT_AUDIO_VOLUMES = {
  ambient: 0.32,
  sfx: 0.68,
  music: 0,
} as const;

export const FIRE_AMBIENT_VOLUME_MULTIPLIER: Record<FireState, number> = {
  ember: 0.35,
  weak: 0.55,
  normal: 0.78,
  strong: 1,
};

export const CHECK_TAP_VOLUME_MULTIPLIER = 0.55;

export const SIGNATURE_VOLUME_MULTIPLIER = {
  1: 0.72,
  2: 0.9,
  3: 1,
} as const;

export const AUDIO_UPDATE_INTERVAL_MS = 500;
export const CHECK_TAP_CLEANUP_MS = 900;
export const SIGNATURE_CLEANUP_MS = 2800;
