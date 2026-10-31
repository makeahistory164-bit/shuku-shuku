import { DEFAULT_AUDIO_VOLUMES } from '@/constants/audio';
import { DEFAULT_DAY_BOUNDARY_HOUR } from '@/constants/fire';

export const DEFAULT_SETTING_VALUES = {
  volume_ambient: String(DEFAULT_AUDIO_VOLUMES.ambient),
  volume_sfx: String(DEFAULT_AUDIO_VOLUMES.sfx),
  volume_music: String(DEFAULT_AUDIO_VOLUMES.music),
  audio_mix_with_others: 'true',
  notify_enabled: 'false',
  notify_time: '21:00',
  low_power_mode: 'false',
  day_boundary_hour: String(DEFAULT_DAY_BOUNDARY_HOUR),
  onboarding_done: 'false',
  share_hide_task_titles: 'true',
  keep_awake_in_view_mode: 'false',
  active_theme_id: 'camp.default.phase1',
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTING_VALUES;

export const DEFAULT_APP_STATE_VALUES = {
  last_seen_date: '1970-01-01',
  streak_days: '0',
} as const;
