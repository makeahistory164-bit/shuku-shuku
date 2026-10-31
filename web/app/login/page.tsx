import { Suspense } from "react";
import { LoginForm } from "./LoginForm";
import styles from "./page.module.css";

export default function LoginPage() {
  return (
    <main>
      <div className={styles.panel}>
        <h1>SHUKU SHUKU</h1>
        <Suspense>
          <LoginForm />
        </Suspense>
      </div>
    </main>
  );
}
