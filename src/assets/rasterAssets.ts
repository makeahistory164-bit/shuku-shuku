import fireGlow from '../../assets/generated/fire_glow.png';

export const RASTER_ASSET_IDS = {
  fireGlow: 'visual.glow.fire.phase1',
} as const;

export type RasterAssetId = (typeof RASTER_ASSET_IDS)[keyof typeof RASTER_ASSET_IDS];

export const RASTER_ASSETS: Record<RasterAssetId, number> = {
  [RASTER_ASSET_IDS.fireGlow]: fireGlow,
};
