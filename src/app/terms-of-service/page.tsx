import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import TermsHeroSection from "@/components/sections/TermsHeroSection";
import TermsContentSection from "@/components/sections/TermsContentSection";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("termsOfService");
}

export default async function TermsOfServicePage() {
  const seo = await getPublishedPageSeo("termsOfService");

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="min-h-screen bg-white">
        <TermsHeroSection />
        <TermsContentSection />
      </main>
    </ManagedHeadingProvider>
  );
}
