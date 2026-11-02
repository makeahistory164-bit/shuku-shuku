import Link from "next/link";

export function LegalLinks({ className }: { className?: string }) {
  return (
    <p className={className}>
      <Link href="/terms" target="_blank">
        利用規約
      </Link>
      と
      <Link href="/privacy" target="_blank">
        プライバシーポリシー
      </Link>
      をご確認ください。
    </p>
  );
}
