# 背景のイメージ（W-30、W-31）

森と海の背景のイメージ画像を作るための道具。アプリからは使わない。実装の参考にする。

```bash
node scripts/buddy-prototype/gen.mts
node scripts/scene-mocks/forest.mts x full   # forest-day/dusk/night.png
node scripts/scene-mocks/beach.mts front full # beach-front-full-*.png
```

場面の座標は 640×330、1ドット3px（ブロック）。色は昼・夕方・夜の3つ（`PALETTES`）。
