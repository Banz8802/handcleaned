import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/seoConfig";
import TermsHeroSection from "@/components/sections/TermsHeroSection";
import TermsContentSection from "@/components/sections/TermsContentSection";

export const metadata: Metadata = buildPageMetadata('termsOfService');

export default function TermsOfServicePage() {
  return (
    <main className="min-h-screen bg-white">
      <TermsHeroSection />
      <TermsContentSection />
    </main>
  );
}
