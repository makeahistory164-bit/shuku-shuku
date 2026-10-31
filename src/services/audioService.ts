import {
  createAudioPlayer,
  preload,
  setAudioModeAsync,
  type AudioPlayer,
} from 'expo-audio';
import {
  AUDIO_ASSET_IDS,
  AUDIO_ASSETS,
  getSignatureAudioAssetId,
  type AudioAssetId,
} from '@/assets/audioAssets';
import {
  AUDIO_UPDATE_INTERVAL_MS,
  CHECK_TAP_CLEANUP_MS,
  CHECK_TAP_VOLUME_MULTIPLIER,
  DEFAULT_AUDIO_VOLUMES,
  FIRE_AMBIENT_VOLUME_MULTIPLIER,
  SIGNATURE_CLEANUP_MS,
  SIGNATURE_VOLUME_MULTIPLIER,
} from '@/constants/audio';
import { getBooleanSetting, getNumberSetting } from '@/db/repositories/settingsRepo';
import type { FireState, TaskWeight } from '@/types/models';

let configuredPromise: Promise<void> | null = null;
let ambientPlayer: AudioPlayer | null = null;

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

async function getVolume(key: 'volume_ambient' | 'volume_sfx'): Promise<number> {
  try {
    return clampVolume(await getNumberSetting(key));
  } catch {
    return key === 'volume_ambient' ? DEFAULT_AUDIO_VOLUMES.ambient : DEFAULT_AUDIO_VOLUMES.sfx;
  }
}

export function configureAudioSession(): Promise<void> {
  if (!configuredPromise) {
    configuredPromise = (async () => {
      const mixWithOthers = await getBooleanSetting('audio_mix_with_others').catch(() => true);
      await setAudioModeAsync({
        allowsRecording: false,
        interruptionMode: mixWithOthers ? 'mixWithOthers' : 'doNotMix',
        playsInSilentMode: true,
        shouldPlayInBackground: false,
        shouldRouteThroughEarpiece: false,
      });

      await Promise.all(
        Object.values(AUDIO_ASSETS).map((source) => preload(source).catch(() => undefined))
      );
    })().catch(() => undefined);
  }

  return configuredPromise;
}

export async function startAmbient(fireState: FireState): Promise<void> {
  await configureAudioSession();

  try {
    if (!ambientPlayer) {
      ambientPlayer = createAudioPlayer(AUDIO_ASSETS[AUDIO_ASSET_IDS.ambientCrackle], {
        keepAudioSessionActive: true,
        updateInterval: AUDIO_UPDATE_INTERVAL_MS,
      });
      ambientPlayer.loop = true;
    }

    const baseVolume = await getVolume('volume_ambient');
    ambientPlayer.volume = clampVolume(baseVolume * FIRE_AMBIENT_VOLUME_MULTIPLIER[fireState]);

    if (!ambientPlayer.playing) {
      ambientPlayer.play();
    }
  } catch {
    // Sound is intentionally non-blocking; the app remains fully usable when muted or unavailable.
  }
}

export async function stopAmbient(): Promise<void> {
  try {
    ambientPlayer?.pause();
  } catch {
    // no-op
  }
}

function playOneShot(assetId: AudioAssetId, volume: number, cleanupMs: number): void {
  try {
    const player = createAudioPlayer(AUDIO_ASSETS[assetId], {
      keepAudioSessionActive: true,
      updateInterval: AUDIO_UPDATE_INTERVAL_MS,
    });
    player.volume = clampVolume(volume);
    player.play();

    setTimeout(() => {
      try {
        player.remove();
      } catch {
        // no-op
      }
    }, cleanupMs);
  } catch {
    // no-op
  }
}

export async function playCheckSound(): Promise<void> {
  await configureAudioSession();
  const sfxVolume = await getVolume('volume_sfx');
  playOneShot(
    AUDIO_ASSET_IDS.checkTap,
    sfxVolume * CHECK_TAP_VOLUME_MULTIPLIER,
    CHECK_TAP_CLEANUP_MS
  );
}

export async function playSignatureSound(weight: TaskWeight): Promise<void> {
  await configureAudioSession();
  const sfxVolume = await getVolume('volume_sfx');
  playOneShot(
    getSignatureAudioAssetId(weight),
    sfxVolume * SIGNATURE_VOLUME_MULTIPLIER[weight],
    SIGNATURE_CLEANUP_MS
  );
}
