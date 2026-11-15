import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/seoConfig";
import AboutUsHeroSection from "@/components/sections/AboutUsHeroSection";
import AboutUsIntroSection from "@/components/sections/AboutUsIntroSection";
import AboutUsServiceApproachSection from "@/components/sections/AboutUsServiceApproachSection";
import AboutUsCommitmentSection from "@/components/sections/AboutUsCommitmentSection";
import AboutUsMissionSection from "@/components/sections/AboutUsMissionSection";
import AboutUsCtaSection from "@/components/sections/AboutUsCtaSection";

export const metadata: Metadata = buildPageMetadata('aboutUs');

import { getAdminSiteContent } from "@/services/adminContentService";

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AboutUsPage() {
  const content = await getAdminSiteContent();

  return (
    <main className="min-h-screen bg-white">
      <AboutUsHeroSection content={content.aboutPage.hero} />
      <AboutUsIntroSection content={content.aboutPage.intro} />
      <AboutUsServiceApproachSection />
      <AboutUsCommitmentSection />
      <AboutUsMissionSection />
      <AboutUsCtaSection />
    </main>
  );
}

