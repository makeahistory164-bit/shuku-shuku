"use client";

import { useEffect, useRef } from "react";
import { BUDDY_KINDS, BUDDY_NAMES, type BuddyKind } from "@/lib/buddy";
import { buddySprite } from "@/lib/scene/buddy";
import { VISUAL_ASSET_IDS } from "@/lib/scene/sprites";
import styles from "./BuddyPicker.module.css";

function BuddyPicture({ kind }: { kind: BuddyKind }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const context = ref.current?.getContext("2d");
    if (!context) return;
    const asset = buddySprite(VISUAL_ASSET_IDS.buddyIdle, kind);
    context.clearRect(0, 0, 28, 26);
    asset.frames[0].forEach((row, y) => [...row].forEach((token, x) => {
      const color = asset.palette[token];
      if (!color || color === "transparent") return;
      context.fillStyle = color;
      context.fillRect(x, y, 1, 1);
    }));
  }, [kind]);
  return <canvas ref={ref} width={28} height={26} className={styles.picture} aria-hidden="true" />;
}

export function BuddyPicker({ value, onChange, disabled }: { value: BuddyKind; onChange: (kind: BuddyKind) => void; disabled: boolean }) {
  return <fieldset className={styles.picker} disabled={disabled}>
    <legend>相棒</legend>
    <div className={styles.options}>
      {BUDDY_KINDS.map((kind) => <label key={kind} className={styles.option}>
        <input type="radio" name="buddy" value={kind} checked={value === kind} onChange={() => onChange(kind)} />
        <BuddyPicture kind={kind} />
        <span>{BUDDY_NAMES[kind]}</span>
      </label>)}
    </div>
  </fieldset>;
}
