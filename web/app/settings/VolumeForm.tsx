"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { errorMessage } from "@/lib/labels";
import styles from "@/app/welcome/page.module.css";

export function VolumeForm({ ambient, sfx }: { ambient: number; sfx: number }) {
  const [values, setValues] = useState([Math.round(ambient * 100), Math.round(sfx * 100)]);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();
  async function save(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setMessage("");
    try {
      const { error } = await createClient().rpc("update_profile", {
        p_volume_ambient: values[0] / 100, p_volume_sfx: values[1] / 100,
      });
      if (error) throw new Error(error.message);
      setMessage("音量を保存しました。");
      router.refresh();
    } catch (cause) { setMessage(errorMessage(cause)); }
    finally { setPending(false); }
  }
  return (
    <form className={styles.form} onSubmit={(event) => void save(event)}>
      <h2>音量</h2>
      {["環境音", "効果音"].map((label, index) => (
        <label key={label} htmlFor={`volume-${index}`}>
          {label}：{values[index]}%
          <input id={`volume-${index}`} type="range" min="0" max="100" step="1"
            value={values[index]} aria-valuetext={`${values[index]}%`}
            onChange={(event) => setValues((previous) => previous.map((value, i) => i === index ? Number(event.target.value) : value))} />
        </label>
      ))}
      <button className={styles.button} type="submit" disabled={pending}>音量を保存する</button>
      <p role="status">{message}</p>
    </form>
  );
}
