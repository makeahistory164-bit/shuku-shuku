import type { Metadata } from "next";
import { LegalDocument } from "@/components/LegalDocument";

export const metadata: Metadata = { title: "利用規約 | SHUKU SHUKU" };

export default function TermsPage() {
  return <LegalDocument name="terms" />;
}
