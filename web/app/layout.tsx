import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SHUKU SHUKU",
  description: "タスクを終えると、相棒が薪を焚き火へくべてくれるアプリ",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
