import type { SettingKey } from '@/constants/settings';

export type TaskWeight = 1 | 2 | 3;
export type TaskStatus = 'pending' | 'done';
export type FireState = 'ember' | 'weak' | 'normal' | 'strong';

export interface Task {
  id: string;
  title: string;
  weight: TaskWeight;
  status: TaskStatus;
  assignedDate: string;
  completedAt: number | null;
  createdAt: number;
  updatedAt: number;
  sortOrder: number;
}

export interface DailyLog {
  date: string;
  heat: number;
  fireState: FireState;
  completedCount: number;
  focusSeconds: number;
  relit: boolean;
  createdAt: number;
}

export interface CampSummary {
  date: string;
  heat: number;
  fireState: FireState;
  completedCount: number;
  taskCount: number;
}

export interface CompletionAnimationPayload {
  taskId: string;
  weight: TaskWeight;
  previousHeat: number;
  nextHeat: number;
  previousFireState: FireState;
  nextFireState: FireState;
  relit: boolean;
}

export interface Setting {
  key: SettingKey;
  value: string;
}
