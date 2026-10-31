import { FIRE_HEAT, FIRE_STATE_ORDER, FIRE_STATE_THRESHOLDS } from '@/constants/fire';
import type { FireState, TaskWeight } from '@/types/models';

export function clampHeat(heat: number): number {
  if (!Number.isFinite(heat)) return FIRE_HEAT.min;
  return Math.min(FIRE_HEAT.max, Math.max(FIRE_HEAT.min, Math.trunc(heat)));
}

export function calculateFireState(heat: number): FireState {
  const safeHeat = clampHeat(heat);
  const state = FIRE_STATE_ORDER.find((fireState) => {
    const threshold = FIRE_STATE_THRESHOLDS[fireState];
    return safeHeat >= threshold.min && safeHeat <= threshold.max;
  });

  return state ?? 'ember';
}

export function isFireStateUpgrade(previous: FireState, next: FireState): boolean {
  return FIRE_STATE_ORDER.indexOf(next) > FIRE_STATE_ORDER.indexOf(previous);
}

export function taskWeightToHeat(weight: TaskWeight): number {
  return weight;
}
