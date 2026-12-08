import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import AboutUsHeroSection from "@/components/sections/AboutUsHeroSection";
import AboutUsIntroSection from "@/components/sections/AboutUsIntroSection";
import AboutUsServiceApproachSection from "@/components/sections/AboutUsServiceApproachSection";
import AboutUsCommitmentSection from "@/components/sections/AboutUsCommitmentSection";
import AboutUsMissionSection from "@/components/sections/AboutUsMissionSection";
import AboutUsCtaSection from "@/components/sections/AboutUsCtaSection";

import { getAdminSiteContent } from "@/services/adminContentService";
import { getPublishedVideoPlacement } from "@/services/videoLifecycleService";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("aboutUs");
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AboutUsPage() {
  const [content, seo, videoSources] = await Promise.all([
    getAdminSiteContent(),
    getPublishedPageSeo("aboutUs"),
    getPublishedVideoPlacement("about-us.hero"),
  ]);

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="min-h-screen bg-white">
        <AboutUsHeroSection content={content.aboutPage.hero} videoSources={videoSources} />
        <AboutUsIntroSection content={content.aboutPage.intro} />
        <AboutUsServiceApproachSection />
        <AboutUsCommitmentSection />
        <AboutUsMissionSection />
        <AboutUsCtaSection />
      </main>
    </ManagedHeadingProvider>
  );
}

