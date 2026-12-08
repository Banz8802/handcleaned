import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import CommercialHeroSection from "@/components/sections/CommercialHeroSection";
import CommercialPricingSection from "@/components/sections/CommercialPricingSection";
import LinenHireSection from "@/components/sections/LinenHireSection";
import ExtraServicesSection from "@/components/sections/ExtraServicesSection";
import CommercialServiceDetailsSection from "@/components/sections/CommercialServiceDetailsSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import ServicesSection from "@/components/sections/ServicesSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";

import { getAdminSiteContent } from "@/services/adminContentService";
import { getPublishedVideoPlacement } from "@/services/videoLifecycleService";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("commercialCleaning");
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function CommercialCleaningPage() {
  const [content, seo, videoSources] = await Promise.all([
    getAdminSiteContent(),
    getPublishedPageSeo("commercialCleaning"),
    getPublishedVideoPlacement("commercial-cleaning.hero"),
  ]);

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <CommercialHeroSection content={content.commercialPage.hero} videoSources={videoSources} />

      {/* Main Commercial Pricing Calculator ($68/hr excl. GST) */}
      <CommercialPricingSection />

      {/* Linen Hire Section (King, Single Kit Packs & Pool Towels) */}
      <LinenHireSection />

      {/* Extra Services Optional Add-ons (Price on Request / Manual Quote Required) */}
      <ExtraServicesSection />

      {/* Commercial Service Details & Business Benefits */}
      <CommercialServiceDetailsSection />

      {/* Reused Homepage Testimonial Section */}
      <TestimonialSection content={content.testimonials} />


      {/* Reused Homepage Services Section */}
      <div id="services">
        <ServicesSection />
      </div>

      {/* Reused Homepage CTA Banner Section */}
      <CtaBannerSection
        title="Ready for a Spotless Office or Commercial Property?"
        accentTitle="Book your commercial cleaning team in under 60 seconds."
      />

      {/* Reused Homepage Location Map Section */}
        <LocationSection />
      </main>
    </ManagedHeadingProvider>
  );
}
