import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/seoConfig";
import AirbnbHeroSection from "@/components/sections/AirbnbHeroSection";
import AirbnbPricingSection from "@/components/sections/AirbnbPricingSection";
import AirbnbServiceDetailsSection from "@/components/sections/AirbnbServiceDetailsSection";
import AirbnbAddonsSection from "@/components/sections/AirbnbAddonsSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import ServicesSection from "@/components/sections/ServicesSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";

export const metadata: Metadata = buildPageMetadata('airbnbCleaning');

import { getAdminSiteContent } from "@/services/adminContentService";

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function AirbnbCleaningPage() {
  const content = await getAdminSiteContent();

  return (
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
  );
}
