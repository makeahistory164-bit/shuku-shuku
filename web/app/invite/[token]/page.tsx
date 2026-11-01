import { Suspense } from "react";
import styles from "@/app/welcome/page.module.css";
import { InviteClient } from "./InviteClient";

export default function InvitePage() {
  return (
    <main>
      <div className={styles.panel}>
        <h1>焚き火への招待</h1>
        <p>それぞれの作業をしながら、ひとつの焚き火を囲む場所です。</p>
        <Suspense>
          <InviteClient />
        </Suspense>
      </div>
    </main>
  );
}
