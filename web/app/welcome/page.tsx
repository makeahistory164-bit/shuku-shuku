import { WelcomeForm } from "./WelcomeForm";
import styles from "./page.module.css";

export default function WelcomePage() {
  return (
    <main>
      <div className={styles.panel}>
        <h1>ようこそ</h1>
        <p>
          ここは、それぞれの作業をしながら、ひとつの焚き火を囲む場所です。
          <br />
          薪を終えるたびに、みんなの火が育ちます。
        </p>
        <p className={styles.note}>
          他の人に見えるのは、ニックネームと相棒だけです。薪の名前は見えません。
          少人数のときは、みんなの薪の合計から本数を推測できることがあります。
        </p>
        <WelcomeForm />
      </div>
    </main>
  );
}
