import ambientCrackle from '../../assets/audio/ambient_crackle.wav';
import checkTap from '../../assets/audio/check_tap.wav';
import signatureLarge from '../../assets/audio/signature_large.wav';
import signatureMedium from '../../assets/audio/signature_medium.wav';
import signatureSmall from '../../assets/audio/signature_small.wav';
import type { TaskWeight } from '@/types/models';

export const AUDIO_ASSET_IDS = {
  ambientCrackle: 'audio.ambient.crackle.phase1',
  checkTap: 'audio.sfx.check.phase1',
  signatureSmall: 'audio.signature.small.phase1',
  signatureMedium: 'audio.signature.medium.phase1',
  signatureLarge: 'audio.signature.large.phase1',
} as const;

export type AudioAssetId = (typeof AUDIO_ASSET_IDS)[keyof typeof AUDIO_ASSET_IDS];

export const AUDIO_ASSETS: Record<AudioAssetId, number> = {
  [AUDIO_ASSET_IDS.ambientCrackle]: ambientCrackle,
  [AUDIO_ASSET_IDS.checkTap]: checkTap,
  [AUDIO_ASSET_IDS.signatureSmall]: signatureSmall,
  [AUDIO_ASSET_IDS.signatureMedium]: signatureMedium,
  [AUDIO_ASSET_IDS.signatureLarge]: signatureLarge,
};

export function getSignatureAudioAssetId(weight: TaskWeight): AudioAssetId {
  if (weight === 1) return AUDIO_ASSET_IDS.signatureSmall;
  if (weight === 3) return AUDIO_ASSET_IDS.signatureLarge;
  return AUDIO_ASSET_IDS.signatureMedium;
}
