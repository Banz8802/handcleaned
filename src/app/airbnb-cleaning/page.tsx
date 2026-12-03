import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import AirbnbHeroSection from "@/components/sections/AirbnbHeroSection";
import AirbnbPricingSection from "@/components/sections/AirbnbPricingSection";
import AirbnbServiceDetailsSection from "@/components/sections/AirbnbServiceDetailsSection";
import AirbnbAddonsSection from "@/components/sections/AirbnbAddonsSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import ServicesSection from "@/components/sections/ServicesSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";

import { getAdminSiteContent } from "@/services/adminContentService";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("airbnbCleaning");
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AirbnbCleaningPage() {
  const [content, seo] = await Promise.all([
    getAdminSiteContent(),
    getPublishedPageSeo("airbnbCleaning"),
  ]);

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <AirbnbHeroSection content={content.airbnbPage.hero} />

      {/* Main Pricing Section featuring 4 Pricing Cards */}
      <AirbnbPricingSection />

      {/* Service Details & What's Included */}
      <AirbnbServiceDetailsSection />

      {/* Full Pricing Matrix & Storey Surcharges */}
      <AirbnbAddonsSection />

      {/* Reused Homepage Testimonial Section */}
      <TestimonialSection content={content.testimonials} />


      {/* Reused Homepage Services Section */}
      <div id="services">
        <ServicesSection />
      </div>

      {/* Reused Homepage CTA Banner Section */}
      <CtaBannerSection
        title="Ready for Guest-Ready 5-Star Reviews?"
        accentTitle="Book your Airbnb turnover in under 60 seconds."
      />

      {/* Reused Homepage Location Map Section */}
        <LocationSection />
      </main>
    </ManagedHeadingProvider>
  );
}
