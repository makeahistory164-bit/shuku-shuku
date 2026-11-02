import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = { title: "プライバシーポリシー | SHUKU SHUKU" };

export default function PrivacyPage() {
  return <LegalDocument name="privacy" />;
}
