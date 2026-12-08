import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import ResidentialHeroSection from "@/components/sections/ResidentialHeroSection";
import ResidentialPricingSection from "@/components/sections/ResidentialPricingSection";
import ResidentialServiceDetailsSection from "@/components/sections/ResidentialServiceDetailsSection";
import ResidentialAddonsSection from "@/components/sections/ResidentialAddonsSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import ServicesSection from "@/components/sections/ServicesSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";

import { getAdminSiteContent } from "@/services/adminContentService";
import { getPublishedVideoPlacement } from "@/services/videoLifecycleService";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("residentialCleaning");
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function ResidentialCleaningPage() {
  const [content, seo, videoSources] = await Promise.all([
    getAdminSiteContent(),
    getPublishedPageSeo("residentialCleaning"),
    getPublishedVideoPlacement("residential-cleaning.hero"),
  ]);

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <ResidentialHeroSection content={content.residentialPage.hero} videoSources={videoSources} />

      {/* Main Pricing Section featuring Regular & Deep Cleaning Calculator */}
      <ResidentialPricingSection />

      {/* Service Details & Benefits */}
      <ResidentialServiceDetailsSection />

      {/* Full Hourly Rate Schedule Table */}
      <ResidentialAddonsSection />

      {/* Reused Homepage Testimonial Section */}
      <TestimonialSection content={content.testimonials} />


      {/* Reused Homepage Services Section */}
      <div id="services">
        <ServicesSection />
      </div>

      {/* Reused Homepage CTA Banner Section */}
      <CtaBannerSection
        title="Ready for a Spotless, Refreshing Home?"
        accentTitle="Book your residential clean in under 60 seconds."
      />

      {/* Reused Homepage Location Map Section */}
        <LocationSection />
      </main>
    </ManagedHeadingProvider>
  );
}
