export interface TimeOfDay {
  sky: readonly number[];
  stars: number;
  glow: number;
  birds: number;
  owl: number;
}

// 表の時刻を基準に、朝夕と深夜への移行をなめらかにつなぐ。
export const DAY_POINTS: readonly (TimeOfDay & { minute: number })[] = [
  { minute: 0, sky: [23, 20, 29], stars: 1, glow: 1, birds: 0, owl: 0.7 },
  { minute: 300, sky: [27, 32, 51], stars: 1, glow: 1, birds: 0, owl: 0.7 },
  { minute: 360, sky: [111, 77, 83], stars: 0.2, glow: 0.65, birds: 0.7, owl: 0 },
  { minute: 390, sky: [93, 119, 137], stars: 0, glow: 0.4, birds: 1, owl: 0 },
  { minute: 570, sky: [93, 119, 137], stars: 0, glow: 0.35, birds: 1, owl: 0 },
  { minute: 600, sky: [74, 94, 111], stars: 0, glow: 0.3, birds: 0.5, owl: 0 },
  { minute: 960, sky: [93, 77, 89], stars: 0, glow: 0.45, birds: 0.5, owl: 0 },
  { minute: 1080, sky: [113, 67, 69], stars: 0, glow: 0.65, birds: 0.5, owl: 0 },
  { minute: 1110, sky: [65, 48, 67], stars: 0, glow: 0.8, birds: 0.3, owl: 0 },
  { minute: 1140, sky: [23, 20, 29], stars: 1, glow: 1, birds: 0, owl: 1 },
  { minute: 1410, sky: [23, 20, 29], stars: 1, glow: 1, birds: 0, owl: 1 },
  { minute: 1440, sky: [23, 20, 29], stars: 1, glow: 1, birds: 0, owl: 0.7 },
];

export function timeOfDay(hour: number, minute: number): TimeOfDay {
  const time = ((hour * 60 + minute) % 1440 + 1440) % 1440;
  const index = DAY_POINTS.findIndex((point) => point.minute > time);
  const from = DAY_POINTS[index - 1];
  const to = DAY_POINTS[index];
  const fraction = (time - from.minute) / (to.minute - from.minute);
  const smooth = fraction * fraction * (3 - 2 * fraction);
  const mix = (a: number, b: number) => a + (b - a) * smooth;
  return {
    sky: from.sky.map((value, i) => mix(value, to.sky[i])),
    stars: mix(from.stars, to.stars), glow: mix(from.glow, to.glow),
    birds: mix(from.birds, to.birds), owl: mix(from.owl, to.owl),
  };
}
