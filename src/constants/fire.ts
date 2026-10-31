import type { FireState, TaskWeight } from '@/types/models';

export const TASK_HEAT = {
  small: 1,
  medium: 2,
  large: 3,
} as const satisfies Record<string, TaskWeight>;

export const FIRE_HEAT = {
  min: 0,
  max: 9,
} as const;

export const FIRE_STATE_THRESHOLDS: Record<FireState, { min: number; max: number }> = {
  ember: { min: 0, max: 0 },
  weak: { min: 1, max: 2 },
  normal: { min: 3, max: 5 },
  strong: { min: 6, max: 9 },
};

export const FIRE_STATE_ORDER: FireState[] = ['ember', 'weak', 'normal', 'strong'];

// 炎スプライト自体が火力ごとに大きくなるため、拡大率は控えめにしている（焚き火台は拡大しない）
export const FIRE_VISUAL_SCALE: Record<FireState, number> = {
  ember: 1,
  weak: 1,
  normal: 1.05,
  strong: 1.12,
};

export interface FireGlowConfig {
  size: number;
  opacity: number;
  offsetY: number;
}

export const FIRE_GLOW_CONFIG: Record<FireState, FireGlowConfig> = {
  ember: { size: 110, opacity: 0.48, offsetY: 4 },
  weak: { size: 140, opacity: 0.58, offsetY: 4 },
  normal: { size: 170, opacity: 0.7, offsetY: 2 },
  strong: { size: 200, opacity: 0.82, offsetY: 0 },
};

export const DEFAULT_DAY_BOUNDARY_HOUR = 4;
export const MIN_DAY_BOUNDARY_HOUR = 0;
export const MAX_DAY_BOUNDARY_HOUR = 6;
