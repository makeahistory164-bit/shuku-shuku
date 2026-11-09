"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/labels";
import styles from "./page.module.css";

// つまみを動かし終えてから少し待って保存する
const SAVE_DELAY_MS = 500;
const LABELS = ["焚き火の音", "薪をくべる音など"];

export function VolumeForm({ ambient, sfx }: { ambient: number; sfx: number }) {
  const [values, setValues] = useState([Math.round(ambient * 100), Math.round(sfx * 100)]);
  const [message, setMessage] = useState("動かすとすぐ保存します。");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const router = useRouter();

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function change(index: number, value: number) {
    const next = values.map((previous, i) => i === index ? value : previous);
    setValues(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(next), SAVE_DELAY_MS);
  }

  async function save(next: number[]) {
    try {
      const { error } = await createClient().rpc("update_profile", {
        p_volume_ambient: next[0] / 100, p_volume_sfx: next[1] / 100,
      });
      if (error) throw new Error(error.message);
      setMessage("保存しました。");
      router.refresh();
    } catch (cause) { setMessage(errorMessage(cause)); }
  }

  return (
    <section className={styles.card}>
      {LABELS.map((label, index) => (
        <div key={label} className={styles.volume}>
          <label htmlFor={`volume-${index}`} className={styles.volumeLabel}>
            <span>{label}</span><span className={styles.note}>{values[index]}%</span>
          </label>
          <input id={`volume-${index}`} type="range" min="0" max="100" step="1"
            value={values[index]} aria-valuetext={`${values[index]}%`}
            onChange={(event) => change(index, Number(event.target.value))} />
        </div>
      ))}
      <p role="status" className={styles.note}>{message}</p>
    </section>
  );
}
