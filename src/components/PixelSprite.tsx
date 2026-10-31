import React, { useMemo } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { PIXEL_SPRITES, type PixelFrame, type VisualAssetId } from '@/assets/assetRegistry';

interface PixelSpriteProps {
  assetId: VisualAssetId;
  frameIndex?: number;
  pixelSize?: number;
  style?: StyleProp<ViewStyle>;
}

interface PixelRun {
  start: number;
  length: number;
  token: string;
}

// 同じ色が横に続くドットを1つの矩形にまとめ、描画する View の数を減らす
function toRuns(row: string, width: number): PixelRun[] {
  const runs: PixelRun[] = [];
  for (let x = 0; x < width; x += 1) {
    const token = row[x] ?? '.';
    const last = runs[runs.length - 1];
    if (last && last.token === token) {
      last.length += 1;
    } else {
      runs.push({ start: x, length: 1, token });
    }
  }
  return runs;
}

function buildRows(frame: PixelFrame, width: number): PixelRun[][] {
  return frame.map((row) => toRuns(row, width));
}

export function PixelSprite({
  assetId,
  frameIndex = 0,
  pixelSize = 8,
  style,
}: PixelSpriteProps) {
  const asset = PIXEL_SPRITES[assetId];
  const frame = asset.frames[frameIndex % asset.frames.length];
  const width = Math.max(...frame.map((row) => row.length));
  const rows = useMemo(() => buildRows(frame, width), [frame, width]);

  return (
    <View
      pointerEvents="none"
      style={[
        styles.sprite,
        {
          width: width * pixelSize,
          height: frame.length * pixelSize,
        },
        style,
      ]}
    >
      {rows.map((runs, rowIndex) => (
        <View key={`${assetId}-row-${rowIndex}`} style={styles.row}>
          {runs.map((run) => (
            <View
              key={`${assetId}-${rowIndex}-${run.start}`}
              style={{
                width: run.length * pixelSize,
                height: pixelSize,
                backgroundColor: asset.palette[run.token] ?? asset.palette['.'],
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  sprite: {
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
  },
});
